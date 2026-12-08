// Pure DarkLot rules (DESIGN.md v0.2), shared by the simulator and the UI prototype.
// Mirrors what the contract will compute; no chain, no encryption.

import { t } from '../i18n.ts'
export type Rng = () => number

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const SEATS = 4
export const SLOTS = 8
export const ROUNDS = 3
export const STAKE = 400
export const TICKET = 10
export const FEE_PCT = 5
/** Highest legal bid: the stake must also cover the 5% fee. */
export const BID_CAP = Math.floor((STAKE * 100) / (100 + FEE_PCT))
export const RESERVE_PCT = 80

export const TIER_NAMES: readonly string[] = t(['Scrap', 'Common', 'Rare', 'Relic'], ['废料', '寻常', '稀有', '古珍'])
export type Tier = 0 | 1 | 2 | 3
/** tier is the visible tier; a fake looks Rare/Relic but is worth far less. */
export type Item = { tier: Tier; value: number; fake: boolean; kind: number }

// t picks the visible tier (8/4/3/1 of 16), n spreads the value, f (0..3) makes Rare/Relic fake when 0.
// All three are power-of-two bounded so the contract can draw them from one encrypted random.
export function makeItem(t: number, n: number, f: number): Item {
  const kind = n >> 2
  if (t < 8) return { tier: 0, value: 1 + (n >> 1), fake: false, kind }
  if (t < 12) return { tier: 1, value: 10 + n, fake: false, kind }
  if (t < 15) return f === 0 ? { tier: 2, value: 6 + (n >> 1), fake: true, kind } : { tier: 2, value: 30 + 2 * n, fake: false, kind }
  return f === 0 ? { tier: 3, value: 20 + n, fake: true, kind } : { tier: 3, value: 100 + 4 * n, fake: false, kind }
}

export const ITEM_NAMES = t(
  [
    ['Frayed rope', 'Rusted gears', 'Broken radio', 'Dented fuel can'],
    ['Ration tins', 'Bolt of canvas', 'Tool roll', 'Typewriter'],
    ['Brass sextant', 'Rangefinder camera', 'Marine chronometer', 'Porcelain vase'],
    ['Jade seal', 'Gilded astrolabe', 'Jewelled dagger', 'Golden mask'],
  ],
  [
    ['磨损的缆绳', '生锈的齿轮', '坏掉的收音机', '凹瘪的油桶'],
    ['罐头口粮', '一匹帆布', '工具卷', '打字机'],
    ['黄铜六分仪', '旁轴相机', '航海天文钟', '瓷花瓶'],
    ['玉玺', '鎏金星盘', '镶宝匕首', '黄金面具'],
  ],
)

export const itemKind = (it: Item) => it.kind
export const itemName = (it: Item) => (it.fake ? t('Forged ', '仿造的') : '') + ITEM_NAMES[it.tier][it.kind]

/** Reconstruct the art variant from the contract's revealed values. Inverse of makeItem. */
export function itemFromReveal(tierValue: unknown, chipValue: unknown, fakeValue: unknown): Item {
  const tier = Number(tierValue) as Tier
  const value = Number(chipValue)
  const fake = fakeValue === true
  let kind: number
  if (tier === 0) kind = (value - 1) >> 1
  else if (tier === 1) kind = (value - 10) >> 2
  else if (tier === 2) kind = fake ? (value - 6) >> 1 : ((value - 30) / 2) >> 2
  else kind = fake ? (value - 20) >> 2 : ((value - 100) / 4) >> 2
  return { tier, value, fake, kind }
}

const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo))

export function genLot(rng: Rng): Item[] {
  return Array.from({ length: SLOTS }, () => makeItem(int(rng, 0, 16), int(rng, 0, 16), int(rng, 0, 4)))
}

