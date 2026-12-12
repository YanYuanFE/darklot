import { preload } from 'react-dom'
import { Eye, Lock } from 'lucide-react'
import { SLOTS, TIER_NAMES, type Item, type Tier } from '@/game/engine.ts'
import { itemArt, TIER_COLOR } from '@/game/content.ts'
import { describe, describeTier, type Game } from '@/game/table.ts'
import { t } from '@/i18n.ts'
import { cn } from '@/lib/utils'

const STENCIL = "'Saira Stencil One', sans-serif"
const TARP_SEAM = 'M34 238 Q47 253 125 257 Q235 270 332 282 Q377 286 415 256 Q449 230 473 199'

// Back row is slots 1-4, front row 5-8, placed inside the painted bay of the backdrop.
const PLACES = Array.from({ length: SLOTS }, (_, i) =>
  i < 4 ? { cx: 378 + i * 260, base: 668, size: 215 } : { cx: 273 + (i - 4) * 330, base: 935, size: 270 },
)

function Crate({ slot, item, tier, highlight, active }: { slot: number; active: boolean; item?: Item; tier?: Tier; highlight?: string }) {
  const { cx, base, size } = PLACES[slot]
  const x = cx - size / 2
  const y = base - size * 0.95
  const label = item ? describe(slot, item) : tier !== undefined ? describeTier(slot, tier) : t(`Crate ${slot + 1}, sealed`, `${slot + 1} 号箱，未开`)
  const quality = item?.tier ?? tier
  return (
    <g aria-label={label}>
      <title>{label}</title>
      <ellipse cx={cx} cy={base - size * 0.04} rx={size * 0.52} ry={size * 0.1} fill="#000" opacity="0.55" filter="url(#soft)" />
      {active && <image href="/art/optimized/crate-open.webp" x={x} y={y} width={size} height={size} />}
      {item && (
        <g className="crate-contents">
          {item.tier === 3 && !item.fake && <ellipse className="relic-light" cx={cx} cy={y + size * 0.3} rx={size * 0.55} ry={size * 0.45} fill="url(#relicGlow)" />}
          <image href={itemArt(item)} x={cx - size * 0.33} y={y - size * 0.04} width={size * 0.66} height={size * 0.66} />
          <rect x={cx - size * 0.3} y={y + size * 0.62} width={size * 0.42} height={size * 0.23} rx={size * 0.03} fill={TIER_COLOR[item.tier]} />
          <text x={cx - size * 0.09} y={y + size * 0.795} textAnchor="middle" fontSize={size * 0.18} fontFamily={STENCIL} fill="#0E1B24">
            {item.value}
          </text>
        </g>
      )}

      <g className="tarp" style={{ transform: item ? `translateY(${-size * 0.22}px)` : undefined, opacity: item ? 0 : 1 }}>
        <image href="/art/optimized/crate-covered.webp" x={x} y={y} width={size} height={size} />
        <text
          x={cx - size * 0.1}
          y={y + size * 0.48}
          textAnchor="middle"
          fontSize={size * 0.19}
          fontFamily={STENCIL}
          fill="#E8E4D8"
          stroke="#0E1B24"
          strokeWidth={size * 0.02}
          paintOrder="stroke"
        >
          {slot + 1}
        </text>
      </g>

      {highlight && quality !== undefined && (
        <ellipse
          key={highlight}
          className="crate-intel-flash"
          cx={cx} cy={y + size * 0.38} rx={size * 0.46} ry={size * 0.38}
          fill={TIER_COLOR[quality]} filter="url(#soft)" pointerEvents="none"
          style={{ mixBlendMode: 'screen' }}
        />
      )}
      {tier !== undefined && (
        <svg x={x} y={y} width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" pointerEvents="none">
          <g fill="none" stroke={TIER_COLOR[tier]} strokeLinecap="round">
            <path d={TARP_SEAM} strokeWidth="24" opacity="0.78" filter="url(#seamGlow)" />
            <path d={TARP_SEAM} strokeWidth="7" />
            <path d={TARP_SEAM} stroke="#F6F2E8" strokeWidth="2" opacity="0.6" />
          </g>
        </svg>
      )}
    </g>
  )
}

