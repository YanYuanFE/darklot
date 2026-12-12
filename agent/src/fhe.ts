import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInstance, SepoliaConfig, type FhevmInstance } from '@zama-fhe/relayer-sdk/node'
import { ethers } from 'ethers'
import { CHAIN_ID, CUSDT, DARKLOT } from './config.js'
import type { AgentSigner } from './signer.js'

const PERMIT_DAYS = 7
const PERMIT_CONTRACTS = [ethers.getAddress(DARKLOT), ethers.getAddress(CUSDT)]

type CachedPermit = {
  publicKey: string
  privateKey: string
  signature: string
  start: number
  days: number
  user: string
  contracts: string[]
}

function permitPath(user: string): string {
  const dir = join(homedir(), '.darklot')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 })
  return join(dir, `permit-${CHAIN_ID}-${DARKLOT.toLowerCase()}-${user.toLowerCase()}.json`)
}

function readPermit(user: string): CachedPermit | null {
  const file = permitPath(user)
  if (!existsSync(file)) return null
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<CachedPermit>
    if (
      typeof parsed.publicKey === 'string' &&
      typeof parsed.privateKey === 'string' &&
      typeof parsed.signature === 'string' &&
      typeof parsed.start === 'number' &&
      typeof parsed.days === 'number' &&
      parsed.start + parsed.days * 86400 - 3600 > Math.floor(Date.now() / 1000)
    ) {
      return parsed as CachedPermit
    }
  } catch {
    // Ignore corrupt cache and re-sign
  }
  return null
}

function writePermit(user: string, permit: CachedPermit): void {
  const file = permitPath(user)
  writeFileSync(file, JSON.stringify(permit, null, 2), { mode: 0o600 })
  try {
    chmodSync(file, 0o600)
  } catch {
    // Best-effort permission tightening
  }
}

export class FheHelper {
  private readonly rpcUrl: string
  private readonly signer: AgentSigner
  private instPromise?: Promise<FhevmInstance>
  private readonly publicCache = new Map<string, bigint | boolean>()
  private readonly userCache = new Map<string, bigint | boolean>()

  constructor(rpcUrl: string, signer: AgentSigner) {
    this.rpcUrl = rpcUrl
    this.signer = signer
  }

  async instance(): Promise<FhevmInstance> {
    return (this.instPromise ??= createInstance({ ...SepoliaConfig, network: this.rpcUrl }))
  }

  async hasPermit(): Promise<boolean> {
    const user = ethers.getAddress(await this.signer.getAddress())
    return readPermit(user) !== null
  }

  async ensurePermit(opts?: { force?: boolean }): Promise<CachedPermit> {
    const user = ethers.getAddress(await this.signer.getAddress())
    const cached = readPermit(user)
    if (cached) return cached

    const inst = await this.instance()
    const kp = inst.generateKeypair()
    const start = Math.floor(Date.now() / 1000)
    const eip = inst.createEIP712(kp.publicKey, PERMIT_CONTRACTS, start, PERMIT_DAYS)
    const rawSig = await this.signer.signTypedData(
      {
        types: eip.types as unknown as Record<string, ReadonlyArray<{ readonly name: string; readonly type: string }>>,
        primaryType: eip.primaryType,
        domain: eip.domain as unknown as Record<string, unknown>,
        message: eip.message as unknown as Record<string, unknown>,
      },
      opts,
    )
    const permit: CachedPermit = {
      publicKey: kp.publicKey,
      privateKey: kp.privateKey,
      signature: rawSig.replace(/^0x/, ''),
      start,
      days: PERMIT_DAYS,
      user,
      contracts: PERMIT_CONTRACTS,
    }
    writePermit(user, permit)
    return permit
  }

  async encrypt64(contractAddress: string, value: bigint): Promise<{ handle: string; proof: string }> {
    const user = ethers.getAddress(await this.signer.getAddress())
    const contract = ethers.getAddress(contractAddress)
    const inst = await this.instance()
    const enc = await inst.createEncryptedInput(contract, user).add64(value).encrypt()
    return {
      handle: ethers.hexlify(enc.handles[0]),
      proof: ethers.hexlify(enc.inputProof),
    }
  }

  async encrypt16(contractAddress: string, value: number): Promise<{ handle: string; proof: string }> {
    const user = ethers.getAddress(await this.signer.getAddress())
    const contract = ethers.getAddress(contractAddress)
    const inst = await this.instance()
    const enc = await inst.createEncryptedInput(contract, user).add16(value).encrypt()
    return {
      handle: ethers.hexlify(enc.handles[0]),
      proof: ethers.hexlify(enc.inputProof),
    }
  }

  async publicDecryptWithProof(handles: string[]): Promise<{
    clearValues: Record<string, bigint | boolean>
    abiEncodedClearValues: string
    decryptionProof: string
  }> {
    const inst = await this.instance()
    const res = await inst.publicDecrypt(handles)
    const clearValues: Record<string, bigint | boolean> = {}
    for (const h of handles) {
      const val = res.clearValues[h as `0x${string}`]
      clearValues[h] = val as bigint | boolean
      this.publicCache.set(h, val as bigint | boolean)
    }
    return {
      clearValues,
      abiEncodedClearValues: res.abiEncodedClearValues,
      decryptionProof: res.decryptionProof,
    }
  }

  async publicDecrypt(handles: string[]): Promise<Record<string, bigint | boolean>> {
    const live = [...new Set(handles.filter((h) => h !== ethers.ZeroHash))]
    const missing = live.filter((h) => !this.publicCache.has(h))
    if (missing.length > 0) {
      await this.publicDecryptWithProof(missing)
    }
    const out: Record<string, bigint | boolean> = {}
    for (const h of live) {
      const val = this.publicCache.get(h)
      if (val !== undefined) out[h] = val
    }
    return out
  }

  async userDecrypt(
    handles: string[],
    contractAddress: string = DARKLOT,
    opts?: { force?: boolean },
  ): Promise<Record<string, bigint | boolean>> {
    const user = ethers.getAddress(await this.signer.getAddress())
    const contract = ethers.getAddress(contractAddress)
    const live = [...new Set(handles.filter((h) => h !== ethers.ZeroHash))]
    const missing = live.filter((h) => !this.userCache.has(`${user}:${h}`))
    if (missing.length > 0) {
      const permit = await this.ensurePermit(opts)
      const inst = await this.instance()
      const res = await inst.userDecrypt(
        missing.map((handle) => ({ handle, contractAddress: contract })),
        permit.privateKey,
        permit.publicKey,
        permit.signature,
        permit.contracts,
        user,
        permit.start,
        permit.days,
      )
      for (const h of missing) {
        this.userCache.set(`${user}:${h}`, res[h as `0x${string}`] as bigint | boolean)
      }
    }
    const out: Record<string, bigint | boolean> = {}
    for (const h of live) {
      const val = this.userCache.get(`${user}:${h}`)
      if (val !== undefined) out[h] = val
    }
    return out
  }
}
