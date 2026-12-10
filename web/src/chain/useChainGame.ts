// On-chain game loop: polls the DarkLot table the connected wallet sits at, decrypts what it may know, and maps it to
// the same Game shape the prototype UI renders. Scouts are queued with join / bid and answered before the next round.
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { encodeAbiParameters, parseAbi, parseEventLogs, zeroHash, type Address, type Hex, type PublicClient, type WalletClient } from 'viem'
import { useAccount, usePublicClient, useWalletClient } from 'wagmi'
import { sepolia } from 'wagmi/chains'
import { ROLES, ROUNDS, SLOTS, bidCost, decodeScout, emptyIntel, itemFromReveal, scoutId, type AuctionRules, type Item, type Role, type ScoutKind, type Tier } from '@/game/engine.ts'
import { NOTE, crateNote, feedbackText, type Game, type Note } from '@/game/table.ts'
import { auctionRuleCalls } from './auctionRules.ts'
import { abi, CUSDT, DARKLOT, DEPLOY_BLOCK, FAUCET } from './darklot.ts'
import { ensureAuth, encrypt16, encrypt64, fhe, hasAuth, publicDecrypt, userDecrypt } from './fhe.ts'
import { inventoryContract } from './inventory.ts'
import { t } from '../i18n.ts'

// EIP-7825 caps per-transaction gas at 2^24 (16,777,216). The 4th join seals the lot (~6M gas), and any join
// can become the 4th if another player lands first, so we cap at 2^24 instead of relying on estimateGas.
const JOIN_GAS = 16_777_216n
const RECENT = 10n // recent tables back from tableCount (in addition to player's Joined history)
const LOG_SPAN = 40_000n
const POLL_MS = 4000
const REVEAL_MS = 450
const [SEATING, BIDDING, RESOLVING, DONE] = [0, 1, 2, 3]
const [EYE, COUNTER, SCAVENGER, RUNNER, OWL, APPRAISER, INFORMANT] = [0, 1, 2, 3, 4, 5, 6]
export const MODES = { bots: 0, pvp: 1 } as const
export type ChainMode = keyof typeof MODES
const short = (a: Address) => `${a.slice(0, 6)}…${a.slice(-4)}`
export const RELIEF_BELOW = 400 // DESIGN §6.1: one stake
export const TICKET_PRICE = 1_000_000n // 1 cUSDT (6 decimals)
const tokenAbi = parseAbi(['function confidentialTransferAndCall(address to, bytes32 amount, bytes proof, bytes data) returns (bytes32)'])
const faucetAbi = parseAbi(['function drip()'])
const balanceAbi = parseAbi(['function confidentialBalanceOf(address) view returns (bytes32)'])
const scoutAbi = parseAbi(['function seatScouts(uint256 id, uint8 seat) view returns (uint8[3])'])

const COVERED: Item = { tier: 0, value: 0, fake: false, kind: 0 }
type ScoutChoice = ScoutKind | 'sampleVoucher'
type BidSendStage = 'wallet' | 'broadcast'
export type BidStage = BidSendStage | 'encrypting' | 'sealed' | 'failed'
type BidProgress = { user: Address; tableId: bigint; round: number; stage: BidStage }
type TableAction =
  | 'join'
  | 'bid'
  | 'buyTickets'
  | 'confirmTickets'
  | 'revealCusdt'
  | 'dripCusdt'
  | 'claimRelief'
  | 'leaveSeat'
  | 'advanceRound'

export type PendingPurchase = { id: bigint; count: number; paidH: Hex }
export type ActiveTableSummary = { id: bigint; mode: ChainMode; phase: number; round: number }

const joinedScanCache = new Map<string, { lastBlock: bigint; ids: Set<bigint> }>()
const orderScanCache = new Map<string, { lastBlock: bigint; ids: Set<bigint> }>()
const roundLeaderCache = new Map<string, Map<number, number>>()