export function Scene({ game, highlights, selected, onSelect }: {
  game: Game | null
  highlights?: ReadonlyMap<number, string>
  selected?: number | null
  onSelect?: (slot: number) => void
}) {
  const intel = game?.intels[game.me]
  const known = intel?.known ?? {}
  const opening = game?.phase === 'opening' || game?.phase === 'settled'
  const hammer = game?.phase === 'resolving'
  // Preload the public lot during the first tarp lift, never while bidding.
  if (game?.phase === 'opening') {
    for (const item of game.lot) preload(itemArt(item), { as: 'image' })
  }
  const crates = PLACES.map(({ cx, base, size }, slot) => {
    const item = opening ? (slot < game.opened || game.phase === 'settled' ? game.lot[slot] : undefined) : known[slot]
    const tier = opening || item ? undefined : intel?.tiers[slot]
    const isPublic = item ? game?.publicSlot === slot : game?.publicTierSlot === slot
    return { slot, cx, size, top: base - size * 0.95, item, tier, isPublic }
  })

  return (
    <div className="relative @container">
      <svg viewBox="0 0 1536 1024" className="block w-full rounded-lg" role="img" aria-label={t('Dockside warehouse with eight crates', '八只货箱摆在夜间码头仓库')}>
        <defs>
          <radialGradient id="relicGlow">
            <stop offset="0" stopColor="#FFD58A" stopOpacity="0.8" />
            <stop offset="1" stopColor="#F2A541" stopOpacity="0" />
          </radialGradient>
          <filter id="soft"><feGaussianBlur stdDeviation="14" /></filter>
          <filter id="haze"><feGaussianBlur stdDeviation="10" /></filter>
          <filter id="seamGlow"><feGaussianBlur stdDeviation="9" /></filter>
        </defs>

        <image href="/art/optimized/warehouse.webp" width="1536" height="1024" />

        {/* The auctioneer stands behind the lot; both poses stay mounted so the swap never flickers. */}
        <image href="/art/optimized/auctioneer-idle.webp" x="608" y="238" width="320" height="320" opacity={hammer ? 0 : 1} />
        {game && <image href="/art/optimized/auctioneer-raised.webp" x="608" y="238" width="320" height="320" opacity={hammer ? 1 : 0} />}

        {crates.map(({ slot, item, tier }) => (
          <Crate key={slot} active={!!game} slot={slot} item={item} tier={tier} highlight={opening ? undefined : highlights?.get(slot)} />
        ))}

        <ellipse className="fog" cx="380" cy="900" rx="430" ry="60" fill="#9FB6BF" opacity="0.1" filter="url(#soft)" pointerEvents="none" />
        <ellipse className="fog fog-slow" cx="1150" cy="720" rx="380" ry="46" fill="#9FB6BF" opacity="0.08" filter="url(#soft)" pointerEvents="none" />

        {/* While the hammer hangs: the lamp dims and a searchlight sweeps in through the door. */}
        <rect className="transition-opacity duration-500" width="1536" height="1024" fill="#06121A" opacity={hammer ? 0.5 : 0} pointerEvents="none" />
        {hammer && (
          <polygon className="sweep" points="768,520 380,1024 1156,1024" fill="#DDEBEE" opacity="0.22" filter="url(#haze)" style={{ mixBlendMode: 'screen' }} pointerEvents="none" />
        )}
      </svg>
      {onSelect && crates.map(({ slot, cx, size, top, item, tier, isPublic }) => {
        const quality = item?.tier ?? tier
        const VisibilityIcon = isPublic ? Eye : Lock
        const visibility = isPublic ? t('Public', '公开') : t('Only you', '仅你可见')
        const description = item ? describe(slot, item)
          : tier !== undefined ? describeTier(slot, tier)
          : t(`Crate ${slot + 1}, sealed`, `${slot + 1} 号箱，未开`)
        const label = opening || quality === undefined ? description : `${description} · ${visibility}`
        const highlighted = selected === slot || highlights?.has(slot)
        return (
          <button
            key={slot}
            type="button"
            className="crate-target"
            style={{
              left: `${cx / 1536 * 100}%`,
              top: `${top / 1024 * 100}%`,
              width: `${size / 1536 * 100}%`,
              height: `${size * 0.9 / 1024 * 100}%`,
            }}
            aria-label={label}
            title={label}
            aria-pressed={selected === slot}
            disabled={opening && !item}
            onClick={() => onSelect(slot)}
          >
            {opening && item?.fake && <span aria-hidden className="fake-stamp">{t('Forgery', '赝品')}</span>}
            {!opening && quality !== undefined && (
              <span
                aria-hidden
                className={cn('crate-label', item && 'crate-contents')}
                style={{ borderColor: item?.fake ? '#ec907e' : highlighted ? 'var(--primary)' : TIER_COLOR[quality] }}
              >
                <VisibilityIcon className="size-3 shrink-0" />
                <span className="crate-short" style={{ color: item?.fake ? '#ff9c88' : TIER_COLOR[quality] }}>
                  {item ? item.fake ? t('Fake', '赝品') : t('Real', '真品') : quality === 1 ? t('Com.', '寻常') : TIER_NAMES[quality]}
                </span>
                <span className="crate-long">
                  {item ? `#${slot + 1} ${item.fake ? t('Forgery', '赝品') : t('Genuine', '真品')}` : TIER_NAMES[quality]}
                </span>
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
