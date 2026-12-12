import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Game, Note } from '@/game/table.ts'
import { t } from '@/i18n.ts'
import { Scene } from './Scene'
import { TableIntel } from './TableIntel'
import { LotReview } from './LotReview'

type Props = {
  game: Game
  notes: Note[]
  highlights: ReadonlyMap<number, string>
  pulseKey: number
  seats: ReactNode
  children: ReactNode
  feePct: number
}

export function LotBoard({ game, notes, highlights, pulseKey, seats, children, feePct }: Props) {
  const [selected, setSelected] = useState<number | null>(null)
  const panel = useRef<HTMLElement>(null)
  const tools = useRef<HTMLDivElement>(null)
  const reveal = game.phase === 'opening' || game.phase === 'settled'
  const toggle = (slot: number) => setSelected(current => current === slot ? null : slot)
  // Measure the expanded row, including any clues underneath the button.
  useLayoutEffect(() => {
    if (selected === null) return
    if (reveal) {
      panel.current?.querySelector(`[data-item="${selected}"]`)?.closest('li')?.scrollIntoView({ block: 'nearest' })
    } else {
      panel.current?.scrollTo({ top: 0 })
    }
  }, [selected, reveal])
  useLayoutEffect(() => {
    if (game.phase === 'settled') panel.current?.scrollTo({ top: 0 })
  }, [game.phase])

  return (
    <div className="lot-board">
      <div className="lot-stage">
        <div className="lot-frame">
          <div className="lot-crop">
            <Scene game={game} highlights={reveal ? undefined : highlights} selected={selected} onSelect={toggle} />
          </div>
        </div>
        <div className="board-seats">{seats}</div>
      </div>
      <aside ref={panel} className="lot-panel" aria-label={reveal ? t('Lot review', '开箱复盘') : t('Intel and tools', '情报与道具')}>
        {reveal ? (
          <LotReview game={game} feePct={feePct} selected={selected} onSelect={toggle} />
        ) : (
          <>
            <TableIntel
              game={game}
              notes={notes}
              pulseKey={pulseKey}
              selected={selected}
              onSelect={toggle}
              onShowTools={children ? () => {
                panel.current?.scrollTo({ top: tools.current?.offsetTop })
                tools.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true })
              } : undefined}
            />
            {children && <div ref={tools}>{children}</div>}
          </>
        )}
      </aside>
    </div>
  )
}