async function scanPlayerEvents(
  client: PublicClient,
  user: Address,
  blockNumber: bigint,
): Promise<{ joinedIds: bigint[]; orderIds: bigint[] }> {
  const key = `${DARKLOT.toLowerCase()}:${user.toLowerCase()}`
  const joinedEntry = joinedScanCache.get(key) ?? { lastBlock: DEPLOY_BLOCK - 1n, ids: new Set<bigint>() }
  const orderEntry = orderScanCache.get(key) ?? { lastBlock: DEPLOY_BLOCK - 1n, ids: new Set<bigint>() }
  joinedScanCache.set(key, joinedEntry)
  orderScanCache.set(key, orderEntry)

  if (blockNumber > joinedEntry.lastBlock) {
    for (let fromBlock = joinedEntry.lastBlock + 1n; fromBlock <= blockNumber; fromBlock += LOG_SPAN) {
      const end = fromBlock + LOG_SPAN - 1n
      const toBlock = end < blockNumber ? end : blockNumber
      const [joinedLogs, orderLogs] = await Promise.all([
        client.getContractEvents({
          address: DARKLOT, abi, eventName: 'Joined', args: { player: user }, strict: true, fromBlock, toBlock,
        }),
        client.getContractEvents({
          address: DARKLOT, abi, eventName: 'TicketsOrdered', args: { buyer: user }, strict: true, fromBlock, toBlock,
        }),
      ])
      for (const e of joinedLogs) joinedEntry.ids.add(e.args.tableId)
      for (const e of orderLogs) orderEntry.ids.add(e.args.purchaseId)
    }
    joinedEntry.lastBlock = blockNumber
    orderEntry.lastBlock = blockNumber
  }

  return { joinedIds: [...joinedEntry.ids].reverse(), orderIds: [...orderEntry.ids].reverse() }
}

async function fetchRoundLeaders(client: PublicClient, tableId: bigint, blockNumber: bigint, upToRound: number) {
  const key = `${DARKLOT.toLowerCase()}:${tableId}`
  let leaders = roundLeaderCache.get(key)
  if (!leaders) {
    leaders = new Map<number, number>()
    roundLeaderCache.set(key, leaders)
  }
  if (upToRound <= 1 || leaders.size >= upToRound - 1) return leaders
  const fromBlock = blockNumber > LOG_SPAN ? (blockNumber - LOG_SPAN > DEPLOY_BLOCK ? blockNumber - LOG_SPAN : DEPLOY_BLOCK) : DEPLOY_BLOCK
  const events = await client.getContractEvents({
    address: DARKLOT, abi, eventName: 'RoundResult', args: { tableId }, strict: true, fromBlock, toBlock: blockNumber,
  })
  for (const e of events) leaders.set(e.args.round, e.args.leader)
  return leaders
}

function chainErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  const summary = (error as { shortMessage?: string } | null)?.shortMessage ?? message
  if (/Relayer API error|Transaction failed: server returned an error response/i.test(message)) {
    return t('The Zama testnet relayer is temporarily unavailable. Try again later.', 'Zama 测试网中继暂时不可用，请稍后重试。')
  }
  if (/user (rejected|denied)/i.test(summary)) return t('You cancelled the wallet request.', '你已取消钱包请求。')
  if (/insufficient funds/i.test(summary)) return t('Your wallet needs more Sepolia ETH for gas.', '钱包的 Sepolia ETH 不足以支付 Gas。')
  if (/\bNoTicket\b/.test(message)) return t('Buy a ticket before taking a seat.', '请先购买门票再入座。')

  const firstLine = summary.split('\n')[0].trim()
  return firstLine && firstLine.length <= 140 && !/https?:\/\/|0x[0-9a-f]{16,}/i.test(firstLine)
    ? firstLine
    : t('Please try again in a moment.', '请稍后重试。')
}

type Snapshot = {
  user: Address
  balance: number
  grant: bigint
  rules: AuctionRules
  registered: boolean
  tickets: number
  cusdt?: bigint // micro-cUSDT; undefined until the user has a decryption permit
  pendingPurchases: PendingPurchase[]
  waiting: Record<ChainMode, number> // seats taken at each mode's open table
  activeTables: ActiveTableSummary[]
  game: Game | null
  tableId?: bigint
  mode?: ChainMode
  scoutTools: boolean
  sampleVouchers?: bigint
  needsAuth: boolean
}

