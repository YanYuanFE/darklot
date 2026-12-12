import { TIER_NAMES, bidCost, itemName, lotValue } from '@/game/engine.ts'
import { itemArt, TIER_COLOR } from '@/game/content.ts'
import type { Game } from '@/game/table.ts'
import { t } from '@/i18n.ts'
import { cn } from '@/lib/utils'
import { CrateHistory, IntelNotebook } from './TableIntel'

const signed = (n: number) => (n > 0 ? '+' : '') + n

function Outcome({ game, feePct }: { game: Game; feePct: number }) {
  const result = game.result!
  const won = result.sold && result.winner === game.me
  const paid = bidCost(result.price, feePct)
  const profit = result.net[game.me]
  const title = !result.sold ? t('No sale', '本仓流拍')
    : !won ? t('Outbid', '未得标')
    : profit > 0 ? t('A bargain!', '捡漏成功！')
    : profit < 0 ? t('Overpaid', '买贵了')
    : t('Broke even', '刚好回本')
  return (
    <div role="status" className="result-arrival">
      <h2 className="font-display text-2xl">{title}</h2>
      {won ? (
        <>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
            <strong className={cn('font-display text-5xl leading-tight font-normal tabular-nums', profit < 0 ? 'text-[#ec907e]' : 'text-primary')}>{signed(profit)}</strong>
            <span className="text-sm">{t('Auction profit · chips', '本局拍卖收益 · 筹码')}</span>
          </div>
          <p className="text-sm tabular-nums">{t(`Lot value ${result.value} − paid ${paid}`, `整仓价值 ${result.value} − 实付 ${paid}`)}</p>
          {feePct > 0 && <p className="text-xs text-muted-foreground">{t(`Bid ${result.price} + fee ${paid - result.price}`, `成交价 ${result.price} + 佣金 ${paid - result.price}`)}</p>}
        </>
      ) : (
        <p className="mt-2 text-sm text-pretty">
          {result.sold
            ? t(`${game.seats[result.winner].name} won at ${result.price}. Lot value: ${result.value}.`, `${game.seats[result.winner].name} 以 ${result.price} 成交，整仓价值 ${result.value}。`)
            : t(`No bid met the reserve of ${game.reserve}. Lot value: ${result.value}.`, `最高出价未达暗底价 ${game.reserve}，整仓价值 ${result.value}。`)}
          {' '}{t('Your stake was returned.', '你的押金已退回。')}
        </p>
      )}
      <p className="mt-1 text-xs text-muted-foreground">
        {t(`Round ${result.round}`, `第 ${result.round} 轮`)}
        {result.sold && t(` · Reserve ${game.reserve}`, ` · 暗底价 ${game.reserve}`)}
        {!won && game.bids[game.me] > 0 && t(` · Your bid ${game.bids[game.me]}`, ` · 你的出价 ${game.bids[game.me]}`)}
      </p>
    </div>
  )
}

export function LotReview({ game, feePct, selected, onSelect }: {
  game: Game; feePct: number; selected: number | null; onSelect: (slot: number) => void
}) {
  const done = game.phase === 'settled'
  const items = done ? game.lot : game.lot.slice(0, game.opened)
  const fakes = items.filter(item => item.fake).length
  const best = Math.max(...items.map(item => item.value))
  return (
    <section className="overflow-clip rounded-xl border bg-card">
      <div className="border-b border-primary/25 bg-primary/5 px-4 py-3">
        {done ? <Outcome game={game} feePct={feePct} /> : (
          <div role="status" aria-atomic="true">
            <h2 className="font-display text-xl">{t('Opening crates', '开箱验货')}　{items.length}/{game.lot.length}</h2>
            <p className="mt-1 text-sm">{t('Value revealed', '已开货值')}　<strong className="font-display text-3xl text-primary">{lotValue(items)}</strong></p>
            <progress aria-label={t('Crates opened', '已开箱数')} className="mt-2 block h-1 w-full accent-primary" value={items.length} max={game.lot.length} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 px-4 py-2 text-sm font-semibold">
        <h3>{t('Lot manifest', '验货清单')}</h3>
        <span className="text-xs font-medium text-muted-foreground">
          {t(`${items.length - fakes} genuine · ${fakes} forged`, `真品 ${items.length - fakes} · 赝品 ${fakes}`)}
        </span>
      </div>
      <ol>
        {items.map((item, slot) => (
          <li key={slot} className="manifest-row border-t">
            <button
              type="button"
              data-item={slot}
              aria-pressed={selected === slot}
              onClick={() => onSelect(slot)}
              className="flex min-h-12 w-full items-center gap-2 px-3 py-1.5 text-left text-sm enabled:hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-pressed:bg-primary/15"
            >
              <span className="text-xs text-muted-foreground">#{slot + 1}</span>
              <img src={itemArt(item)} className="size-9 object-contain" alt="" />
              <span className="min-w-0 flex-1 font-medium leading-tight">
                {itemName({ ...item, fake: false })}
                <span className="mt-0.5 block text-xs">
                  <span style={{ color: TIER_COLOR[item.tier] }}>{TIER_NAMES[item.tier]}</span>
                  <span className={item.fake ? 'text-[#ff9c88]' : 'text-muted-foreground'}> · {item.fake ? t('Forgery', '赝品') : t('Genuine', '真品')}</span>
                </span>
              </span>
              <strong className={cn('tabular-nums', done && item.value === best && 'text-primary')}>
                {item.value}<span className="sr-only">{t(' chips', ' 筹码')}</span>
              </strong>
            </button>
            {selected === slot && (
              <div className="bg-background/60 px-4 py-2 text-xs">
                <CrateHistory notes={game.notes} slot={slot} opened />
              </div>
            )}
          </li>
        ))}
      </ol>
      {done && game.notes.length > 0 && <IntelNotebook notes={game.notes} />}
    </section>
  )
}
