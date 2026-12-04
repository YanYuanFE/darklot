// Offline balance check: node src/game/sim.ts [games]
import assert from 'node:assert'
import {
  BID_CAP, PERSONAS, ROLES, ROUNDS, SEATS, applyRole, applyScout, bidFeedback, botBid, botScout, clampBid,
  emptyIntel, estimate, genLot, lotValue, makeItem, mulberry32, publicClue, reserveOf, resolveRound, setOwlSlots,
  settle, type Role,
} from './engine.ts'

type Kind = keyof typeof PERSONAS
const GAMES = Number(process.argv[2] ?? 4000)

function play(kinds: Kind[], roles: Role[], rng: () => number) {
  const lot = genLot(rng)
  const value = lotValue(lot)
  const reserve = reserveOf(lot)
  const intels = kinds.map(emptyIntel)
  const bids = kinds.map(() => 0)
  publicClue(0, intels, lot, rng)
  for (let round = 1; round <= ROUNDS; round++) {
    kinds.forEach((k, i) => {
      const p = PERSONAS[k]
      if (p.roleAware) applyRole(intels[i], roles[i], round, lot, rng)
      if (p.scouts) applyScout(intels[i], botScout(round, roles[i]), lot, rng)
      bids[i] = clampBid(botBid(round, estimate(intels[i], rng).mean, p, rng), bids[i])
    })
    const r = resolveRound(bids, round, reserve)
    if (r.closed) return { value, price: r.top, round, sold: r.sold, ...settle(value, r.top, r.leader, r.sold) }
    bidFeedback(bids, r.leader, roles, round, intels)
    publicClue(round, intels, lot, rng)
  }
  throw new Error('unreachable')
}

type Agg = { net: Record<string, number>; seats: Record<string, number>; house: number; unsold: number; closedAt: number[]; games: number }
const newAgg = (): Agg => ({ net: {}, seats: {}, house: 0, unsold: 0, closedAt: [0, 0, 0], games: 0 })

function record(a: Agg, keys: string[], r: ReturnType<typeof play>) {
  assert(Math.abs(r.net.reduce((s, x) => s + x, 0) + r.house) < 1e-9, 'players + house must net to zero')
  a.games++
  a.house += r.house
  if (!r.sold) a.unsold++
  a.closedAt[r.round - 1]++
  keys.forEach((k, i) => {
    a.net[k] = (a.net[k] ?? 0) + r.net[i]
    a.seats[k] = (a.seats[k] ?? 0) + 1
  })
}

function report(label: string, a: Agg) {
  const pct = (n: number) => ((100 * n) / a.games).toFixed(0) + '%'
  console.log(`\n${label}`)
  console.log(`  closed r1/r2/r3: ${a.closedAt.map(pct).join(' / ')}   unsold: ${pct(a.unsold)}   house/game: ${(a.house / a.games).toFixed(1)}`)
  const rows = Object.keys(a.net).map((k) => [k, a.net[k] / a.seats[k]] as const).sort((x, y) => y[1] - x[1])
  for (const [k, v] of rows) console.log(`  ${k.padEnd(10)} avg net per game: ${v.toFixed(1)}`)
}

/** Personas with no roles, seats shuffled. */
function runPersonas(label: string, table: Kind[]) {
  const rng = mulberry32(7)
  const a = newAgg()
  for (let g = 0; g < GAMES; g++) {
    const kinds = [...table].sort(() => rng() - 0.5)
    record(a, kinds, play(kinds, kinds.map(() => 'none' as Role), rng))
  }
  report(`${label}  [${table.join(', ')}]`, a)
}

/** Four balanced bots with random roles; net is aggregated per role. */
function runRoles(label: string) {
  const rng = mulberry32(13)
  const a = newAgg()
  const roles: Role[] = [...ROLES, 'none']
  for (let g = 0; g < GAMES * 3; g++) {
    const rs = Array.from({ length: SEATS }, () => roles[Math.floor(rng() * roles.length)])
    record(a, rs, play(['balanced', 'balanced', 'balanced', 'balanced'], rs, rng))
  }
  report(label, a)
}