async function loadSnapshot({
  client,
  wallet,
  user,
  lastBlockRef,
  watchedId,
  preferredTableId,
  early,
}: {
  client: PublicClient
  wallet?: WalletClient
  user: Address
  lastBlockRef: { current: bigint }
  watchedId?: bigint
  preferredTableId?: bigint
  early: (s: Snapshot) => void
}): Promise<Snapshot> {
  // Every read in one poll is pinned to one block: the public RPC load-balances across nodes that can lag each other,
  // by minutes at times. The block never goes backwards; a node that lacks it fails this poll and the next one retries.
  const latest = await client.getBlockNumber({ cacheTime: 0 })
  const blockNumber = latest > lastBlockRef.current ? latest : lastBlockRef.current
  lastBlockRef.current = blockNumber
  const c = { address: DARKLOT, abi } as const
  const [[openBots, openPvp, count, balance, registered, tickets, bidCap, feePct, grant], { joinedIds, orderIds }] = await Promise.all([
    client.multicall({
      allowFailure: false,
      blockNumber,
      contracts: [
        { ...c, functionName: 'openTable', args: [0n] },
        { ...c, functionName: 'openTable', args: [1n] },
        { ...c, functionName: 'tableCount' },
        { ...c, functionName: 'balanceOf', args: [user] },
        { ...c, functionName: 'registered', args: [user] },
        { ...c, functionName: 'tickets', args: [user] },
        ...auctionRuleCalls,
      ],
    }),
    scanPlayerEvents(client, user, blockNumber),
  ])

  const recentOrders = orderIds.slice(0, 10)
  const [balanceH, [scoutSupport, vouchers], purchaseRows] = await Promise.all([
    client.readContract({ address: CUSDT, abi: balanceAbi, functionName: 'confidentialBalanceOf', args: [user], blockNumber }),
    client.multicall({
      blockNumber,
      contracts: [
        { address: DARKLOT, abi: scoutAbi, functionName: 'seatScouts', args: [0n, 0] },
        { ...inventoryContract, functionName: 'sampleVouchers', args: [user] },
      ],
    }),
    recentOrders.length
      ? client.multicall({
          allowFailure: false,
          blockNumber,
          contracts: recentOrders.map((id) => ({ ...c, functionName: 'purchases' as const, args: [id] as const })),
        })
      : Promise.resolve([]),
  ])

  const pendingPurchases: PendingPurchase[] = []
  for (let i = 0; i < recentOrders.length; i++) {
    const [, orderCount, paidH, confirmed] = purchaseRows[i]
    if (!confirmed) pendingPurchases.push({ id: recentOrders[i], count: Number(orderCount), paidH })
  }

  const permitReady = Boolean(wallet) && hasAuth(user)
  const cusdt = balanceH === zeroHash ? 0n : permitReady ? ((await userDecrypt(wallet!, user, [balanceH], CUSDT))(balanceH) as bigint) : undefined

  const ids: bigint[] = []
  const addId = (id?: bigint) => {
    if (id !== undefined && id < count && !ids.includes(id)) ids.push(id)
  }
  for (let id = count - 1n; id >= 0n && id + RECENT >= count; id--) addId(id)
  for (const id of [openBots, openPvp, watchedId, preferredTableId, ...joinedIds]) addId(id)

  const infos = ids.length
    ? await client.multicall({
        allowFailure: false,
        blockNumber,
        contracts: ids.map((id) => ({ ...c, functionName: 'tableInfo' as const, args: [id] as const })),
      })
    : []
  const seatCalls = ids.flatMap((id, k) =>
    Array.from({ length: infos[k][3] }, (_, s) => ({ ...c, functionName: 'seatInfo' as const, args: [id, s] as const })),
  )
  const seatRows = seatCalls.length
    ? await client.multicall({ allowFailure: false, blockNumber, contracts: seatCalls })
    : []
  let at = 0
  const tables = ids.map((id, k) => ({ id, info: infos[k], seats: seatRows.slice(at, (at += infos[k][3])) }))
  const seatedAt = (id: bigint) => {
    const idx = ids.indexOf(id)
    return idx >= 0 ? infos[idx][3] : 0
  }

  const player = user.toLowerCase()
  const myTables = tables.filter(({ seats }) => seats.some(([address]) => address.toLowerCase() === player))
  const myActive = myTables.filter(({ info }) => info[1] !== DONE)
  const activeTables: ActiveTableSummary[] = myActive.map(({ id, info }) => ({
    id,
    mode: info[0] === MODES.pvp ? 'pvp' : 'bots',
    phase: info[1],
    round: Math.max(1, info[2]),
  }))

  const base = {
    user, balance: Number(balance), grant, registered, tickets, cusdt, pendingPurchases,
    scoutTools: scoutSupport.status === 'success',
    rules: { bidCap: Number(bidCap), feePct: Number(feePct) },
    sampleVouchers: vouchers.status === 'success' ? vouchers.result : undefined,
    waiting: { bots: seatedAt(openBots), pvp: seatedAt(openPvp) },
    activeTables,
    needsAuth: false,
  }

  // Old finished seats stay on chain. Only replay the result of a table observed live on this visit.
  const mine =
    (preferredTableId !== undefined ? myActive.find(({ id }) => id === preferredTableId) : undefined) ??
    myActive[0] ??
    myTables.find(({ id }) => id === watchedId)
  if (!mine) return { ...base, game: null }

  const { id, info, seats } = mine
  const [mode, phase, infoRound, seated, deadline, winner, sold, price, value] = info
  const tableMode: ChainMode = mode === MODES.pvp ? 'pvp' : 'bots'
  const me = seats.findIndex(([address]) => address.toLowerCase() === player)
  const myRole = seats[me][1]
  const round = Math.max(1, infoRound)
  const reveals = base.scoutTools && phase !== SEATING
    ? await client.readContract({ address: DARKLOT, abi: scoutAbi, functionName: 'seatScouts', args: [id, me], blockNumber })
    : []
  const answered = reveals.slice(0, round).flatMap((code, index) => {
    const detail = decodeScout(code)
    return detail ? [{ ...detail, round: index + 1 }] : []
  })
  const game: Game = {
    lot: Array.from({ length: SLOTS }, () => COVERED),
    reserve: 0,
    seats: seats.map(([seatAddr, role], s) => ({
      name: s === me ? NOTE.you : short(seatAddr),
      role: ROLES[role] as Role,
    })),
    me,
    intels: seats.map(emptyIntel),
    bids: seats.map(() => 0),
    round,
    phase: phase === SEATING ? 'seating' : phase === BIDDING ? (seats[me][2] ? 'waiting' : 'bidding') : phase === RESOLVING ? 'resolving' : 'opening',
    used: answered.map((r) => r.kind),
    scouted: round === ROUNDS,
    notes: [],
    opened: 0,
    sealed: seats.map(([, , b]) => b),
    deadline: Number(deadline),
    seated,
  }
  if (phase === SEATING) return { ...base, game, tableId: id, mode: tableMode }
  if (phase !== DONE) early({ ...base, game, tableId: id, mode: tableMode }) // an opened lot waits for its public values

  // Sealed: read every handle this seat may care about in one go.
  const [[lotH, slots, seatH], items, roundLeaders] = await Promise.all([
    client.multicall({
      allowFailure: false,
      blockNumber,
      contracts: [
        { ...c, functionName: 'lotHandles', args: [id] },
        { ...c, functionName: 'lotSlots', args: [id] },
        { ...c, functionName: 'seatHandles', args: [id, me] },
      ],
    }),
    client.multicall({
      allowFailure: false,
      blockNumber,
      contracts: Array.from({ length: SLOTS }, (_, s) => ({ ...c, functionName: 'itemHandles' as const, args: [id, s] as const })),
    }),
    fetchRoundLeaders(client, id, blockNumber, round),
  ])
  const [scrapH, rarePlusH, maxTierH, lowH, fakeCountH, totalH, reserveH] = lotH
  const [runnerStart, clue1, clue2] = slots
  const [bidH, scoutH, feedbackH] = seatH
  const done = phase === DONE
  const tierH = (s: number) => items[s][0]

  // Public handles
  const pub: Hex[] = [scrapH]
  if (round >= 2) pub.push(tierH(clue1))
  if (round >= 3) pub.push(...items[clue2])
  if (done) pub.push(...items.flat(), totalH, reserveH)
  const pv = await publicDecrypt(pub)

  // Private handles — only decrypt when a permit is already cached so polling never spams wallet signature popups.
  const roleH = ({ [EYE]: maxTierH, [COUNTER]: rarePlusH, [SCAVENGER]: lowH, [APPRAISER]: fakeCountH } as Record<number, Hex>)[myRole]
  const runnerSlots = myRole === RUNNER ? Array.from({ length: round + 1 }, (_, k) => (runnerStart + k) % SLOTS) : []
  const owlSlots = myRole === OWL && round === ROUNDS ? Array.from({ length: SLOTS }, (_, s) => s) : []
  const priv: Hex[] = [bidH, ...[...runnerSlots, ...owlSlots].map(tierH)]
  if (roleH) priv.push(roleH)
  for (const r of answered) {
    if (r.kind === 'appraise') priv.push(scoutH[r.round - 1])
    else if (r.kind === 'sample') priv.push(...items[r.slots[0]])
    else priv.push(...r.slots.map(tierH))
  }
  for (let k = 1; k < round; k++) priv.push(feedbackH[k - 1])
  const hasLivePriv = priv.some((h) => h !== zeroHash)
  const needsAuth = !done && hasLivePriv && !permitReady
  const uv = permitReady ? await userDecrypt(wallet!, user, priv) : undefined

  // Intel and notes, rebuilt from scratch every poll.
  const intel = game.intels[me]
  const notes: Note[] = []
  const note = (r: number, text: string, source: Note['source'] = 'you') => notes.push({ round: r, text, source })
  intel.scrap = Number(pv(scrapH))
  note(1, NOTE.scrap(intel.scrap), 'public')
  if (uv) {
    if (roleH) {
      const v = Number(uv(roleH))
      if (myRole === EYE) note(1, NOTE.maxTier((intel.maxTier = v as Tier)))
      if (myRole === COUNTER) note(1, NOTE.rarePlus((intel.rarePlus = v)))
      if (myRole === SCAVENGER) note(1, NOTE.low((intel.low = v)))
      if (myRole === APPRAISER) note(1, NOTE.fakes((intel.fakes = v)))
    }
    const lookTier = (s: number, r: number, scout?: ScoutKind) => {
      intel.tiers[s] = Number(uv(tierH(s))) as Tier
      notes.push({ ...crateNote(r, 'you', s, intel.tiers[s]), scout })
    }
    runnerSlots.forEach((s, k) => lookTier(s, Math.max(1, k)))
    owlSlots.filter((s) => !runnerSlots.includes(s)).forEach((s) => lookTier(s, ROUNDS))
    for (const r of answered) {
      if (r.kind === 'appraise') {
        intel.rareValue = Number(uv(scoutH[r.round - 1]))
        notes.push({ round: r.round, source: 'you', text: NOTE.rareValue(intel.rareValue), scout: r.kind })
      } else if (r.kind === 'sample') {
        const s = r.slots[0]
        const it = itemFromReveal(...(items[s].map(uv) as [unknown, unknown, unknown]))
        intel.known[s] = it
        notes.push({ ...crateNote(r.round, 'you', s, it), scout: r.kind })
      } else r.slots.forEach((s) => lookTier(s, r.round, r.kind))
    }
    for (let k = 1; k < round; k++) {
      const roundLeader = roundLeaders.get(k)
      const fb = { round: k, bucket: Number(uv(feedbackH[k - 1])), buckets: myRole === INFORMANT ? 4 : 2 }
      intel.feedback.push(fb)
      const text = roundLeader === me && fb.bucket === fb.buckets - 1 ? NOTE.youLed(k) : feedbackText(fb)
      notes.push({ round: k, availableRound: k + 1, source: 'you', text })
    }
    game.bids[me] = bidH === zeroHash ? 0 : Number(uv(bidH))
  }
  if (round > 1) game.leader = roundLeaders.get(round - 1)
  for (let k = 1; k < round; k++) {
    const roundLeader = roundLeaders.get(k)
    if (roundLeader !== undefined && game.seats[roundLeader]) {
      notes.push({
        round: k,
        availableRound: k + 1,
        source: 'public',
        text: NOTE.roundLeader(k, game.seats[roundLeader].name),
      })
    }
  }
  if (round >= 2) {
    intel.tiers[clue1] = Number(pv(tierH(clue1))) as Tier
    notes.push({ ...crateNote(1, 'public', clue1, intel.tiers[clue1]), availableRound: 2 })
    game.publicTierSlot = clue1
  }
  if (round >= 3) {
    intel.known[clue2] = itemFromReveal(...(items[clue2].map(pv) as [unknown, unknown, unknown]))
    notes.push({ ...crateNote(2, 'public', clue2, intel.known[clue2]), availableRound: 3 })
    game.publicSlot = clue2
  }
  game.notes = notes.sort((a, b) => a.round - b.round)
  if (needsAuth) game.intelPending = true
  for (const s of Object.keys(intel.known).map(Number)) game.lot[s] = intel.known[s]

  if (done) {
    game.lot = items.map((h) => itemFromReveal(...(h.map(pv) as [unknown, unknown, unknown])))
    game.reserve = Number(pv(reserveH))
    const lotTotal = Number(pv(totalH))
    const net = seats.map(() => 0)
    if (sold) net[winner] = value - bidCost(price, base.rules.feePct)
    game.result = { winner, price, value: sold ? value : lotTotal, sold, net, round }
  }
  return { ...base, game, tableId: id, mode: tableMode, needsAuth }
}

