// Relayer SDK wrapper: encrypted inputs, user decryption (one signature per wallet per week) and public decryption.
import { createInstance, initSDK, SepoliaConfig, type FhevmInstance } from '@zama-fhe/relayer-sdk/web'
import { toHex, zeroHash, type Address, type Hex, type WalletClient } from 'viem'
import { CUSDT, DARKLOT } from './darklot.ts'
import { RPC_URL } from './wallet.tsx'

let instance: Promise<FhevmInstance> | undefined
export const fhe = () =>
  (instance ??= initSDK()
    .then(() => createInstance({ ...SepoliaConfig, network: RPC_URL }))
    .catch((err) => {
      instance = undefined
      throw err
    }))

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
const authKey = (user: Address) => `darklot:auth:${DARKLOT}:${CUSDT}:${user.toLowerCase()}`
const authMemory = new Map<string, Auth>()
const pendingAuth = new Map<string, Promise<Auth>>()

function isValidAuth(a: unknown): a is Auth {
  if (!a || typeof a !== 'object') return false
  const v = a as Record<string, unknown>
  return (
    typeof v.publicKey === 'string' &&
    typeof v.privateKey === 'string' &&
    typeof v.sig === 'string' &&
    typeof v.start === 'number' &&
    v.start + DAYS * 86400 - 3600 > Date.now() / 1000
  )
}

function readAuth(user: Address): Auth | undefined {
  const key = authKey(user)
  const mem = authMemory.get(key)
  if (isValidAuth(mem)) return mem
  try {
    const saved = sessionStorage.getItem(key) ?? localStorage.getItem(key)
    if (!saved) return undefined
    const parsed = JSON.parse(saved)
    if (isValidAuth(parsed)) {
      authMemory.set(key, parsed)
      return parsed
    }
    sessionStorage.removeItem(key)
    localStorage.removeItem(key)
  } catch {
    try {
      sessionStorage.removeItem(key)
      localStorage.removeItem(key)
    } catch {
      // storage unavailable
    }
  }
  return undefined
}

function saveAuth(user: Address, auth: Auth) {
  const key = authKey(user)
  authMemory.set(key, auth)
  try {
    sessionStorage.setItem(key, JSON.stringify(auth))
    // Remove older persistent localStorage entry if present so private keys are session-scoped.
    localStorage.removeItem(key)
  } catch {
    // storage unavailable; memory cache still keeps the permit for this tab
  }
}

async function authFor(wallet: WalletClient, user: Address): Promise<Auth> {
  const cached = readAuth(user)
  if (cached) return cached
  const key = authKey(user)
  const inflight = pendingAuth.get(key)
  if (inflight) return inflight

  const req = (async () => {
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
    saveAuth(user, a)
    return a
  })().finally(() => {
    pendingAuth.delete(key)
  })
  pendingAuth.set(key, req)
  return req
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
  return readAuth(user) !== undefined
}

/** Asks for the decryption signature up front if none is cached. */
export const ensureAuth = async (wallet: WalletClient, user: Address) => void (await authFor(wallet, user))
