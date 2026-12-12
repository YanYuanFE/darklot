import { Dialog } from '@base-ui/react/dialog'
import { ConnectButton } from '@rainbow-me/rainbowkit'
import { ArrowRight, Bot, Check, Crown, Eye, Lock, Scale, Search, Ticket, Users, X } from 'lucide-react'
import { useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useAccount, useSwitchChain } from 'wagmi'
import { sepolia } from 'wagmi/chains'
import { RELIEF_BELOW, useChainGame, type ChainMode } from '@/chain/useChainGame.ts'
import { BidDock } from '@/components/BidDock'
import { Scene, TIER_COLOR } from '@/components/Scene'
import { SiteHeader } from '@/components/SiteHeader'
import { IntelNotebook, IntelSpotlight, TableIntel } from '@/components/TableIntel'
import { Button, buttonVariants } from '@/components/ui/button'
import { ROLES, ROUNDS, SCOUT_KINDS, STAKE, TIER_NAMES, bidCost, type Role, type ScoutKind } from '@/game/engine.ts'
import { CLOSE_RULE, ROLE_CARDS, SCOUT_TOOLS, TIER_ODDS, TIER_RANGE } from '@/game/content.ts'
import type { Game, Note } from '@/game/table.ts'
import { lang, t } from '@/i18n.ts'
import { cn } from '@/lib/utils'
import { Link } from '@/components/Link'

const SCOUT_ICONS = { appraise: Scale, sample: Search, glimpse: Eye }

function ScoutPicker({ picked, onPick, disabled, used = [], listOnDesktop }: {
  picked?: ScoutKind
  onPick: (kind: ScoutKind) => void
  disabled?: boolean
  used?: ScoutKind[]
  listOnDesktop?: boolean
}) {
  return (
    <div className={cn('grid grid-cols-3 gap-2', listOnDesktop && 'md:grid-cols-1 md:gap-1.5')}>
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
            className={cn(
              'h-auto flex-col gap-1 whitespace-normal py-2 aria-pressed:disabled:opacity-80',
              listOnDesktop && 'gap-0.5 px-1 py-1 text-xs max-md:min-h-11 md:min-h-10 md:flex-row md:justify-start md:gap-2 md:px-2.5 md:py-1.5 md:text-left md:text-sm',
            )}
            disabled={disabled || used.includes(kind)}
            onClick={() => onPick(kind)}
          >
            <Icon /> <span>{name}</span>
            <span className={cn('text-xs font-normal opacity-75', listOnDesktop && 'hidden md:ml-auto md:inline md:text-right')}>{summary}</span>
          </Button>
        )
      })}
    </div>
  )
}

const money = (n: number) => (n > 0 ? '+' : '') + Math.round(n)

function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000)
    return () => clearInterval(t)
  }, [])
  return now
}

