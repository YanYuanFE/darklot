import { ArrowDown, ChevronRight, Eye, Lock, Scale, Search, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { SCOUT_TOOLS } from '@/game/content.ts'
import { SLOTS } from '@/game/engine.ts'
import type { Game, Note } from '@/game/table.ts'
import { t } from '@/i18n.ts'
import { cn } from '@/lib/utils'

const SCOUT_ICONS = { appraise: Scale, sample: Search, glimpse: Eye }

function IntelLine({ note, showRound = false, selected, onSelect }: {
  note: Note; showRound?: boolean; selected?: number | null; onSelect?: (slot: number) => void
}) {
  const publicNote = note.source === 'public'
  const Icon = publicNote ? Eye : Lock
  const visibility = publicNote ? t('Public', '公开') : t('Only you', '仅你可见')
  if (!showRound) {
    const slot = note.crate?.slot
    const content = (
      <>
        <span className={cn('inline-flex items-center', publicNote ? 'text-muted-foreground' : 'text-primary')} title={visibility}>
          <Icon className="size-3.5 shrink-0" aria-hidden />
          <span className="sr-only">{visibility}</span>
        </span>
        <span className="min-w-0 flex-1 text-pretty">{note.text}</span>
      </>
    )
    return (
      <li className="border-t text-[13px] leading-snug">
        {slot !== undefined && onSelect ? (
          <button type="button" aria-pressed={selected === slot} onClick={() => onSelect(slot)}
            className="flex min-h-10 w-full items-center gap-2 rounded px-2.5 py-1.5 text-left hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-pressed:bg-primary/15 aria-pressed:text-primary">
            {content}
            <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden />
          </button>
        ) : <div className="flex items-center gap-2 px-2.5 py-2">{content}</div>}
      </li>
    )
  }
  return (
    <li className="grid grid-cols-[4.5rem_2.75rem_minmax(0,1fr)] items-baseline gap-x-2 border-t py-1.5 text-xs leading-snug">
      <span className={cn('inline-flex items-center gap-1 whitespace-nowrap', publicNote ? 'text-muted-foreground' : 'text-primary')}>
        <Icon className="size-3 shrink-0" aria-hidden />
        {visibility}
      </span>
      <span className="whitespace-nowrap tabular-nums text-muted-foreground">
        {t(`R${note.round}`, `第 ${note.round} 轮`)}
      </span>
      <span className="min-w-0 text-pretty">{note.text}</span>
    </li>
  )
}

export function CrateHistory({ notes, slot, opened = false }: { notes: readonly Note[]; slot: number; opened?: boolean }) {
  const history = notes.filter(note => note.crate?.slot === slot)
  if (!history.length) return opened
    ? t('No clues about this crate before opening.', '开箱前未获得这只箱子的线索。')
    : t('Still sealed. You have no clues for this crate yet.', '货箱仍密封，暂时没有这只箱子的线索。')
  return history.map((note, i) => (
    <p key={i} className="mb-1 last:mb-0">
      <span className="mr-1.5 text-xs text-muted-foreground">
        {note.source === 'public' ? t('Public', '公开') : t('Only you', '仅你可见')} · {t(`R${note.round}`, `第 ${note.round} 轮`)}
      </span>
      {note.text}
    </p>
  ))
}

export function TableIntel({ game, notes, pulseKey, selected, onSelect, onShowTools }: {
  game: Game; notes: readonly Note[]; pulseKey?: number; selected: number | null; onSelect: (slot: number) => void
  onShowTools?: () => void
}) {
  const known = Object.values(game.intels[game.me].known)
  const value = known.reduce((sum, item) => sum + item.value, 0)

  return (
    <section
      key={pulseKey ? `intel-panel-${pulseKey}` : undefined}
      aria-labelledby="table-intel"
      className={cn('rounded-xl border bg-card', pulseKey ? 'intel-panel-glow' : undefined)}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-3 py-2">
        <h2 id="table-intel" className="text-sm font-semibold sm:text-base">
          {t('Round intel', '本轮情报')}
        </h2>
        {known.length > 0 && (
          <span className="text-xs tabular-nums text-muted-foreground">
            {t(`${known.length}/${SLOTS} checked · ${value} chips`, `已验 ${known.length}/${SLOTS} 箱 · ${value} 筹码`)}
          </span>
        )}
        {onShowTools && (
          <button type="button" onClick={onShowTools} aria-controls="scout-tools"
            className="-my-2 -mr-1 inline-flex min-h-9 items-center gap-1 rounded px-1 text-xs font-semibold text-primary hover:bg-secondary lg:hidden">
            {t('Tools', '道具')} <ArrowDown className="size-3.5" aria-hidden />
          </button>
        )}
      </div>
      {selected !== null && (
        <section aria-live="polite" className="border-t border-primary/40 bg-primary/10 px-3 pb-2.5 text-[13px]">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-primary">{t(`Crate ${selected + 1}`, `${selected + 1} 号箱`)}</h3>
            <button type="button" onClick={() => onSelect(selected)} aria-label={t('Close crate details', '收起货箱详情')} className="-mr-2 grid size-9 place-items-center rounded-md hover:bg-secondary">
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <CrateHistory notes={game.notes} slot={selected} />
        </section>
      )}
      <div aria-live="polite" aria-atomic="true">
        {notes.length > 0 ? (
          <ul>{notes.map((note, index) => <IntelLine key={`${note.round}:${note.source}:${note.scout ?? ''}:${note.text}:${index}`} note={note} selected={selected} onSelect={onSelect} />)}</ul>
        ) : (
          <p className="border-t px-3 py-2 text-sm text-muted-foreground">
            {game.intelPending ? t('Reading round intel…', '正在读取情报…') : t('No new intel this round.', '本轮暂无新情报。')}
          </p>
        )}
      </div>
    </section>
  )
}

const MAX_SPOTLIGHT_LINES = 5

export function IntelSpotlight({
  round,
  notes,
  onDismiss,
}: {
  round: number
  notes: readonly Note[]
  onDismiss: () => void
}) {
  const [exiting, setExiting] = useState(false)
  const [paused, setPaused] = useState(false)
  const tool = notes.find((note) => note.scout)?.scout
  const hasPrivate = notes.some((note) => note.source !== 'public')
  const HeadIcon = tool ? SCOUT_ICONS[tool] : hasPrivate ? Lock : Eye
  const visible = notes.slice(0, MAX_SPOTLIGHT_LINES)
  const hiddenCount = notes.length - visible.length
  const durationMs = Math.min(7200, Math.max(4400, 3200 + visible.length * 750))

  const close = useCallback(() => {
    setExiting((already) => {
      if (already) return true
      return true
    })
  }, [])

  useEffect(() => {
    if (!exiting) return
    const timer = window.setTimeout(onDismiss, 320)
    return () => window.clearTimeout(timer)
  }, [exiting, onDismiss])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [close])

  // Fallback timer when reduced-motion disables the CSS progress bar animation.
  useEffect(() => {
    if (exiting || paused) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!reduced) return
    const timer = window.setTimeout(close, durationMs)
    return () => window.clearTimeout(timer)
  }, [close, durationMs, exiting, paused])

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center p-4"
    >
      <div
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        className={cn(
          'pointer-events-auto relative flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-primary/65 bg-[#101F29]/95 shadow-[0_28px_80px_-14px_rgba(0,0,0,0.92),0_0_44px_-12px_rgba(242,165,65,0.38)] backdrop-blur-md',
          exiting ? 'intel-spotlight-out' : 'intel-spotlight-in',
        )}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary to-transparent"
        />
        <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary ring-1 ring-primary/30">
              <HeadIcon className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium tabular-nums text-primary">
                {t(`Round ${round} intel`, `第 ${round} 轮新情报`)}
              </p>
              <h3 className="truncate font-display text-lg leading-tight text-foreground sm:text-xl">
                {tool ? SCOUT_TOOLS[tool].name : hasPrivate ? t('Private clues arrived', '私有线索已送达') : t('Public clue revealed', '公开线索已揭晓')}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={t('Dismiss intel', '收起情报')}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-[color,background-color] duration-150 ease-out hover:bg-secondary hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <ul className="min-h-0 space-y-1.5 overflow-y-auto px-4 pb-3.5 sm:px-5">
          {visible.map((note, index) => {
            const publicNote = note.source === 'public'
            const Icon = publicNote ? Eye : Lock
            return (
              <li
                key={`${note.round}:${note.source}:${note.scout ?? ''}:${note.text}:${index}`}
                style={{ animationDelay: `${80 + index * 65}ms` }}
                className={cn(
                  'intel-item-in flex items-start gap-2.5 rounded-lg border px-3 py-2 text-sm leading-snug',
                  publicNote
                    ? 'border-white/8 bg-background/45 text-muted-foreground'
                    : 'border-primary/25 bg-primary/8 text-foreground',
                )}
              >
                <Icon className={cn('mt-0.5 size-4 shrink-0', publicNote ? 'text-muted-foreground' : 'text-primary')} aria-hidden />
                <div className="min-w-0 flex-1">
                  <span className={cn('mr-1.5 text-xs font-medium', publicNote ? 'text-muted-foreground' : 'text-primary')}>
                    {publicNote ? t('Public', '公开') : t('Only you', '仅你可见')}
                  </span>
                  <span className="text-pretty font-medium">{note.text}</span>
                </div>
              </li>
            )
          })}
          {hiddenCount > 0 && (
            <li className="pt-0.5 text-center text-xs text-muted-foreground">
              {t(`+${hiddenCount} more saved in the intel panel`, `其余 ${hiddenCount} 条已保存在「本轮情报」`)}
            </li>
          )}
        </ul>

        <div className="flex items-center justify-between gap-2 border-t border-white/8 bg-background/35 px-4 py-2 text-xs text-muted-foreground sm:px-5">
          <span>{t('Saved to Round intel', '稍后自动收起，已保存至「本轮情报」')}</span>
          <button
            type="button"
            onClick={close}
            className="shrink-0 font-medium text-primary transition-colors duration-150 hover:text-primary/80"
          >
            {t('Got it', '知道了')}
          </button>
        </div>

        <div className="h-0.5 w-full shrink-0 bg-secondary/60" aria-hidden>
          <div
            className="intel-progress h-full bg-primary"
            style={{
              animationDuration: `${durationMs}ms`,
              animationPlayState: paused || exiting ? 'paused' : 'running',
            }}
            onAnimationEnd={close}
          />
        </div>
      </div>
    </div>
  )
}

export function IntelNotebook({ notes }: { notes: readonly Note[] }) {
  return (
    <details className="rounded-md border bg-card px-4 py-2.5 text-sm">
      <summary className="cursor-pointer font-medium">
        {t('Your notebook', '你的笔记本')} <span className="ml-1 text-xs tabular-nums text-muted-foreground">({notes.length})</span>
      </summary>
      <ul className="mt-2">
        {notes.map((note, index) => <IntelLine key={index} note={note} showRound />)}
      </ul>
    </details>
  )
}
