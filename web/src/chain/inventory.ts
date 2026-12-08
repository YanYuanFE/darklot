import { parseAbi } from 'viem'
import { DARKLOT } from './darklot.ts'

// Keep these fragments usable while the generated ABI still points to the pre-inventory deployment.
export const inventoryContract = {
  address: DARKLOT,
  abi: parseAbi([
    'function lotItemsClaimed(uint256 id) view returns (bool)',
    'function lotItemHandles(uint256 id) view returns (bytes32[])',
    'function collectibles(uint256 id) view returns (address owner, uint8 tier, uint8 value, bool fake)',
    'function sampleVouchers(address player) view returns (uint256)',
    'function claimLotItems(uint256 id, bytes cleartexts, bytes decryptionProof)',
    'function sellItems(uint256[] itemIds)',
    'function redeemItems(uint8 recipeId, uint256[] itemIds)',
    'function bidWithSampleVoucher(uint256 id, bytes32 encBid, bytes proof)',
    'error LotItemsAlreadyClaimed()',
    'error NotItemOwner(uint256 itemId)',
    'error NoSampleVoucher()',
    'error LotNotSold()',
    'error BadRecipe()',
    'error BadScout()',
  ]),
} as const

export const sampleVoucherRecipe = { id: 1, tier: 2, count: 3 } as const
