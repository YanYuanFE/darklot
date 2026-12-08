import { ConnectButton } from '@rainbow-me/rainbowkit'
import { ArrowRight, Check, Coins, PackageOpen, RefreshCw, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Address } from 'viem'
import { useAccount, useSwitchChain } from 'wagmi'
import { sepolia } from 'wagmi/chains'
import { sampleVoucherRecipe } from '@/chain/inventory.ts'
import { useWarehouse, type Collectible, type WarehouseAction } from '@/chain/useWarehouse.ts'
import { TIER_COLOR } from '@/components/Scene.tsx'
import { SiteHeader } from '@/components/SiteHeader.tsx'
import { Button, buttonVariants } from '@/components/ui/button.tsx'
import { SLOTS, TIER_NAMES, itemKind, itemName } from '@/game/engine.ts'
import { lang, t } from '@/i18n.ts'
import { cn } from '@/lib/utils'
import { Link } from '@/components/Link'

const format = new Intl.NumberFormat(lang)
const chips = (value: number | bigint) => t(`${format.format(value)} chips`, `${format.format(value)} 筹码`)
const lotName = (id: bigint) => t(`Lot #${id}`, `第 ${id} 号仓`)
const eligible = (item: Collectible) => item.tier === sampleVoucherRecipe.tier && !item.fake

function ItemCard({ item, selected, disabled, toggle }: {
  item: Collectible; selected: boolean; disabled: boolean; toggle: () => void
}) {
  const color = TIER_COLOR[item.tier]
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={toggle}
      className={cn(
        'group flex h-full w-full flex-col overflow-hidden rounded-lg border bg-card text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        selected ? 'border-primary ring-1 ring-primary/55' : 'enabled:hover:border-primary/55',
      )}
    >
      <div
        className="relative grid aspect-[4/3] w-full place-items-center overflow-hidden"
        style={{ background: `radial-gradient(ellipse at 50% 60%, ${color}2c, transparent 73%), #0e1b24` }}
      >
        <img
          src={`/art/item-${item.tier}-${itemKind(item)}.png`}
          alt=""
          loading="lazy"
          className="size-[72%] object-contain drop-shadow-lg motion-safe:transition-transform motion-safe:group-hover:-translate-y-1"
        />
        <span className={cn(
          'absolute right-2.5 top-2.5 grid size-5 place-items-center rounded border',
          selected ? 'border-primary bg-primary text-primary-foreground' : 'border-foreground/30 bg-background/50',
        )} aria-hidden>
          {selected && <Check className="size-3.5" />}
        </span>
      </div>
      <div className="flex w-full flex-1 flex-col gap-1 px-3 py-2.5 sm:px-4">
        <div className="flex flex-wrap gap-x-2 text-xs">
          <span className="font-semibold" style={{ color }}>{TIER_NAMES[item.tier]}</span>
          <span className={item.fake ? 'text-[#ec907e]' : 'text-muted-foreground'}>
            {item.fake ? t('Forgery', '赝品') : t('Genuine', '真品')}
          </span>
        </div>
        <span className="font-semibold leading-tight">{itemName(item)}</span>
        <div className="mt-auto flex flex-wrap items-baseline justify-between gap-x-2 pt-2 text-xs">
          <span className="text-muted-foreground">{lotName(item.lotId)} · {t(`Crate ${item.slot + 1}`, `${item.slot + 1} 号箱`)}</span>
          <span className="whitespace-nowrap font-semibold tabular-nums text-primary">{chips(item.value)}</span>
        </div>
      </div>
    </button>
  )
}

