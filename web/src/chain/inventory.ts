import { abi, DARKLOT } from './darklot.ts'

export const inventoryContract = { address: DARKLOT, abi } as const

export const sampleVoucherRecipe = { id: 1, tier: 2, count: 3 } as const
