import { sepolia } from 'wagmi/chains'
import { abi, DARKLOT } from './darklot.ts'

const auction = { address: DARKLOT, abi, chainId: sepolia.id } as const

export const auctionRuleCalls = [
  { ...auction, functionName: 'BID_CAP' },
  { ...auction, functionName: 'FEE_PCT' },
  { ...auction, functionName: 'GRANT' },
] as const
