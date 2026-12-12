import { ConnectButton } from '@rainbow-me/rainbowkit'
import { ArrowRight, Check, Coins, Package, PackageOpen, RefreshCw, Search, Ticket, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Address } from 'viem'
import { useAccount, useSwitchChain } from 'wagmi'
import { sepolia } from 'wagmi/chains'
import { sampleVoucherRecipe } from '@/chain/inventory.ts'
import { useWarehouse, type Collectible, type WarehouseAction } from '@/chain/useWarehouse.ts'
import { itemArt, TIER_COLOR } from '@/game/content.ts'
import { SiteFooter } from '@/components/SiteFooter.tsx'
import { SiteHeader } from '@/components/SiteHeader.tsx'
import { Button, buttonVariants } from '@/components/ui/button.tsx'
import { SLOTS, TIER_NAMES, itemName } from '@/game/engine.ts'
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
        'flex h-full w-full flex-col overflow-hidden rounded-lg border bg-card text-left transition-[border-color,box-shadow] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        selected ? 'border-primary ring-1 ring-primary/55' : 'enabled:hover:border-primary/55',
      )}
    >
      <div className="relative grid aspect-[4/3] w-full place-items-center overflow-hidden border-b bg-background/60">
        <img
          src={itemArt(item)}
          alt=""
          loading="lazy"
          className="size-[76%] object-contain drop-shadow-lg"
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
  const allSelected = Boolean(data && data.items.length > 0 && picked.length === data.items.length)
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
    <div className="grid gap-6">
      {data && (
        <dl className="grid grid-cols-3 divide-x overflow-hidden rounded-xl border bg-card">
          {([
            [t('Collectibles', '在库藏品'), data.items.length, Package],
            [t('Chip balance', '可用筹码'), data.balance, Coins],
            [t('Sample Vouchers', '随机抽检券'), data.vouchers, Ticket],
          ] as const).map(([label, count, Icon]) => (
            <div key={label} className="grid min-w-0 gap-2 px-3 py-3 sm:px-5 sm:py-4">
              <dt className="flex flex-col items-start gap-1.5 text-xs font-medium leading-tight text-muted-foreground sm:flex-row sm:items-center sm:gap-2 sm:text-sm">
                <Icon className="size-4 shrink-0 text-primary" aria-hidden /> {label}
              </dt>
              <dd className="self-end font-display text-2xl leading-tight tabular-nums wrap-anywhere sm:text-3xl">{format.format(count)}</dd>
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
        <section aria-labelledby="pending-lots" className="rounded-xl border border-primary/30 bg-card px-4 py-4 sm:px-5">
          <h2 id="pending-lots" className="mb-2 flex items-center gap-2 text-lg font-semibold">
            <PackageOpen className="size-4 text-primary" aria-hidden /> {t('Ready to claim', '待领取')}
          </h2>
          <ul className="divide-y">
            {data.pendingLots.map(({ id, value }) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-medium">{lotName(id)}</p>
                  <p className="text-sm text-muted-foreground">{t(`${SLOTS} collectibles · worth ${chips(value)}`, `${SLOTS} 件藏品 · 价值 ${chips(value)}`)}</p>
                </div>
                <Button
                  className="h-9"
                  loading={transaction.isPending && transaction.variables?.kind === 'claim' && transaction.variables.lotId === id}
                  disabled={locked}
                  onClick={() => submit({ kind: 'claim', lotId: id })}
                >
                  {t('Claim lot', '领取整仓')}
                </Button>
              </li>
            ))}
          </ul>
          {action === 'claim' && feedback}
        </section>
      ) : action === 'claim' && <div className="rounded-lg border bg-card px-4 py-3">{feedback}</div>}

      <section aria-labelledby="collectibles" aria-busy={isPending || undefined}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b pb-2">
          <h2 id="collectibles" className="text-xl font-semibold">
            {t('Collectibles', '藏品')}
            {data && data.items.length > 0 && (
              <span className="ml-2 text-sm font-normal tabular-nums text-muted-foreground">({data.items.length})</span>
            )}
          </h2>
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
          <div className="flex flex-col items-center gap-3 rounded-xl border bg-card px-4 py-6 text-center sm:py-8">
            <img src="/art/optimized/crate-open.webp" alt="" className="size-20 object-contain sm:size-24" />
            <div>
              <p className="text-lg font-semibold">{t('No collectibles yet', '还没有藏品')}</p>
              <p className="mt-1 text-sm text-pretty text-muted-foreground">
                {data.pendingLots.length
                  ? t('Claim a lot above to store its collectibles here.', '领取上方的整仓，即可把藏品放进这里。')
                  : t('Win a lot at auction to start your collection.', '在拍卖中赢下一仓货，就可以开始收藏。')}
              </p>
            </div>
            {!data.pendingLots.length && <Link href="/play" className={buttonVariants({ size: 'lg' })}>
              {t('Go to the auction', '前往拍卖大厅')} <ArrowRight aria-hidden />
            </Link>}
          </div>
        )}
        {data && (data.items.length > 0 || action === 'sell' || action === 'redeem') && (
          <div className="space-y-4">
            <div
              aria-labelledby="selection-h"
              className="sticky top-2 z-10 rounded-xl border bg-card/95 p-3 shadow-lg backdrop-blur-md sm:px-4 sm:py-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <span id="selection-h" className="sr-only">{t('Manage selection', '处理选中藏品')}</span>
                  {data.items.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 px-3"
                      disabled={transaction.isPending}
                      onClick={() => setSelected(allSelected ? [] : data.items.map((item) => item.id))}
                    >
                      <Check className={cn('size-3.5', !allSelected && 'opacity-45')} aria-hidden />
                      {allSelected ? t('Deselect all', '取消全选') : t('Select all', '全选')}
                    </Button>
                  )}
                  {picked.length > 0 && !allSelected && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-9 px-2.5 text-muted-foreground"
                      disabled={transaction.isPending}
                      onClick={() => setSelected([])}
                    >
                      {t('Clear', '清空')}
                    </Button>
                  )}
                  <p aria-live="polite" className="text-sm tabular-nums text-muted-foreground">
                    {picked.length ? (
                      <>
                        {t(`${picked.length} selected`, `已选 ${picked.length} 件`)}
                        {' · '}
                        <strong className="font-semibold text-primary">{chips(proceeds)}</strong>
                      </>
                    ) : (
                      t('Select collectibles to sell or redeem (3 genuine Rare → 1 voucher).', '点击藏品多选，支持批量出售或用 3 件稀有真品兑换 1 张抽检券。')
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
                  <Button
                    size="lg"
                    className="h-9 px-3.5 max-sm:flex-1"
                    loading={transaction.isPending && action === 'sell'}
                    disabled={locked || !picked.length}
                    onClick={() => submit({ kind: 'sell', itemIds: picked.map(({ id }) => id) })}
                  >
                    <Coins aria-hidden />
                    {picked.length
                      ? t(`Sell (${chips(proceeds)})`, `出售给系统（${chips(proceeds)}）`)
                      : t('Sell to the house', '出售给系统')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="lg"
                    className="h-9 px-3.5 max-sm:flex-1"
                    title={t('Select 3 genuine Rare items for 1 Sample Voucher.', '选中 3 件稀有真品可兑换 1 张随机抽检券。')}
                    loading={transaction.isPending && action === 'redeem'}
                    disabled={locked || !canRedeem}
                    onClick={() => submit({ kind: 'redeem', itemIds: picked.map(({ id }) => id) })}
                  >
                    <Search aria-hidden />
                    {t('Redeem Voucher (3 Rare)', '兑换随机抽检券（3件稀有真品）')}
                  </Button>
                </div>
              </div>
              {action !== 'claim' && feedback && <div className="mt-2.5 border-t pt-2">{feedback}</div>}
            </div>

            {data.items.length > 0 && (
              <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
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
            )}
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
    <div className="flex min-h-svh flex-col">
      <SiteHeader current="warehouse" />
      <main className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-5 px-4 pb-12 pt-2 sm:gap-6 sm:pt-5">
        <div>
          <h1 className="font-display text-3xl text-balance sm:text-5xl">{t('My Warehouse', '我的仓库')}</h1>
          <p className="mt-2 text-pretty text-muted-foreground">{t('Claim the collectibles you win, then keep, sell, or redeem them.', '领取拍下的藏品，留作收藏、出售换筹码，或兑换道具。')}</p>
        </div>
        {isConnected && address ? (
          <WarehouseAccount key={address} user={address} />
        ) : (
          <section aria-labelledby="warehouse-connect" className="grid items-center justify-items-start gap-4 rounded-xl border bg-card px-4 py-5 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:p-6">
            <span className="grid size-11 place-items-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
              <Wallet className="size-5" aria-hidden />
            </span>
            <div>
              <h2 id="warehouse-connect" className="text-lg font-semibold">{t('Connect your wallet', '连接钱包')}</h2>
              <p className="mt-1 text-sm text-pretty text-muted-foreground">
                {isConnecting || isReconnecting ? t('Connecting wallet…', '正在连接钱包…') : t('Use the wallet you bid with to see your lots and collectibles.', '用参与竞拍的钱包查看整仓和藏品。')}
              </p>
            </div>
            <ConnectButton label={t('Connect wallet', '连接钱包')} chainStatus="icon" />
          </section>
        )}
      </main>
      <SiteFooter />
    </div>
  )
}
