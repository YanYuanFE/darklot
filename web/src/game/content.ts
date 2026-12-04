// Player-facing copy shared by the table, home and rules pages. Mechanics live in engine.ts and DarkLot.sol.
import type { Role, ScoutKind } from './engine.ts'
import { t } from '../i18n.ts'

export type RoleCard = { name: string; art: string; passive: string; when: string; bio: string }

export const SCOUT_TOOLS: Record<ScoutKind, { name: string; summary: string; hint: string }> = {
  appraise: {
    name: t('Rare Appraisal', '稀货估价'),
    summary: t('Rare subtotal', '稀有档总值'),
    hint: t('Learn the true subtotal of Rare-looking goods, including forgeries.', '获知外观为稀有的货物总值，赝品按真实价值计算。'),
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
    art: '/art/role-eye.png',
    passive: t('Learns the best-looking tier in the lot.', '知道整批货里看着最好的品级。'),
    when: t('Before round 1', '第 1 轮前'),
    bio: t('Forty years behind a jeweller’s loupe. Can tell a Relic from across the shed, but not whether it is real.', '在珠宝放大镜后面看了四十年。隔着仓库就认得出古珍，却认不出真假。'),
  },
  counter: {
    name: t('The Counter', '点货员'),
    art: '/art/role-counter.png',
    passive: t('Learns how many crates look Rare or better.', '知道有几箱看着是稀有或更好。'),
    when: t('Before round 1', '第 1 轮前'),
    bio: t('Tallies every crate that comes off the boats. Knows how many good ones there are, never which.', '每条船卸下的箱子都由他点数。知道好货有几箱，却不知道是哪几箱。'),
  },
  scavenger: {
    name: t('The Scavenger', '拾荒者'),
    art: '/art/role-scavenger.png',
    passive: t('Learns the total value of the Scrap and Common crates.', '知道废料和寻常箱子的总值。'),
    when: t('Before round 1', '第 1 轮前'),
    bio: t('Lives off what everyone else throws away. Prices the junk to the chip.', '靠别人扔掉的东西过活，破烂值几个筹码算得一清二楚。'),
  },
  runner: {
    name: t('The Runner', '跑街'),
    art: '/art/role-runner.png',
    passive: t('Sees how two crates look, then one more before each later round.', '开局看到两箱的外观，之后每轮前再多看一箱。'),
    when: t('Every round', '每一轮'),
    bio: t('Gets into the warehouse before anyone else and keeps coming back.', '总是第一个溜进仓库，还会一趟趟回来。'),
  },
  owl: {
    name: t('The Owl', '夜枭'),
    art: '/art/role-owl.png',
    passive: t('Learns nothing early. Before the last round, sees how every crate looks.', '前面什么都不知道。最后一轮前，看到每一箱的外观。'),
    when: t('Before round 3', '第 3 轮前'),
    bio: t('Sits through the opening rounds with eyes half shut, then knows the whole floor.', '前几轮半眯着眼坐着，然后整个仓库尽收眼底。'),
  },
  appraiser: {
    name: t('The Appraiser', '鉴定师'),
    art: '/art/role-appraiser.png',
    passive: t('Learns how many crates are forged.', '知道有几箱是仿造的。'),
    when: t('Before round 1', '第 1 轮前'),
    bio: t('White gloves, cold eyes. Counts the fakes without saying which they are.', '白手套，冷眼神。数得出有几件假货，但不说是哪几件。'),
  },
  informant: {
    name: t('The Informant', '线人'),
    art: '/art/role-informant.png',
    passive: t('Gets finer feedback on how close each bid came to the leader.', '每轮能更细地知道自己的出价离领先者有多近。'),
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
    'Closes now if the top bid is at least double the second and clears the hidden reserve.',
    'Closes now if the top bid is at least 1.6 times the second and clears the hidden reserve.',
    'Last round. The highest bid takes the lot if it clears the hidden reserve.',
  ],
  [
    '最高出价至少是第二名的 2 倍且过了暗底价，本轮就落槌。',
    '最高出价至少是第二名的 1.6 倍且过了暗底价，本轮就落槌。',
    '最后一轮。最高出价过了暗底价就拿下这批货。',
  ],
)
