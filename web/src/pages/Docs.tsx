import { useEffect, type ReactNode } from "react";
import { DARKLOT } from "@/chain/darklot.ts";
import { TIER_COLOR } from "@/components/Scene";
import { SiteHeader } from "@/components/SiteHeader";
import {
  BID_CAP,
  FEE_PCT,
  ROLES,
  SCOUT_KINDS,
  STAKE,
  TICKET,
  TIER_NAMES,
} from "@/game/engine.ts";
import { ROLE_CARDS, SCOUT_TOOLS, TIER_ODDS, TIER_RANGE } from "@/game/content.ts";
import { t } from "@/i18n.ts";
import { Link } from "@/components/Link";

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
] as const;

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
      className="scroll-mt-6 border-t py-10 first:border-t-0 first:pt-0"
    >
      <h2 id={`${id}-h`} className="font-display text-3xl">
        {title}
      </h2>
      <div className="mt-4 space-y-4 leading-relaxed text-foreground/90 [&_strong]:font-semibold [&_strong]:text-foreground">
        {children}
      </div>
    </section>
  );
}

export function Docs({ section }: { section?: string }) {
  useEffect(() => {
    if (section) document.getElementById(section)?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [section]);

  return (
    <div className="min-h-svh">
      <SiteHeader current="docs" />
      <div className="mx-auto grid max-w-6xl gap-10 px-4 pb-20 lg:grid-cols-[13rem_1fr]">
        <nav aria-label="Rules" className="lg:sticky lg:top-6 lg:self-start">
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm lg:flex-col lg:gap-2">
            {SECTIONS.map(([id, title]) => (
              <li key={id}>
                <Link
                  href={`/docs/${id}`}
                  aria-current={section === id ? "location" : undefined}
                  className={
                    section === id
                      ? "text-primary"
                      : "text-muted-foreground hover:text-foreground"
                  }
                >
                  {title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <article className="max-w-[68ch]">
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
              </>,
              <>
                <p>
                  四个买家坐进一场仓库拍卖。庄家拿出一批货，共八个盖着的箱子。谁也不知道里面是什么：货物由合约随机抽取并加密存储，连运营游戏的人也看不到。
                </p>
                <p>
                  最多三轮，每个买家私下打探、密封出价。货归出价最高的人，要么在某轮大幅领先时提前落槌，要么打满第三轮。然后所有箱子公开开箱。货值超过你付的钱，你就赚了；不到，就是买贵了。
                </p>
              </>,
            )}
          </Section>

          <Section id="chips" title={t("Chips and tickets", "筹码与门票")}>
            {t(
              <>
                <p>
                  Bids are made in chips. Your first seat grants you{" "}
                  <strong>1,000 chips</strong>, and each seat locks{" "}
                  <strong>{STAKE} chips</strong> as your stake, which comes back
                  at the end of the lot. If you drop below {STAKE} chips, you can
                  claim <strong>200 relief chips</strong> once every 24 hours.
                  Chips cannot be bought, sold or sent to anyone.
                </p>
                <p>
                  Each seat also uses one <strong>ticket</strong>, bought for{" "}
                  <strong>1 cUSDT</strong>, Zama’s confidential USDT. Ticket sales
                  fund the season pool: 90% goes to the leaderboard at the end of
                  the season, 10% to the platform. Leave a table before it fills
                  and your ticket comes back. On the testnet, the table page has
                  a button for free test cUSDT. Practice tables charge{" "}
                  {TICKET} practice chips instead.
                </p>
              </>,
              <>
                <p>
                  出价用筹码。第一次入座送你 <strong>1,000 筹码</strong>
                  ，每次入座锁定 <strong>{STAKE} 筹码</strong>
                  押金，一局结束后退回。余额低于 {STAKE} 时，每 24
                  小时可以领一次 <strong>200 救济筹码</strong>
                  。筹码不能买卖，也不能转给别人。
                </p>
                <p>
                  每次入座还要用一张<strong>门票</strong>，售价{" "}
                  <strong>1 cUSDT</strong>（Zama 的机密 USDT）。门票收入进赛季奖池：90%
                  在赛季末分给排行榜，10% 归平台。坐满前离座，门票退回。测试网上，牌桌页面有领取免费测试
                  cUSDT 的按钮。练习桌改收 {TICKET} 练习筹码。
                </p>
              </>,
            )}
          </Section>

          <Section id="lot" title={t("The lot", "货物")}>
            {t(
              <>
                <p>
                  Each crate holds one item. Its tier is what it looks like from
                  the outside. Rare and Relic crates are forged one time in
                  four: a forgery looks exactly like the real thing but is worth
                  far less.
                </p>
                <table className="w-full text-sm tabular-nums">
                  <thead className="text-muted-foreground">
                    <tr className="border-b">
                      <th scope="col" className="py-2 text-left font-normal">
                        Tier
                      </th>
                      <th scope="col" className="py-2 text-left font-normal">
                        How often
                      </th>
                      <th scope="col" className="py-2 text-right font-normal">
                        Worth
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {TIER_NAMES.map((name, t) => (
                      <tr key={name} className="border-b border-white/5">
                        <td className="py-2">
                          <span
                            className="mr-2 inline-block size-2.5"
                            style={{ background: TIER_COLOR[t] }}
                            aria-hidden
                          />
                          {name}
                        </td>
                        <td className="py-2 text-muted-foreground">
                          {TIER_ODDS[t]}
                        </td>
                        <td className="py-2 text-right">{TIER_RANGE[t]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p>
                  The lot’s value is the sum of all eight crates. The house also
                  sets a <strong>hidden reserve</strong>: 80% of the true value,
                  capped at {BID_CAP}. A bid below the reserve never wins, and
                  nobody learns the reserve until the crates are open.
                </p>
              </>,
              <>
                <p>
                  每个箱子装一件货。品级是它从外面看起来的样子。稀有和古珍箱有四分之一是仿造的：仿品看着和真品一模一样，价值却低得多。
                </p>
                <table className="w-full text-sm tabular-nums">
                  <thead className="text-muted-foreground">
                    <tr className="border-b">
                      <th scope="col" className="py-2 text-left font-normal">
                        品级
                      </th>
                      <th scope="col" className="py-2 text-left font-normal">
                        出现频率
                      </th>
                      <th scope="col" className="py-2 text-right font-normal">
                        价值
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {TIER_NAMES.map((name, t) => (
                      <tr key={name} className="border-b border-white/5">
                        <td className="py-2">
                          <span
                            className="mr-2 inline-block size-2.5"
                            style={{ background: TIER_COLOR[t] }}
                            aria-hidden
                          />
                          {name}
                        </td>
                        <td className="py-2 text-muted-foreground">
                          {TIER_ODDS[t]}
                        </td>
                        <td className="py-2 text-right">{TIER_RANGE[t]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p>
                  这批货的价值是八个箱子之和。庄家还会设一个
                  <strong>暗底价</strong>：真实总值的 80%，上限 {BID_CAP}
                  。低于底价的出价永远赢不了，开箱之前谁也不知道底价是多少。
                </p>
              </>,
            )}
          </Section>

          <Section id="rounds" title={t("Rounds and bids", "回合与出价")}>
            {t(
              <>
                <p>
                  Each round lasts <strong>two minutes</strong>. Everyone seals
                  one bid between 0 and {BID_CAP} chips. You can never lower
                  your bid from one round to the next. If you miss a round, your
                  last bid stands.
                </p>
                <p>
                  When a round closes, the contract compares the sealed bids:
                </p>
                <ul className="list-disc space-y-1 pl-5">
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
                </ul>
                <p>
                  On a tie, the bid that was in first wins. A bid carried over
                  from an earlier round counts as earlier than a new one.
                </p>
              </>,
              <>
                <p>
                  每轮<strong>两分钟</strong>。每人密封一个 0 到 {BID_CAP}{" "}
                  筹码之间的出价。出价只能涨不能降。错过一轮，上一轮的出价继续有效。
                </p>
                <p>每轮结束时，合约比较密封出价：</p>
                <ul className="list-disc space-y-1 pl-5">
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
                </ul>
                <p>
                  出价相同时，先领先的人赢。上一轮延续下来的出价算作比新出价更早。
                </p>
              </>,
            )}
          </Section>

          <Section id="settle" title={t("Winning and paying", "成交与结算")}>
            {t(
              <>
                <p>
                  The winner pays their bid plus a {FEE_PCT}% fee (rounded down)
                  and receives the true value of the lot in chips. Everyone else
                  gets their stake back and has spent only the ticket. The same
                  goes for everyone when nobody wins.
                </p>
                <p>
                  The house is the other side of every trade. A bargain is paid
                  out by the house; an overpayment goes to it. That is why the
                  cap is {BID_CAP}: your {STAKE}-chip stake always covers the
                  price and the fee.
                </p>
              </>,
              <>
                <p>
                  赢家付自己的出价加 {FEE_PCT}%
                  佣金（向下取整），拿到这批货的真实价值对应的筹码。其他人押金退回，只花掉了门票。流拍时所有人都是如此。
                </p>
                <p>
                  每笔交易的对手方都是庄家。捡漏由庄家赔付，买贵了多付的归庄家。所以上限定为{" "}
                  {BID_CAP}：你的 {STAKE} 筹码押金总能付清成交价和佣金。
                </p>
              </>,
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
            {t(
              <>
                <p>
                  You pick one of seven roles when you sit down. Your role is
                  public, so the others know what you are likely to know. What
                  it tells you stays private. Two players may pick the same
                  role.
                </p>
                <ul className="space-y-5">
                  {ROLES.map((r) => {
                    const c = ROLE_CARDS[r];
                    return (
                      <li key={r} className="flex gap-4">
                        <img
                          src={c.art}
                          alt=""
                          className="size-16 shrink-0 rounded-full bg-secondary object-cover object-top"
                          loading="lazy"
                        />
                        <div>
                          <h3 className="font-medium">
                            {c.name}{" "}
                            <span className="text-sm font-normal text-muted-foreground">
                              {c.when}
                            </span>
                          </h3>
                          <p>{c.passive}</p>
                          <p className="text-sm text-muted-foreground">
                            {c.bio}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="text-sm text-muted-foreground">
                  Roles that see how crates look cannot tell a forgery from the
                  real thing. No role can see through a whole lot on its own.
                </p>
              </>,
              <>
                <p>
                  入座时从七个角色里选一个。角色是公开的，别人知道你大概知道什么；它告诉你的内容只有你自己看得到。两个玩家可以选同一个角色。
                </p>
                <ul className="space-y-5">
                  {ROLES.map((r) => {
                    const c = ROLE_CARDS[r];
                    return (
                      <li key={r} className="flex gap-4">
                        <img
                          src={c.art}
                          alt=""
                          className="size-16 shrink-0 rounded-full bg-secondary object-cover object-top"
                          loading="lazy"
                        />
                        <div>
                          <h3 className="font-medium">
                            {c.name}{" "}
                            <span className="text-sm font-normal text-muted-foreground">
                              {c.when}
                            </span>
                          </h3>
                          <p>{c.passive}</p>
                          <p className="text-sm text-muted-foreground">
                            {c.bio}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="text-sm text-muted-foreground">
                  能看外观的角色分不出仿品和真品。没有哪个角色能单靠自己看透整批货。
                </p>
              </>,
            )}
          </Section>

          <Section id="scouting" title={t("Intel tools", "情报道具")}>
            <p>
              {t(
                "Each player can use one tool per round and each kind once per lot. Tool results are private.",
                "每人每轮可用一件道具，每种每局一次。结果只有使用者能看到。",
              )}
            </p>
            <ul className="list-disc space-y-1 pl-5">
              {SCOUT_KINDS.map((kind) => (
                <li key={kind}>
                  <strong>{SCOUT_TOOLS[kind].name}</strong>{" "}
                  {SCOUT_TOOLS[kind].hint}
                </li>
              ))}
            </ul>
            <p>
              {t(
                "In practice, the tool works immediately. On chain, your first tool goes with your seat request. Later tools go with the previous round’s bid, ready before the next round opens.",
                "练习桌使用道具后立即揭晓。链上桌第 1 轮的道具随入座选择，后两轮的道具随上一轮出价预约，下轮开始前揭晓。",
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
                    <strong>Practice</strong> runs in your browser against three
                    house bots. No wallet needed and nothing is recorded.
                  </li>
                  <li>
                    <strong>Versus bots</strong> is a real table on Sepolia.
                    Bots take the empty seats a few seconds after you sit.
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
                    <strong>练习</strong>
                    ：在浏览器里和三个庄家机器人对局。不用钱包，什么都不记录。
                  </li>
                  <li>
                    <strong>人机对战</strong>：Sepolia
                    上的真实牌桌。你入座几秒后，机器人坐满空位。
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
        </article>
      </div>
    </div>
  );
}