export const lotValue = (lot: Item[]) => lot.reduce((s, it) => s + it.value, 0)
export const countScrap = (lot: Item[]) => lot.filter((it) => it.tier === 0).length
export const countRarePlus = (lot: Item[]) => lot.filter((it) => it.tier >= 2).length
export const countFakes = (lot: Item[]) => lot.filter((it) => it.fake).length
export const maxTier = (lot: Item[]) => Math.max(...lot.map((it) => it.tier)) as Tier
export const lowValue = (lot: Item[]) => lot.filter((it) => it.tier <= 1).reduce((s, it) => s + it.value, 0)
const rareValue = (lot: Item[]) => lot.filter((it) => it.tier === 2).reduce((s, it) => s + it.value, 0)
export const reserveOf = (lot: Item[]) => Math.min(Math.floor((lotValue(lot) * RESERVE_PCT) / 100), BID_CAP)

// ---------------------------------------------------------------------------
// Roles (DESIGN §3.3)
// ---------------------------------------------------------------------------

export const ROLES = ['eye', 'counter', 'scavenger', 'runner', 'owl', 'appraiser', 'informant'] as const
export type Role = (typeof ROLES)[number] | 'none'
export const ROLE_NAMES: Record<Role, string> = {
  eye: 'Eye', // 掌眼: highest visible tier
  counter: 'Counter', // 点货员: visible Rare+ count
  scavenger: 'Scavenger', // 拾荒者: Scrap + Common total value
  runner: 'Runner', // 跑街: 2 visible tiers at start, +1 after each round
  owl: 'Owl', // 夜枭: all visible tiers after round 2
  appraiser: 'Appraiser', // 鉴定师: fake count
  informant: 'Informant', // 线人: finer bid feedback
  none: 'None',
}
/** How many visible tiers the Owl sees after round 2 (DESIGN §9: 8 or 5, pending balance). */
export let OWL_SLOTS = 8
export const setOwlSlots = (n: number) => (OWL_SLOTS = n)

// ---------------------------------------------------------------------------
// Intel: everything one seat knows about the lot
// ---------------------------------------------------------------------------

export type Intel = {
  scrap?: number // public clue 0
  rarePlus?: number // Counter
  fakes?: number // Appraiser
  maxTier?: Tier // Eye
  low?: number // Scavenger: Scrap + Common total
  tiers: Record<number, Tier> // slot -> visible tier (Runner, Owl, public clue 1)
  known: Record<number, Item> // slot -> full item (Sample, public clue 2)
  rareValue?: number // appraisal of the Rare tier
  feedback: { round: number; bucket: number; buckets: number }[] // private bid feedback
}

export const emptyIntel = (): Intel => ({ tiers: {}, known: {}, feedback: [] })

function pickUnseen(intel: Intel, rng: Rng, prefer?: (slot: number) => boolean): number | undefined {
  const free = Array.from({ length: SLOTS }, (_, i) => i).filter((i) => !(i in intel.known) && !(i in intel.tiers))
  const pool = prefer ? free.filter(prefer) : free
  const from = pool.length ? pool : free
  return from.length ? from[int(rng, 0, from.length)] : undefined
}

/** Role intel available before round `round` bids (round 1 = opening). */
export function applyRole(intel: Intel, role: Role, round: number, lot: Item[], rng: Rng) {
  if (round === 1) {
    if (role === 'eye') intel.maxTier = maxTier(lot)
    if (role === 'counter') intel.rarePlus = countRarePlus(lot)
    if (role === 'scavenger') intel.low = lowValue(lot)
    if (role === 'appraiser') intel.fakes = countFakes(lot)
  }
  if (role === 'runner') {
    for (let k = 0; k < (round === 1 ? 2 : 1); k++) {
      const s = pickUnseen(intel, rng)
      if (s !== undefined) intel.tiers[s] = lot[s].tier
    }
  }
  if (role === 'owl' && round === 3) {
    for (let k = 0; k < OWL_SLOTS; k++) {
      const s = pickUnseen(intel, rng)
      if (s !== undefined) intel.tiers[s] = lot[s].tier
    }
  }
}

// ---------------------------------------------------------------------------
// Estimation: expected lot value given intel, by conditional sampling
// ---------------------------------------------------------------------------

