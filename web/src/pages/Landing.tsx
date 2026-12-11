import { ArrowRight, Bot, Users } from 'lucide-react'
import { Scene } from '@/components/Scene'
import { SiteHeader } from '@/components/SiteHeader'
import { buttonVariants } from '@/components/ui/button'
import { DARKLOT } from '@/chain/darklot.ts'
import { ROLES, STAKE } from '@/game/engine.ts'
import { ROLE_CARDS } from '@/game/content.ts'
import { t } from '@/i18n.ts'
import { cn } from '@/lib/utils'
import { Link } from '@/components/Link'

const STEPS = t(
  [
    ['Take a seat', `Pick a role, use a 1 cUSDT ticket and put up a ${STAKE}-chip stake. When the fourth bidder sits, the contract fills eight crates with encrypted random goods.`],
    ['Use a tool', 'Privately appraise the Rare tier, sample one crate, or spot two crates’ visible tiers.'],
    ['Seal a bid', 'Bids are encrypted in your browser. The contract ranks them without ever reading them.'],
    ['The hammer', 'A crushing lead closes the lot early. Otherwise it goes to round three, where the top bid wins if it clears a hidden reserve.'],
    ['Open the crates', 'Everyone sees what was inside. The winner can claim the lot’s collectibles in My Warehouse.'],
  ],
  [
    ['入座', `选一个角色，用一张 1 cUSDT 门票，押上 ${STAKE} 筹码。第四个人坐下时，合约往八个箱子里装进加密的随机货物。`],
    ['用道具', '每轮可以私下估价稀有货、随机抽查一箱，或者照出两只箱子的外观品质。'],
    ['密封出价', '出价在你的浏览器里加密。合约给它们排序，却从不读取。'],
    ['落槌', '大幅领先就提前落槌。否则打到第三轮，最高出价过了暗底价就成交。'],
    ['开箱验货', '箱内货物全部公开。赢家可以去「我的仓库」领取整仓藏品。'],
  ],
)

const SEALED = t(
  [
    ['What is in each crate, and what it is worth', 'Nobody', 'When the hammer falls'],
    ['The hidden reserve', 'Nobody', 'When the hammer falls'],
    ['Your bid', 'You', 'Never. Only the winning price is published'],
    ['What your role and your scouting tell you', 'You', 'Never, though the open crates prove it'],
    ['How close your bid came to the leader', 'You', 'Never'],
    ['Who leads, whether it sold, the price', 'Everyone', 'After each round'],
  ],
  [
    ['每个箱子装了什么、值多少', '没人', '落槌时'],
    ['暗底价', '没人', '落槌时'],
    ['你的出价', '你', '永不公开，只公布成交价'],
    ['你的角色和打探告诉你的事', '你', '永不公开，但开箱后可以对照'],
    ['你的出价离领先者有多近', '你', '永不公开'],
    ['谁领先、是否成交、成交价', '所有人', '每轮结束后'],
  ],
)
const EVERYONE = t('Everyone', '所有人')

const TABLES = t(
  [
    ['Versus bots', 'Bots fill the empty seats after you join.'],
    ['Players only', 'Waits for four people. Leave before it fills and your stake and ticket come straight back.'],
  ],
  [
    ['人机对战', '入座后，机器人补齐空位。'],
    ['真人对战', '等满四个真人才开。坐满前离开，押金和门票原样退回。'],
  ],
)
const TABLE_ICONS = [Bot, Users]