function WarehouseAccount({ user }: { user: Address }) {
  const { warehouse, transaction } = useWarehouse(user)
  const { chainId } = useAccount()
  const { switchChain, isPending: switching, error: switchError } = useSwitchChain()
  const [selected, setSelected] = useState<bigint[]>([])
  const { data, isPending, isFetching, isError, refetch } = warehouse
  const wrongNetwork = chainId !== sepolia.id
  const locked = transaction.isPending || wrongNetwork || isError
  const picked = data?.items.filter((item) => selected.includes(item.id)) ?? []
  const proceeds = picked.reduce((sum, item) => sum + item.value, 0)
  const canRedeem = picked.length === sampleVoucherRecipe.count && picked.every(eligible)

  function submit(action: WarehouseAction) {
    transaction.mutate(action, {
      onSuccess: () => {
        if (action.kind !== 'claim') setSelected([])
      },
    })
  }

  const action = transaction.variables?.kind
  const message = transaction.isPending
    ? t('Confirm in your wallet and wait for Sepolia.', '请在钱包确认，等待 Sepolia 上链。')
    : action === 'claim'
      ? t('Collectibles added to your warehouse.', '藏品已入库。')
      : action === 'sell'
        ? t('Sold. Chips added to your balance.', '藏品已出售，筹码已到账。')
        : t('Sample Voucher added to your warehouse.', '随机抽检券已到账。')
  const feedback = transaction.isError ? (
    <p role="alert" className="text-sm text-[#ec907e]">
      {(transaction.error as { shortMessage?: string }).shortMessage ?? transaction.error.message.split('\n')[0]}
    </p>
  ) : action && <p role="status" className="text-sm text-muted-foreground">{message}</p>

  return (
    <div className="grid gap-5">
      {data && (
        <dl className="grid grid-cols-3 divide-x rounded-lg border bg-card">
          {([
            [t('Collectibles', '在库藏品'), data.items.length],
            [t('Chip balance', '可用筹码'), data.balance],
            [t('Sample Vouchers', '随机抽检券'), data.vouchers],
          ] as const).map(([label, count]) => (
            <div key={label} className="min-w-0 px-3 py-3 sm:px-5">
              <dt className="text-sm leading-tight text-muted-foreground">{label}</dt>
              <dd className="mt-1 break-all font-display text-2xl leading-tight tabular-nums sm:text-3xl">{format.format(count)}</dd>
            </div>
          ))}
        </dl>
      )}

      {wrongNetwork && data && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-card px-4 py-3">
          <p className="text-sm">{t('Switch to Sepolia to manage your collectibles.', '切换到 Sepolia 后即可管理藏品。')}</p>
          <Button variant="secondary" disabled={switching} onClick={() => switchChain({ chainId: sepolia.id })}>
            {switching ? t('Switching…', '正在切换…') : t('Switch to Sepolia', '切换到 Sepolia')}
          </Button>
          {switchError && <p role="alert" className="basis-full text-sm text-[#ec907e]">{switchError.message.split('\n')[0]}</p>}
        </div>
      )}

      {data?.pendingLots.length ? (
        <section aria-labelledby="pending-lots" className="rounded-lg border border-primary/30 bg-card px-4 py-4 sm:px-5">
          <h2 id="pending-lots" className="mb-2 flex items-center gap-2 font-semibold">
            <PackageOpen className="size-4 text-primary" aria-hidden /> {t('Ready to claim', '待领取')}
          </h2>
          <ul className="divide-y">
            {data.pendingLots.map(({ id, value }) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-medium">{lotName(id)}</p>
                  <p className="text-sm text-muted-foreground">{t(`${SLOTS} collectibles · worth ${chips(value)}`, `${SLOTS} 件藏品 · 价值 ${chips(value)}`)}</p>
                </div>
                <Button disabled={locked} onClick={() => submit({ kind: 'claim', lotId: id })}>
                  {transaction.isPending && transaction.variables?.kind === 'claim' && transaction.variables.lotId === id
                    ? t('Claiming…', '正在领取…')
                    : t('Claim lot', '领取整仓')}
                </Button>
              </li>
            ))}
          </ul>
          {action === 'claim' && feedback}
        </section>
      ) : action === 'claim' && <div className="rounded-lg border bg-card px-4 py-3">{feedback}</div>}

      <section aria-labelledby="collectibles" aria-busy={isPending || undefined}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b pb-2">
          <h2 id="collectibles" className="text-xl font-semibold">{t('Collectibles', '藏品')}</h2>
          <Button variant="ghost" disabled={isFetching || transaction.isPending} onClick={() => void refetch()}>
            <RefreshCw className={cn('size-3.5', isFetching && 'motion-safe:animate-spin')} />
            {t('Refresh', '刷新')}
          </Button>
        </div>
        {isError && (
          <p role="alert" className="mb-3 rounded-lg border border-destructive/40 bg-card p-3 text-sm">
            {t('Could not load the warehouse from Sepolia. Try refreshing.', '暂时无法从 Sepolia 读取仓库，请刷新重试。')}
          </p>
        )}
        {isPending && <p role="status" className="rounded-lg border bg-card p-5 text-muted-foreground">{t('Loading warehouse…', '正在读取仓库…')}</p>}
        {data === null && (
          <div className="rounded-lg border bg-card p-5">
            <p className="font-semibold">{t('The current Sepolia contract has no warehouse yet.', '当前 Sepolia 合约尚未启用仓库。')}</p>
            <Link href="/play" className={buttonVariants({ variant: 'link', className: 'mt-2 px-0' })}>
              {t('Back to the auction', '回到拍卖大厅')} <ArrowRight />
            </Link>
          </div>
        )}
        {data && !data.items.length && (
          <div className="rounded-lg border bg-card p-5">
            <p className="font-semibold">{t('No collectibles in storage yet.', '仓库里还没有藏品。')}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {data.pendingLots.length
                ? t('Claim a lot above to store its collectibles here.', '领取上方的整仓，即可把藏品放进这里。')
                : t('Win a lot at auction to start your collection.', '在拍卖中赢下一仓货，就可以开始收藏。')}
            </p>
            {!data.pendingLots.length && (
              <Link href="/play" className={buttonVariants({ variant: 'link', className: 'mt-2 px-0' })}>
                {t('Go to the auction', '前往拍卖大厅')} <ArrowRight />
              </Link>
            )}
          </div>
        )}
        {data && (data.items.length > 0 || action === 'sell' || action === 'redeem') && (
          <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_16rem] lg:grid-cols-[minmax(0,1fr)_18rem]">
            <ul className="grid min-w-0 grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
              {data.items.map((item) => (
                <li key={item.id}>
                  <ItemCard
                    item={item}
                    selected={selected.includes(item.id)}
                    disabled={transaction.isPending}
                    toggle={() => setSelected((ids) => ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id])}
                  />
                </li>
              ))}
            </ul>
            <aside className="grid gap-3 rounded-lg border bg-card p-4 md:sticky md:top-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">{t('Manage selection', '处理选中藏品')}</h3>
                <span aria-live="polite" className="text-sm tabular-nums text-muted-foreground">{t(`${picked.length} selected`, `已选 ${picked.length} 件`)}</span>
              </div>
              <Button size="lg" disabled={locked || !picked.length} onClick={() => submit({ kind: 'sell', itemIds: picked.map(({ id }) => id) })}>
                <Coins /> {picked.length ? t(`Sell for ${chips(proceeds)}`, `出售 · ${chips(proceeds)}`) : t('Sell to the house', '出售给系统')}
              </Button>
              <div className="grid gap-2 border-t pt-3">
                <Button variant="secondary" size="lg" disabled={locked || !canRedeem} onClick={() => submit({ kind: 'redeem', itemIds: picked.map(({ id }) => id) })}>
                  <Search /> {t('Redeem Sample Voucher', '兑换随机抽检券')}
                </Button>
                <p className="text-sm leading-snug text-muted-foreground">
                  {t('Select 3 genuine Rare items for 1 voucher. Use it to repeat Random Sample at a table.', '用 3 件稀有真品换 1 张券，可在同一桌再用一次随机抽检。')}
                </p>
              </div>
              {action !== 'claim' && feedback}
            </aside>
          </div>
        )}
      </section>
    </div>
  )
}

