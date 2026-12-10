import { Eye, Lock } from 'lucide-react'
import { SCOUT_TOOLS } from '@/game/content.ts'
import { SLOTS } from '@/game/engine.ts'
import type { Game, Note } from '@/game/table.ts'
import { t } from '@/i18n.ts'
import { cn } from '@/lib/utils'

function IntelLine({ note, showRound = false }: { note: Note; showRound?: boolean }) {
  const publicNote = note.source === 'public'
  const Icon = publicNote ? Eye : Lock
  const visibility = publicNote ? t('Public', '公开') : t('Only you', '仅你可见')
  if (!showRound) {
    return (
      <li className="grid grid-cols-[0.875rem_minmax(0,1fr)] items-center gap-x-2 border-t py-1.5 text-xs leading-snug">
        <span className={cn('inline-flex items-center', publicNote ? 'text-muted-foreground' : 'text-primary')} title={visibility}>
          <Icon className="size-3.5 shrink-0" aria-hidden />
          <span className="sr-only">{visibility}</span>
        </span>
        <span className="min-w-0 text-pretty">{note.text}</span>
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

export function TableIntel({ game, notes }: { game: Game; notes: readonly Note[] }) {
  const tool = notes.find((note) => note.scout)?.scout
  const known = Object.values(game.intels[game.me].known)
  const value = known.reduce((sum, item) => sum + item.value, 0)

  return (
    <section aria-labelledby="table-intel" className="rounded-lg border bg-card px-3 sm:px-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1 sm:py-1.5">
        <h2 id="table-intel" className="text-sm font-semibold sm:text-base">
          {tool ? SCOUT_TOOLS[tool].name : t('Round intel', '本轮情报')}
        </h2>
        {known.length > 0 && (
          <span className="text-xs tabular-nums text-muted-foreground">
            {t(`${known.length}/${SLOTS} checked · ${value} chips`, `已验 ${known.length}/${SLOTS} 箱 · ${value} 筹码`)}
          </span>
        )}
      </div>
      <div aria-live="polite" aria-atomic="true" className="max-h-44 overflow-y-auto">
        {notes.length > 0 ? (
          <ul>{notes.map((note, index) => <IntelLine key={`${note.round}:${note.source}:${note.scout ?? ''}:${note.text}:${index}`} note={note} />)}</ul>
        ) : (
          <p className="border-t py-1.5 text-sm text-muted-foreground">
            {game.intelPending ? t('Reading round intel…', '正在读取情报…') : t('No new intel this round.', '本轮暂无新情报。')}
          </p>
        )}
      </div>
    </section>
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
