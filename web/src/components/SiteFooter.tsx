import { DARKLOT } from '@/chain/darklot.ts'
import { Link } from '@/components/Link'
import { Mark } from '@/components/SiteHeader'
import { t } from '@/i18n.ts'

const GITHUB_URL = 'https://github.com/YanYuanFE/darklot'
const ZAMA_DOCS_URL = 'https://docs.zama.org'

/** GitHub mark — inlined because lucide dropped brand icons. */
function GithubMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.65 7.65 0 012-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t bg-[#0A151D]">
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="grid gap-8 md:grid-cols-[minmax(0,1.7fr)_repeat(2,minmax(0,1fr))]">
          <div className="space-y-3">
            <Link href="/" className="inline-flex items-center gap-2 font-display text-2xl">
              <Mark className="size-7" />
              DarkLot
            </Link>
            <p className="max-w-md text-sm leading-relaxed text-pretty text-muted-foreground">
              {t(
                'Confidential blind-lot auction on Zama FHEVM (Sepolia testnet). Tickets use test cUSDT; chips are play money and cannot be bought, sold or sent.',
                '运行在 Zama FHEVM（Sepolia 测试网）上的全链上加密暗标拍卖。门票使用测试 cUSDT；筹码仅用于游戏内竞拍，不可买卖或转账。',
              )}
            </p>
            <div>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-[color,background-color,border-color] duration-150 ease-out hover:border-primary/50 hover:bg-secondary"
              >
                <GithubMark className="size-4" />
                GitHub
              </a>
            </div>
          </div>

          <nav aria-label={t('Game links', '游戏导航')} className="flex flex-col gap-2 text-sm">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('Game', '游戏')}
            </span>
            <Link href="/play" className="w-fit text-muted-foreground transition-colors hover:text-foreground">
              {t('Lobby', '拍卖大厅')}
            </Link>
            <Link href="/warehouse" className="w-fit text-muted-foreground transition-colors hover:text-foreground">
              {t('My Warehouse', '我的仓库')}
            </Link>
            <Link href="/leaderboard" className="w-fit text-muted-foreground transition-colors hover:text-foreground">
              {t('Leaderboard', '排行榜')}
            </Link>
            <Link href="/agent" className="w-fit text-muted-foreground transition-colors hover:text-foreground">
              {t('AI Agents', 'Agent 接入')}
            </Link>
          </nav>

          <nav aria-label={t('Resources', '资源链接')} className="flex flex-col gap-2 text-sm">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('Resources', '资源')}
            </span>
            <Link href="/docs" className="w-fit text-muted-foreground transition-colors hover:text-foreground">
              {t('Rules & Docs', '规则文档')}
            </Link>
            <a href="/SKILL.md" target="_blank" rel="noreferrer" className="w-fit text-muted-foreground transition-colors hover:text-foreground">
              Agent SKILL.md
            </a>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="w-fit text-muted-foreground transition-colors hover:text-foreground">
              GitHub
            </a>
            <a
              href={`https://sepolia.etherscan.io/address/${DARKLOT}`}
              target="_blank"
              rel="noreferrer"
              className="w-fit text-muted-foreground transition-colors hover:text-foreground"
            >
              {t('Contract on Etherscan', 'Etherscan 合约')}
            </a>
            <a href={ZAMA_DOCS_URL} target="_blank" rel="noreferrer" className="w-fit text-muted-foreground transition-colors hover:text-foreground">
              Zama Docs
            </a>
          </nav>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t pt-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>This project is not audited, endorsed or operated by Zama. Use at your own risk.</p>
          <p className="whitespace-nowrap">© 2026 DarkLot · Built on Zama FHEVM</p>
        </div>
      </div>
    </footer>
  )
}
