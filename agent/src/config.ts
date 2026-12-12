export const CHAIN_ID = 11155111
export const DEFAULT_RPC = process.env.DARKLOT_RPC_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com'

// Synced with web/src/chain/darklot.ts (Sepolia deployment)
export const DARKLOT = (process.env.DARKLOT_ADDRESS ?? '0x0942051a37e1A6CfbED61b69BAD9Fb6AD78E3bDB') as string
export const CUSDT = (process.env.DARKLOT_CUSDT_ADDRESS ?? '0x4E7B06D78965594eB5EF5414c357ca21E1554491') as string
export const FAUCET = (process.env.DARKLOT_FAUCET_ADDRESS ?? '0x4eD0563C8b9d17ad6aA0C2A701353B5174A5CcB7') as string
export const DEPLOY_BLOCK = 12306521

export const SLOTS = 8
export const SEATS = 4
export const ROUNDS = 3
export const STAKE = 400
export const TICKET_PRICE = 1_000_000n
export const SAMPLE_VOUCHER_RECIPE = 1
export const SEAL_GAS_LIMIT = 14_000_000

export const MODES = ['bots', 'pvp'] as const
export type GameMode = (typeof MODES)[number]

export const ROLES = ['eye', 'counter', 'scavenger', 'runner', 'owl', 'appraiser', 'informant'] as const
export type RoleName = (typeof ROLES)[number]

export const SCOUTS = ['none', 'appraise', 'sample', 'glimpse'] as const
export type ScoutName = (typeof SCOUTS)[number]

export const PHASES = ['seating', 'bidding', 'resolving', 'done'] as const
export type PhaseName = (typeof PHASES)[number]

export const TIER_NAMES = ['scrap', 'common', 'rare', 'relic'] as const
export type TierIndex = 0 | 1 | 2 | 3

export const ITEM_NAMES: readonly (readonly string[])[] = [
  ['Frayed rope', 'Rusted gears', 'Broken radio', 'Dented fuel can'],
  ['Ration tins', 'Bolt of canvas', 'Tool roll', 'Typewriter'],
  ['Brass sextant', 'Rangefinder camera', 'Marine chronometer', 'Porcelain vase'],
  ['Jade seal', 'Gilded astrolabe', 'Jewelled dagger', 'Golden mask'],
]

// Expected value per unseen crate by tier (including 1/4 forgery odds on Rare/Relic)
export const EXPECTED_BY_TIER = [4.5, 17.5, 36.125, 104.375] as const
export const EXPECTED_UNSEEN_CRATE = 22.71875

export type RevealedItem = {
  tier: TierIndex
  tierName: (typeof TIER_NAMES)[number]
  value: number
  fake: boolean
  kind: number
  name: string
}

export function itemFromReveal(tierValue: unknown, chipValue: unknown, fakeValue: unknown): RevealedItem {
  const tier = Number(tierValue) as TierIndex
  const value = Number(chipValue)
  const fake = fakeValue === true
  let kind: number
  if (tier === 0) kind = (value - 1) >> 1
  else if (tier === 1) kind = (value - 10) >> 2
  else if (tier === 2) kind = fake ? (value - 6) >> 1 : ((value - 30) / 2) >> 2
  else kind = fake ? (value - 20) >> 2 : ((value - 100) / 4) >> 2
  const safeKind = Math.max(0, Math.min(3, kind))
  const baseName = ITEM_NAMES[tier]?.[safeKind] ?? 'Unknown item'
  return {
    tier,
    tierName: TIER_NAMES[tier] ?? 'scrap',
    value,
    fake,
    kind: safeKind,
    name: fake ? `Forged ${baseName}` : baseName,
  }
}

export function decodeScoutCode(code: number): { kind: Exclude<ScoutName, 'none'>; slots: number[] } | null {
  const id = code >> 6
  if (id === 1) return { kind: 'appraise', slots: [] }
  if (id === 2) return { kind: 'sample', slots: [code & 7] }
  if (id === 3) return { kind: 'glimpse', slots: [code & 7, (code >> 3) & 7] }
  return null
}

