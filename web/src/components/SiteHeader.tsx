import { ConnectButton } from '@rainbow-me/rainbowkit'
import type { ReactNode } from 'react'
import { lang, setLang, t } from '@/i18n.ts'
import { cn } from '@/lib/utils'
import { Link } from './Link'

export type Page = 'home' | 'play' | 'warehouse' | 'board' | 'agent' | 'docs'

const LINKS: { page: Page; href: string; label: string }[] = [
  { page: 'play', href: '/play', label: t('Lobby', '拍卖大厅') },
  { page: 'warehouse', href: '/warehouse', label: t('My Warehouse', '我的仓库') },
  { page: 'board', href: '/leaderboard', label: t('Leaderboard', '排行榜') },
  { page: 'agent', href: '/agent', label: 'Agent' },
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
  const play = current === 'play'
  return (
    <header className={cn('mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 sm:gap-x-5', compact ? 'py-2' : 'py-4', play && 'max-[360px]:gap-x-1.5 max-[360px]:px-3')}>
      <Link href="/" className={cn('flex shrink-0 items-center gap-1.5 font-display text-2xl sm:text-3xl', play && 'max-[360px]:gap-1 max-[360px]:text-xl')}>
        <Mark className={cn('size-7 sm:size-8', play && 'max-[360px]:size-5')} />
        DarkLot
      </Link>
      <nav aria-label={t('Site', '站点导航')} className={cn('order-2 flex w-full items-stretch gap-1 border-b max-sm:justify-between max-[375px]:gap-0 sm:gap-3 lg:order-1 lg:w-auto lg:flex-1 lg:border-0', compact && 'max-lg:hidden')}>
        {LINKS.map((l) => (
          <Link
            key={l.page}
            href={l.href}
            aria-current={current === l.page ? 'page' : undefined}
            className={cn(
              'flex items-center justify-center whitespace-nowrap border-b-2 px-1.5 pb-2 pt-1.5 text-[13px] font-medium transition-[color,border-color] duration-150 ease-out hover:text-foreground max-[375px]:px-0.5 max-[375px]:text-xs sm:px-2 sm:text-sm',
              current === l.page ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground',
            )}
          >
            {l.label}
          </Link>
        ))}
      </nav>
      {children && (
        <div className={cn('order-3 w-full justify-end lg:order-2 lg:w-auto', compact ? 'hidden lg:flex' : 'flex')}>
          {children}
        </div>
      )}
      <div className={cn('order-1 ml-auto flex items-center gap-2 sm:gap-3 lg:order-3 lg:ml-0', play && 'max-[360px]:gap-1.5')}>
        <button
          className="min-h-9 rounded-md px-1.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
          lang={lang === 'zh' ? 'en' : 'zh-CN'}
          onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
        >
          {lang === 'zh' ? 'EN' : '中文'}
        </button>
        <ConnectButton
          label={t('Wallet', '钱包')}
          showBalance={false}
          chainStatus={play ? { smallScreen: 'icon', largeScreen: 'full' } : 'icon'}
          accountStatus="avatar"
        />
      </div>
    </header>
  )
}
