import { useEffect, useState } from 'react'
import type { Address } from 'viem'
import { useAccount, usePublicClient } from 'wagmi'
import { sepolia } from 'wagmi/chains'
import { abi, DARKLOT, DEPLOY_BLOCK } from '@/chain/darklot.ts'
import { SiteHeader } from '@/components/SiteHeader'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n.ts'
import { cn } from '@/lib/utils'
import { Link } from '@/components/Link'

/** Lots a player must have played in the season to be ranked (DESIGN §6.2). */
const MIN_LOTS = 5
const LOG_SPAN = 40_000n // blocks per eth_getLogs call; public RPCs cap the range
const REFRESH_MS = 30_000

type Row = { player: Address; profit: number; lots: number }
type Board = { season: number; pool: bigint; rows: Row[] }

const short = (a: Address) => `${a.slice(0, 6)}…${a.slice(-4)}`
const signed = (n: number) => (n > 0 ? '+' : '') + n

function useBoard(season: number | undefined) {
  const client = usePublicClient({ chainId: sepolia.id })
  const [board, setBoard] = useState<Board>()
  const [error, setError] = useState<string>()
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!client) return
    let live = true
    ;(async () => {
      const c = { address: DARKLOT, abi } as const
      const current = await client.readContract({ ...c, functionName: 'season' })
      const s = season ?? current
      // Everyone who ever sat down: the contract keeps no player list, so collect Joined events since deployment.
      const head = await client.getBlockNumber()
      const players = new Set<Address>()
      for (let from = DEPLOY_BLOCK; from <= head; from += LOG_SPAN) {
        const to = from + LOG_SPAN - 1n < head ? from + LOG_SPAN - 1n : head
        const logs = await client.getContractEvents({ ...c, eventName: 'Joined', fromBlock: from, toBlock: to })
        for (const l of logs) players.add(l.args.player!)
      }
      const list = [...players]
      const [pool, stats] = await Promise.all([
        client.readContract({ ...c, functionName: 'seasonPool', args: [s] }),
        client.multicall({
          allowFailure: false,
          contracts: list.flatMap((p) => [
            { ...c, functionName: 'seasonProfit', args: [s, p] } as const,
            { ...c, functionName: 'seasonLots', args: [s, p] } as const,
          ]),
        }),
      ])
      const rows = list
        .map((player, i) => ({ player, profit: Number(stats[2 * i]), lots: Number(stats[2 * i + 1]) }))
        .filter((r) => r.lots > 0)
        .sort((a, b) => b.profit - a.profit || b.lots - a.lots)
      if (live) {
        setBoard({ season: s, pool, rows })
        setError(undefined)
      }
    })().catch((e: Error) => live && setError(e.message.split('\n')[0])) // UI boundary: shown, retried on refresh
    const timer = setTimeout(() => setTick((n) => n + 1), REFRESH_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [client, season, tick])

  return { board, error }
}

function Table({ rows, me, ranked }: { rows: Row[]; me?: Address; ranked: boolean }) {
  return (
    <table className="w-full text-left text-sm tabular-nums">
      <thead className="text-muted-foreground">
        <tr className="border-b">
          {ranked && <th scope="col" className="w-12 py-2 font-normal">#</th>}
          <th scope="col" className="py-2 font-normal">{t('Player', '玩家')}</th>
          <th scope="col" className="py-2 text-right font-normal">{t('Auction profit', '拍卖收益')}</th>
          <th scope="col" className="py-2 text-right font-normal">{t('Lots played', '已玩局数')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const mine = r.player.toLowerCase() === me?.toLowerCase()
          return (
            <tr key={r.player} className={cn('border-b border-white/5', mine && 'bg-primary/10')}>
              {ranked && <td className="font-display py-2.5 text-lg">{i + 1}</td>}
              <td className="py-2.5">
                <a className="hover:underline" href={`https://sepolia.etherscan.io/address/${r.player}`} target="_blank" rel="noreferrer">
                  {short(r.player)}
                </a>
                {mine && <span className="ml-2 text-primary">{t('you', '你')}</span>}
              </td>
              <td className={cn('py-2.5 text-right', r.profit > 0 ? 'text-[#8FA86B]' : r.profit < 0 ? 'text-[#E0705C]' : '')}>{signed(r.profit)}</td>
              <td className="py-2.5 text-right">{ranked ? r.lots : `${r.lots} / ${MIN_LOTS}`}</td>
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
  const ranked = board?.rows.filter((r) => r.lots >= MIN_LOTS) ?? []
  const pending = board?.rows.filter((r) => r.lots < MIN_LOTS) ?? []

  return (
    <div className="min-h-svh">
      <SiteHeader current="board" />
      <main className="mx-auto max-w-3xl px-4 pb-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-5xl">{t('Leaderboard', '排行榜')}</h1>
            <p className="mt-2 max-w-xl text-muted-foreground">
              {t(
                `Ranked by auction profit: the true value of every lot you won minus what you paid for it, fee included. Play ${MIN_LOTS} lots in a season to be ranked.`,
                `按拍卖收益排名：每次拍到的货物真实价值，减去你付的成交价和佣金。一个赛季打满 ${MIN_LOTS} 局才能上榜。`,
              )}
            </p>
          </div>
          {board && (
            <div className="flex items-center gap-2" role="group" aria-label={t('Season', '赛季')}>
              <Button variant="ghost" size="sm" disabled={board.season <= 1} onClick={() => setSeason(board.season - 1)} aria-label={t('Previous season', '上一个赛季')}>
                ‹
              </Button>
              <span className="font-display text-xl">{t(`Season ${board.season}`, `第 ${board.season} 赛季`)}</span>
              <Button variant="ghost" size="sm" disabled={season === undefined} onClick={() => setSeason(board.season + 1)} aria-label={t('Next season', '下一个赛季')}>
                ›
              </Button>
            </div>
          )}
        </div>

        {board && (
          <p className="mt-8 border-y py-4">
            <span className="font-display text-4xl tabular-nums text-primary">{(Number(board.pool) / 1e6).toFixed(2)}</span>
            <span className="ml-2">{t('cUSDT in the season pool', 'cUSDT 赛季奖池')}</span>
            <span className="mt-1 block text-sm text-muted-foreground">
              {t(
                '90% of every ticket sold this season. The organizer pays it out to the leaderboard when the season ends.',
                '本赛季每张门票收入的 90%。赛季结束后由主办方发给排行榜上的玩家。',
              )}
            </span>
          </p>
        )}

        {error && <p role="status" className="mt-6 rounded-md border border-[#E0705C]/60 px-3 py-2 text-sm text-[#E0705C]">{error}</p>}
        {!board && !error && <p className="mt-8 text-muted-foreground">{t('Reading the chain…', '正在读取链上数据……')}</p>}

        {board && (
          <section className="mt-8" aria-label={t('Ranked players', '已上榜玩家')}>
            {ranked.length ? (
              <Table rows={ranked} me={address} ranked />
            ) : (
              <p className="text-muted-foreground">
                {t(`Nobody has played ${MIN_LOTS} lots this season yet.`, `本赛季还没有人打满 ${MIN_LOTS} 局。`)}{' '}
                <Link className="text-primary underline underline-offset-4" href="/play">{t('Take a seat', '去入座')}</Link>
              </p>
            )}
          </section>
        )}
        {pending.length > 0 && (
          <section className="mt-12" aria-labelledby="pending-h">
            <h2 id="pending-h" className="mb-2 font-medium">{t('Not ranked yet', '尚未上榜')}</h2>
            <Table rows={pending} me={address} ranked={false} />
          </section>
        )}
      </main>
    </div>
  )
}
