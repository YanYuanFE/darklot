// Player-facing copy shared by the table, home and rules pages. Mechanics live in engine.ts and DarkLot.sol.
import { itemKind, type Item, type Role, type ScoutKind } from './engine.ts'
import { t } from '../i18n.ts'

export const TIER_COLOR = ['#929FA8', '#8FA86B', '#4FB3BF', '#F2A541']
export const itemArt = (item: Item) => `/art/optimized/item-${item.tier}-${itemKind(item)}.webp`

export type RoleCard = { name: string; art: string; thumb: string; tip: string; passive: string; when: string; bio: string }

export const SCOUT_TOOLS: Record<ScoutKind, { name: string; summary: string; hint: string }> = {
  appraise: {
    name: t('Rare Appraisal', '稀货估价'),
    summary: t('Rare subtotal', '稀有档总值'),
    hint: t('Learn the true subtotal of Rare-looking goods, including forgeries.', '获知稀有档货物总值，赝品按真实价值计。'),
  },
  sample: {
    name: t('Crate Sample', '随机抽检'),
    summary: t('Sample one crate', '随机验一箱'),
    hint: t('Learn what is inside one random crate, including its value and authenticity.', '随机抽查一箱，揭示品质、真假和真实价值。'),
  },
  glimpse: {
    name: t('Signal Lamp', '宝光双鉴'),
    summary: t('Read two tiers', '随机看两箱外观'),
    hint: t('See the visible tiers of two different random crates.', '随机照出两只不同箱子的外观品质。'),
  },
}

export const ROLE_CARDS: Record<Exclude<Role, 'none'>, RoleCard> = {
  eye: {
    name: t('The Eye', '掌眼'),
    art: '/art/optimized/role-eye.webp',
    thumb: '/art/optimized/role-eye-thumb.webp',
    tip: t('Check a crate before trusting its tier.', '先看最高品级，再抽检一箱辨真伪。'),
    passive: t('Learns the best-looking tier in the lot.', '知道整批货里看着最好的品级。'),
    when: t('Before round 1', '第 1 轮前'),
    bio: t('Forty years behind a jeweller’s loupe. Can tell a Relic from across the shed, but not whether it is real.', '在珠宝放大镜后面看了四十年。隔着仓库就认得出古珍，却认不出真假。'),
  },
  counter: {
    name: t('The Counter', '点货员'),
    art: '/art/optimized/role-counter.webp',
    thumb: '/art/optimized/role-counter-thumb.webp',
    tip: t('Count the premium crates, then check their real value.', '结合稀货估价，判断高品级货物是否值钱。'),
    passive: t('Learns how many crates look Rare or better.', '知道有几箱看着是稀有或更好。'),
    when: t('Before round 1', '第 1 轮前'),
    bio: t('Tallies every crate that comes off the boats. Knows how many good ones there are, never which.', '每条船卸下的箱子都由他点数。知道好货有几箱，却不知道是哪几箱。'),
  },
  scavenger: {
    name: t('The Scavenger', '拾荒者'),
    art: '/art/optimized/role-scavenger.webp',
    thumb: '/art/optimized/role-scavenger-thumb.webp',
    tip: t('Add the Rare subtotal to your known value.', '配合稀货估价，算出古珍以外的货值。'),
    passive: t('Learns the total value of the Scrap and Common crates.', '知道废料和寻常箱子的总值。'),
    when: t('Before round 1', '第 1 轮前'),
    bio: t('Lives off what everyone else throws away. Prices the junk to the chip.', '靠别人扔掉的东西过活，破烂值几个筹码算得一清二楚。'),
  },
  runner: {
    name: t('The Runner', '跑街'),
    art: '/art/optimized/role-runner.webp',
    thumb: '/art/optimized/role-runner-thumb.webp',
    tip: t('Track which crates are still a mystery.', '记住看过的箱号，留意还没露面的好货。'),
    passive: t('Sees two crates’ tiers at start, then one more each round.', '开局看两箱，之后每轮再看一箱。'),
    when: t('Every round', '每一轮'),
    bio: t('Gets into the warehouse before anyone else and keeps coming back.', '总是第一个溜进仓库，还会一趟趟回来。'),
  },
  owl: {
    name: t('The Owl', '夜枭'),
    art: '/art/optimized/role-owl.webp',
    thumb: '/art/optimized/role-owl-thumb.webp',
    tip: t('Scout early. A strong bid can end the lot before round 3.', '前两轮用道具探路，提防对手提前落槌。'),
    passive: t('Nothing early. Before round 3, sees every crate’s tier.', '前两轮无情报，末轮看清全仓。'),
    when: t('Before round 3', '第 3 轮前'),
    bio: t('Sits through the opening rounds with eyes half shut, then knows the whole floor.', '前几轮半眯着眼坐着，然后整个仓库尽收眼底。'),
  },
  appraiser: {
    name: t('The Appraiser', '鉴定师'),
    art: '/art/optimized/role-appraiser.webp',
    thumb: '/art/optimized/role-appraiser-thumb.webp',
    tip: t('Discount expensive-looking crates when fakes are in play.', '赝品越多，越要谨慎看待稀有和古珍。'),
    passive: t('Learns how many crates are forged.', '知道仓里有几件仿品。'),
    when: t('Before round 1', '第 1 轮前'),
    bio: t('White gloves, cold eyes. Counts the fakes without saying which they are.', '白手套，冷眼神。数得出有几件假货，但不说是哪几件。'),
  },
  informant: {
    name: t('The Informant', '线人'),
    art: '/art/optimized/role-informant.webp',
    thumb: '/art/optimized/role-informant-thumb.webp',
    tip: t('Compare your last bid with the gap before raising.', '结合上轮出价和差距，再决定加多少。'),
    passive: t('Gets finer feedback on how close each bid is to the lead.', '每轮获知更细的出价差距反馈。'),
    when: t('After every round', '每轮之后'),
    bio: t('Hears what the others bid, more or less. Mostly less.', '多少听得到别人出了多少。通常是少。'),
  },
}

export const TIER_ODDS = t(['8 in 16', '4 in 16', '3 in 16', '1 in 16'], ['8/16', '4/16', '3/16', '1/16'])
export const TIER_RANGE = t(
  ['1 to 8', '10 to 25', '30 to 60, or 6 to 13 if forged', '100 to 160, or 20 to 35 if forged'],
  ['1 到 8', '10 到 25', '30 到 60，仿造品 6 到 13', '100 到 160，仿造品 20 到 35'],
)
export const CLOSE_RULE = t(
  [
    'Closes at ≥2× the second bid if the hidden reserve is met.',
    'Closes at ≥1.6× the second bid if the hidden reserve is met.',
    'Final round. The highest bid wins if the hidden reserve is met.',
  ],
  [
    '最高价达到次高价的 2 倍且达到暗底价，即落槌。',
    '最高价达到次高价的 1.6 倍且达到暗底价，即落槌。',
    '末轮最高价达到暗底价，即成交。',
  ],
)
