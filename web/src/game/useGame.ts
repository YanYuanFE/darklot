// Local, chain-free game loop for the playable prototype: one human against three bots.
import { useEffect, useState } from 'react'
import {
  PERSONAS, ROLES, ROLE_NAMES, SEATS, SLOTS, TIER_NAMES, TICKET, applyRole, applyScout, bidFeedback, botBid, botScout,
  clampBid, emptyIntel, estimate, genLot, itemName, lotValue, publicClue, reserveOf, resolveRound, settle,
  type Intel, type Item, type Role, type ScoutKind,
} from './engine.ts'
import { t } from '../i18n.ts'

export type { ScoutKind }
type BotKind = 'nit' | 'balanced' | 'maniac'
export type Seat = { name: string; kind: BotKind | 'you'; role: Role }
export type Note = {
  round: number
  text: string
  source: 'you' | 'public'
  availableRound?: number
  scout?: ScoutKind
  crate?: { slot: number; reveal: 'tier' | 'item' }
}

export type Game = {
  lot: Item[]
  reserve: number
  seats: Seat[]
  me: number
  intels: Intel[]
  bids: number[]
  round: number
  phase: 'seating' | 'bidding' | 'waiting' | 'resolving' | 'opening' | 'settled'
  used: ScoutKind[]
  scouted: boolean
  notes: Note[]
  intelPending?: boolean
  publicTierSlot?: number
  publicSlot?: number
  leader?: number
  opened: number
  result?: { winner: number; price: number; value: number; sold: boolean; net: number[]; round: number }
  // On chain only: who has sealed a bid this round, the round deadline (unix s) and seats taken.
  sealed?: boolean[]
  deadline?: number
  seated?: number
}

type State = { game: Game | null; history: number[] }

export const START_BANKROLL = 1000
// Stands in for the public-decryption wait, which is 15-30s on Sepolia.
const HAMMER_MS = 2500
const REVEAL_MS = 450

const rng = Math.random
const BOTS: Omit<Seat, 'role'>[] = [
  { name: 'Mara', kind: 'nit' },
  { name: 'Okoye', kind: 'balanced' },
  { name: 'Vex', kind: 'maniac' },
]

export const describe = (slot: number, it: Item) =>
  t(`Crate ${slot + 1}: ${itemName(it)} (${TIER_NAMES[it.tier]}), worth ${it.value}`, `${slot + 1} 号箱：${itemName(it)}（${TIER_NAMES[it.tier]}），值 ${it.value}`)
export const describeTier = (slot: number, tier: Item['tier']) => t(`Crate ${slot + 1} looks ${TIER_NAMES[tier]}`, `${slot + 1} 号箱看着是${TIER_NAMES[tier]}`)

export function crateNote(round: number, source: Note['source'], slot: number, detail: Item | Item['tier']): Note {
  if (typeof detail === 'number') return {
    round, source, crate: { slot, reveal: 'tier' },
    text: t(`Crate ${slot + 1} · ${TIER_NAMES[detail]} · appearance only`, `${slot + 1} 号箱 · ${TIER_NAMES[detail]} · 仅看外观`),
  }
  const authenticity = detail.fake ? t('forgery', '赝品') : t('genuine', '真品')
  const name = itemName({ ...detail, fake: false })
  return {
    round, source, crate: { slot, reveal: 'item' },
    text: t(
      `Crate ${slot + 1} · ${name} · ${authenticity} · ${detail.value} chips`,
      `${slot + 1} 号箱 · ${name} · ${authenticity} · ${detail.value} 筹码`,
    ),
  }
}

export const feedbackText = (fb: Intel['feedback'][number]) =>
  fb.buckets === 2
    ? fb.bucket
      ? t('Your bid is within 25% of the leader', '你的出价离领先者不到 25%')
      : t('Your bid trails by more than 25% of the leader', '你的出价落后领先者超过 25%')
    : t(
        `Your bid is at ${['under 50%', '50 to 75%', '75 to 90%', '90% or more'][fb.bucket]} of the leader`,
        `你的出价是领先者的${['不到 50%', '50% 到 75%', '75% 到 90%', '90% 以上'][fb.bucket]}`,
      )

// Notebook lines shared with the chain table (chain/useChainGame.ts).
export const NOTE = {
  you: t('You', '你'),
  scrap: (n: number) => t(`Scrap in the lot: ${n} of ${SLOTS}`, `货里有 ${n} 件废料（共 ${SLOTS} 件）`),
  maxTier: (tier: number) => t(`Best-looking crate: ${TIER_NAMES[tier]}`, `看着最好的一箱：${TIER_NAMES[tier]}`),
  rarePlus: (n: number) => t(`Crates that look Rare or better: ${n} of ${SLOTS}`, `看着是稀有或更好的箱子：${n} / ${SLOTS}`),
  low: (v: number) => t(`Scrap and Common together are worth ${v}`, `废料和寻常加起来值 ${v}`),
  fakes: (n: number) => t(`Forgeries in the lot: ${n}`, `货里有 ${n} 件仿造品`),
  rareValue: (v: number) => t(`Rare-looking goods are worth ${v} in total`, `外观为稀有的货，实际总值 ${v}`),
}