export function Landing() {
  return (
    <div className="min-h-svh bg-[radial-gradient(ellipse_68%_34rem_at_50%_0%,rgba(242,165,65,0.14),transparent_72%),linear-gradient(180deg,#081219_0%,#0E1B24_38rem,#0E1B24_100%)]">
      <SiteHeader current="home" />
      <main>
        <section className="mx-auto max-w-6xl px-4 pb-8 pt-2 sm:pt-3 lg:pb-12" aria-labelledby="hero-title">
          <div className="grid gap-3 pb-4 sm:pb-5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)] md:items-end md:gap-8">
            <h1 id="hero-title" className="font-display text-[clamp(2.35rem,4.1vw,3.5rem)] leading-[1.08] text-balance">
              {t(<>What’s this lot worth?</>, <>这一仓，<br className="lg:hidden" />你敢出多少？</>)}
            </h1>
            <div className="flex flex-col items-start gap-3 md:items-end md:text-right">
              <p className="max-w-md text-base leading-relaxed text-pretty text-muted-foreground">
                {t(
                  'Four bidders, eight encrypted crates, three sealed rounds. Scout privately, seal your bid, and find out who spotted the bargain.',
                  '四人竞拍八只加密货箱，最多三轮密封出价。私下打探、估价落槌，开箱才见真章。',
                )}
              </p>
              <Link href="/play" className={buttonVariants({ size: 'lg', className: 'h-11 gap-2 px-5 font-semibold' })}>
                {t('Play', '开始游戏')} <ArrowRight aria-hidden />
              </Link>
            </div>
          </div>
          <div className="relative overflow-hidden rounded-2xl bg-card ring-1 ring-white/10 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.75)]">
            <Scene game={null} />
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-background/70 to-transparent" />
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-10 lg:py-14" aria-labelledby="tables-title">
          <h2 id="tables-title" className="mb-4 font-display text-2xl sm:text-3xl">{t('Choose a table', '选择牌桌')}</h2>
          <ul className="grid overflow-hidden rounded-xl border bg-card sm:grid-cols-2 sm:divide-x">
            {TABLES.map(([name, body], i) => {
              const Icon = TABLE_ICONS[i]
              return (
                <li key={name} className="flex items-start gap-3 border-b p-4 last:border-b-0 sm:border-b-0 sm:p-5">
                  <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                  <div>
                    <h3 className="font-semibold">{name}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-pretty text-muted-foreground">{body}</p>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-10 lg:pb-14" aria-labelledby="steps-title">
          <div className="border-t pt-8 lg:pt-10">
            <h2 id="steps-title" className="font-display text-2xl sm:text-3xl">{t('How a lot plays', '一局怎么玩')}</h2>
            <p className="mt-2 max-w-2xl text-pretty text-muted-foreground">{t('Up to three rounds of bidding.', '每局最多出价三轮。')}</p>
            <ol className="mt-5 grid list-decimal gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {STEPS.map(([title, body]) => (
                <li key={title} className="ml-5 pl-1 marker:font-semibold marker:text-primary">
                  <h3 className="font-semibold">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-y bg-card/40 py-10 lg:py-14" aria-labelledby="cast-title">
          <div className="mx-auto max-w-6xl px-4">
            <h2 id="cast-title" className="font-display text-2xl sm:text-3xl">{t('The usual suspects', '码头常客')}</h2>
            <p className="mt-2 max-w-2xl text-pretty text-muted-foreground">
              {t(
                'Seven regulars work the east quay. Each one knows something about the lot the others do not, and everyone at the table knows who you came as.',
                '东码头有七个常客。每个人都知道一点别人不知道的货情，而桌上每个人都知道你扮的是谁。',
              )}
            </p>
          </div>
          <ul className="mx-auto mt-6 flex max-w-6xl snap-x gap-3 overflow-x-auto px-4 pb-2 lg:grid lg:grid-cols-7 lg:overflow-visible">
            {ROLES.map((r) => {
              const c = ROLE_CARDS[r]
              return (
                <li key={r} className="w-36 shrink-0 snap-center overflow-hidden rounded-lg border bg-card lg:w-auto">
                  <img src={c.art} alt="" title={c.bio} className="aspect-[4/3] w-full border-b object-cover object-[center_26%]" loading="lazy" />
                  <div className="p-3">
                    <h3 className="font-semibold leading-tight">{c.name}</h3>
                    <p className="mt-1.5 text-sm leading-snug text-muted-foreground">{c.passive}</p>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-10 lg:py-14" aria-labelledby="sealed-title">
          <div className="grid gap-5 lg:grid-cols-[1fr_2fr] lg:gap-10">
            <div>
              <h2 id="sealed-title" className="font-display text-2xl sm:text-3xl">{t('Who can see what?', '哪些信息会公开？')}</h2>
              <p className="mt-3 leading-relaxed text-pretty text-muted-foreground">
                {t(
                  'The goods, the reserve and every bid live on chain as ciphertext, encrypted with Zama’s fhEVM. The contract compares and adds them without decrypting. When a round closes, only its result is decrypted, and the contract checks the decryption signatures before it pays anyone.',
                  '货物、底价和每一份出价都以密文存在链上，用 Zama 的 fhEVM 加密。合约不解密就能比较和相加。每轮结束只解密这一轮的结果，合约先验证解密签名，再付钱给任何人。',
                )}
              </p>
            </div>
            <table className="w-full overflow-hidden rounded-lg bg-card text-left text-xs sm:text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b bg-secondary/50">
                  <th scope="col" className="p-2 font-medium sm:p-3">{t('Fact', '信息')}</th>
                  <th scope="col" className="p-2 font-medium sm:p-3">{t('Who can read it', '谁能看')}</th>
                  <th scope="col" className="p-2 font-medium sm:p-3">{t('When it opens', '何时公开')}</th>
                </tr>
              </thead>
              <tbody>
                {SEALED.map(([fact, who, when]) => (
                  <tr key={fact} className="border-b border-white/5 align-top last:border-b-0">
                    <th scope="row" className="p-2 font-medium sm:p-3">{fact}</th>
                    <td className={cn('p-2 sm:p-3', who === EVERYONE ? 'text-muted-foreground' : 'text-primary')}>{who}</td>
                    <td className="p-2 text-muted-foreground sm:p-3">{when}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

      </main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-4 px-4 py-6 text-sm text-muted-foreground">
          <div className="space-y-1">
            <p>{t('Runs on the Sepolia testnet. Tickets are paid in test cUSDT; chips are play money and cannot be bought, sold or sent.', '运行在 Sepolia 测试网。门票用测试 cUSDT 支付；筹码只是游戏币，不能买卖或转账。')}</p>
            <p className="text-xs text-muted-foreground">This project is not audited, endorsed or operated by Zama. Use at your own risk.</p>
          </div>
          <a className="underline underline-offset-4 hover:text-foreground" href={`https://sepolia.etherscan.io/address/${DARKLOT}`} target="_blank" rel="noreferrer">
            {t('Contract on Etherscan', '在 Etherscan 上查看合约')}
          </a>
        </div>
      </footer>
    </div>
  )
}
