import { ConnectButton } from '@rainbow-me/rainbowkit'
import { Crown, Eye, Gavel, Lock, Scale, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { RELIEF_BELOW, useChainGame, type ChainMode } from '@/chain/useChainGame.ts'
import { Scene, TIER_COLOR } from '@/components/Scene'
import { SiteHeader } from '@/components/SiteHeader'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { BID_CAP, FEE_PCT, ROLES, ROUNDS, SCOUT_KINDS, STAKE, TICKET, TIER_NAMES, type Role } from '@/game/engine.ts'
import { CLOSE_RULE, ROLE_CARDS, SCOUT_TOOLS, TIER_ODDS, TIER_RANGE } from '@/game/content.ts'
import { useGame, type Game, type ScoutKind } from '@/game/useGame.ts'
import { t } from '@/i18n.ts'
import { cn } from '@/lib/utils'

const SCOUT_ICONS = { appraise: Scale, sample: Search, glimpse: Eye }

function ScoutPicker({ picked, onPick, disabled, used = [] }: {
  picked?: ScoutKind
  onPick: (kind: ScoutKind) => void
  disabled?: boolean
  used?: ScoutKind[]
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {SCOUT_KINDS.map((kind) => {
        const { name, summary, hint } = SCOUT_TOOLS[kind]
        const Icon = SCOUT_ICONS[kind]
        return (
          <Button
            key={kind}
            title={hint}
            aria-label={name}
            aria-description={hint}
            aria-pressed={picked === kind}
            variant={picked === kind ? 'default' : 'secondary'}
            className="h-auto flex-col gap-1 whitespace-normal py-2"
            disabled={disabled || used.includes(kind)}
            onClick={() => onPick(kind)}
          >
            <Icon /> <span>{name}</span>
            <span className="text-xs font-normal opacity-75">{summary}</span>
          </Button>
        )
      })}
    </div>
  )
}

const money = (n: number) => (n > 0 ? '+' : '') + Math.round(n)
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000)
    return () => clearInterval(t)
  }, [])
  return now
}