/** Notes for whatever the role revealed before this round's bids. */
function roleNotes(g: Game, before: Intel) {
  const intel = g.intels[g.me]
  const add = (text: string) => g.notes.push({ round: g.round, text, source: 'you' })
  if (intel.maxTier !== undefined && before.maxTier === undefined) add(NOTE.maxTier(intel.maxTier))
  if (intel.rarePlus !== undefined && before.rarePlus === undefined) add(NOTE.rarePlus(intel.rarePlus))
  if (intel.low !== undefined && before.low === undefined) add(NOTE.low(intel.low))
  if (intel.fakes !== undefined && before.fakes === undefined) add(NOTE.fakes(intel.fakes))
  for (const s of Object.keys(intel.tiers).map(Number)) {
    if (!(s in before.tiers) && g.publicTierSlot !== s && g.publicSlot !== s) {
      g.notes.push(crateNote(g.round, 'you', s, intel.tiers[s]))
    }
  }
}

function startRound(g: Game) {
  g.seats.forEach((seat, i) => {
    const before = structuredClone(g.intels[i])
    applyRole(g.intels[i], seat.role, g.round, g.lot, rng)
    if (i === g.me) roleNotes(g, before)
  })
}

function deal(role: Role): Game {
  const seats: Seat[] = [...BOTS]
    .sort(() => rng() - 0.5)
    .map((b) => ({ ...b, role: ROLES[Math.floor(rng() * ROLES.length)] }))
  const me = Math.floor(rng() * SEATS)
  seats.splice(me, 0, { name: NOTE.you, kind: 'you', role })
  const lot = genLot(rng)
  const g: Game = {
    lot, reserve: reserveOf(lot), seats, me, intels: seats.map(emptyIntel), bids: seats.map(() => 0), round: 1,
    phase: 'bidding', used: [], scouted: false, notes: [], opened: 0,
  }
  publicClue(0, g.intels, lot, rng)
  g.notes.push({ round: 1, text: NOTE.scrap(g.intels[me].scrap!), source: 'public' })
  startRound(g)
  return g
}

function scoutStep(g: Game, kind: ScoutKind): Game {
  if (g.phase !== 'bidding' || g.scouted || g.used.includes(kind)) return g
  const n = structuredClone(g)
  const intel = n.intels[n.me]
  const slots = applyScout(intel, kind, n.lot, rng)
  if (kind === 'appraise') {
    n.notes.push({ round: n.round, text: NOTE.rareValue(intel.rareValue!), source: 'you', scout: kind })
  } else {
    for (const slot of slots) {
      const detail = kind === 'sample' ? n.lot[slot] : n.lot[slot].tier
      n.notes.push({ ...crateNote(n.round, 'you', slot, detail), scout: kind })
    }
  }
  n.used.push(kind)
  n.scouted = true
  return n
}

function bidStep(g: Game, amount: number): Game {
  const n = structuredClone(g)
  n.bids[n.me] = clampBid(amount, n.bids[n.me])
  n.seats.forEach((s, i) => {
    if (s.kind === 'you') return
    applyScout(n.intels[i], botScout(n.round, s.role), n.lot, rng)
    n.bids[i] = clampBid(botBid(n.round, estimate(n.intels[i], rng).mean, PERSONAS[s.kind], rng), n.bids[i])
  })
  n.phase = 'resolving'
  return n
}

function hammerStep(g: Game): Game {
  const n = structuredClone(g)
  const r = resolveRound(n.bids, n.round, n.reserve)
  n.leader = r.leader
  if (r.closed) {
    const value = lotValue(n.lot)
    const { net } = settle(value, r.top, r.leader, r.sold)
    n.result = { winner: r.leader, price: r.top, value, sold: r.sold, net, round: n.round }
    n.phase = 'opening'
    return n
  }
  bidFeedback(n.bids, r.leader, n.seats.map((s) => s.role), n.round, n.intels)
  const fb = n.intels[n.me].feedback.at(-1)
  if (fb && fb.round === n.round) {
    n.notes.push({ round: n.round, availableRound: n.round + 1, text: feedbackText(fb), source: 'you' })
  }
  const slot = publicClue(n.round, n.intels, n.lot, rng)
  if (slot !== undefined) {
    if (n.round === 1) n.publicTierSlot = slot
    else n.publicSlot = slot
    const detail = n.round === 1 ? n.lot[slot].tier : n.lot[slot]
    n.notes.push({ ...crateNote(n.round, 'public', slot, detail), availableRound: n.round + 1 })
  }
  n.round++
  n.scouted = false
  n.phase = 'bidding'
  startRound(n)
  return n
}

function openStep(s: State): State {
  const g = s.game!
  if (g.opened < SLOTS) return { ...s, game: { ...g, opened: g.opened + 1 } }
  return { game: { ...g, phase: 'settled' }, history: [...s.history, g.result!.net[g.me]] }
}

export function useGame() {
  const [state, setState] = useState<State>({ game: null, history: [] })
  const { game, history } = state
  const step = (fn: (g: Game) => Game) => setState((s) => (s.game ? { ...s, game: fn(s.game) } : s))

  useEffect(() => {
    if (game?.phase === 'resolving') {
      const t = setTimeout(() => step(hammerStep), HAMMER_MS)
      return () => clearTimeout(t)
    }
    if (game?.phase === 'opening') {
      const t = setTimeout(() => setState(openStep), REVEAL_MS)
      return () => clearTimeout(t)
    }
  }, [game?.phase, game?.opened])

  return {
    game,
    history,
    bankroll: START_BANKROLL + history.reduce((s, x) => s + x, 0),
    ticket: TICKET,
    roleName: (r: Role) => ROLE_NAMES[r],
    deal: (role: Role) => setState((s) => ({ ...s, game: deal(role) })),
    scout: (kind: ScoutKind) => step((g) => scoutStep(g, kind)),
    bid: (amount: number) => step((g) => bidStep(g, amount)),
  }
}