export function Warehouse() {
  const { address, isConnected, isConnecting, isReconnecting } = useAccount()
  useEffect(() => { window.scrollTo(0, 0) }, [])

  return (
    <>
      <SiteHeader current="warehouse" />
      <main className="mx-auto grid max-w-6xl gap-5 px-4 pb-12">
        <div className="relative isolate flex min-h-40 flex-col justify-end overflow-hidden rounded-lg border border-primary/25 bg-card px-5 py-5 sm:min-h-48 sm:px-8 sm:py-6">
          <img src="/art/warehouse.jpg" alt="" className="absolute inset-0 -z-20 size-full object-cover object-[center_56%]" />
          <div className="absolute inset-0 -z-10 bg-linear-to-r from-[#0e1b24] via-[#0e1b24]/85 to-[#0e1b24]/20" />
          <h1 className="font-display text-4xl leading-tight text-foreground sm:text-5xl">{t('My Warehouse', '我的仓库')}</h1>
          <p className="mt-1 text-sm text-foreground/80 sm:text-base">{t('Claim, keep, sell, or redeem the collectibles you win.', '领取拍下的藏品，留作收藏、出售换筹码，或兑换道具。')}</p>
        </div>
        {isConnected && address ? (
          <WarehouseAccount key={address} user={address} />
        ) : (
          <section className="flex flex-wrap items-center gap-4 rounded-lg border bg-card p-4 sm:p-5">
            <PackageOpen className="size-9 text-primary" aria-hidden />
            <p className="min-w-48 flex-1 text-muted-foreground">
              {isConnecting || isReconnecting ? t('Connecting wallet…', '正在连接钱包…') : t('Connect your wallet to view your lots and collectibles.', '连接钱包，查看你拍下的整仓和藏品。')}
            </p>
            <ConnectButton label={t('Connect wallet', '连接钱包')} />
          </section>
        )}
      </main>
    </>
  )
}