export function describeFeedback(bucket: number, informant: boolean): string {
  if (!informant) return bucket >= 1 ? 'within 25% of leader (or leading)' : 'more than 25% behind leader'
  if (bucket === 0) return 'below 50% of leader'
  if (bucket === 1) return '50% to 75% of leader'
  if (bucket === 2) return '75% to 90% of leader'
  return 'within 10% of leader (or leading)'
}

export const DARKLOT_ABI = [
  'function BID_CAP() view returns (uint16)',
  'function FEE_PCT() view returns (uint8)',
  'function STAKE() view returns (uint64)',
  'function GRANT() view returns (uint64)',
  'function RELIEF() view returns (uint64)',
  'function RELIEF_COOLDOWN() view returns (uint64)',
  'function openTable(uint256) view returns (uint256)',
  'function tableCount() view returns (uint256)',
  'function balanceOf(address) view returns (uint64)',
  'function registered(address) view returns (bool)',
  'function lastRelief(address) view returns (uint64)',
  'function tickets(address) view returns (uint32)',
  'function sampleVouchers(address) view returns (uint32)',
  'function lotItemsClaimed(uint256) view returns (bool)',
  'function collectibles(uint256) view returns (address owner, uint8 tier, uint8 value, bool fake)',
  'function purchases(uint256) view returns (address buyer, uint32 count, bytes32 paid, bool confirmed, uint32 season)',
  'function tableInfo(uint256 id) view returns (uint8 mode, uint8 phase, uint8 round, uint8 seated, uint64 deadline, uint8 winner, bool sold, uint16 price, uint16 value)',
  'function seatInfo(uint256 id, uint8 s) view returns (address player, uint8 role, bool bidThisRound)',
  'function seatHandles(uint256 id, uint8 s) view returns (bytes32 bidH, bytes32[3] scoutResult, bytes32[3] feedback)',
  'function seatScouts(uint256 id, uint8 s) view returns (uint8[3])',
  'function lotHandles(uint256 id) view returns (bytes32 scrapCount, bytes32 rarePlus, bytes32 maxTier, bytes32 low, bytes32 fakeCount, bytes32 total, bytes32 reserve)',
  'function lotSlots(uint256 id) view returns (uint8 runnerStart, uint8 clue1, uint8 clue2)',
  'function itemHandles(uint256 id, uint8 slot) view returns (bytes32 tier, bytes32 value, bytes32 fake)',
  'function lotItemHandles(uint256 id) view returns (bytes32[])',
  'function roundHandles(uint256 id) view returns (bytes32[])',
  'function confirmTickets(uint256 id, bytes cleartexts, bytes decryptionProof)',
  'function claimRelief()',
  'function join(uint8 mode, uint8 role, uint8 scout, uint8 unused0, bytes32 unused1, bytes unused2)',
  'function leave(uint256 id)',
  'function bid(uint256 id, bytes32 encBid, bytes32 unused0, bytes proof, uint8 next, uint8 unused1)',
  'function bidWithSampleVoucher(uint256 id, bytes32 encBid, bytes proof)',
  'function closeRound(uint256 id)',
  'function finalizeRound(uint256 id, bytes cleartexts, bytes decryptionProof)',
  'function claimLotItems(uint256 id, bytes cleartexts, bytes decryptionProof)',
  'function sellItems(uint256[] itemIds)',
  'function redeemItems(uint8 recipeId, uint256[] itemIds)',
  'event TicketsOrdered(uint256 indexed id, address indexed buyer, uint32 count)',
  'event Joined(uint256 indexed id, uint8 seat, address indexed player, uint8 role)',
  'event RoundResult(uint256 indexed id, uint8 round, uint8 leader, bool sold, uint16 price, uint16 value)',
  'event LotItemsClaimed(uint256 indexed id, address indexed winner)',
] as const

export const CUSDT_ABI = [
  'function confidentialBalanceOf(address) view returns (bytes32)',
  'function confidentialTransferAndCall(address to, bytes32 amount, bytes proof, bytes data) returns (bytes32)',
] as const

export const FAUCET_ABI = [
  'function drip()',
] as const
