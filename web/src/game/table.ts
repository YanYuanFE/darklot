import { SLOTS, TIER_NAMES, itemName, type Intel, type Item, type Role, type ScoutKind } from './engine.ts'
import { t } from '../i18n.ts'

type Seat = { name: string; role: Role }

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
  sealed: boolean[]
  deadline: number
  seated: number
}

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
  roundLeader: (round: number, who: string) => t(`Round ${round} leader: ${who}`, `第 ${round} 轮领先者：${who}`),
  youLed: (round: number) => t(`You led round ${round}`, `你在第 ${round} 轮领先`),
}