function Seats({ game, showBids }: { game: Game; showBids: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {game.seats.map((s, i) => {
        const net = game.phase === 'settled' ? game.result!.net[i] : undefined
        const sealed = game.phase === 'resolving' || (game.sealed ? game.sealed[i] : game.bids[i] > 0)
        return (
          <div
            key={s.name}
            className={cn(
              'flex items-center gap-3 rounded-md border bg-card px-3 py-2',
              i === game.me && 'border-primary/70',
              game.leader === i && 'bg-secondary',
            )}
          >
            <span className="relative shrink-0">
              <img
                src={s.role === 'none' ? '/art/bidder-you.png' : ROLE_CARDS[s.role].art}
                alt=""
                className="size-14 rounded-full bg-secondary object-cover object-top"
              />
              <span className="font-display absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-foreground text-xs text-background">
                {i + 1}
              </span>
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 font-medium">
                <span className="truncate">{s.role === 'none' ? s.name : ROLE_CARDS[s.role].name}</span>
                {game.leader === i && <Crown className="size-4 shrink-0 text-primary" aria-label={t('leading', '领先')} />}
              </div>
              {s.role !== 'none' && <div className="truncate text-xs text-muted-foreground">{s.name}</div>}
              <div className="flex items-center gap-1 text-sm text-muted-foreground tabular-nums">
                {net !== undefined ? (
                  <span className={net >= 0 ? 'text-[#8FA86B]' : 'text-[#E0705C]'}>{money(net)}</span>
                ) : i === game.me && game.bids[i] > 0 ? (
                  <span>{t('your bid', '你的出价')} {game.bids[i]}</span>
                ) : sealed ? (
                  <>
                    <Lock className="size-3" /> {t('sealed', '已密封')}
                  </>
                ) : (
                  <span>{t('no bid yet', '尚未出价')}</span>
                )}
                {showBids && i !== game.me && <span className="ml-auto">{t('bid', '出价')} {game.bids[i]}</span>}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Move({ game, scout, bid, chain, busy, closed, scoutTools, queued }: {
  game: Game
  scout: (kind: ScoutKind) => void
  bid: (amount: number) => void
  chain: boolean
  busy: string | null
  closed: boolean
  scoutTools: boolean
  queued?: ScoutKind
}) {
  const floor = game.bids[game.me]
  const [amount, setAmount] = useState(floor)
  useEffect(() => setAmount(floor), [game.round, floor])

  const lastRound = chain && game.round === ROUNDS
  return (
    <div className="grid gap-5 rounded-md border bg-card p-4 md:grid-cols-2">
      <div>
        <p className="font-medium">{chain ? t('Tool for the next round', '下一轮的情报道具') : t('Intel tools', '情报道具')}</p>
        <p className="mb-3 text-sm text-muted-foreground">
          {!scoutTools
            ? t('These tools require the updated Sepolia contract.', '新道具需要更新 Sepolia 合约。')
            : lastRound
              ? t('This is the last round.', '这是最后一轮。')
              : chain
                ? t('Choose a tool with your bid. Only you see the result before the next round.', '道具随出价选择，下轮开始前只有你能看到结果。')
                : t('One per round, each tool once per lot. Only you see the result.', '每轮用一件，每种每局一次。结果只有你能看见。')}
        </p>
        {scoutTools && !lastRound && (
          <>
            <ScoutPicker picked={queued} onPick={scout} disabled={game.scouted || !!busy || closed} used={game.used} />
            {queued && <p className="mt-2 text-sm text-muted-foreground">{SCOUT_TOOLS[queued].hint}</p>}
          </>
        )}
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <p className="font-medium">{t('Your sealed bid', '你的密封出价')}</p>
          <span className="font-display text-3xl tabular-nums">{amount}</span>
        </div>
        <p className="mb-3 text-sm text-muted-foreground">
          {floor === 0 ? t('Nobody sees the amount.', '没人看得到金额。') : t(`It can only go up from ${floor}.`, `只能在 ${floor} 的基础上加。`)}
        </p>
        <Slider value={[amount]} min={floor} max={BID_CAP} step={1} onValueChange={(v) => setAmount(Array.isArray(v) ? v[0] : v)} />
        <div className="mt-1 flex justify-between text-xs text-muted-foreground tabular-nums">
          <span>{floor}</span>
          <span>{t(`cap ${BID_CAP} (stake ${STAKE} covers the ${FEE_PCT}% fee)`, `上限 ${BID_CAP}（${STAKE} 押金够付 ${FEE_PCT}% 佣金）`)}</span>
        </div>
        <Button className="mt-3 w-full" size="lg" disabled={!!busy || closed} onClick={() => bid(amount)}>
          <Gavel /> {busy ?? (closed ? t('Bidding time is up', '出价时间已到') : t(`Seal bid for round ${game.round}`, `密封第 ${game.round} 轮出价`))}
        </Button>
      </div>
    </div>
  )
}

function Result({ game, next, showBids, toggleBids, chain }: { game: Game; next: () => void; showBids: boolean; toggleBids?: () => void; chain: boolean }) {
  const r = game.result!
  const mine = r.net[game.me]
  const gap = Math.abs(r.value - r.price)
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-md border bg-card p-4">
      <span className={cn('font-display text-5xl tabular-nums', mine >= 0 ? 'text-[#8FA86B]' : 'text-[#E0705C]')}>{money(mine)}</span>
      <div className="min-w-60 flex-1">
        <p className="text-lg font-medium">
          {r.sold
            ? t(
                `${game.seats[r.winner].name} took the lot for ${r.price} in round ${r.round}. It was worth ${r.value}.`,
                `${game.seats[r.winner].name}在第 ${r.round} 轮以 ${r.price} 拿下这批货，实际值 ${r.value}。`,
              )
            : t(
                `No sale: the top bid of ${r.price} missed the hidden reserve of ${game.reserve}. It was worth ${r.value}.`,
                `流拍：最高出价 ${r.price} 没过暗底价 ${game.reserve}。这批货实际值 ${r.value}。`,
              )}
        </p>
        <p className="text-sm text-muted-foreground">
          {!r.sold
            ? chain
              ? t('Every stake comes back.', '押金全部退回。')
              : t(`Everyone loses the ${TICKET} ticket.`, `每人只损失 ${TICKET} 门票。`)
            : r.price > r.value
              ? t(`That is ${gap} too much, plus the ${FEE_PCT}% fee, paid to the house.`, `多付了 ${gap}，外加 ${FEE_PCT}% 佣金，都归庄家。`)
              : chain
                ? t(`A bargain of ${gap}, paid by the house.`, `捡漏 ${gap}，由庄家支付。`)
                : t(`A bargain of ${gap}, paid by the house. The others lose only the ${TICKET} ticket.`, `捡漏 ${gap}，由庄家支付。其他人只损失 ${TICKET} 门票。`)}
        </p>
      </div>
      <div className="flex gap-2">
        <Button onClick={next}>{t('Next lot', '下一局')}</Button>
        {toggleBids && <Button variant="ghost" onClick={toggleBids}>{showBids ? t('Hide losing bids', '隐藏落败出价') : t('Show losing bids', '显示落败出价')}</Button>}
      </div>
    </div>
  )
}

function Reference() {
  return (
    <div className="rounded-md border bg-card p-4 text-sm">
      <p className="mb-2 font-medium">{t('What a crate can hold', '箱子里可能有什么')}</p>
      <table className="w-full tabular-nums">
        <tbody>
          {TIER_NAMES.map((name, t) => (
            <tr key={name} className="border-t border-white/5">
              <td className="py-1.5 whitespace-nowrap">
                <span className="mr-2 inline-block size-2.5" style={{ background: TIER_COLOR[t] }} />
                {name}
              </td>
              <td className="px-2 whitespace-nowrap text-muted-foreground">{TIER_ODDS[t]}</td>
              <td className="text-right">{TIER_RANGE[t]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-muted-foreground">
        {t(
          'Eight crates a lot. A Rare or Relic crate is forged one time in four: it looks the same but is worth far less.',
          '每局 8 箱。稀有和古珍箱有四分之一是仿造的：外观一样，价值却低得多。',
        )}
      </p>
      <p className="mt-2 text-muted-foreground">
        {t(
          `The house sells the lot. The winner pays the price plus ${FEE_PCT}% and keeps the goods. A hidden reserve of 80% of the true value applies.`,
          `庄家卖货。赢家付成交价加 ${FEE_PCT}% 佣金，拿走货物。暗底价是真实总值的 80%。`,
        )}
      </p>
    </div>
  )
}

type Mode = 'practice' | ChainMode
const MODE_INFO: Record<Mode, { label: string; blurb: string }> = {
  practice: { label: t('Practice', '练习'), blurb: t('Three house bots, played in your browser. No wallet, nothing on chain.', '在浏览器里和三个庄家机器人对局。不用钱包，不上链。') },
  bots: { label: t('Versus bots', '人机对战'), blurb: t('A real table on Sepolia. Bots take the empty seats within seconds.', 'Sepolia 上的真实牌桌，机器人几秒内坐满空位。') },
  pvp: { label: t('Players only', '真人对战'), blurb: t('A real table on Sepolia that waits for four people. Leave any time before it fills.', 'Sepolia 上的真实牌桌，等满四个真人才开。坐满之前随时可以离开。') },
}

function ModePicker({ mode, setMode, waiting }: { mode: Mode; setMode: (m: Mode) => void; waiting?: Record<ChainMode, number> }) {
  return (
    <div role="radiogroup" aria-label={t('Table', '牌桌')} className="grid gap-2 sm:grid-cols-3">
      {(Object.keys(MODE_INFO) as Mode[]).map((m) => (
        <button
          key={m}
          role="radio"
          aria-checked={mode === m}
          onClick={() => setMode(m)}
          className={cn(
            'flex flex-col rounded-md border px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            mode === m ? 'border-primary bg-primary/10' : 'hover:bg-secondary',
          )}
        >
          <span className="flex items-baseline justify-between gap-2">
            <span className="font-medium">{MODE_INFO[m].label}</span>
            {m === 'pvp' && waiting !== undefined && (
              <span className="text-xs text-muted-foreground tabular-nums">{t(`${waiting.pvp} of 4 waiting`, `${waiting.pvp}/4 人在等`)}</span>
            )}
          </span>
          <span className="mt-0.5 block text-sm text-muted-foreground">{MODE_INFO[m].blurb}</span>
        </button>
      ))}
    </div>
  )
}

function RolePicker({ role, setRole }: { role: Role; setRole: (r: Role) => void }) {
  return (
    <div role="radiogroup" aria-label={t('Role', '角色')} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {ROLES.map((r) => (
        <button
          key={r}
          role="radio"
          aria-checked={role === r}
          onClick={() => setRole(r)}
          className={cn(
            'flex gap-3 rounded-md border p-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            role === r ? 'border-primary bg-primary/10' : 'hover:bg-secondary',
          )}
        >
          <img src={ROLE_CARDS[r].art} alt="" className="size-14 shrink-0 rounded-full bg-secondary object-cover object-top" />
          <span className="min-w-0">
            <span className="block font-medium">{ROLE_CARDS[r].name}</span>
            <span className="block text-xs text-muted-foreground">{ROLE_CARDS[r].passive}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

export default function App() {
  const { isConnected } = useAccount()
  const local = useGame()
  const chain = useChainGame()
  const [mode, setMode] = useState<Mode>('bots')
  const seatedOnChain = isConnected && !!chain.game
  const onChain = mode === 'practice' ? !local.game && seatedOnChain : true
  const game = onChain ? chain.game : local.game
  const tableMode = onChain ? (chain.tableMode ?? (mode as ChainMode)) : 'practice'
  const [role, setRole] = useState<Role>('eye')
  const [showBids, setShowBids] = useState(false)
  const [firstPick, setFirstPick] = useState<ScoutKind>()
  const now = useNow()
  const left = game?.deadline !== undefined ? Math.max(0, game.deadline - now) : undefined
  const needsRelief = onChain && chain.registered === true && chain.balance !== undefined && chain.balance < RELIEF_BELOW

  const start = () => {
    setShowBids(false)
    if (!onChain) return local.deal(role)
    chain.join(mode as ChainMode, role, firstPick)
  }
  const next = () => {
    if (!onChain) return start()
    setFirstPick(undefined)
    chain.dismiss()
  }
  const status = !game
    ? t('Tonight, on the east quay: one lot, eight crates, contents unknown.', '今夜，东码头：一批货，八个箱子，内容未知。')
    : game.phase === 'seating'
      ? tableMode === 'pvp'
        ? t(`Waiting for players: ${game.seated} of 4 seated.`, `等待玩家：已坐 ${game.seated}/4。`)
        : t(`${game.seated} of 4 seated. Bots take the empty seats in a few seconds.`, `已坐 ${game.seated}/4。机器人几秒内坐满空位。`)
      : game.phase === 'waiting'
        ? t('Your bid is sealed. Waiting for the others.', '你的出价已密封，等其他人。')
        : game.phase === 'resolving'
          ? t('The hammer hangs.', '槌子悬在半空。')
          : game.result
            ? t('The lot is open.', '货已开箱。')
            : CLOSE_RULE[game.round - 1]
  const counting = left !== undefined && (game?.phase === 'bidding' || game?.phase === 'waiting')

  const chips = onChain ? (
    <span className="font-display text-xl tabular-nums" title={chain.registered === false ? t('1,000 chips are granted at your first seat', '第一次入座时发放 1,000 筹码') : undefined}>
      {!isConnected ? '' : chain.balance === undefined ? '…' : t(`${chain.registered ? chain.balance : 1000} chips`, `${chain.registered ? chain.balance : 1000} 筹码`)}
      {isConnected && chain.tickets !== undefined && (
        <span className="ml-3" title={t('Each seat uses one ticket (1 cUSDT)', '每次入座用一张门票（1 cUSDT）')}>
          {t(`${chain.tickets} tickets`, `${chain.tickets} 张门票`)}
        </span>
      )}
    </span>
  ) : (
    <span className="font-display text-xl tabular-nums" title={t(`${local.history.length} practice lots played`, `已玩 ${local.history.length} 局练习`)}>
      {t(`${Math.round(local.bankroll)} practice chips`, `${Math.round(local.bankroll)} 练习筹码`)}
    </span>
  )

  return (
    <div className="min-h-svh">
      <SiteHeader current="play">{chips}</SiteHeader>
      <main className="mx-auto max-w-6xl px-4 pb-10">
        {onChain && (chain.busy || chain.error) && (
          <p role="status" className={cn('mb-3 rounded-md border px-3 py-2 text-sm', chain.error ? 'border-[#E0705C]/60 text-[#E0705C]' : 'text-muted-foreground')}>
            {chain.error ?? t(`${chain.busy}… encrypting and waiting for the chain can take half a minute.`, `${chain.busy}……加密和等待上链可能要半分钟。`)}
          </p>
        )}

        <div className="grid gap-4 lg:grid-cols-[1fr_17rem]">
          <div className="space-y-3">
            <div className="relative">
              <Scene game={game} />
              <div className="absolute top-0 left-0 w-[34%] space-y-1 p-3 text-sm [text-shadow:0_1px_8px_#000,0_0_2px_#000]">
                {game && game.phase !== 'seating' && <p className="font-display text-xl">{t(`Round ${Math.min(game.round, ROUNDS)} of ${ROUNDS}`, `第 ${Math.min(game.round, ROUNDS)}/${ROUNDS} 轮`)}</p>}
                <p className="hidden text-pretty text-foreground/85 sm:block">{status}</p>
                {counting && <p className="font-display text-2xl tabular-nums">{left > 0 ? clock(left) : t('time', '时间到')}</p>}
              </div>
              {game && <span className="absolute top-3 right-3 rounded-full bg-background/80 px-2.5 py-0.5 text-xs">{MODE_INFO[tableMode].label}</span>}
            </div>
            <p className="px-1 text-sm text-pretty text-muted-foreground sm:hidden">{status}</p>

            {!game ? (
              <div className="space-y-5 rounded-md border bg-card p-5">
                <section aria-labelledby="pick-table">
                  <h2 id="pick-table" className="mb-2 font-medium">{t('Choose a table', '选牌桌')}</h2>
                  <ModePicker mode={mode} setMode={setMode} waiting={isConnected ? chain.waiting : undefined} />
                </section>
                <section aria-labelledby="pick-role">
                  <h2 id="pick-role" className="mb-2 font-medium">{t('Choose who you are', '选角色')}</h2>
                  <p className="mb-3 text-sm text-muted-foreground">{t('Everyone at the table sees your role. Only you see what it tells you.', '桌上的人都知道你的角色，但只有你知道它告诉了你什么。')}</p>
                  <RolePicker role={role} setRole={setRole} />
                </section>
                {onChain && chain.scoutTools && (
                  <section aria-labelledby="pick-scout" className="space-y-2">
                    <h2 id="pick-scout" className="text-sm font-medium">{t('Tool before round 1', '第 1 轮前的情报道具')}</h2>
                    <ScoutPicker picked={firstPick} onPick={(kind) => setFirstPick((current) => current === kind ? undefined : kind)} disabled={!!chain.busy} />
                    <p className="text-sm text-muted-foreground">{firstPick ? SCOUT_TOOLS[firstPick].hint : t('Optional. Only you see the result.', '自选一件，结果只有你能看见。')}</p>
                  </section>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                  <p className="text-sm text-muted-foreground">
                    {onChain
                      ? t(
                          `A seat locks ${STAKE} chips as stake and uses one 1 cUSDT ticket. Tickets fund the season pool: 90% goes to the leaderboard, 10% to the platform.`,
                          `入座锁定 ${STAKE} 筹码押金，并用掉一张 1 cUSDT 的门票。门票收入进赛季奖池：90% 分给排行榜，10% 归平台。`,
                        )
                      : t(`A practice seat costs a ${TICKET}-chip ticket from your practice chips.`, `练习入座从练习筹码里扣 ${TICKET} 门票。`)}
                  </p>
                  {onChain && !isConnected ? (
                    <ConnectButton label={t('Connect a wallet to sit', '连接钱包入座')} />
                  ) : onChain && chain.tickets === 0 ? (
                    <Button size="lg" disabled>{t('Buy a ticket to sit (cUSDT panel)', '先买门票才能入座（见 cUSDT 面板）')}</Button>
                  ) : needsRelief ? (
                    <Button size="lg" disabled={!!chain.busy} onClick={chain.claimRelief}>{t('Claim 200 relief chips', '领取 200 救济筹码')}</Button>
                  ) : (
                    <Button size="lg" disabled={onChain && !!chain.busy} onClick={start}>
                      {t('Take a seat as', '入座：')} {ROLE_CARDS[role as Exclude<Role, 'none'>].name}
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <Seats game={game} showBids={showBids && game.phase === 'settled'} />
                {game.phase === 'seating' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-card p-4">
                    <p className="text-sm text-muted-foreground">
                      {tableMode === 'pvp'
                        ? t(
                            'The lot is sealed the moment the fourth player sits. Send this page to friends to fill the table faster.',
                            '第四个玩家坐下的那一刻货就封仓。把这个页面发给朋友，能更快坐满。',
                          )
                        : t('The lot is sealed the moment the fourth seat is taken.', '第四个座位坐满的那一刻货就封仓。')}
                    </p>
                    <Button variant="secondary" disabled={!!chain.busy} onClick={chain.leaveSeat}>{t(`Leave and get the ${STAKE}-chip stake and the ticket back`, `离座并退回 ${STAKE} 筹码押金和门票`)}</Button>
                  </div>
                )}
                {game.phase === 'bidding' && (
                  <Move
                    game={game}
                    scout={onChain ? chain.scout : local.scout}
                    scoutTools={!onChain || chain.scoutTools === true}
                    queued={onChain ? chain.queued : undefined}
                    bid={onChain ? chain.bid : local.bid}
                    chain={onChain}
                    busy={onChain ? chain.busy : null}
                    closed={onChain && left === 0}
                  />
                )}
                {game.phase === 'settled' && (
                  <Result game={game} next={next} showBids={showBids} toggleBids={onChain ? undefined : () => setShowBids((v) => !v)} chain={onChain} />
                )}
              </>
            )}
          </div>

          <aside className="space-y-3">
            {onChain && isConnected && (
              <section aria-labelledby="cusdt-h" className="rounded-md border bg-card p-4 text-sm">
                <h2 id="cusdt-h" className="mb-2 font-medium">cUSDT</h2>
                <dl className="grid grid-cols-[1fr_auto] gap-y-1 tabular-nums">
                  <dt className="text-muted-foreground">{t('Balance', '余额')}</dt>
                  <dd className="text-right">
                    {chain.cusdt !== undefined ? (
                      (Number(chain.cusdt) / 1e6).toFixed(2)
                    ) : (
                      <button className="underline underline-offset-4 hover:text-foreground" disabled={!!chain.busy} onClick={chain.revealCusdt}>
                        {t('Show', '显示')}
                      </button>
                    )}
                  </dd>
                  <dt className="text-muted-foreground">{t('Tickets', '门票')}</dt>
                  <dd className="text-right">{chain.tickets ?? '…'}</dd>
                </dl>
                <p className="mt-2 text-xs text-muted-foreground">
                  {t('Your balance is encrypted on chain; only you can read it.', '余额在链上是加密的，只有你能看到。')}
                </p>
                <div className="mt-3 grid gap-2">
                  <Button disabled={!!chain.busy} onClick={() => chain.buyTickets(5)}>{t('Buy 5 tickets (5 cUSDT)', '购买 5 张门票（5 cUSDT）')}</Button>
                  <Button variant="secondary" disabled={!!chain.busy} onClick={chain.dripCusdt}>{t('Get 10 test cUSDT', '领取 10 测试 cUSDT')}</Button>
                </div>
              </section>
            )}
            <div className="rounded-md border bg-card p-4 text-sm">
              <h2 className="mb-2 font-medium">{t('Your notebook', '你的笔记本')}</h2>
              {(!game || game.notes.length === 0) && (
                <p className="text-muted-foreground">{t('Empty. Your role and your scouting write here, and nobody else can read it.', '还是空的。你的角色和打探结果会记在这里，别人看不到。')}</p>
              )}
              <ul className="space-y-2.5">
                {game?.notes.map((n, i) => (
                  <li key={i}>
                    <div>{n.text}</div>
                    <div className={cn('text-xs', n.source === 'you' ? 'text-primary' : 'text-muted-foreground')}>
                      {t(`Round ${n.round}, ${n.source === 'you' ? 'only you know' : 'everyone knows'}`, `第 ${n.round} 轮，${n.source === 'you' ? '只有你知道' : '所有人都知道'}`)}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <Reference />
          </aside>
        </div>
      </main>
    </div>
  )
}
