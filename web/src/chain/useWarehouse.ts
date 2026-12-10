import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import type { Address, PublicClient } from 'viem'
import { usePublicClient, useWalletClient } from 'wagmi'
import { sepolia } from 'wagmi/chains'
import { SLOTS, itemFromReveal, type Item } from '@/game/engine.ts'
import { t } from '@/i18n.ts'
import { DARKLOT, DEPLOY_BLOCK, abi } from './darklot.ts'
import { fhe } from './fhe.ts'
import { inventoryContract, sampleVoucherRecipe } from './inventory.ts'

const gameContract = { address: DARKLOT, abi } as const
const LOG_SPAN = 40_000n
const DONE = 3
const SLOT_COUNT = BigInt(SLOTS)
const joinedCache = new Map<string, { lastBlock: bigint; ids: Set<bigint> }>()

async function scanJoinedTables(client: PublicClient, user: Address, blockNumber: bigint): Promise<bigint[]> {
  const key = `${DARKLOT.toLowerCase()}:${user.toLowerCase()}`
  const entry = joinedCache.get(key) ?? { lastBlock: DEPLOY_BLOCK - 1n, ids: new Set<bigint>() }
  joinedCache.set(key, entry)
  if (blockNumber > entry.lastBlock) {
    for (let fromBlock = entry.lastBlock + 1n; fromBlock <= blockNumber; fromBlock += LOG_SPAN) {
      const end = fromBlock + LOG_SPAN - 1n
      const events = await client.getContractEvents({
        ...gameContract, eventName: 'Joined', args: { player: user }, strict: true,
        fromBlock, toBlock: end < blockNumber ? end : blockNumber,
      })
      for (const event of events) entry.ids.add(event.args.tableId)
    }
    entry.lastBlock = blockNumber
  }
  return [...entry.ids].reverse()
}

export type Collectible = Item & { id: bigint; lotId: bigint; slot: number }
export type PendingLot = { id: bigint; value: number }
type Warehouse = { balance: bigint; vouchers: bigint; items: Collectible[]; pendingLots: PendingLot[] }
export type WarehouseAction = { kind: 'claim'; lotId: bigint } | { kind: 'sell' | 'redeem'; itemIds: bigint[] }

async function readWarehouse(client: PublicClient, user: Address, minBlock: bigint): Promise<Warehouse | null> {
  const latest = await client.getBlockNumber({ cacheTime: 0 })
  const blockNumber = latest < minBlock ? minBlock : latest
  const [balance, vouchers, wins] = await client.multicall({
    blockNumber,
    contracts: [
      { ...gameContract, functionName: 'balanceOf', args: [user] },
      { ...inventoryContract, functionName: 'sampleVouchers', args: [user] },
      { ...gameContract, functionName: 'lotsWon', args: [user] },
    ],
  })
  if (balance.status === 'failure') throw balance.error
  if (wins.status === 'failure') throw wins.error
  if (vouchers.status === 'failure') return null // existing deployment cannot hold items
  const result = { balance: balance.result, vouchers: vouchers.result, items: [], pendingLots: [] }
  if (!wins.result) return result

  // Joined is indexed by player. Check the final seat afterward because leaving can move seat indices.
  const ids = await scanJoinedTables(client, user, blockNumber)
  if (!ids.length) return result
  const tables = await client.multicall({
    allowFailure: false, blockNumber,
    contracts: ids.map((id) => ({ ...gameContract, functionName: 'tableInfo' as const, args: [id] as const })),
  })
  const sold = tables.flatMap(([, phase, , , , winner, isSold, , value], index) =>
    phase === DONE && isSold ? [{ id: ids[index], winner, value }] : [],
  )
  if (!sold.length) return result
  const owners = await client.multicall({
    allowFailure: false, blockNumber,
    contracts: sold.map(({ id, winner }) => ({ ...gameContract, functionName: 'seatInfo' as const, args: [id, winner] as const })),
  })
  const won = sold.filter((_, index) => owners[index][0].toLowerCase() === user.toLowerCase())
  if (!won.length) return result
  const claimed = await client.multicall({
    allowFailure: false, blockNumber,
    contracts: won.map(({ id }) => ({ ...inventoryContract, functionName: 'lotItemsClaimed' as const, args: [id] as const })),
  })
  const pendingLots = won.filter((_, index) => !claimed[index])
  const itemIds = won.flatMap(({ id }, index) => claimed[index]
    ? Array.from({ length: SLOTS }, (_, slot) => id * SLOT_COUNT + BigInt(slot))
    : [],
  )
  if (!itemIds.length) return { ...result, pendingLots }
  const collectibles = await client.multicall({
    allowFailure: false, blockNumber,
    contracts: itemIds.map((id) => ({ ...inventoryContract, functionName: 'collectibles' as const, args: [id] as const })),
  })
  const items = collectibles.flatMap(([owner, tier, value, fake], index) => {
    const id = itemIds[index]
    return owner.toLowerCase() === user.toLowerCase()
      ? [{ ...itemFromReveal(tier, value, fake), id, lotId: id / SLOT_COUNT, slot: Number(id % SLOT_COUNT) }]
      : []
  })
  return { ...result, items, pendingLots }
}

export function useWarehouse(user: Address) {
  const client = usePublicClient({ chainId: sepolia.id })
  const { data: wallet } = useWalletClient({ chainId: sepolia.id })
  const queryClient = useQueryClient()
  const minBlock = useRef(0n)
  const queryKey = ['warehouse', DARKLOT, user] as const
  const warehouse = useQuery({
    queryKey,
    enabled: Boolean(client),
    queryFn: () => readWarehouse(client!, user, minBlock.current),
    refetchInterval: 30_000,
  })
  const transaction = useMutation({
    mutationFn: async (action: WarehouseAction) => {
      if (!client || !wallet || wallet.account.address.toLowerCase() !== user.toLowerCase()) {
        throw new Error(t('Connect your wallet on Sepolia to continue.', '请连接 Sepolia 钱包后继续。'))
      }
      const request = { ...inventoryContract, account: user, chain: sepolia } as const
      let hash
      if (action.kind === 'claim') {
        const handles = await client.readContract({ ...inventoryContract, functionName: 'lotItemHandles', args: [action.lotId] })
        const proof = await (await fhe()).publicDecrypt([...handles])
        hash = await wallet.writeContract({
          ...request, functionName: 'claimLotItems', args: [action.lotId, proof.abiEncodedClearValues, proof.decryptionProof],
        })
      } else if (action.kind === 'sell') {
        hash = await wallet.writeContract({ ...request, functionName: 'sellItems', args: [action.itemIds] })
      } else {
        hash = await wallet.writeContract({ ...request, functionName: 'redeemItems', args: [sampleVoucherRecipe.id, action.itemIds] })
      }
      const receipt = await client.waitForTransactionReceipt({ hash })
      if (receipt.status !== 'success') throw new Error(t('The transaction reverted.', '交易已回退。'))
      if (receipt.blockNumber > minBlock.current) minBlock.current = receipt.blockNumber
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })
  return { warehouse, transaction }
}
