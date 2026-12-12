import { ArrowRight, ChevronDown } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useReadContracts } from "wagmi";
import { auctionRuleCalls } from "@/chain/auctionRules.ts";
import { DARKLOT } from "@/chain/darklot.ts";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { buttonVariants } from "@/components/ui/button";
import {
  ROLES,
  ROUNDS,
  SCOUT_KINDS,
  SEATS,
  SLOTS,
  STAKE,
  TIER_NAMES,
} from "@/game/engine.ts";
import { ROLE_CARDS, SCOUT_TOOLS, TIER_COLOR, TIER_ODDS, TIER_RANGE } from "@/game/content.ts";
import { lang, t } from "@/i18n.ts";
import { Link } from "@/components/Link";
import { cn } from "@/lib/utils";
import { navigate } from "@/routing";

const SECTIONS = [
  ["basics", t("The basics", "基础")],
  ["chips", t("Chips and tickets", "筹码与门票")],
  ["lot", t("The lot", "货物")],
  ["rounds", t("Rounds and bids", "回合与出价")],
  ["settle", t("Winning and paying", "成交与结算")],
  ["clues", t("Public clues", "公开线索")],
  ["roles", t("Roles", "角色")],
  ["scouting", t("Intel tools", "情报道具")],
  ["feedback", t("Bid feedback", "出价反馈")],
  ["tables", t("Tables", "牌桌")],
  ["privacy", t("What is encrypted", "什么是加密的")],
  ["agent", t("AI Agents", "Agent 接入")],
] as const;

const LOT_RULES = [
  [t("Bidders", "竞拍席位"), SEATS],
  [t("Crates per lot", "每仓货箱"), SLOTS],
  [t("Rounds max", "最多轮数"), ROUNDS],
  [t("Seat stake", "入座押金"), STAKE],
] as const;

