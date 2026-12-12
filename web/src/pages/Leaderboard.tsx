import { useEffect, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, Coins, Trophy } from 'lucide-react'
import type { Address, PublicClient } from 'viem'
import { useAccount, usePublicClient } from 'wagmi'
import { sepolia } from 'wagmi/chains'
import { abi, DARKLOT, DEPLOY_BLOCK } from '@/chain/darklot.ts'
import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import { Button, buttonVariants } from '@/components/ui/button'
import { t } from '@/i18n.ts'
import { cn } from '@/lib/utils'
import { Link } from '@/components/Link'

/** Lots a player must have played in the season to be ranked (DESIGN §6.2). */
const MIN_LOTS = 5
const LOG_SPAN = 40_000n // blocks per eth_getLogs call; public RPCs cap the range
const MULTICALL_PLAYERS = 100
const REFRESH_MS = 30_000

const playerScanCache = { contract: '', lastBlock: DEPLOY_BLOCK - 1n, players: new Set<Address>() }

async function scanAllPlayers(client: PublicClient, blockNumber: bigint): Promise<Address[]> {
  if (playerScanCache.contract !== DARKLOT) {
    playerScanCache.contract = DARKLOT
    playerScanCache.lastBlock = DEPLOY_BLOCK - 1n
    playerScanCache.players = new Set<Address>()
  }
  if (blockNumber > playerScanCache.lastBlock) {
    const c = { address: DARKLOT, abi } as const
    for (let from = playerScanCache.lastBlock + 1n; from <= blockNumber; from += LOG_SPAN) {
      const to = from + LOG_SPAN - 1n < blockNumber ? from + LOG_SPAN - 1n : blockNumber
      const logs = await client.getContractEvents({ ...c, eventName: 'Joined', fromBlock: from, toBlock: to })
      for (const l of logs) if (l.args.player) playerScanCache.players.add(l.args.player)
    }
    playerScanCache.lastBlock = blockNumber
  }
  return [...playerScanCache.players]
}

type Row = { player: Address; profit: number; lots: number }
type Board = { season: number; latestSeason: number; pool: bigint; rows: Row[] }

const short = (a: Address) => `${a.slice(0, 6)}…${a.slice(-4)}`
const signed = (n: number) => (n > 0 ? '+' : '') + n

function useBoard(season: number | undefined) {
  const client = usePublicClient({ chainId: sepolia.id })
  const [board, setBoard] = useState<Board>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!client) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const fetchBoard = async () => {
      try {
        const c = { address: DARKLOT, abi } as const
        const blockNumber = await client.getBlockNumber({ cacheTime: 0 })
        const [current, list] = await Promise.all([
          client.readContract({ ...c, functionName: 'season', blockNumber }),
          scanAllPlayers(client, blockNumber),
        ])
        const s = season ?? current
        const pool = await client.readContract({ ...c, functionName: 'seasonPool', args: [s], blockNumber })
        const stats: bigint[] = []
        for (let offset = 0; offset < list.length; offset += MULTICALL_PLAYERS) {
          const chunk = list.slice(offset, offset + MULTICALL_PLAYERS)
          const res = await client.multicall({
            allowFailure: false,
            blockNumber,
            contracts: chunk.flatMap((p) => [
              { ...c, functionName: 'seasonProfit', args: [s, p] } as const,
              { ...c, functionName: 'seasonLots', args: [s, p] } as const,
            ]),
          })
          stats.push(...res.map(BigInt))
        }
        const rows = list
          .map((player, i) => ({ player, profit: Number(stats[2 * i]), lots: Number(stats[2 * i + 1]) }))
          .filter((r) => r.lots > 0)
          .sort((a, b) => b.profit - a.profit || b.lots - a.lots)
        if (live) {
          setBoard({ season: s, latestSeason: current, pool, rows })
          setError(undefined)
        }
      } catch (e) {
        if (live) setError((e as Error).message.split('\n')[0]) // UI boundary: shown, retried on refresh
      } finally {
        if (live) timer = setTimeout(fetchBoard, REFRESH_MS)
      }
    }
    void fetchBoard()
    return () => {
      live = false
      if (timer) clearTimeout(timer)
    }
  }, [client, season])

  return { board, error }
}