const LOW_TOLERANCE = 8
const TIER_LO = [0, 8, 12, 15]
const TIER_HI = [8, 12, 15, 16]

function sampleItem(rng: Rng, tier?: Tier): Item {
  const t = tier === undefined ? int(rng, 0, 16) : int(rng, TIER_LO[tier], TIER_HI[tier])
  return makeItem(t, int(rng, 0, 16), int(rng, 0, 4))
}

export function estimate(intel: Intel, rng: Rng, samples = 80): { mean: number; sd: number } {
  const slots = Array.from({ length: SLOTS }, (_, i) => i)
  const draw = (): number | null => {
    const lot = slots.map((i) => intel.known[i] ?? sampleItem(rng, intel.tiers[i]))
    if (intel.scrap !== undefined && countScrap(lot) !== intel.scrap) return null
    if (intel.rarePlus !== undefined && countRarePlus(lot) !== intel.rarePlus) return null
    if (intel.maxTier !== undefined && maxTier(lot) !== intel.maxTier) return null
    if (intel.fakes !== undefined && countFakes(lot) !== intel.fakes) return null
    // Low total constrains how many Commons there are (and so how many high slots); exact match is too rare to sample.
    if (intel.low !== undefined && Math.abs(lowValue(lot) - intel.low) > LOW_TOLERANCE) return null
    // Scavenger knows the low-tier total exactly: use it instead of the sampled low values.
    let v = intel.low === undefined ? lotValue(lot) : intel.low + lotValue(lot) - lowValue(lot)
    if (intel.rareValue !== undefined) {
      const rare = rareValue(lot)
      if (Math.abs(rare - intel.rareValue) > LOW_TOLERANCE) return null
      v += intel.rareValue - rare
    }
    return v
  }
  const ok: number[] = []
  for (let i = 0; i < samples * 60 && ok.length < samples; i++) {
    const v = draw()
    if (v === null) continue
    ok.push(v)
  }
  // ponytail: if the constraints reject nearly everything, fall back to looser samples
  const vs = ok.length >= 8 ? ok : [lotValue(slots.map(() => sampleItem(rng)))]
  const mean = vs.reduce((s, v) => s + v, 0) / vs.length
  const sd = Math.sqrt(vs.reduce((s, v) => s + (v - mean) ** 2, 0) / vs.length)
  return { mean, sd }
}

// ---------------------------------------------------------------------------
// Bidding and rounds
// ---------------------------------------------------------------------------

/** A bid can never go down, and never above the cap. */
export const clampBid = (bid: number, prev: number) => Math.min(BID_CAP, Math.max(prev, Math.floor(bid)))
export const bidCost = (bid: number) => (bid * (100 + FEE_PCT)) / 100

/** Early close: round 1 needs 2x the second bid, round 2 needs 1.6x; both must also meet the hidden reserve. */
export function resolveRound(bids: number[], round: number, reserve: number) {
  let leader = 0
  for (let i = 1; i < bids.length; i++) if (bids[i] > bids[leader]) leader = i // ties: lowest seat (onchain: earliest)
  const top = bids[leader]
  const second = Math.max(...bids.filter((_, i) => i !== leader))
  const meets = top > 0 && top >= reserve
  if (round === ROUNDS) return { leader, top, second, closed: true, sold: meets }
  const ratio = round === 1 ? top >= 2 * second : 5 * top >= 8 * second
  const closed = meets && ratio
  return { leader, top, second, closed, sold: closed }
}

/** Private feedback for each trailing seat: share of the leader's bid, 1 bucket (>=75%) or 3 thresholds for the Informant. */
export function bidFeedback(bids: number[], leader: number, roles: Role[], round: number, intels: Intel[]) {
  const top = bids[leader]
  bids.forEach((b, i) => {
    if (i === leader || top === 0) return
    if (roles[i] === 'informant') {
      const bucket = [50, 75, 90].filter((p) => b * 100 >= top * p).length
      intels[i].feedback.push({ round, bucket, buckets: 4 })
    } else {
      intels[i].feedback.push({ round, bucket: b * 100 >= top * 75 ? 1 : 0, buckets: 2 })
    }
  })
}

