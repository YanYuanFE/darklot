import { ConnectButton } from '@rainbow-me/rainbowkit'
import type { ReactNode } from 'react'
import { lang, setLang, t } from '@/i18n.ts'
import { cn } from '@/lib/utils'
import { Link } from './Link'

export type Page = 'home' | 'play' | 'warehouse' | 'docs' | 'board'

const LINKS: { page: Page; href: string; label: string }[] = [
  { page: 'play', href: '/play', label: t('Play', '开始游戏') },
  { page: 'warehouse', href: '/warehouse', label: t('My Warehouse', '我的仓库') },
  { page: 'board', href: '/leaderboard', label: t('Leaderboard', '排行榜') },
  { page: 'docs', href: '/docs', label: t('Rules', '规则') },
]

/** Stencil D with a keyhole for a counter: the brand mark (also public/favicon.svg). */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <mask id="dl-mark">
        <rect width="64" height="64" fill="#fff" />
        <circle cx="31" cy="27" r="7.5" fill="#000" />
        <path d="M27 30h8l3 16H24z" fill="#000" />
        <rect x="29.5" y="4" width="3" height="18" fill="#000" />
        <rect x="29.5" y="44" width="3" height="16" fill="#000" />
      </mask>
      <path d="M10 6h20a26 26 0 0 1 0 52H10z" className="fill-primary" mask="url(#dl-mark)" />
    </svg>
  )
}

export function SiteHeader({ current, children, compact }: { current: Page; children?: ReactNode; compact?: boolean }) {
  return (
    <header className={cn('mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-y-2 px-4 py-4', compact ? 'gap-x-3 sm:gap-x-6' : 'gap-x-6')}>
      <Link href="/" className="flex items-center gap-2 font-display text-3xl tracking-wide">
        <Mark className="size-8" />
        DarkLot
      </Link>
      <nav aria-label={t('Site', '站点导航')} className="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-2 sm:gap-x-6 lg:order-0 lg:w-auto lg:flex-1">
        {LINKS.map((l) => (
          <Link
            key={l.page}
            href={l.href}
            aria-current={current === l.page ? 'page' : undefined}
            className={cn('whitespace-nowrap text-sm hover:text-foreground', current === l.page ? 'text-foreground underline decoration-primary decoration-2 underline-offset-8' : 'text-muted-foreground')}
          >
            {l.label}
          </Link>
        ))}
      </nav>
      <div className={cn('flex items-center', compact ? 'gap-2 sm:gap-4' : 'gap-4')}>
        {children}
        <button
          className="text-sm text-muted-foreground hover:text-foreground"
          lang={lang === 'zh' ? 'en' : 'zh-CN'}
          onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
        >
          {lang === 'zh' ? 'EN' : '中文'}
        </button>
        <ConnectButton label={compact ? t('Wallet', '钱包') : undefined} showBalance={false} chainStatus="icon" accountStatus="avatar" />
      </div>
    </header>
  )
}
