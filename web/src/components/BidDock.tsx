import { Clock3, Gavel, Lock } from 'lucide-react'
import { useState } from 'react'
import type { BidStage } from '@/chain/useChainGame.ts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { BID_CAP, ROUNDS, bidCost, clampBid } from '@/game/engine.ts'
import type { Game } from '@/game/useGame.ts'
import { lang, t } from '@/i18n.ts'
import { cn } from '@/lib/utils'

const format = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 })
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

const BID_STATUS = {
  encrypting: t('Encrypting your bid…', '正在加密出价…'),
  wallet: t('Confirm in your wallet', '请在钱包确认'),
  broadcast: t('Broadcast · waiting for confirmation', '已广播，等待上链'),
  sealed: t('Bid sealed · waiting for other seats', '已封标，等待其他席位'),
  failed: t('Bid failed.', '出价失败。'),
} satisfies Record<BidStage, string>

export function BidDock({ game, seconds, chain, bid, stage, error, busy }: {
  game: Game
  seconds?: number
  chain: boolean
  bid: (amount: number) => void
  stage?: BidStage
  error?: string | null
  busy: boolean
}) {
  const floor = game.bids[game.me]
  const [draft, setDraft] = useState<string>()
  const raw = draft ?? String(floor)
  const amount = /^\d+$/.test(raw) ? Number(raw) : NaN
  const valid = Number.isSafeInteger(amount) && amount >= floor && amount <= BID_CAP
  const sliderAmount = Number.isFinite(amount) ? clampBid(amount, floor) : floor
  const cost = chain ? Math.floor(bidCost(amount)) : bidCost(amount)
  const resolving = game.phase === 'resolving'
  const sealed = game.phase === 'waiting' || stage === 'sealed'
  const expired = seconds === 0
  const readingBid = chain && game.round > 1 && game.intelPending
  const locked = busy || expired || readingBid
  const canEdit = !resolving && !sealed
  const failed = canEdit && stage === 'failed'
  const showRange = !valid
  const range = t(`Allowed bid: ${floor}–${BID_CAP}`, `出价范围 ${floor}–${BID_CAP}`)
  const status = resolving
    ? t('Checking bids…', '正在结算出价…')
    : sealed
      ? BID_STATUS.sealed
      : expired
        ? t('Bidding time is up', '出价时间已到')
        : stage && stage !== 'failed'
          ? BID_STATUS[stage]
          : readingBid
            ? t('Reading your previous bid…', '正在读取上一轮出价…')
            : undefined

  return (
    <section
      aria-label={t('Bid controls', '出价操作')}
      className="fixed inset-x-0 bottom-0 z-20 px-0 pb-[env(safe-area-inset-bottom)] [background:var(--background)] sm:bg-transparent sm:px-4 sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto max-w-[70rem] border-t border-primary/45 bg-card px-3 py-2.5 sm:rounded-xl sm:border sm:px-5 sm:py-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
          <span className="flex items-center gap-2 font-semibold">
            <Lock className="size-3.5 text-primary" aria-hidden />
            {t(`Round ${game.round}/${ROUNDS}`, `第 ${game.round}/${ROUNDS} 轮`)}
          </span>
          {seconds !== undefined && !resolving ? (
            <span
              aria-label={t('Time remaining', '剩余时间')}
              className={cn('flex items-center gap-1.5 font-display tabular-nums', seconds <= 10 ? 'text-primary' : 'text-foreground')}
            >
              <Clock3 className="size-3.5" aria-hidden /> {clock(seconds)}
            </span>
          ) : !chain && !resolving && (
            <span className="text-xs text-muted-foreground">{t('Untimed practice', '练习不限时')}</span>
          )}
        </div>

        {canEdit ? (
          <form
            className="grid items-center gap-x-5 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(18rem,1fr)]"
            onSubmit={(event) => {
              event.preventDefault()
              if (valid && !locked) bid(amount)
            }}
          >
            <div className="flex min-w-0 items-stretch gap-1.5 sm:col-start-2 sm:row-start-1 sm:gap-2 sm:justify-self-end">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md border border-input bg-background px-2 focus-within:border-primary sm:flex-none sm:gap-2 sm:px-3">
                <label htmlFor="bid-amount" className="shrink-0 text-xs text-muted-foreground">{t('Bid', '出价')}</label>
                <Input
                  id="bid-amount"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={raw}
                  title={range}
                  aria-invalid={showRange || undefined}
                  aria-describedby="bid-cost"
                  disabled={locked}
                  onChange={(event) => setDraft(event.target.value)}
                  className="h-10 w-full rounded-none border-0 !bg-transparent px-0 font-display !text-base tabular-nums focus-visible:ring-0 sm:w-14"
                />
              </div>
              {[10, 25].map((step) => (
                <Button
                  key={step}
                  type="button"
                  variant="secondary"
                  className="h-11 min-w-10 px-2 tabular-nums sm:min-w-11"
                  aria-label={t(`Add ${step} chips`, `加 ${step} 筹码`)}
                  disabled={locked || sliderAmount === BID_CAP}
                  onClick={() => setDraft(String(clampBid(sliderAmount + step, floor)))}
                >
                  +{step}
                </Button>
              ))}
              <Button
                type="submit"
                className="h-11 px-3 font-semibold sm:px-5"
                disabled={locked || !valid}
              >
                <Gavel className="hidden size-4 sm:block" /> {t('Seal bid', '密封出价')}
              </Button>
            </div>
            <div className="space-y-1.5 sm:col-start-1 sm:row-start-1">
              <div id="bid-cost" className="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
                {showRange ? (
                  <span className="text-[#ec907e]">{range}</span>
                ) : (
                  <>
                    <span className="text-muted-foreground">{t('Pay if won (fee included)', '成交需付（含佣金）')}</span>
                    <strong className="tabular-nums text-primary">{t(`${format.format(cost)} chips`, `${format.format(cost)} 筹码`)}</strong>
                  </>
                )}
              </div>
              {floor < BID_CAP && (
                <Slider
                  aria-label={t('Adjust your bid', '调节出价')}
                  value={[sliderAmount]}
                  min={floor}
                  max={BID_CAP}
                  step={1}
                  disabled={locked}
                  onValueChange={(value) => setDraft(String(Array.isArray(value) ? value[0] : value))}
                  className="px-0.5"
                />
              )}
            </div>
          </form>
        ) : null}

        {failed ? (
          <p role="alert" className="mt-1 max-h-12 overflow-auto text-sm text-[#ec907e]">
            {BID_STATUS.failed} {expired && t('Bidding is closed. ', '出价时间已到。')}{error}
          </p>
        ) : status && (
          <p role="status" className={cn('text-sm text-muted-foreground', canEdit && 'mt-1')}>
            {status}
          </p>
        )}
      </div>
    </section>
  )
}