export function useChainGame() {
  const { address: user, chainId } = useAccount()
  const wrongNetwork = Boolean(user) && chainId !== sepolia.id
  const client = usePublicClient({ chainId: sepolia.id })
  const { data: wallet } = useWalletClient({ chainId: sepolia.id })
  const [snapshot, setSnap] = useState<Snapshot | null>(null)
  const snap = snapshot?.user === user ? snapshot : null
  const watchedTable = useRef<{ user: Address; id: bigint } | undefined>(undefined)
  const [selectedTable, setSelectedTable] = useState<{ user: Address; id: bigint }>()
  const [choice, setChoice] = useState<{ kind: ScoutChoice; user: Address; tableId: bigint; round: number }>()
  const [opened, setOpened] = useState({ id: -1n, n: 0 })
  const [pendingAction, setPendingAction] = useState<TableAction>()
  const actionInFlight = useRef(false)
  const [bidProgress, setBidProgress] = useState<BidProgress>()
  const [bidError, setBidError] = useState<string | null>(null)
  const [syncError, setSyncError] = useState<{ user: Address; message: string }>()
  const [tick, setTick] = useState(0)
  const inFlight = useRef(false)
  const lastBlock = useRef(0n)

  const preferredTableId = selectedTable && selectedTable.user === user ? selectedTable.id : undefined

  useEffect(() => {
    if (!user || !client) return
    let live = true
    const run = async () => {
      if (inFlight.current) return
      inFlight.current = true
      try {
        const watchedId = watchedTable.current?.user === user ? watchedTable.current.id : undefined
        const s = await loadSnapshot({
          client,
          wallet,
          user,
          lastBlockRef: lastBlock,
          watchedId,
          preferredTableId,
          early: (e) => {
            if (!live || e.tableId === undefined) return
            watchedTable.current = { user: e.user, id: e.tableId }
            setSnap((prev) => {
              const g = prev?.user === e.user && prev.tableId === e.tableId ? prev.game : null
              const next = e.game!
              if (g?.phase === next.phase && g.round === next.round) return prev
              // Keep already authorized clues visible while the relayer decrypts the new round.
              const game = g ? {
                ...next, intels: g.intels, lot: g.lot, notes: g.notes, bids: g.bids,
                publicTierSlot: g.publicTierSlot, publicSlot: g.publicSlot,
              } : next
              return { ...e, game: { ...game, intelPending: true } }
            })
          },
        })
        if (live) {
          const watched = watchedTable.current
          // A public decryption can finish after the player has already closed the result.
          if (s.game?.result && (watched?.user !== s.user || watched.id !== s.tableId)) return
          watchedTable.current = s.tableId === undefined ? undefined : { user: s.user, id: s.tableId }
          setSnap(s)
          setSyncError(undefined)
        }
      } catch (e) {
        if (live) setSyncError({ user, message: chainErrorMessage(e) })
      } finally {
        inFlight.current = false
      }
    }
    run()
    const timer = setInterval(run, POLL_MS)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [user, client, wallet, preferredTableId, tick])

  // Opening: lift one tarp at a time once the lot is public.
  const done = snap?.game?.result ? snap.tableId! : undefined
  const openedCount = done !== undefined && opened.id === done ? opened.n : 0
  useEffect(() => {
    if (done === undefined || openedCount > SLOTS) return
    const timer = setTimeout(() => setOpened({ id: done, n: openedCount + 1 }), REVEAL_MS)
    return () => clearTimeout(timer)
  }, [done, openedCount])

  const game = useMemo(() => {
    const g = snap?.game
    if (!g) return null
    if (g.result) return { ...g, opened: openedCount, phase: openedCount > SLOTS ? 'settled' : 'opening' } as Game
    return g
  }, [snap, openedCount])
  const queued = choice && choice.user === user && choice.tableId === snap?.tableId && choice.round === game?.round
    ? choice.kind
    : undefined
  const bidStage = bidProgress && bidProgress.user === user && bidProgress.tableId === snap?.tableId && bidProgress.round === game?.round
    ? bidProgress.stage
    : undefined

  async function send(
    functionName: 'join' | 'bid' | 'bidWithSampleVoucher' | 'claimRelief' | 'leave' | 'confirmTickets' | 'closeRound' | 'finalizeRound',
    args: readonly unknown[],
    onStage?: (stage: BidSendStage) => void,
  ) {
    if (!user || !client || !wallet) throw new Error(t('Switch your wallet to Sepolia first.', '请先将钱包切换到 Sepolia。'))
    const req = { address: DARKLOT, abi, functionName, args, account: user } as never
    // 30% headroom: txs landing in the same block can use more gas than estimateGas saw.
    const gas = await client.estimateContractGas(req) // also surfaces a revert before the wallet opens
    const buffered = (gas * 13n) / 10n
    const limit = functionName === 'join' ? JOIN_GAS : buffered > JOIN_GAS ? JOIN_GAS : buffered
    onStage?.('wallet')
    const hash = await wallet.writeContract({ ...(req as object), gas: limit, chain: sepolia } as never)
    onStage?.('broadcast')
    const receipt = await client.waitForTransactionReceipt({ hash })
    if (receipt.status !== 'success') throw new Error(`${functionName} reverted: ${hash}`)
    return receipt
  }

  async function act(action: TableAction, notification: { loading: string; success: string } | null, fn: (user: Address) => Promise<void>) {
    if (actionInFlight.current) return
    if (!user || !client) {
      toast.error(t('Connect a wallet first.', '请先连接钱包。'))
      return
    }
    if (!wallet || wrongNetwork) {
      toast.error(t('Switch your wallet to Sepolia first.', '请先将钱包切换到 Sepolia。'))
      return
    }
    actionInFlight.current = true
    setPendingAction(action)
    setBidError(null)
    const toastId = notification ? toast.loading(notification.loading) : undefined
    try {
      await fn(user)
      setTick((v) => v + 1)
      if (notification) toast.success(notification.success, { id: toastId })
    } catch (e) {
      const description = chainErrorMessage(e)
      if (notification) toast.error(t('Action incomplete', '操作未完成'), { id: toastId, description, duration: 8000 })
      else setBidError(description)
    } finally {
      actionInFlight.current = false
      setPendingAction(undefined)
    }
  }

  return {
    game,
    wrongNetwork,
    rules: snap?.rules,
    balance: snap?.balance,
    grant: snap?.grant,
    registered: snap?.registered,
    tickets: snap?.tickets,
    cusdt: snap?.cusdt,
    pendingPurchases: snap?.pendingPurchases ?? [],
    activeTables: snap?.activeTables ?? [],
    waiting: snap?.waiting,
    tableMode: snap?.mode,
    tableId: snap?.tableId,
    scoutTools: snap?.scoutTools,
    sampleVouchers: snap?.sampleVouchers,
    needsAuth: snap?.needsAuth ?? false,
    queued,
    busy: pendingAction !== undefined,
    pendingAction,
    bidStage,
    bidError,
    syncError: syncError?.user === user ? syncError?.message : undefined,
    selectTable: (id: bigint) => {
      if (!user) return
      watchedTable.current = { user, id }
      setSelectedTable({ user, id })
      setTick((v) => v + 1)
    },
    join: (mode: ChainMode, role: Role, scout?: ScoutKind) =>
      act('join', { loading: t('Taking a seat…', '正在入座…'), success: t('Seat confirmed', '已成功入座') }, async (u) => {
        await ensureAuth(wallet!, u) // sign the decryption permit now, not mid-round
        await send('join', [
          MODES[mode], ROLES.indexOf(role as (typeof ROLES)[number]), scoutId(snap?.scoutTools ? scout : undefined), 0,
          zeroHash, '0x',
        ])
      }),
    scout: (kind: ScoutChoice) => {
      if (!user || snap?.tableId === undefined || game?.phase !== 'bidding' || !snap.scoutTools || game.scouted) return
      if (kind === 'sampleVoucher' ? !(snap.sampleVouchers && game.used.includes('sample')) : game.used.includes(kind)) return
      setChoice(queued === kind ? undefined : { kind, user, tableId: snap.tableId, round: game.round })
    },
    bid: (amount: number) =>
      act('bid', null, async (u) => {
        const id = snap?.tableId
        if (id === undefined || !game) throw new Error('not seated at a table')
        const q = snap?.scoutTools && game.round < ROUNDS ? queued : undefined
        const updateStage = (stage: BidStage) => setBidProgress({ user: u, tableId: id, round: game.round, stage })
        updateStage('encrypting')
        try {
          const enc = await encrypt16(u, [amount])
          if (q === 'sampleVoucher') await send('bidWithSampleVoucher', [id, enc.handles[0], enc.proof], updateStage)
          else await send('bid', [id, enc.handles[0], zeroHash, enc.proof, scoutId(q), 0], updateStage)
          setChoice(undefined)
          updateStage('sealed')
        } catch (error) {
          updateStage('failed')
          throw error
        }
      }),
    /** Pays n cUSDT through transferAndCall, then confirms the order with its publicly decrypted `paid` flag. */
    buyTickets: (n: number) =>
      act('buyTickets', { loading: t(`Buying ${n} tickets…`, `正在购买 ${n} 张门票…`), success: t(`${n} tickets purchased`, `已购买 ${n} 张门票`) }, async (u) => {
        const enc = await encrypt64(CUSDT, u, BigInt(n) * TICKET_PRICE)
        const data = encodeAbiParameters([{ type: 'uint32' }], [n])
        const hash = await wallet!.writeContract({
          address: CUSDT, abi: tokenAbi, functionName: 'confidentialTransferAndCall', args: [DARKLOT, enc.handle, enc.proof, data], account: u, chain: sepolia,
        })
        const receipt = await client!.waitForTransactionReceipt({ hash })
        if (receipt.status !== 'success') throw new Error(`ticket payment reverted: ${hash}`)
        const [ordered] = parseEventLogs({ abi, logs: receipt.logs, eventName: 'TicketsOrdered' })
        if (!ordered) throw new Error(t('Ticket order event missing from receipt.', '交易回执中未找到门票订单事件。'))
        const [, , paidH] = await client!.readContract({ address: DARKLOT, abi, functionName: 'purchases', args: [ordered.args.purchaseId] })
        const res = await (await fhe()).publicDecrypt([paidH])
        if (res.clearValues[paidH] !== true) {
          throw new Error(t(`Not enough cUSDT for ${n} tickets: nothing was taken. Get test cUSDT first.`, `cUSDT 不够买 ${n} 张门票，没有扣款。请先领取测试 cUSDT。`))
        }
        await send('confirmTickets', [ordered.args.purchaseId, res.abiEncodedClearValues, res.decryptionProof])
      }),
    /** Recovers any ticket orders that were paid on-chain before confirmation completed. */
    confirmPendingTickets: (purchase: PendingPurchase) =>
      act(
        'confirmTickets',
        { loading: t('Confirming pending tickets…', '正在确认待到账门票…'), success: t('Ticket order confirmed', '门票订单已确认') },
        async () => {
          const res = await (await fhe()).publicDecrypt([purchase.paidH])
          await send('confirmTickets', [purchase.id, res.abiEncodedClearValues, res.decryptionProof])
        },
      ),
    /** Fallback so players can advance a round manually if the bot worker is temporarily offline. */
    advanceRound: () =>
      act(
        'advanceRound',
        { loading: t('Advancing round…', '正在推进本轮结算…'), success: t('Round advanced', '本轮已推进') },
        async () => {
          const id = snap?.tableId
          if (id === undefined || !game) throw new Error('not seated at a table')
          if (game.phase === 'resolving') {
            const handles = await client!.readContract({ address: DARKLOT, abi, functionName: 'roundHandles', args: [id] })
            const res = await (await fhe()).publicDecrypt([...handles])
            await send('finalizeRound', [id, res.abiEncodedClearValues, res.decryptionProof])
          } else {
            await send('closeRound', [id])
          }
        },
      ),
    /** Signs the decryption permit so the cUSDT balance (and table intel) can be read. */
    revealCusdt: () =>
      act('revealCusdt', { loading: t('Signing the decryption permit…', '正在签署解密授权…'), success: t('Decryption permit signed', '已签署解密授权') }, (u) => ensureAuth(wallet!, u)),
    /** Testnet faucet: 10 cUSDT in one transaction. */
    dripCusdt: () =>
      act('dripCusdt', { loading: t('Getting test cUSDT…', '正在领取测试 cUSDT…'), success: t('10 test cUSDT received', '已领取 10 测试 cUSDT') }, async (u) => {
        const hash = await wallet!.writeContract({ address: FAUCET, abi: faucetAbi, functionName: 'drip', account: u, chain: sepolia })
        const receipt = await client!.waitForTransactionReceipt({ hash })
        if (receipt.status !== 'success') throw new Error(`faucet reverted: ${hash}`)
      }),
    claimRelief: () =>
      act('claimRelief', { loading: t('Claiming relief…', '正在领取救济…'), success: t('Relief chips received', '已领取救济筹码') }, async () => void (await send('claimRelief', []))),
    /** Hides a finished table and returns to the lobby. */
    dismiss: () => {
      if (!snap?.game?.result) return
      watchedTable.current = undefined
      setSelectedTable(undefined)
      setSnap((current) => current?.user === snap.user && current.tableId === snap.tableId
        ? { ...current, game: null, tableId: undefined, mode: undefined }
        : current)
      setChoice(undefined)
      setTick((value) => value + 1)
    },
    /** Gives up a seat before the table fills; stake and ticket come back. */
    leaveSeat: () =>
      act('leaveSeat', { loading: t('Leaving the table…', '正在离座…'), success: t('Seat left and stake and ticket refunded', '已离座，押金和门票已退回') }, async () => {
        if (snap?.tableId === undefined) throw new Error('not seated at a table')
        await send('leave', [snap.tableId])
      }),
  }
}