/** House settlement in chips: winner pays P plus fee and receives V; everyone pays the ticket. */
export function settle(value: number, price: number, winner: number, sold: boolean) {
  const net = Array.from({ length: SEATS }, () => -TICKET)
  if (sold) net[winner] += value - bidCost(price)
  return { net, house: -net.reduce((s, x) => s + x, 0) }
}

// ---------------------------------------------------------------------------
// Bots
// ---------------------------------------------------------------------------

export type Persona = { shade: number; jump: number; scouts: boolean; roleAware: boolean }

export const PERSONAS = {
  nit: { shade: 0.25, jump: 0, scouts: true, roleAware: true },
  balanced: { shade: 0.12, jump: 0.05, scouts: true, roleAware: true },
  maniac: { shade: 0, jump: 0.3, scouts: true, roleAware: true },
  sharp: { shade: 0.35, jump: 0, scouts: true, roleAware: true }, // shades hard for the fee and fakes
  formula: { shade: 0.12, jump: 0, scouts: false, roleAware: false }, // ignores all private intel
  passive: { shade: 1, jump: 0, scouts: false, roleAware: false }, // never bids
} satisfies Record<string, Persona>

const ROUND_FRACTION = [0.55, 0.8, 1]

/** Bid a growing share of the shaded, fee-adjusted estimate; never chase below the reserve on purpose. */
export function botBid(round: number, mean: number, p: Persona, rng: Rng): number {
  const target = (mean * (1 - p.shade) * 100) / (100 + FEE_PCT)
  const frac = round === 1 && rng() < p.jump ? 1 : ROUND_FRACTION[round - 1]
  return target * frac * (0.95 + rng() * 0.1)
}

// Order follows DarkLot.sol's Scout enum, after None.
export const SCOUT_KINDS = ['appraise', 'sample', 'glimpse'] as const
export type ScoutKind = (typeof SCOUT_KINDS)[number]
export const scoutId = (kind?: ScoutKind) => kind ? SCOUT_KINDS.indexOf(kind) + 1 : 0

export function decodeScout(code: number) {
  const kind = SCOUT_KINDS[(code >> 6) - 1]
  if (!kind) return
  const slots = kind === 'sample' ? [code & 7] : kind === 'glimpse' ? [code & 7, (code >> 3) & 7] : []
  return { kind, slots }
}

export function applyScout(intel: Intel, kind: ScoutKind, lot: Item[], rng: Rng): number[] {
  if (kind === 'appraise') {
    intel.rareValue = rareValue(lot)
    return []
  }
  const first = int(rng, 0, SLOTS)
  if (kind === 'sample') {
    intel.known[first] = lot[first]
    return [first]
  }
  const second = (first + int(rng, 1, SLOTS)) % SLOTS
  for (const s of [first, second]) intel.tiers[s] = lot[s].tier
  return [first, second]
}

export function botScout(round: number, role: Role): ScoutKind {
  const tools: ScoutKind[] = role === 'owl' ? ['glimpse', 'appraise', 'sample'] : ['sample', 'appraise', 'glimpse']
  return tools[round - 1]
}

// ---------------------------------------------------------------------------
// Public clues (DESIGN §3.6)
// ---------------------------------------------------------------------------

/** round 0: Scrap count. After round 1: one slot's visible tier. After round 2: another slot in full. Returns the slot, if any. */
export function publicClue(round: number, intels: Intel[], lot: Item[], rng: Rng): number | undefined {
  if (round === 0) {
    for (const it of intels) it.scrap = countScrap(lot)
    return undefined
  }
  if (round === 1) {
    const slot = int(rng, 0, SLOTS)
    for (const it of intels) if (!(slot in it.known)) it.tiers[slot] = lot[slot].tier
    return slot
  }
  if (round === 2) {
    const slot = int(rng, 0, SLOTS)
    for (const it of intels) it.known[slot] = lot[slot]
    return slot
  }
  return undefined
}