function focusSection(id: string) {
  document.getElementById(id)?.scrollIntoView();
  document.getElementById(`${id}-h`)?.focus({ preventScroll: true });
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-h`}
      className="scroll-mt-20 border-t py-8 lg:scroll-mt-6 lg:py-10"
    >
      <h2 id={`${id}-h`} tabIndex={-1} className="w-fit max-w-full rounded-sm font-display text-2xl text-balance focus-visible:outline-offset-4 sm:text-3xl">
        {title}
      </h2>
      <div className="mt-4 space-y-4 text-pretty leading-relaxed text-foreground/90 [&_strong]:font-semibold [&_strong]:text-foreground">
        {children}
      </div>
    </section>
  );
}

export function Docs({ section }: { section?: string }) {
  const requestedSection = SECTIONS.find(([id]) => id === section)?.[0];
  const [activeSection, setActiveSection] = useState<string>(requestedSection ?? SECTIONS[0][0]);
  const { data: auctionRules } = useReadContracts({
    contracts: auctionRuleCalls,
    allowFailure: false,
    query: { staleTime: Infinity },
  });
  const bidCap = auctionRules?.[0];
  const feePct = auctionRules?.[1];
  const grant = auctionRules?.[2].toLocaleString(lang);

  useEffect(() => {
    if (!requestedSection) {
      window.scrollTo(0, 0);
      return;
    }
    focusSection(requestedSection);
  }, [requestedSection]);

  useEffect(() => {
    const sections = SECTIONS.flatMap(([id]) => {
      const element = document.getElementById(id);
      return element ? [element] : [];
    });
    let frame = 0;
    const updateActiveSection = () => {
      frame = 0;
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      const current = atEnd ? sections.at(-1) : sections.findLast((element) => element.getBoundingClientRect().top <= 88);
      setActiveSection(current?.id ?? SECTIONS[0][0]);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(updateActiveSection);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  return (
    <div className="flex min-h-svh flex-col">
      <SiteHeader current="docs" />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 pb-16 sm:pb-20 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-x-10 lg:gap-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b py-5 sm:py-7 lg:col-span-2">
          <h1 className="font-display text-4xl text-balance sm:text-5xl">{t("Game rules", "游戏规则")}</h1>
          <Link href="/play" className={buttonVariants({ variant: "secondary" })}>
            {t("Go to the auction", "去拍卖大厅")} <ArrowRight className="size-4" aria-hidden />
          </Link>
        </header>
        <nav aria-label={t("Rule sections", "规则目录")} className="sticky top-0 z-10 -mx-4 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 self-start border-y bg-background px-4 py-2 lg:hidden">
          <label htmlFor="docs-section" className="text-sm font-medium">{t("Jump to", "跳到章节")}</label>
          <div className="relative min-w-0">
            <select
              id="docs-section"
              className="h-11 w-full cursor-pointer appearance-none truncate rounded-md border bg-card px-3 pr-9 text-sm focus-visible:outline-2 focus-visible:outline-ring"
              value={activeSection}
              onChange={(event) => {
                const id = event.currentTarget.value;
                if (id === requestedSection) focusSection(id);
                else navigate(`/docs/${id}`);
              }}
            >
              {SECTIONS.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          </div>
        </nav>

        <nav aria-labelledby="docs-toc" className="hidden self-start lg:sticky lg:top-6 lg:block lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto">
          <h2 id="docs-toc" className="mb-3 px-3 text-sm font-semibold text-balance text-muted-foreground">{t("On this page", "本页目录")}</h2>
          <ul className="space-y-1 text-sm">
            {SECTIONS.map(([id, title]) => (
              <li key={id}>
                <Link
                  href={`/docs/${id}`}
                  aria-current={activeSection === id ? "location" : undefined}
                  onClick={(event) => {
                    if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && id === requestedSection) {
                      event.preventDefault();
                      focusSection(id);
                    }
                  }}
                  className={cn(
                    "flex min-h-9 items-center rounded-r-md border-l-2 px-3 py-2 focus-visible:outline-2 focus-visible:outline-ring",
                    activeSection === id
                      ? "border-primary bg-primary/10 font-semibold text-primary"
                      : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )}
                >
                  {title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <article className="min-w-0 max-w-[68ch]">
          <dl className="mb-8 grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-4">
            {LOT_RULES.map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse gap-1 bg-card px-4 py-3 sm:py-4">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="font-display text-2xl leading-none tabular-nums text-primary sm:text-3xl">{value}</dd>
              </div>
            ))}
          </dl>
          <Section id="basics" title={t("The basics", "基础")}>
            {t(
              <>
                <p>
                  Four bidders sit down at a warehouse auction. The house puts
                  up a lot of eight covered crates. Nobody knows what is in
                  them: the goods are drawn at random by the contract and stored
                  encrypted, so even the people who run the game cannot look.
                </p>
                <p>
                  Over at most three rounds, each bidder scouts the lot in
                  private and seals a bid. The lot goes to the highest bidder,
                  either early on a crushing lead or at the end of round three.
                  Then every crate is opened in public. If the goods are worth
                  more than you paid, you made money. If they are not, you
                  overpaid.
                </p>
                <p className="text-sm text-muted-foreground">
                  Inspiration: DarkLot’s blind-crate auction and information-asymmetry
                  gameplay is inspired by the Steam game <strong>BidKing (竞拍之王)</strong>,
                  reimagined natively onchain with Zama FHEVM.
                </p>
              </>,
              <>
                <p>
                  四个买家坐进一场仓库拍卖。庄家拿出一批货，共八个盖着的箱子。谁也不知道里面是什么：货物由合约随机抽取并加密存储，连运营游戏的人也看不到。
                </p>
                <p>
                  最多三轮，每个买家私下打探、密封出价。货归出价最高的人，要么在某轮大幅领先时提前落槌，要么打满第三轮。然后所有箱子公开开箱。货值超过你付的钱，你就赚了；不到，就是买贵了。
                </p>
                <p className="text-sm text-muted-foreground">
                  玩法灵感：DarkLot 的盲仓竞拍与信息不对称博弈受到 Steam 游戏{" "}
                  <strong>《竞拍之王》（BidKing）</strong>的启发，并基于 Zama FHEVM 在链上进行了原生重构。
                </p>
              </>,
            )}
          </Section>

          <Section id="chips" title={t("Chips and tickets", "筹码与门票")}>
            {t(
              <>
                <p>
                  Bids are made in chips. {grant && <>Your first seat grants you <strong>{grant} chips</strong>. </>}
                  Each seat locks{" "}
                  <strong>{STAKE} chips</strong> as your stake, which comes back
                  at the end of the lot. If you drop below {STAKE} chips, you can
                  claim <strong>{STAKE} relief chips</strong> once every 24 hours.
                  Chips cannot be bought, sold or sent to anyone.
                </p>
                <p>
                  Each seat also uses one <strong>ticket</strong>, bought for{" "}
                  <strong>1 cUSDT</strong>, Zama’s confidential USDT. Ticket sales
                  fund the season pool: 90% goes to the leaderboard at the end of
                  the season, 10% to the platform. Leave a table before it fills
                  and your ticket comes back. On the testnet, the table page has
                  a button for free test cUSDT.
                </p>
              </>,
              <>
                <p>
                  出价用筹码。{grant && <>第一次入座送你 <strong>{grant} 筹码</strong>。</>}
                  每次入座锁定 <strong>{STAKE} 筹码</strong>
                  押金，一局结束后退回。余额低于 {STAKE} 时，每 24
                  小时可以领一次 <strong>{STAKE} 救济筹码</strong>
                  。筹码不能买卖，也不能转给别人。
                </p>
                <p>
                  每次入座还要用一张<strong>门票</strong>，售价{" "}
                  <strong>1 cUSDT</strong>（Zama 的机密 USDT）。门票收入进赛季奖池：90%
                  在赛季末分给排行榜，10% 归平台。坐满前离座，门票退回。测试网上，牌桌页面有领取免费测试
                  cUSDT 的按钮。
                </p>
              </>,
            )}
          </Section>

          <Section id="lot" title={t("The lot", "货物")}>
            <p>
              {t(
                "Each crate holds one item. Its tier is what it looks like from the outside. Rare and Relic crates are forged one time in four: a forgery looks exactly like the real thing but is worth far less.",
                "每个箱子装一件货。品级是它从外面看起来的样子。稀有和古珍箱有四分之一是仿造的：仿品看着和真品一模一样，价值却低得多。",
              )}
            </p>
            <div className="rounded-lg border bg-card">
              <table className="w-full text-left text-sm tabular-nums [&_td]:px-2.5 [&_td]:py-3 [&_th]:px-2.5 [&_th]:py-3 sm:[&_td]:px-4 sm:[&_th]:px-4">
                <thead className="border-b text-muted-foreground">
                  <tr>
                    <th scope="col" className="font-medium">{t("Tier", "品级")}</th>
                    <th scope="col" className="font-medium">{t("How often", "出现频率")}</th>
                    <th scope="col" className="text-right font-medium">{t("Worth", "价值")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {TIER_NAMES.map((name, tier) => (
                    <tr key={name}>
                      <th scope="row" className="font-semibold">
                        <span className="inline-flex items-center gap-2 whitespace-nowrap">
                          <span className="size-2 rounded-full" style={{ background: TIER_COLOR[tier] }} aria-hidden />
                          {name}
                        </span>
                      </th>
                      <td className="text-muted-foreground">{TIER_ODDS[tier]}</td>
                      <td className="text-right">{TIER_RANGE[tier]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {t(
              <p>
                The lot’s value is the sum of all eight crates. The house also
                sets a <strong>hidden reserve</strong>: 80% of the true value,
                capped at the highest allowed bid. A bid below the reserve never wins, and
                nobody learns the reserve until the crates are open.
              </p>,
              <p>
                这批货的价值是八个箱子之和。庄家还会设一个
                <strong>暗底价</strong>：真实总值的 80%，最高不超过出价上限。低于底价的出价永远赢不了，开箱之前谁也不知道底价是多少。
              </p>,
            )}
          </Section>

          <Section id="rounds" title={t("Rounds and bids", "回合与出价")}>
            {t(
              <>
                <p>
                  Each round lasts <strong>two minutes</strong>. Everyone seals one bid.
                  {bidCap !== undefined && ` The allowed range is 0 to ${bidCap} chips.`} You can never lower
                  your bid from one round to the next. If you miss a round, your
                  last bid stands.
                </p>
                <p>
                  When a round closes, the contract compares the sealed bids:
                </p>
                <ol className="divide-y rounded-lg border bg-card tabular-nums [&>li]:px-4 [&>li]:py-3">
                  <li>
                    <strong>Round 1</strong> ends the auction if the top bid is
                    at least double the second bid and clears the reserve.
                  </li>
                  <li>
                    <strong>Round 2</strong> ends it if the top bid is at least
                    1.6 times the second and clears the reserve.
                  </li>
                  <li>
                    <strong>Round 3</strong> sells to the top bid if it clears
                    the reserve. If not, there is no sale.
                  </li>
                </ol>
                <p>
                  On a tie, the bid that was in first wins. A bid carried over
                  from an earlier round counts as earlier than a new one.
                </p>
              </>,
              <>
                <p>
                  每轮<strong>两分钟</strong>。每人提交一份密封出价。
                  {bidCap !== undefined && `出价范围为 0 到 ${bidCap} 筹码。`}出价只能涨不能降。错过一轮，上一轮的出价继续有效。
                </p>
                <p>每轮结束时，合约比较密封出价：</p>
                <ol className="divide-y rounded-lg border bg-card tabular-nums [&>li]:px-4 [&>li]:py-3">
                  <li>
                    <strong>第 1 轮</strong>：最高出价至少是第二名的 2
                    倍且过了底价，拍卖结束。
                  </li>
                  <li>
                    <strong>第 2 轮</strong>：最高出价至少是第二名的 1.6
                    倍且过了底价，拍卖结束。
                  </li>
                  <li>
                    <strong>第 3 轮</strong>：最高出价过了底价就成交，否则流拍。
                  </li>
                </ol>
                <p>
                  出价相同时，先领先的人赢。上一轮延续下来的出价算作比新出价更早。
                </p>
              </>,
            )}
          </Section>

          <Section id="settle" title={t("Winning and paying", "成交与结算")}>
            <p>
              {feePct === undefined
                ? t("The winner’s payment comes out of their chip balance.", "结算时从赢家的筹码余额扣款。")
                : feePct > 0n
                  ? t(`The winner pays their bid plus a ${feePct}% fee, rounded down.`, `赢家支付成交价和 ${feePct}% 佣金，佣金向下取整。`)
                  : t("The winner pays the winning bid in chips.", "赢家按成交价支付筹码。")}
            </p>
            {t(
              <p>
                The winner can claim the collectibles in My Warehouse, then keep, sell, or redeem them.
                All stakes are released at settlement. Players who win nothing spend only their ticket.
              </p>,
              <p>
                赢家可在「我的仓库」领取藏品，用于收藏、出售或兑换。结算时解锁所有人的押金，未得标的玩家只消耗门票。
              </p>,
            )}
          </Section>

          <Section id="clues" title={t("Public clues", "公开线索")}>
            {t(
              <>
                <p>Everyone gets the same three clues, at the same time:</p>
                <ul className="list-disc space-y-1 pl-5">
                  <li>Before round 1: how many crates are Scrap.</li>
                  <li>After round 1: how one crate looks.</li>
                  <li>
                    After round 2: one crate opened completely, contents and
                    value.
                  </li>
                </ul>
              </>,
              <>
                <p>所有人同时拿到同样的三条线索：</p>
                <ul className="list-disc space-y-1 pl-5">
                  <li>第 1 轮前：有几箱是废料。</li>
                  <li>第 1 轮后：一个箱子的外观。</li>
                  <li>第 2 轮后：完全打开一个箱子，内容和价值都公开。</li>
                </ul>
              </>,
            )}
          </Section>

          <Section id="roles" title={t("Roles", "角色")}>
            <p>
              {t(
                "You pick one of seven roles when you sit down. Your role is public, so the others know what you are likely to know. What it tells you stays private. Two players may pick the same role.",
                "入座时从七个角色里选一个。角色是公开的，别人知道你大概知道什么；它告诉你的内容只有你自己看得到。两个玩家可以选同一个角色。",
              )}
            </p>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {ROLES.map((role) => {
                const card = ROLE_CARDS[role];
                return (
                  <li key={role} className="min-w-0 rounded-lg border bg-card p-4">
                    <div className="flex items-center gap-3">
                      <img src={card.thumb} alt="" className="size-12 shrink-0 rounded-full bg-secondary object-cover object-top" loading="lazy" />
                      <div>
                        <h3 className="font-semibold text-balance">{card.name}</h3>
                        <p className="text-xs text-muted-foreground">{card.when}</p>
                      </div>
                    </div>
                    <p className="mt-3 font-medium">{card.passive}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{card.bio}</p>
                  </li>
                );
              })}
            </ul>
            <p className="text-sm text-muted-foreground">
              {t(
                "Roles that see how crates look cannot tell a forgery from the real thing. No role can see through a whole lot on its own.",
                "能看外观的角色分不出仿品和真品。没有哪个角色能单靠自己看透整批货。",
              )}
            </p>
          </Section>

          <Section id="scouting" title={t("Intel tools", "情报道具")}>
            <p>
              {t(
                "Each player can use one tool per round and each kind once per lot. Tool results are private.",
                "每人每轮可用一件道具，每种每局一次。结果只有使用者能看到。",
              )}
            </p>
            <ul className="divide-y rounded-lg border bg-card text-sm">
              {SCOUT_KINDS.map((kind) => (
                <li key={kind} className="grid gap-1 px-4 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-3">
                  <strong>{SCOUT_TOOLS[kind].name}</strong>
                  <span className="text-muted-foreground">{SCOUT_TOOLS[kind].hint}</span>
                </li>
              ))}
            </ul>
            <p>
              {t(
                "Choose your first tool when you take a seat. Queue later tools with your bid to get the result before the next round opens.",
                "第 1 轮的道具随入座选择，后两轮的道具随上一轮出价预约，下轮开始前揭晓。",
              )}
            </p>
          </Section>

          <Section id="feedback" title={t("Bid feedback", "出价反馈")}>
            {t(
              <>
                <p>
                  After each round that does not end the auction, you privately
                  learn whether your bid was within 25% of the leader. The
                  Informant learns more: whether it was under 50%, 50 to 75%, 75
                  to 90%, or 90% or more of the leading bid.
                </p>
              </>,
              <>
                <p>
                  每轮没落槌时，你会私下得知自己的出价是否在领先者的 25%
                  以内。线人知道得更细：自己的出价是领先者的不到 50%、50% 到
                  75%、75% 到 90%，还是 90% 以上。
                </p>
              </>,
            )}
          </Section>

          <Section id="tables" title={t("Tables", "牌桌")}>
            {t(
              <>
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    <strong>Versus bots</strong> is a real table on Sepolia.
                    Bots fill the empty seats after you join.
                  </li>
                  <li>
                    <strong>Players only</strong> is a real table that waits for
                    four people. Until it fills, you can leave and get your
                    stake and ticket back.
                  </li>
                </ul>
                <p>
                  Chain tables need a wallet on Sepolia. Each lot takes four
                  confirmations: your seat and up to three bids.
                </p>
              </>,
              <>
                <ul className="list-disc space-y-1 pl-5">
                  <li>
                    <strong>人机对战</strong>：Sepolia
                    上的牌桌。玩家入座后，机器人补齐空位。
                  </li>
                  <li>
                    <strong>真人对战</strong>：Sepolia
                    上的真实牌桌，等满四个真人才开。坐满之前可以离开，押金和门票都退回。
                  </li>
                </ul>
                <p>
                  链上牌桌需要连接 Sepolia
                  上的钱包。每局要确认四笔交易：入座一笔，出价最多三笔。
                </p>
              </>,
            )}
          </Section>

          <Section id="privacy" title={t("What is encrypted", "什么是加密的")}>
            {t(
              <>
                <p>
                  DarkLot runs on <strong>Zama’s fhEVM</strong>, which lets a
                  contract compute on encrypted numbers. The crates, the
                  reserve, the bids, your role’s intel and your scouting answers
                  are stored as ciphertext. The contract ranks bids and checks
                  the closing rules without decrypting any of them.
                </p>
                <p>
                  Only you can decrypt what belongs to you, after signing a
                  one-time permit in your wallet. When a round closes, its
                  result (leader, sold or not, price) is decrypted publicly, and
                  the contract verifies the decryption signatures before it
                  moves any chips. When the lot is settled, every crate and the
                  reserve are made public so anyone can check the total.
                </p>
                <p>
                  Contract:{" "}
                  <a
                    className="break-all underline underline-offset-4"
                    href={`https://sepolia.etherscan.io/address/${DARKLOT}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {DARKLOT}
                  </a>
                </p>
              </>,
              <>
                <p>
                  DarkLot 运行在 <strong>Zama 的 fhEVM</strong>{" "}
                  上，它让合约可以直接在加密数字上计算。箱子、底价、出价、你的角色情报和打探答案都以密文存储。合约给出价排序、检查落槌规则，全程不解密任何一个。
                </p>
                <p>
                  属于你的东西只有你能解密，需要先在钱包里签一次授权。每轮结束时，这一轮的结果（领先者、是否成交、成交价）会公开解密，合约验证解密签名后才动筹码。结算后，每个箱子和底价都会公开，任何人都能核对总值。
                </p>
                <p>
                  合约：{" "}
                  <a
                    className="break-all underline underline-offset-4"
                    href={`https://sepolia.etherscan.io/address/${DARKLOT}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {DARKLOT}
                  </a>
                </p>
              </>,
            )}
          </Section>

          <Section id="agent" title={t("AI Agents (OKX Agentic Wallet)", "AI Agent 接入（OKX Agentic Wallet）")}>
            {t(
              <>
                <p>
                  AI agents such as <strong>Codex</strong>, <strong>Antigravity (AGY)</strong>,{" "}
                  <strong>OpenClaw</strong>, and <strong>Claude Code</strong> can play DarkLot
                  directly on Sepolia alongside bots or human players. The repository ships a
                  headless FHEVM CLI (<code>agent/</code>) and a universal agent skill (
                  <code>skills/darklot-player/SKILL.md</code>) backed by{" "}
                  <strong>OKX Onchain OS Agentic Wallet</strong> (<code>onchainos</code>).
                </p>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>Zero private keys exposed:</strong> EIP-712 decryption permits and
                    Sepolia (<code>11155111</code>) contract calls are signed inside OKX’s TEE. An
                    optional <code>--signer local</code> mode is also available via{" "}
                    <code>DARKLOT_PRIVATE_KEY</code>.
                  </li>
                  <li>
                    <strong>Full FHEVM support:</strong> <code>darklot-cli</code> encrypts bids and
                    ERC-7984 ticket payments locally via <code>@zama-fhe/relayer-sdk/node</code>,
                    caches the 7-day Zama decryption permit in <code>~/.darklot</code> (
                    <code>chmod 600</code>), and outputs structured JSON for every round.
                  </li>
                  <li>
                    <strong>End-to-end play loop:</strong> <code>status --decrypt</code> →{" "}
                    <code>faucet</code> / <code>buy-tickets</code> → <code>join</code> →{" "}
                    <code>wait-round --auto-advance</code> → <code>bid</code> →{" "}
                    <code>warehouse</code> / <code>claim-lot</code> / <code>sell</code> /{" "}
                    <code>redeem</code>.
                  </li>
                  <li>
                    <strong>Safety guardrails:</strong> If OKX Policy requires confirmation (exit
                    code <code>2</code>), the CLI stops and surfaces the confirmation prompt instead
                    of auto-passing <code>--force</code>.
                  </li>
                </ul>
                <p className="pt-1">
                  <Link href="/agent" className={buttonVariants({ variant: "secondary", className: "h-9 gap-2" })}>
                    Open Agent setup guide <ArrowRight aria-hidden />
                  </Link>
                </p>
              </>,
              <>
                <p>
                  <strong>Codex</strong>、<strong>Antigravity (AGY)</strong>、
                  <strong>OpenClaw</strong>、<strong>Claude Code</strong> 等 AI Agent 可以通过{" "}
                  <strong>OKX Onchain OS Agentic Wallet</strong>（<code>onchainos</code>
                  ）直接在 Sepolia 上参与 DarkLot，既能打人机房，也能进真人房与玩家或其他 Agent 同桌博弈。仓库内置无头 FHEVM CLI（
                  <code>agent/</code>）与通用 Agent Skill（
                  <code>skills/darklot-player/SKILL.md</code>）。
                </p>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>私钥全程不出 TEE：</strong>Sepolia（<code>11155111</code>）上的 EIP-712
                    解密授权签名与合约调用均由 OKX TEE 托管执行；也支持通过{" "}
                    <code>--signer local</code> 搭配 <code>DARKLOT_PRIVATE_KEY</code> 运行。
                  </li>
                  <li>
                    <strong>完整 FHEVM 加解密：</strong><code>darklot-cli</code> 本地通过{" "}
                    <code>@zama-fhe/relayer-sdk/node</code> 生成密文出价与 ERC-7984 购票证明，在{" "}
                    <code>~/.darklot</code>（<code>chmod 600</code>）缓存 7 天临时解密授权，每轮输出结构化 JSON 供 Agent 决策。
                  </li>
                  <li>
                    <strong>标准自动对局链路：</strong><code>status --decrypt</code> →{" "}
                    <code>faucet</code> / <code>buy-tickets</code> → <code>join</code> →{" "}
                    <code>wait-round --auto-advance</code> → <code>bid</code> →{" "}
                    <code>warehouse</code> / <code>claim-lot</code> / <code>sell</code> /{" "}
                    <code>redeem</code>。
                  </li>
                  <li>
                    <strong>安全策略兼容：</strong>当 OKX Policy 触发二次确认（退出码{" "}
                    <code>2</code>）时，CLI 会暂停并透传确认提示给用户，绝不静默跳过。
                  </li>
                </ul>
                <p className="pt-1">
                  <Link href="/agent" className={buttonVariants({ variant: "secondary", className: "h-9 gap-2" })}>
                    前往 Agent 接入页 <ArrowRight aria-hidden />
                  </Link>
                </p>
              </>,
            )}
          </Section>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
