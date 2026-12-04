// Relayer SDK wrapper: encrypted inputs, user decryption (one signature per wallet per week) and public decryption.
import { createInstance, initSDK, SepoliaConfig, type FhevmInstance } from '@zama-fhe/relayer-sdk/web'
import { toHex, zeroHash, type Address, type Hex, type WalletClient } from 'viem'
import { CUSDT, DARKLOT } from './darklot.ts'
import { RPC_URL } from './wallet.tsx'

let instance: Promise<FhevmInstance> | undefined
export const fhe = () =>
  (instance ??= initSDK().then(() => createInstance({ ...SepoliaConfig, network: RPC_URL })))

/** One encrypted uint64 for `contract`, e.g. a cUSDT amount for the token. */
export async function encrypt64(contract: Address, user: Address, value: bigint) {
  const { handles, inputProof } = await (await fhe()).createEncryptedInput(contract, user).add64(value).encrypt()
  return { handle: toHex(handles[0]), proof: toHex(inputProof) }
}

export async function encrypt16(user: Address, values: number[]) {
  const input = (await fhe()).createEncryptedInput(DARKLOT, user)
  for (const v of values) input.add16(v)
  const { handles, inputProof } = await input.encrypt()
  return { handles: handles.map((h) => toHex(h)), proof: toHex(inputProof) }
}

type Auth = { publicKey: string; privateKey: string; sig: string; start: number }
const DAYS = 7
const PERMIT = [DARKLOT, CUSDT] // one signature covers game handles and the cUSDT balance
const authKey = (user: Address) => `darklot:auth:${DARKLOT}:${CUSDT}:${user}`

async function authFor(wallet: WalletClient, user: Address): Promise<Auth> {
  const saved = localStorage.getItem(authKey(user))
  if (saved) {
    const a = JSON.parse(saved) as Auth
    if (a.start + DAYS * 86400 - 3600 > Date.now() / 1000) return a
  }
  const inst = await fhe()
  const kp = inst.generateKeypair()
  const start = Math.floor(Date.now() / 1000)
  const eip = inst.createEIP712(kp.publicKey, PERMIT, start, DAYS)
  const sig = await wallet.signTypedData({
    account: user,
    domain: eip.domain as never,
    types: { UserDecryptRequestVerification: eip.types.UserDecryptRequestVerification },
    primaryType: 'UserDecryptRequestVerification',
    message: eip.message as never,
  })
  const a: Auth = { ...kp, sig: sig.replace('0x', ''), start }
  localStorage.setItem(authKey(user), JSON.stringify(a))
  return a
}

export type Clear = bigint | boolean
const userCache = new Map<string, Clear>()
const publicCache = new Map<string, Clear>()

/** Decrypts handles the user is allowed to read; results are cached per handle. Zero handles are skipped. */
export async function userDecrypt(wallet: WalletClient, user: Address, handles: Hex[], contract: Address = DARKLOT) {
  const want = [...new Set(handles.filter((h) => h !== zeroHash && !userCache.has(`${user}:${h}`)))]
  if (want.length) {
    const a = await authFor(wallet, user)
    const res = await (await fhe()).userDecrypt(
      want.map((handle) => ({ handle, contractAddress: contract })),
      a.privateKey, a.publicKey, a.sig, PERMIT, user, a.start, DAYS,
    )
    for (const h of want) userCache.set(`${user}:${h}`, res[h] as Clear)
  }
  return (h: Hex) => userCache.get(`${user}:${h}`)
}

export async function publicDecrypt(handles: Hex[]) {
  const want = [...new Set(handles.filter((h) => !publicCache.has(h)))]
  if (want.length) {
    const res = await (await fhe()).publicDecrypt(want)
    for (const h of want) publicCache.set(h, res.clearValues[h] as Clear)
  }
  return (h: Hex) => publicCache.get(h)
}

/** Whether a decryption permit is cached, so decrypting will not open the wallet. */
export function hasAuth(user: Address) {
  const saved = localStorage.getItem(authKey(user))
  return !!saved && (JSON.parse(saved) as Auth).start + DAYS * 86400 - 3600 > Date.now() / 1000
}

/** Asks for the decryption signature up front if none is cached. */
export const ensureAuth = async (wallet: WalletClient, user: Address) => void (await authFor(wallet, user))