function Table({ rows, me, ranked }: { rows: Row[]; me?: Address; ranked: boolean }) {
  return (
    <table className="w-full border-collapse text-left text-xs tabular-nums sm:text-sm">
      <thead className="text-muted-foreground">
        <tr className="border-b bg-secondary/50">
          {ranked && <th scope="col" className="w-9 py-2 pl-2 font-medium sm:w-14 sm:pl-4"><span aria-hidden>#</span><span className="sr-only">{t('Rank', '排名')}</span></th>}
          <th scope="col" className="px-2 py-2 font-medium sm:px-4">{t('Player', '玩家')}</th>
          <th scope="col" className="px-1.5 py-2 text-right font-medium sm:px-4">{t('Profit', '拍卖收益')}</th>
          <th scope="col" className="py-2 pl-1.5 pr-2 text-right font-medium sm:px-4">{t('Lots played', '已玩局数')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const mine = r.player.toLowerCase() === me?.toLowerCase()
          return (
            <tr key={r.player} className={cn('border-b last:border-b-0', mine && 'bg-primary/10')}>
              {ranked && <td className={cn('py-3 pl-2 font-display text-base sm:pl-4 sm:text-lg', i === 0 && 'text-primary')}>{i + 1}</td>}
              <th scope="row" className="px-2 py-3 font-medium sm:px-4">
                <a className="whitespace-nowrap underline-offset-4 hover:underline focus-visible:underline" title={r.player} href={`https://sepolia.etherscan.io/address/${r.player}`} target="_blank" rel="noreferrer">
                  {short(r.player)}
                </a>
                {mine && <span className="ml-1 text-primary sm:ml-2">{t('you', '你')}</span>}
              </th>
              <td className={cn('px-1.5 py-3 text-right font-semibold sm:px-4', r.profit > 0 ? 'text-[#8FA86B]' : r.profit < 0 ? 'text-[#E0705C]' : '')}>{signed(r.profit)}</td>
              <td className="py-3 pl-1.5 pr-2 text-right sm:px-4">{ranked ? r.lots : `${r.lots} / ${MIN_LOTS}`}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

export function Leaderboard() {
  const { address } = useAccount()
  const [season, setSeason] = useState<number>()
  const { board, error } = useBoard(season)
  const requestedSeason = season ?? board?.latestSeason
  const isLoading = !board || board.season !== requestedSeason
  const currentBoard = isLoading ? undefined : board
  const ranked = currentBoard?.rows.filter((r) => r.lots >= MIN_LOTS) ?? []
  const pending = currentBoard?.rows.filter((r) => r.lots < MIN_LOTS) ?? []
  const myLots = currentBoard?.rows.find((row) => row.player.toLowerCase() === address?.toLowerCase())?.lots ?? 0

  return (
    <div className="flex min-h-svh flex-col">
      <SiteHeader current="board" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-12 pt-2 sm:pt-5">
        <div>
          <h1 className="font-display text-3xl text-balance sm:text-5xl">{t('Leaderboard', '排行榜')}</h1>
          <p className="mt-2 max-w-2xl text-pretty text-muted-foreground">
            {t(
              `Auction profit is the value of lots won minus the chips paid for them. Play ${MIN_LOTS} lots in a season to qualify.`,
              `按拍卖收益排名：拍得的货物价值减去实际支付的筹码。赛季内完成 ${MIN_LOTS} 局即可上榜。`,
            )}
          </p>
        </div>

        {board && requestedSeason !== undefined && (
          <section className="mt-5 overflow-hidden rounded-xl border bg-card sm:mt-6" aria-labelledby="season-h">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
              <h2 id="season-h" className="text-lg font-semibold tabular-nums">{t(`Season ${requestedSeason}`, `第 ${requestedSeason} 赛季`)}</h2>
              <div className="flex items-center gap-1.5" role="group" aria-label={t('Browse seasons', '切换赛季')}>
                <Button variant="outline" size="icon-lg" disabled={requestedSeason <= 1} onClick={() => setSeason(requestedSeason - 1)} aria-label={t('Previous season', '上一个赛季')}>
                  <ChevronLeft aria-hidden />
                </Button>
                <Button variant="outline" size="icon-lg" disabled={requestedSeason >= board.latestSeason} onClick={() => setSeason(requestedSeason + 1 >= board.latestSeason ? undefined : requestedSeason + 1)} aria-label={t('Next season', '下一个赛季')}>
                  <ChevronRight aria-hidden />
                </Button>
              </div>
            </div>
            <div className="grid sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] sm:divide-x" aria-busy={isLoading || undefined}>
              <div className="border-b px-4 py-4 sm:border-b-0 sm:px-5 sm:py-5">
                <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><Coins className="size-4 text-primary" aria-hidden /> {t('Prize pool', '赛季奖池')}</p>
                <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="font-display text-3xl tabular-nums text-primary sm:text-4xl">{currentBoard ? (Number(currentBoard.pool) / 1e6).toFixed(2) : '…'}</span>
                  <span className="text-sm">cUSDT</span>
                </p>
                <p className="mt-2 text-sm text-pretty text-muted-foreground">
                  {t('Funded by 90% of ticket sales and paid out by the organizer at season end.', '门票收入的 90% 进入奖池，赛季结束后由主办方发放。')}
                </p>
              </div>
              <div className="px-4 py-4 sm:px-5 sm:py-5">
                <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><Trophy className="size-4 text-primary" aria-hidden /> {address ? t('Your qualifying lots', '你的上榜进度') : t('Ranked players', '已上榜玩家')}</p>
                <p className="mt-2 font-display text-3xl tabular-nums sm:text-4xl">
                  {!currentBoard ? '…' : address ? `${Math.min(myLots, MIN_LOTS)} / ${MIN_LOTS}` : ranked.length}
                </p>
              </div>
            </div>
          </section>
        )}

        {error && <p role="status" className="mt-6 rounded-md border border-[#E0705C]/60 px-3 py-2 text-sm text-[#E0705C]">{error}</p>}
        {isLoading && !error && (
          <div role="status" aria-live="polite" className="mt-5 space-y-5 sm:mt-6">
            <span className="sr-only">{t('Reading the chain…', '正在读取链上数据……')}</span>
            {!board && (
              <div className="overflow-hidden rounded-xl border bg-card">
                <div className="flex items-center justify-between border-b px-4 py-3 sm:px-5">
                  <div className="h-5 w-28 rounded bg-secondary/70 motion-safe:animate-pulse" />
                  <div className="flex gap-1.5">
                    <div className="size-9 rounded-lg bg-secondary/70 motion-safe:animate-pulse" />
                    <div className="size-9 rounded-lg bg-secondary/70 motion-safe:animate-pulse" />
                  </div>
                </div>
                <div className="grid sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] sm:divide-x">
                  <div className="space-y-3 border-b px-4 py-4 sm:border-b-0 sm:px-5 sm:py-5">
                    <div className="h-4 w-24 rounded bg-secondary/70 motion-safe:animate-pulse" />
                    <div className="h-9 w-36 rounded bg-secondary/70 motion-safe:animate-pulse" />
                    <div className="h-4 w-72 max-w-full rounded bg-secondary/50 motion-safe:animate-pulse" />
                  </div>
                  <div className="space-y-3 px-4 py-4 sm:px-5 sm:py-5">
                    <div className="h-4 w-24 rounded bg-secondary/70 motion-safe:animate-pulse" />
                    <div className="h-9 w-20 rounded bg-secondary/70 motion-safe:animate-pulse" />
                  </div>
                </div>
              </div>
            )}
            <div className="overflow-hidden rounded-xl border bg-card">
              <div className="flex items-center justify-between border-b px-4 py-3 sm:px-5">
                <span className="text-lg font-semibold">{t('Rankings', '玩家排名')}</span>
                <span className="text-xs text-muted-foreground">{t('Reading the chain…', '正在读取链上数据……')}</span>
              </div>
              <div className="divide-y divide-white/5 px-4 sm:px-5">
                {Array.from({ length: 5 }, (_, idx) => (
                  <div key={idx} className="grid grid-cols-[2.5rem_minmax(0,1fr)_5rem_4rem] items-center gap-4 py-3.5">
                    <div className="h-4 w-6 rounded bg-secondary/70 motion-safe:animate-pulse" />
                    <div className="h-4 w-36 max-w-full rounded bg-secondary/70 motion-safe:animate-pulse" />
                    <div className="ml-auto h-4 w-16 rounded bg-secondary/60 motion-safe:animate-pulse" />
                    <div className="ml-auto h-4 w-10 rounded bg-secondary/50 motion-safe:animate-pulse" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {currentBoard && (
          <section className="mt-5 overflow-hidden rounded-xl border bg-card sm:mt-6" aria-labelledby="ranked-h">
            <h2 id="ranked-h" className="border-b px-4 py-3 text-lg font-semibold sm:px-5">{t('Rankings', '玩家排名')}</h2>
            {ranked.length ? (
              <Table rows={ranked} me={address} ranked />
            ) : (
              <div className="grid justify-items-center gap-2 px-4 py-7 text-center sm:py-9">
                <Trophy className="size-7 text-primary" aria-hidden />
                <p className="text-base font-semibold">{t('No ranked players yet', '暂时无人上榜')}</p>
                <p className="text-sm text-pretty text-muted-foreground">{t(`Nobody has finished ${MIN_LOTS} lots this season yet.`, `本赛季还没有玩家完成 ${MIN_LOTS} 局。`)}</p>
                <Link className={buttonVariants({ variant: 'secondary', className: 'mt-1 h-9' })} href="/play">{t('Go to the auction', '前往拍卖大厅')} <ArrowRight aria-hidden /></Link>
              </div>
            )}
          </section>
        )}
        {pending.length > 0 && (
          <section className="mt-5 overflow-hidden rounded-xl border bg-card" aria-labelledby="pending-h">
            <h2 id="pending-h" className="border-b px-4 py-3 text-lg font-semibold sm:px-5">{t('Working toward eligibility', '尚未打满上榜局数')}</h2>
            <Table rows={pending} me={address} ranked={false} />
          </section>
        )}
      </main>
      <SiteFooter />
    </div>
  )
}
