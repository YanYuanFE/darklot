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
    ['Open the crates', 'Every crate is decrypted in public. The winner keeps the true value and pays the price plus 5%.'],
  ],
  [
    ['入座', `选一个角色，用一张 1 cUSDT 门票，押上 ${STAKE} 筹码。第四个人坐下时，合约往八个箱子里装进加密的随机货物。`],
    ['用道具', '每轮可以私下估价稀有货、随机抽查一箱，或者照出两只箱子的外观品质。'],
    ['密封出价', '出价在你的浏览器里加密。合约给它们排序，却从不读取。'],
    ['落槌', '大幅领先就提前落槌。否则打到第三轮，最高出价过了暗底价就成交。'],
    ['开箱', '所有箱子公开解密。赢家拿到真实价值，付成交价加 5%。'],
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
    ['Practice', 'Three house bots in your browser. No wallet, no waiting, nothing on chain.'],
    ['Versus bots', 'A real sealed table on Sepolia. Bots take the empty seats within seconds.'],
    ['Players only', 'Waits for four people. Leave before it fills and your chips come straight back.'],
  ],
  [
    ['练习', '在浏览器里和三个庄家机器人对局。不用钱包，不用等，不上链。'],
    ['人机对战', 'Sepolia 上真实的密封牌桌，机器人几秒内坐满空位。'],
    ['真人对战', '等满四个真人才开。坐满前离开，筹码原样退回。'],
  ],
)

export function Landing() {
  return (
    <div className="min-h-svh">
      <SiteHeader current="home" />
      <main>
        <section className="relative mx-auto max-w-6xl px-4" aria-labelledby="hero-title">
          <div className="relative overflow-hidden rounded-lg">
            <Scene game={null} />
            <div className="absolute inset-0 hidden bg-gradient-to-t from-background via-background/40 to-transparent sm:block" aria-hidden />
            <div className="pt-5 sm:absolute sm:inset-x-0 sm:bottom-0 sm:p-10">
              <h1 id="hero-title" className="font-display text-[clamp(3.5rem,11vw,8.5rem)] leading-[0.9] text-primary [text-shadow:0_2px_24px_#000]">
                DarkLot
              </h1>
              <p className="mt-3 max-w-xl text-lg text-pretty sm:text-2xl [text-shadow:0_1px_10px_#000]">
                {t(
                  'Eight covered crates. Four sealed bids. Nobody sees inside until the hammer falls, not even the auction house.',
                  '八个盖着的箱子，四份密封出价。落槌之前谁也看不到里面，拍卖行也不行。',
                )}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/play" className={buttonVariants({ size: 'lg' })}>{t('Play', '开始游戏')}</Link>
                <Link href="/docs" className={buttonVariants({ size: 'lg', variant: 'secondary' })}>{t('Read the rules', '看规则')}</Link>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-20" aria-labelledby="steps-title">
          <h2 id="steps-title" className="font-display text-4xl">{t('How a lot plays', '一局怎么玩')}</h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">{t('Three rounds at most. About five minutes from the first seat to the open crates.', '最多三轮。从第一个人入座到开箱，大约五分钟。')}</p>
          <ol className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-5">
            {STEPS.map(([title, body], i) => (
              <li key={title}>
                <span className="font-display text-6xl text-primary/80" aria-hidden>{i + 1}</span>
                <h3 className="mt-1 text-lg font-medium">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="lineup border-y py-16" aria-labelledby="cast-title">
          <div className="mx-auto max-w-6xl px-4">
            <h2 id="cast-title" className="font-display text-4xl">{t('The usual suspects', '码头常客')}</h2>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              {t(
                'Seven regulars work the east quay. Each one knows something about the lot the others do not, and everyone at the table knows who you came as.',
                '东码头有七个常客。每个人都知道一点别人不知道的货情，而桌上每个人都知道你扮的是谁。',
              )}
            </p>
          </div>
          <ul className="mx-auto mt-10 flex max-w-6xl snap-x gap-4 overflow-x-auto px-4 pb-2 lg:grid lg:grid-cols-7 lg:overflow-visible">
            {ROLES.map((r) => {
              const c = ROLE_CARDS[r]
              return (
                <li key={r} className="w-44 shrink-0 snap-start lg:w-auto">
                  <img src={c.art} alt={t(`Portrait of ${c.name}`, `${c.name}的肖像`)} title={c.bio} className="aspect-square w-full object-cover object-top" loading="lazy" />
                  <h3 className="font-display mt-2 text-xl">{c.name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{c.passive}</p>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-20" aria-labelledby="sealed-title">
          <div className="grid gap-10 lg:grid-cols-[1fr_2fr]">
            <div>
              <h2 id="sealed-title" className="font-display text-4xl">{t('Sealed means sealed', '密封就是密封')}</h2>
              <p className="mt-3 text-muted-foreground">
                {t(
                  'The goods, the reserve and every bid live on chain as ciphertext, encrypted with Zama’s fhEVM. The contract compares and adds them without decrypting. When a round closes, only its result is decrypted, and the contract checks the decryption signatures before it pays anyone.',
                  '货物、底价和每一份出价都以密文存在链上，用 Zama 的 fhEVM 加密。合约不解密就能比较和相加。每轮结束只解密这一轮的结果，合约先验证解密签名，再付钱给任何人。',
                )}
              </p>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b">
                  <th scope="col" className="py-2 pr-4 font-normal">{t('Fact', '信息')}</th>
                  <th scope="col" className="py-2 pr-4 font-normal">{t('Who can read it', '谁能看')}</th>
                  <th scope="col" className="py-2 font-normal">{t('When it opens', '何时公开')}</th>
                </tr>
              </thead>
              <tbody>
                {SEALED.map(([fact, who, when]) => (
                  <tr key={fact} className="border-b border-white/5 align-top">
                    <td className="py-3 pr-4">{fact}</td>
                    <td className={cn('py-3 pr-4', who === EVERYONE ? 'text-muted-foreground' : 'text-primary')}>{who}</td>
                    <td className="py-3 text-muted-foreground">{when}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-20" aria-labelledby="tables-title">
          <h2 id="tables-title" className="font-display text-4xl">{t('Pick your table', '选你的牌桌')}</h2>
          <div className="mt-8 grid gap-8 border-t pt-8 sm:grid-cols-3">
            {TABLES.map(([name, body]) => (
              <div key={name}>
                <h3 className="text-lg font-medium">{name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
          <Link href="/play" className={cn(buttonVariants({ size: 'lg' }), 'mt-10')}>{t('Play (1 cUSDT ticket)', '开始游戏（门票 1 cUSDT）')}</Link>
        </section>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-4 px-4 py-6 text-sm text-muted-foreground">
          <p>{t('Runs on the Sepolia testnet. Tickets are paid in test cUSDT; chips are play money and cannot be bought, sold or sent.', '运行在 Sepolia 测试网。门票用测试 cUSDT 支付；筹码只是游戏币，不能买卖或转账。')}</p>
          <a className="underline underline-offset-4 hover:text-foreground" href={`https://sepolia.etherscan.io/address/${DARKLOT}`} target="_blank" rel="noreferrer">
            {t('Contract on Etherscan', '在 Etherscan 上查看合约')}
          </a>
        </div>
      </footer>
    </div>
  )
}