/** Worst-case sybil: one person fills all 4 seats, knows V exactly, bids reserve + 1 from one seat in round 1. */
function sybilEV(games = 20000) {
  const rng = mulberry32(5)
  let pnl = 0
  for (let g = 0; g < games; g++) {
    const lot = genLot(rng)
    const bid = Math.min(BID_CAP, reserveOf(lot) + 1)
    pnl += settle(lotValue(lot), bid, 0, true).net.reduce((s, x) => s + x, 0)
  }
  return pnl / games
}

// --- invariants ---
for (let t = 0; t < 16; t++) for (let n = 0; n < 16; n++) for (let f = 0; f < 4; f++) {
  const it = makeItem(t, n, f)
  const [lo, hi] = it.fake ? [[0, 0], [0, 0], [6, 13], [20, 35]][it.tier] : [[1, 8], [10, 25], [30, 60], [100, 160]][it.tier]
  assert(it.value >= lo && it.value <= hi, `tier ${it.tier} fake ${it.fake} value ${it.value}`)
  assert.strictEqual(it.fake, t >= 12 && f === 0)
}
assert.deepStrictEqual(resolveRound([10, 21, 5, 0], 1, 20), { leader: 1, top: 21, second: 10, closed: true, sold: true })
assert.deepStrictEqual(resolveRound([10, 21, 5, 0], 1, 30), { leader: 1, top: 21, second: 10, closed: false, sold: false })
assert.strictEqual(resolveRound([10, 16, 5, 0], 2, 0).closed, true) // 1.6x exactly
assert.strictEqual(resolveRound([10, 15, 5, 0], 2, 0).closed, false)
assert.deepStrictEqual(resolveRound([10, 15, 5, 0], 3, 20), { leader: 1, top: 15, second: 10, closed: true, sold: false })
assert.deepStrictEqual(settle(190, 100, 2, true).net, [-10, -10, 75, -10])
assert.deepStrictEqual(settle(190, 100, 2, false), { net: [-10, -10, -10, -10], house: 40 })
assert.strictEqual(BID_CAP, 380)
{
  // Owl sees every visible tier before round 3; nothing before.
  const lot = genLot(mulberry32(3))
  const intel = emptyIntel()
  applyRole(intel, 'owl', 2, lot, mulberry32(4))
  assert.strictEqual(Object.keys(intel.tiers).length, 0)
  applyRole(intel, 'owl', 3, lot, mulberry32(4))
  assert.strictEqual(Object.keys(intel.tiers).length, 8)
  for (const [s, t] of Object.entries(intel.tiers)) assert.strictEqual(t, lot[Number(s)].tier)
}
assert.strictEqual(SEATS, 4)

// --- lot distribution ---
const rng = mulberry32(1)
const lots = Array.from({ length: 50000 }, () => genLot(rng))
const values = lots.map(lotValue).sort((a, b) => a - b)
const q = (p: number) => values[Math.floor(p * values.length)]
const capped = lots.filter((l) => reserveOf(l) === BID_CAP).length / lots.length
console.log(`lot value: mean ${(values.reduce((s, v) => s + v, 0) / values.length).toFixed(0)}  p5 ${q(0.05)}  p25 ${q(0.25)}  median ${q(0.5)}  p75 ${q(0.75)}  p95 ${q(0.95)}  max ${values.at(-1)}`)
console.log(`lots whose reserve hits the bid cap: ${(100 * capped).toFixed(1)}%   sybil EV/game: ${sybilEV().toFixed(1)}   games/table: ${GAMES}`)

runPersonas('A baseline', ['balanced', 'balanced', 'balanced', 'balanced'])
runPersonas('B formula player among scouts', ['formula', 'balanced', 'balanced', 'balanced'])
runPersonas('C passive player', ['passive', 'balanced', 'balanced', 'balanced'])
runPersonas('D maniac among balanced', ['maniac', 'balanced', 'balanced', 'balanced'])
runPersonas('E nit among balanced', ['nit', 'balanced', 'balanced', 'balanced'])
runPersonas('E2 sharp among balanced', ['sharp', 'balanced', 'balanced', 'balanced'])
runPersonas('E3 passive among sharp', ['passive', 'sharp', 'sharp', 'sharp'])
runRoles('F role balance, Owl sees 8 (4 balanced bots, random roles incl. none)')
setOwlSlots(5)
runRoles('G role balance, Owl sees 5')