function Seats({ game, compact, tableMode }: { game: Game; compact?: boolean; tableMode?: ChainMode }) {
  const EmptyIcon = tableMode === 'pvp' ? Users : Bot
  const totalSeats = game.phase === 'seating' ? 4 : game.seats.length
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {Array.from({ length: totalSeats }, (_, i) => {
        const s = game.seats[i]
        if (!s) {
          const nextUp = i === game.seats.length
          return (
            <div
              key={i}
              className={cn(
                'flex items-center rounded-md border border-dashed border-border/80 bg-card/35',
                compact ? 'gap-2 px-2 py-1.5' : 'gap-3 px-3 py-2',
              )}
            >
              <span className="relative shrink-0">
                <span
                  className={cn(
                    'grid place-items-center rounded-full bg-secondary/70 text-muted-foreground',
                    compact ? 'size-9' : 'size-14',
                    nextUp && 'motion-safe:animate-pulse',
                  )}
                >
                  <EmptyIcon className={compact ? 'size-4' : 'size-5'} aria-hidden />
                </span>
                <span className="font-display absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-secondary text-xs text-muted-foreground">
                  {i + 1}
                </span>
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-muted-foreground">
                  {tableMode === 'pvp' ? t('Open seat', '空席位') : t('Bot seat', '机器人席位')}
                </div>
                <div className="truncate text-xs text-muted-foreground/80">
                  {nextUp
                    ? tableMode === 'pvp' ? t('Waiting for player…', '等待玩家入座…') : t('Joining soon…', '等待补位…')
                    : t('Waiting…', '等待中')}
                </div>
              </div>
            </div>
          )
        }
        const net = game.phase === 'settled' ? game.result!.net[i] : undefined
        const sealed = game.phase === 'resolving' || game.sealed[i]
        return (
          <div
            key={i}
            className={cn(
              'flex items-center rounded-md border bg-card',
              compact ? 'gap-2 px-2 py-1.5' : 'gap-3 px-3 py-2',
              i === game.me && 'border-primary/70',
            )}
          >
            <span className="relative shrink-0">
              <img
                src={s.role === 'none' ? '/art/bidder-you.png' : ROLE_CARDS[s.role].art}
                alt=""
                className={cn('rounded-full bg-secondary object-cover object-top', compact ? 'size-9' : 'size-14')}
              />
              <span className="font-display absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-foreground text-xs text-background">
                {i + 1}
              </span>
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 font-medium">
                <span className="truncate">{s.role === 'none' ? s.name : ROLE_CARDS[s.role].name}</span>
                {game.leader === i && game.phase !== 'settled' && (
                  <Crown className="size-3.5 shrink-0 text-primary" aria-label={t('Leading', '当前领先')} />
                )}
              </div>
              {s.role !== 'none' && <div className="truncate text-xs text-muted-foreground">{s.name}</div>}
              <div className="flex items-center gap-1 text-sm text-muted-foreground tabular-nums">
                {game.phase === 'seating' ? (
                  <span className="truncate text-[#8FA86B]">{t('Seated', '已入座')}</span>
                ) : net !== undefined ? (
                  <span className={net >= 0 ? 'text-[#8FA86B]' : 'text-[#E0705C]'}>{money(net)}</span>
                ) : i === game.me && game.bids[i] > 0 ? (
                  <span>{t('your bid', '你的出价')} {game.bids[i]}</span>
                ) : sealed ? (
                  <>
                    <Lock className="size-3" /> {t('sealed', '已密封')}
                  </>
                ) : (
                  <span className="truncate">{t('no bid yet', '尚未出价')}</span>
                )}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function ScoutControls({ game, scout, disabled, scoutTools, queued, voucher }: {
  game: Game
  scout: (kind: ScoutKind) => void
  disabled: boolean
  scoutTools: boolean
  queued?: ScoutKind
  voucher?: { count: bigint; selected: boolean; toggle: () => void }
}) {
  return (
    <section aria-labelledby="scout-tools" className="rounded-lg border bg-card p-2.5 sm:p-4">
      <h2 id="scout-tools" className="text-sm font-semibold sm:text-base">{t('Tool for the next round', '下一轮道具')}</h2>
      <p className="mb-2 text-xs text-muted-foreground sm:text-sm">
        {scoutTools
          ? t('Send with your bid. Read the result next round.', '随出价提交，下轮私下揭晓。')
          : t('These tools require the updated Sepolia contract.', '新道具需要更新 Sepolia 合约。')}
      </p>
      {scoutTools && (
        <>
          <ScoutPicker picked={queued} onPick={scout} disabled={game.scouted || disabled} used={game.used} listOnDesktop />
          {queued && <p className="mt-1.5 text-xs text-muted-foreground" role="status">{SCOUT_TOOLS[queued].hint}</p>}
          {voucher && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                aria-pressed={voucher.selected}
                disabled={game.scouted || disabled}
                variant={voucher.selected ? 'default' : 'outline'}
                onClick={voucher.toggle}
              >
                <Search /> {t('Repeat with a Sample Voucher', '用抽检券再抽一次')} ({voucher.count.toString()})
              </Button>
              <p className="text-xs text-muted-foreground">{t('Returned if the table ends this round.', '本轮结束拍卖时退回。')}</p>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function Result({ game, next, feePct, inventory }: {
  game: Game; next: () => void; feePct: number; inventory: boolean
}) {
  const r = game.result!
  const mine = r.net[game.me]
  const ownsLot = inventory && r.sold && r.winner === game.me
  const paid = bidCost(r.price, feePct)
  const profit = r.value - paid
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-md border bg-card p-4">
      {ownsLot ? (
        <div>
          <div className="font-display text-3xl tabular-nums text-primary sm:text-4xl">{paid}</div>
          <div className="text-xs text-muted-foreground">{t('Chips paid', '已支付筹码')}</div>
        </div>
      ) : (
        <span className={cn('font-display text-3xl tabular-nums sm:text-4xl', mine >= 0 ? 'text-[#8FA86B]' : 'text-[#E0705C]')}>{money(mine)}</span>
      )}
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-pretty text-sm font-medium sm:text-base">
          {r.sold
            ? t(
                `${game.seats[r.winner].name} took the lot for ${r.price} in round ${r.round}. It was worth ${r.value}.`,
                `${game.seats[r.winner].name}在第 ${r.round} 轮以 ${r.price} 拿下这批货，实际值 ${r.value}。`,
              )
            : t(
                `No sale: the top bid missed the hidden reserve of ${game.reserve}. The lot was worth ${r.value}.`,
                `流拍：最高出价未达到暗底价 ${game.reserve}。这批货实际值 ${r.value}。`,
              )}
        </p>
        <p className="text-sm text-muted-foreground">
          {!r.sold
            ? t('Every stake comes back.', '押金全部退回。')
            : inventory
              ? ownsLot
                ? t('Find this lot’s 8 collectibles in My Warehouse.', '前往我的仓库查看这批货的 8 件藏品。')
                : t('The winner can claim the collectibles in their warehouse.', '得标玩家可在仓库领取这批藏品。')
            : t(`The winner’s auction profit was ${money(profit)} chips.`, `赢家的拍卖收益为 ${money(profit)} 筹码。`)}
        </p>
      </div>
      <div className="flex flex-wrap gap-2 max-sm:w-full">
        {ownsLot && <Link href="/warehouse" className={buttonVariants()}>{t('Open My Warehouse', '前往我的仓库')}</Link>}
        <Button variant={ownsLot ? 'secondary' : 'default'} onClick={next}>{t('Back to lobby', '返回大厅')}</Button>
      </div>
    </div>
  )
}

function Reference({ feePct }: { feePct?: number }) {
  return (
    <details className="rounded-md border bg-card px-4 py-2.5 text-sm">
      <summary className="cursor-pointer font-medium">{t('What a crate can hold', '箱子里可能有什么')}</summary>
      <table className="mt-2 w-full tabular-nums">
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
      <p className="mt-2 text-muted-foreground">{t('The hidden reserve is 80% of the true lot value, capped at the highest allowed bid.', '暗底价为真实总值的 80%，最高不超过出价上限。')}</p>
      {feePct !== undefined && (
        <p className="mt-2 text-muted-foreground">
          {feePct
            ? t(`The winner pays the winning bid plus a ${feePct}% fee.`, `赢家支付成交价和 ${feePct}% 佣金。`)
            : t('The winner pays the winning bid in chips.', '赢家按成交价支付筹码。')}
        </p>
      )}
    </details>
  )
}

function PlayDialog({ trigger, title, children }: { trigger: ReactElement; title: string; children: ReactNode }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger render={trigger} />
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-30 bg-black/65" />
        <Dialog.Popup className="fixed inset-x-4 top-1/2 z-40 mx-auto max-h-[calc(100dvh-2rem)] max-w-md -translate-y-1/2 overflow-y-auto rounded-xl border bg-card p-4 shadow-lg sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <Dialog.Title className="text-lg font-semibold text-balance">{title}</Dialog.Title>
            <Dialog.Close render={<Button variant="ghost" size="icon-lg" aria-label={t('Close', '关闭')} />}>
              <X aria-hidden />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TicketsDialog({ chain }: { chain: ReturnType<typeof useChainGame> }) {
  const empty = chain.tickets === 0
  const hasPending = chain.pendingPurchases.length > 0
  return (
    <PlayDialog
      title={t('Tickets', '门票')}
      trigger={
        <Button size="lg" className="h-10 px-3" variant={empty || hasPending ? 'default' : 'secondary'}>
          <Ticket aria-hidden />{' '}
          {hasPending
            ? t('Confirm tickets', '确认待到账门票')
            : empty
              ? t('Get tickets', '去购买门票')
              : t('Tickets', '门票')}
        </Button>
      }
    >
      <dl className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 rounded-lg border bg-background/45 px-3 py-2 text-sm tabular-nums">
        <dt className="text-muted-foreground">{t('cUSDT balance', 'cUSDT 余额')}</dt>
        <dd className="text-right">
          {chain.cusdt !== undefined
            ? (Number(chain.cusdt) / 1e6).toFixed(2)
            : <Button variant="ghost" size="sm" loading={chain.pendingAction === 'revealCusdt'} disabled={chain.busy || chain.wrongNetwork} onClick={chain.revealCusdt}>{t('Show', '显示')}</Button>}
        </dd>
        <dt className="text-muted-foreground">{t('Tickets available', '可用门票')}</dt>
        <dd className="text-right font-semibold">{chain.tickets ?? '…'}</dd>
      </dl>
      <p className="mt-2 text-sm text-pretty text-muted-foreground">
        {t('Your balance is encrypted on chain. Showing it requires a wallet signature.', '余额在链上加密，查看时需在钱包签名。')}
      </p>
      {hasPending && (
        <div className="mt-3 space-y-2 rounded-lg border border-primary/40 bg-primary/10 p-3">
          <p className="text-sm font-medium">
            {t('Unconfirmed ticket order found on chain.', '检测到链上有未确认的门票订单。')}
          </p>
          {chain.pendingPurchases.map((order) => (
            <Button
              key={order.id.toString()}
              className="h-9 w-full"
              loading={chain.pendingAction === 'confirmTickets'}
              disabled={chain.busy || chain.wrongNetwork}
              onClick={() => chain.confirmPendingTickets(order)}
            >
              {t(`Confirm order #${order.id} (${order.count} tickets)`, `确认订单 #${order.id}（${order.count} 张门票）`)}
            </Button>
          ))}
        </div>
      )}
      <div className="mt-3 grid gap-2">
        <Button className="h-10" loading={chain.pendingAction === 'buyTickets'} disabled={chain.busy || chain.wrongNetwork} onClick={() => chain.buyTickets(5)}>
          {t('Buy 5 tickets (5 cUSDT)', '购买 5 张门票（5 cUSDT）')}
        </Button>
        <Button className="h-10" variant="secondary" loading={chain.pendingAction === 'dripCusdt'} disabled={chain.busy || chain.wrongNetwork} onClick={chain.dripCusdt}>
          {t('Get 10 test cUSDT', '领取 10 测试 cUSDT')}
        </Button>
      </div>
    </PlayDialog>
  )
}

function WrongNetworkBanner() {
  const { switchChain, isPending, error } = useSwitchChain()
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-card px-3 py-2.5 sm:px-4">
      <p className="text-sm">{t('Switch your wallet to Sepolia to play.', '请将钱包切换到 Sepolia 测试网后再操作。')}</p>
      <Button size="sm" variant="secondary" disabled={isPending} onClick={() => switchChain({ chainId: sepolia.id })}>
        {isPending ? t('Switching…', '正在切换…') : t('Switch to Sepolia', '切换到 Sepolia')}
      </Button>
      {error && <p role="alert" className="basis-full text-xs text-[#ec907e]">{error.message.split('\n')[0]}</p>}
    </div>
  )
}

const MODE_INFO: Record<ChainMode, { label: string; blurb: string }> = {
  bots: { label: t('Versus bots', '人机对战'), blurb: t('Bots fill the empty seats after you join.', '入座后，机器人补齐空位。') },
  pvp: { label: t('Players only', '真人对战'), blurb: t('The auction starts when four players are seated.', '坐满四名玩家开局。') },
}
const MODE_ICONS = { bots: Bot, pvp: Users }

function ModePicker({ mode, setMode, waiting }: { mode: ChainMode; setMode: (m: ChainMode) => void; waiting?: Record<ChainMode, number> }) {
  return (
    <div role="radiogroup" aria-labelledby="pick-table" className="grid gap-2 sm:grid-cols-2">
      {(Object.keys(MODE_INFO) as ChainMode[]).map((m) => {
        const Icon = MODE_ICONS[m]
        return (
          <label
            key={m}
            className={cn(
              'grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] content-start items-start gap-x-3 gap-y-2 rounded-lg border p-3 text-left transition-[background-color,border-color] duration-150 ease-out has-focus-visible:ring-2 has-focus-visible:ring-ring sm:grid-cols-[minmax(0,1fr)_auto] sm:p-4',
              mode === m ? 'border-primary bg-primary/10' : 'bg-card hover:bg-secondary',
            )}
          >
            <input type="radio" name="table-mode" checked={mode === m} onChange={() => setMode(m)} className="sr-only" />
            <Icon className="mt-0.5 size-5 text-primary" aria-hidden />
            <div className="sm:col-span-2 sm:row-start-2">
              <span className="font-semibold leading-tight">{MODE_INFO[m].label}</span>
              <span className="mt-1 block text-sm leading-snug text-pretty text-muted-foreground">{MODE_INFO[m].blurb}</span>
              {m === 'pvp' && waiting !== undefined && (
                <span className="mt-1.5 block text-xs text-muted-foreground tabular-nums">{t(`${waiting.pvp} of 4 waiting`, `${waiting.pvp}/4 人在等`)}</span>
              )}
            </div>
            <span className={cn('grid size-5 place-items-center rounded-full border sm:col-start-2 sm:row-start-1', mode === m && 'border-primary bg-primary text-primary-foreground')} aria-hidden>
              {mode === m && <Check className="size-3" />}
            </span>
          </label>
        )
      })}
    </div>
  )
}

function LobbyScoutPicker({ picked, onPick, disabled }: {
  picked?: ScoutKind
  onPick: (kind: ScoutKind) => void
  disabled?: boolean
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {SCOUT_KINDS.map((kind) => {
        const { name, hint } = SCOUT_TOOLS[kind]
        const Icon = SCOUT_ICONS[kind]
        const active = picked === kind
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onPick(kind)}
            className={cn(
              'grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] content-start items-start gap-x-2.5 gap-y-1.5 rounded-lg border p-3 text-left transition-[background-color,border-color] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 sm:p-3.5',
              active ? 'border-primary bg-primary/10' : 'bg-card hover:bg-secondary',
            )}
          >
            <Icon className="mt-0.5 size-4 text-primary" aria-hidden />
            <div className="min-w-0">
              <span className="block text-sm font-semibold leading-tight">{name}</span>
              <span className="mt-1 block text-[13px] leading-snug text-pretty text-muted-foreground">{hint}</span>
            </div>
            <span
              className={cn(
                'grid size-5 shrink-0 place-items-center rounded-full border',
                active && 'border-primary bg-primary text-primary-foreground',
              )}
              aria-hidden
            >
              {active && <Check className="size-3" />}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function RolePicker({ role, setRole }: { role: Role; setRole: (r: Role) => void }) {
  return (
    <div role="radiogroup" aria-labelledby="pick-role" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {ROLES.map((r) => (
        <label
          key={r}
          className={cn(
            'grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5 rounded-lg border p-3 text-left transition-[background-color,border-color] duration-150 ease-out has-focus-visible:ring-2 has-focus-visible:ring-ring',
            role === r ? 'border-primary bg-primary/10' : 'bg-card hover:bg-secondary',
          )}
        >
          <input type="radio" name="bidder-role" checked={role === r} onChange={() => setRole(r)} className="sr-only" />
          <img src={ROLE_CARDS[r].art} alt="" className="size-10 shrink-0 rounded-md bg-secondary object-cover object-top" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold leading-tight">{ROLE_CARDS[r].name}</span>
            <span className="mt-1 block text-[13px] leading-snug text-pretty text-muted-foreground">{ROLE_CARDS[r].passive}</span>
          </span>
          <span
            className={cn(
              'grid size-5 shrink-0 place-items-center rounded-full border',
              role === r && 'border-primary bg-primary text-primary-foreground',
            )}
            aria-hidden
          >
            {role === r && <Check className="size-3" />}
          </span>
        </label>
      ))}
    </div>
  )
}

export default function App() {
  const { isConnected } = useAccount()
  const chain = useChainGame()
  const [mode, setMode] = useState<ChainMode>('bots')
  const { game, rules } = chain
  const syncError = chain.syncError
  useEffect(() => {
    if (!isConnected || !syncError) return
    const id = toast.error(t('Game sync interrupted', '牌桌同步暂时中断'), { description: syncError, duration: 6000 })
    return () => { toast.dismiss(id) }
  }, [isConnected, syncError])
  const tableMode = chain.tableMode ?? mode
  const [role, setRole] = useState<Role>('eye')
  const [firstPick, setFirstPick] = useState<ScoutKind>()
  const [noToolBid, setNoToolBid] = useState<{ tableId?: bigint; round: number; amount: number } | null>(null)
  const now = useNow()
  const left = game ? Math.max(0, game.deadline - now) : undefined
  const needsRelief = chain.registered === true && chain.balance !== undefined && chain.balance < RELIEF_BELOW

  const next = () => {
    setFirstPick(undefined)
    chain.dismiss()
  }
  const status = !game
    ? null
    : game.phase === 'seating'
      ? tableMode === 'pvp'
        ? t(`Waiting for players: ${game.seated} of 4 seated.`, `等待玩家：已坐 ${game.seated}/4。`)
        : t(`${game.seated} of 4 seated. Waiting for bots to fill the table.`, `已坐 ${game.seated}/4。等待机器人补位。`)
      : game.phase === 'waiting'
        ? t('Your bid is sealed. Waiting for the others.', '你的出价已密封，等其他人。')
        : game.phase === 'resolving'
          ? t('The hammer hangs.', '槌子悬在半空。')
          : game.result
            ? t('The lot is open.', '货已开箱。')
            : CLOSE_RULE[game.round - 1]
  const showBidDock = game?.phase === 'bidding' || game?.phase === 'waiting' || game?.phase === 'resolving'
  const roundNotes = game?.notes.filter((note) => (note.availableRound ?? note.round) === game.round) ?? []
  const scoutNotes = roundNotes.filter((note) => note.scout)
  const currentNotes = [
    ...scoutNotes,
    ...roundNotes.filter((note) => !note.scout && note.source === 'you'),
    ...roundNotes.filter((note) => !note.scout && note.source === 'public'),
  ]
  const highlights = new Map<number, string>()
  for (const note of scoutNotes.length ? scoutNotes : currentNotes) {
    if (note.crate) highlights.set(note.crate.slot, `${note.round}:${note.scout ?? note.source}:${note.crate.reveal}`)
  }

  const [dismissedIntel, setDismissedIntel] = useState<Record<string, string[]>>({})
  const [intelPulse, setIntelPulse] = useState(0)
  const intelRoundKey = showBidDock && game ? `${chain.tableId?.toString() ?? 'local'}:${game.round}` : null
  const noteId = (n: Note) => `${n.round}:${n.source}:${n.scout ?? ''}:${n.text}`
  const dismissedForRound = intelRoundKey ? (dismissedIntel[intelRoundKey] ?? []) : []
  const freshIntel = intelRoundKey ? currentNotes.filter((n) => !dismissedForRound.includes(noteId(n))) : []
  const spotlightKey = intelRoundKey && freshIntel.length > 0 ? `${intelRoundKey}:${freshIntel.map(noteId).join('|')}` : null

  const chipAmount = (chain.registered ? chain.balance : chain.grant)?.toLocaleString(lang)
  const chips = isConnected && chipAmount !== undefined && (
    <span className="text-sm font-semibold tabular-nums" title={chain.registered === false ? t(`${chipAmount} chips are granted at your first seat`, `第一次入座时发放 ${chipAmount} 筹码`) : undefined}>
      {t(`${chipAmount} chips`, `${chipAmount} 筹码`)}
      {chain.tickets !== undefined && (
        <span className="ml-3" title={t('Each seat uses one ticket (1 cUSDT)', '每次入座用一张门票（1 cUSDT）')}>
          {t(`${chain.tickets} tickets`, `${chain.tickets} 张门票`)}
        </span>
      )}
    </span>
  )

  if (game && game.phase !== 'seating' && rules) {
    const canAdvance =
      !chain.wrongNetwork &&
      (game.phase === 'resolving' ||
        ((game.phase === 'bidding' || game.phase === 'waiting') && (left === 0 || game.sealed.every(Boolean))))
    const canPickTool =
      chain.scoutTools === true &&
      game.phase === 'bidding' &&
      chain.bidStage !== 'sealed' &&
      game.round < ROUNDS &&
      !game.scouted &&
      SCOUT_KINDS.some((kind) => !game.used.includes(kind))
    const pendingNoToolBid =
      canPickTool && !chain.queued && noToolBid !== null && noToolBid.tableId === chain.tableId && noToolBid.round === game.round
        ? noToolBid.amount
        : null
    const handleBid = (amount: number) => {
      if (canPickTool && !chain.queued) {
        setNoToolBid({ tableId: chain.tableId, round: game.round, amount })
        return
      }
      setNoToolBid(null)
      chain.bid(amount)
    }
    return (
      <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden">
        <SiteHeader current="play" compact>{chips}</SiteHeader>
        <main key="active-table" className="mx-auto flex min-h-0 w-full max-w-6xl flex-col gap-2 overflow-y-auto px-3 pb-2 sm:px-4">
          {chain.wrongNetwork && <WrongNetworkBanner />}
          {chain.needsAuth && !chain.wrongNetwork && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-card px-3 py-2 sm:px-4">
              <p className="text-sm">{t('Sign a decryption permit to read your private clues and previous bid.', '签署解密授权以查看你的私有线索和上一轮出价。')}</p>
              <Button size="sm" loading={chain.pendingAction === 'revealCusdt'} disabled={chain.busy} onClick={chain.revealCusdt}>
                {t('Sign permit', '签署授权')}
              </Button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm font-semibold sm:text-base">{MODE_INFO[tableMode].label}</h1>
                {chain.activeTables.length > 1 && (
                  <div className="flex items-center gap-1" role="group" aria-label={t('Switch active table', '切换进行中的牌桌')}>
                    {chain.activeTables.map((tb) => (
                      <Button
                        key={tb.id.toString()}
                        size="sm"
                        variant={tb.id === chain.tableId ? 'default' : 'outline'}
                        className="h-6 px-2 text-xs"
                        onClick={() => chain.selectTable(tb.id)}
                      >
                        #{tb.id.toString()} {MODE_INFO[tb.mode].label}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
              <p className="hidden text-sm leading-snug text-pretty text-muted-foreground sm:block">{status}</p>
            </div>
            <div className="flex items-center gap-2">
              {canAdvance && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9"
                  loading={chain.pendingAction === 'advanceRound'}
                  disabled={chain.busy}
                  onClick={chain.advanceRound}
                >
                  {game.phase === 'resolving' ? t('Finalize round', '提交结算') : t('Close round', '结束本轮')}
                </Button>
              )}
              <PlayDialog
                title={t('Table details', '牌桌详情')}
                trigger={<Button variant="secondary" className="h-9">{t('Table details', '牌桌详情')}</Button>}
              >
                <div className="space-y-3">
                  <p className="text-sm text-pretty text-muted-foreground sm:hidden">{status}</p>
                  <div className="md:hidden"><Seats game={game} compact /></div>
                  {!!game.notes.length && <IntelNotebook notes={game.notes} />}
                  <Reference feePct={rules.feePct} />
                  <nav aria-label={t('Site', '站点导航')} className="flex flex-wrap gap-2 border-t pt-3 sm:hidden">
                    <Link href="/warehouse" className={buttonVariants({ variant: 'secondary' })}>{t('My Warehouse', '我的仓库')}</Link>
                    <Link href="/leaderboard" className={buttonVariants({ variant: 'secondary' })}>{t('Leaderboard', '排行榜')}</Link>
                    <Link href="/agent" className={buttonVariants({ variant: 'secondary' })}>Agent</Link>
                    <Link href="/docs" className={buttonVariants({ variant: 'secondary' })}>{t('Rules', '规则')}</Link>
                  </nav>
                </div>
              </PlayDialog>
            </div>
          </div>
          <div className={cn(
            'grid min-h-0 flex-1 gap-2',
            showBidDock
              ? 'grid-rows-[minmax(5rem,1fr)_auto] md:grid-cols-[minmax(0,1fr)_18rem] md:grid-rows-1 md:gap-3'
              : 'grid-rows-[minmax(5rem,1fr)]',
          )}>
            <div className="flex min-h-0 min-w-0 flex-col gap-2">
              <div className="@container-size grid min-h-0 flex-1 place-items-center overflow-hidden rounded-xl border bg-card/40">
                <div className="w-full max-w-[150cqh] overflow-hidden rounded-lg max-sm:max-w-[187cqh]">
                  <div className="max-sm:mt-[-13.28%]">
                    <Scene game={game} highlights={showBidDock ? highlights : undefined} />
                  </div>
                </div>
              </div>
              <div className="hidden md:block"><Seats game={game} compact /></div>
            </div>
            {showBidDock && (
              <aside className="grid min-h-0 content-start gap-2 overflow-y-auto max-md:max-h-[min(46dvh,20rem)] md:pr-1">
                <TableIntel game={game} notes={currentNotes} pulseKey={intelPulse} />
                {game.phase === 'bidding' && chain.bidStage !== 'sealed' && game.round < ROUNDS && (
                  <ScoutControls
                    game={game}
                    scout={chain.scout}
                    scoutTools={chain.scoutTools === true}
                    queued={chain.queued === 'sampleVoucher' ? undefined : chain.queued}
                    voucher={chain.sampleVouchers && chain.sampleVouchers > 0n && game.used.includes('sample') ? {
                      count: chain.sampleVouchers,
                      selected: chain.queued === 'sampleVoucher',
                      toggle: () => chain.scout('sampleVoucher'),
                    } : undefined}
                    disabled={chain.busy || left === 0}
                  />
                )}
              </aside>
            )}
          </div>
        </main>
        {showBidDock ? (
          <BidDock
            key={`${chain.tableId}:${game.round}`}
            game={game}
            seconds={left}
            rules={rules}
            bid={handleBid}
            stage={chain.bidStage}
            error={chain.bidError}
            busy={chain.busy || chain.wrongNetwork}
            submitting={chain.pendingAction === 'bid'}
          />
        ) : game.phase === 'settled' ? (
          <footer className="mx-auto w-full max-w-6xl px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4">
            <Result game={game} next={next} feePct={rules.feePct} inventory={chain.sampleVouchers !== undefined} />
          </footer>
        ) : null}
        {spotlightKey && intelRoundKey && (
          <IntelSpotlight
            key={spotlightKey}
            round={game.round}
            notes={freshIntel}
            onDismiss={() => {
              const ids = freshIntel.map(noteId)
              setDismissedIntel((prev) => ({
                ...prev,
                [intelRoundKey]: Array.from(new Set([...(prev[intelRoundKey] ?? []), ...ids])),
              }))
              setIntelPulse((count) => count + 1)
            }}
          />
        )}
        <Dialog.Root open={pendingNoToolBid !== null} onOpenChange={(open) => { if (!open) setNoToolBid(null) }}>
          <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 z-30 bg-black/65" />
            <Dialog.Popup className="fixed inset-x-4 top-1/2 z-40 mx-auto max-w-md -translate-y-1/2 rounded-xl border bg-card p-4 shadow-lg sm:p-5">
              <div className="mb-2 flex items-center justify-between gap-3">
                <Dialog.Title className="text-lg font-semibold text-balance">
                  {t('No tool selected for next round', '尚未选择下一轮情报道具')}
                </Dialog.Title>
                <Dialog.Close render={<Button variant="ghost" size="icon-lg" aria-label={t('Close', '关闭')} />}>
                  <X aria-hidden />
                </Dialog.Close>
              </div>
              <p className="text-sm leading-relaxed text-pretty text-muted-foreground">
                {t(
                  'Tools are free and bundled into this bid transaction. Do you want to pick one first, or seal your bid without a tool?',
                  '情报道具免费，且随本次出价一并提交、不额外消耗交易。要先选一件道具，还是直接密封出价？',
                )}
              </p>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    const amount = pendingNoToolBid!
                    setNoToolBid(null)
                    chain.bid(amount)
                  }}
                >
                  {t('Bid without a tool', '不用道具，直接出价')}
                </Button>
                <Button
                  onClick={() => {
                    setNoToolBid(null)
                    document.getElementById('scout-tools')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                  }}
                >
                  {t('Pick a tool first', '先去选道具')}
                </Button>
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
    )
  }

  return (
    <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden">
      <SiteHeader current="play">{chips}</SiteHeader>
      <main key="auction-lobby" className={cn('mx-auto min-h-0 w-full max-w-6xl overflow-y-auto px-4 pb-4', game && 'flex flex-col')}>
        {chain.wrongNetwork && <div className="mb-3"><WrongNetworkBanner /></div>}
        {game ? (() => {
          const mySeat = game.seats[game.me]
          const myRoleCard = mySeat && mySeat.role !== 'none' ? ROLE_CARDS[mySeat.role] : undefined
          return (
            <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-[minmax(0,1fr)_19rem]">
              <div className="flex min-h-0 min-w-0 flex-col gap-2.5">
                <div className="@container-size relative grid min-h-52 flex-1 place-items-center overflow-hidden rounded-xl border bg-card/40">
                  <div className="w-full max-w-[150cqh] overflow-hidden rounded-lg">
                    <Scene game={null} />
                  </div>
                </div>
                <Seats game={game} compact tableMode={tableMode} />
              </div>
              <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto md:pr-0.5">
                <section className="rounded-xl border bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-primary">{MODE_INFO[tableMode].label}</p>
                    {chain.activeTables.length > 1 && (
                      <div className="flex items-center gap-1" role="group" aria-label={t('Switch active table', '切换进行中的牌桌')}>
                        {chain.activeTables.map((tb) => (
                          <Button
                            key={tb.id.toString()}
                            size="sm"
                            variant={tb.id === chain.tableId ? 'default' : 'outline'}
                            className="h-7 px-2 text-xs"
                            onClick={() => chain.selectTable(tb.id)}
                          >
                            #{tb.id.toString()}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <h1 className="font-display text-2xl sm:text-3xl">{t('Waiting for the table', '等待开局')}</h1>
                    <span className="font-display text-lg tabular-nums text-primary">{game.seated}/4</span>
                  </div>
                  <div className="mt-3 grid grid-cols-4 gap-1.5" aria-hidden>
                    {[0, 1, 2, 3].map((slot) => (
                      <span
                        key={slot}
                        className={cn(
                          'h-1.5 rounded-full transition-[background-color,opacity] duration-300',
                          slot < game.seated
                            ? 'bg-primary'
                            : slot === game.seated
                              ? 'bg-primary/35 motion-safe:animate-pulse'
                              : 'bg-secondary',
                        )}
                      />
                    ))}
                  </div>
                  <p role="status" className="mt-2.5 text-sm text-pretty text-muted-foreground">{status}</p>
                </section>

                {myRoleCard && (
                  <section className="rounded-xl border bg-card p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold">{t('Your role', '本局角色')}</h2>
                      <span className="text-xs text-muted-foreground">{myRoleCard.when}</span>
                    </div>
                    <div className="mt-3 flex items-start gap-3">
                      <img src={myRoleCard.art} alt="" className="size-12 shrink-0 rounded-lg bg-secondary object-cover object-top" />
                      <div className="min-w-0">
                        <div className="font-semibold leading-tight">{myRoleCard.name}</div>
                        <p className="mt-1 text-[13px] leading-snug text-pretty text-muted-foreground">{myRoleCard.passive}</p>
                      </div>
                    </div>
                    {firstPick && (
                      <div className="mt-3 border-t pt-3">
                        <div className="text-xs text-muted-foreground">{t('Round-1 tool', '首轮情报道具')}</div>
                        <div className="mt-0.5 text-sm font-semibold">{SCOUT_TOOLS[firstPick].name}</div>
                        <p className="mt-0.5 text-[13px] leading-snug text-pretty text-muted-foreground">{SCOUT_TOOLS[firstPick].hint}</p>
                      </div>
                    )}
                  </section>
                )}

                <Reference feePct={rules?.feePct} />
              </aside>
            </div>
          )
        })() : (
          <>
            <h1 className="mb-4 pt-2 font-display text-3xl text-balance sm:mb-5 sm:pt-4 sm:text-5xl">
              {t('Auction lobby', '拍卖大厅')}
            </h1>
            <div className="space-y-6">
              <section aria-labelledby="pick-table">
                <h2 id="pick-table" className="mb-2.5 text-lg font-semibold">{t('Choose a table', '选择牌桌')}</h2>
                <ModePicker mode={mode} setMode={setMode} waiting={isConnected ? chain.waiting : undefined} />
              </section>
              <section aria-labelledby="pick-role" className="border-t pt-5">
                <h2 id="pick-role" className="text-lg font-semibold">{t('Choose a role', '选择角色')}</h2>
                <p className="mt-1 mb-3 text-sm text-pretty text-muted-foreground">{t('Everyone sees your role. Its clues are private to you.', '角色公开，角色提供的线索只有你能看到。')}</p>
                <RolePicker role={role} setRole={setRole} />
              </section>
              {chain.scoutTools !== false && (
                <section aria-labelledby="pick-scout" className="border-t pt-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 id="pick-scout" className="text-lg font-semibold">{t('Tool before round 1', '首轮情报道具')}</h2>
                    <span className="text-[13px] text-muted-foreground">
                      {firstPick
                        ? t(`Selected: ${SCOUT_TOOLS[firstPick].name} (click again to clear)`, `已选：${SCOUT_TOOLS[firstPick].name}（再点一次可取消）`)
                        : t('Optional · free · private to you', '自选一件 · 免费 · 结果仅你可见')}
                    </span>
                  </div>
                  <p className="mt-1 mb-3 text-sm text-pretty text-muted-foreground">
                    {t('Bring one tool into round 1 for an extra private clue as soon as the lot seals.', '入座时可免费带一件情报道具，封仓后开局立刻获得额外私有线索。')}
                  </p>
                  <LobbyScoutPicker
                    picked={firstPick}
                    onPick={(kind) => setFirstPick((current) => current === kind ? undefined : kind)}
                    disabled={chain.busy}
                  />
                </section>
              )}
              <Reference feePct={rules?.feePct} />
            </div>
          </>
        )}
      </main>
      <footer className="border-t bg-card pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:gap-3 sm:py-3">
          <div className="min-w-32 flex-1 space-y-0.5">
            <p className="text-sm text-pretty text-muted-foreground">
              {game
                ? t(`Leave before the table fills to recover your ticket and ${STAKE}-chip stake.`, `坐满前离座，门票和 ${STAKE} 筹码押金会退回。`)
                : firstPick
                  ? t(
                      `A seat uses 1 ticket and locks a ${STAKE}-chip stake. Round-1 tool: ${SCOUT_TOOLS[firstPick].name}.`,
                      `入座消耗 1 张门票，锁定 ${STAKE} 筹码押金。已选首轮道具：${SCOUT_TOOLS[firstPick].name}。`,
                    )
                  : t(`A seat uses 1 ticket and locks a ${STAKE}-chip stake.`, `入座消耗 1 张门票，并锁定 ${STAKE} 筹码作为押金。`)}
            </p>
            <p className="text-xs text-muted-foreground">
              This project is not audited, endorsed or operated by Zama. Use at your own risk.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {game ? (
              <Button size="lg" variant="secondary" className="h-10" loading={chain.pendingAction === 'leaveSeat'} disabled={chain.busy || chain.wrongNetwork} onClick={chain.leaveSeat}>
                {t('Leave seat', '离座')}
              </Button>
            ) : !isConnected ? (
              <ConnectButton label={t('Connect a wallet to sit', '连接钱包入座')} />
            ) : (
              <>
                <TicketsDialog chain={chain} />
                {chain.tickets !== 0 && (
                  needsRelief ? (
                    <Button size="lg" className="h-10" loading={chain.pendingAction === 'claimRelief'} disabled={chain.busy || chain.wrongNetwork} onClick={chain.claimRelief}>
                      {t(`Claim ${STAKE} relief chips`, `领取 ${STAKE} 救济筹码`)}
                    </Button>
                  ) : (
                    <Button size="lg" className="h-10 px-3" loading={chain.pendingAction === 'join'} disabled={chain.busy || chain.wrongNetwork || chain.tickets === undefined} onClick={() => chain.join(mode, role, firstPick)}>
                      {t('Take a seat as', '入座：')} {ROLE_CARDS[role as Exclude<Role, 'none'>].name}
                      <ArrowRight aria-hidden />
                    </Button>
                  )
                )}
              </>
            )}
          </div>
        </div>
      </footer>
    </div>
  )
}
