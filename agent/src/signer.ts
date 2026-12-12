import { execFileSync } from 'node:child_process'
import { ethers } from 'ethers'
import { CHAIN_ID } from './config.js'

export type Eip712Payload = {
  types: Record<string, ReadonlyArray<{ readonly name: string; readonly type: string }>>
  primaryType: string
  domain: Record<string, unknown>
  message: Record<string, unknown>
}

export type TxCallOptions = {
  gasLimit?: number
  force?: boolean
  valueWei?: bigint
}

export class ConfirmingError extends Error {
  readonly confirming = true
  readonly next?: string
  constructor(message: string, next?: string) {
    super(message)
    this.name = 'ConfirmingError'
    this.next = next
  }
}

export interface AgentSigner {
  readonly kind: 'okx' | 'local'
  getAddress(): Promise<string>
  signTypedData(payload: Eip712Payload, opts?: { force?: boolean }): Promise<string>
  sendContractCall(to: string, inputData: string, opts?: TxCallOptions): Promise<{ txHash: string; receipt: ethers.TransactionReceipt }>
}

const serializeJson = (obj: unknown) =>
  JSON.stringify(obj, (_, value) => (typeof value === 'bigint' ? Number(value) : value))

function runOnchainos(args: string[]): Record<string, unknown> {
  try {
    const stdout = execFileSync('onchainos', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return JSON.parse(stdout) as Record<string, unknown>
  } catch (err) {
    const e = err as { status?: number; stdout?: string; stderr?: string; message?: string; code?: string }
    if (e.code === 'ENOENT') {
      throw new Error('`onchainos` CLI not found in PATH. Install OKX Onchain OS CLI first, or pass --signer local with DARKLOT_PRIVATE_KEY.')
    }
    const raw = (e.stdout || e.stderr || '').trim()
    let parsed: Record<string, unknown> | undefined
    try {
      parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : undefined
    } catch {
      parsed = undefined
    }
    if (e.status === 2 || parsed?.confirming === true) {
      const msg = typeof parsed?.message === 'string' ? parsed.message : raw || 'Wallet confirmation required.'
      const next = typeof parsed?.next === 'string' ? parsed.next : undefined
      throw new ConfirmingError(msg, next)
    }
    const detail = typeof parsed?.error === 'string' ? parsed.error : raw || e.message || 'onchainos command failed'
    throw new Error(detail)
  }
}

export class OkxAgenticSigner implements AgentSigner {
  readonly kind = 'okx' as const
  private readonly provider: ethers.Provider
  private rawAddress?: string

  constructor(provider: ethers.Provider) {
    this.provider = provider
  }

  async getAddress(): Promise<string> {
    if (this.rawAddress) return ethers.getAddress(this.rawAddress)
    const status = runOnchainos(['wallet', 'status'])
    const statusData = status.data as { loggedIn?: boolean } | undefined
    if (!status.ok || !statusData?.loggedIn) {
      throw new Error('OKX Agentic Wallet is not logged in. Run `onchainos wallet login --phase init` and complete browser login first.')
    }
    const res = runOnchainos(['wallet', 'addresses', '--chain', String(CHAIN_ID)])
    const data = res.data as { evm?: Array<{ address?: string }> } | undefined
    const addr = data?.evm?.[0]?.address
    if (!addr) {
      throw new Error(`No Sepolia (${CHAIN_ID}) EVM address returned by onchainos wallet addresses.`)
    }
    this.rawAddress = addr
    return ethers.getAddress(addr)
  }

  private async getRawAddress(): Promise<string> {
    if (!this.rawAddress) await this.getAddress()
    return this.rawAddress!
  }

  async signTypedData(payload: Eip712Payload, opts?: { force?: boolean }): Promise<string> {
    const from = await this.getRawAddress()
    const args = [
      'wallet',
      'sign-message',
      '--chain',
      String(CHAIN_ID),
      '--from',
      from,
      '--type',
      'eip712',
      '--message',
      serializeJson(payload),
    ]
    if (opts?.force) args.push('--force')
    const res = runOnchainos(args)
    const sig = (res.data as { signature?: string } | undefined)?.signature
    if (!res.ok || !sig) {
      throw new Error(`OKX sign-message failed: ${JSON.stringify(res)}`)
    }
    return sig
  }

  async sendContractCall(to: string, inputData: string, opts?: TxCallOptions): Promise<{ txHash: string; receipt: ethers.TransactionReceipt }> {
    const from = await this.getRawAddress()
    const args = [
      'wallet',
      'contract-call',
      '--chain',
      String(CHAIN_ID),
      '--to',
      ethers.getAddress(to),
      '--input-data',
      inputData,
      '--from',
      from,
    ]
    if (opts?.valueWei && opts.valueWei > 0n) args.push('--amt', opts.valueWei.toString())
    if (opts?.gasLimit) args.push('--gas-limit', String(opts.gasLimit))
    if (opts?.force) args.push('--force')

    let txHash: string | undefined
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const res = runOnchainos(args)
        txHash = (res.data as { txHash?: string } | undefined)?.txHash
        if (!res.ok || !txHash) {
          throw new Error(`OKX contract-call returned no txHash: ${JSON.stringify(res)}`)
        }
        break
      } catch (err) {
        if (err instanceof ConfirmingError) throw err
        const msg = err instanceof Error ? err.message : String(err)
        // OKX Sepolia simulation RPC can briefly lag 1 block behind the caller's RPC right after a prior tx confirms.
        if (attempt < 4 && msg.includes('transaction simulation failed')) {
          await new Promise((resolve) => setTimeout(resolve, 5000))
          continue
        }
        throw err
      }
    }

    const receipt = await this.provider.waitForTransaction(txHash!, 1, 120_000)
    if (!receipt || receipt.status !== 1) {
      throw new Error(`Transaction reverted on Sepolia: ${txHash}`)
    }
    return { txHash: txHash!, receipt }
  }
}

export class PrivateKeySigner implements AgentSigner {
  readonly kind = 'local' as const
  private readonly wallet: ethers.Wallet

  constructor(privateKey: string, provider: ethers.Provider) {
    this.wallet = new ethers.Wallet(privateKey, provider)
  }

  async getAddress(): Promise<string> {
    return this.wallet.address
  }

  async signTypedData(payload: Eip712Payload): Promise<string> {
    const types: Record<string, ethers.TypedDataField[]> = {}
    for (const [k, fields] of Object.entries(payload.types)) {
      if (k !== 'EIP712Domain') types[k] = fields.map((f) => ({ name: f.name, type: f.type }))
    }
    return this.wallet.signTypedData(
      payload.domain as ethers.TypedDataDomain,
      types,
      payload.message,
    )
  }

  async sendContractCall(to: string, inputData: string, opts?: TxCallOptions): Promise<{ txHash: string; receipt: ethers.TransactionReceipt }> {
    const tx = await this.wallet.sendTransaction({
      to: ethers.getAddress(to),
      data: inputData,
      value: opts?.valueWei ?? 0n,
      ...(opts?.gasLimit ? { gasLimit: BigInt(opts.gasLimit) } : {}),
    })
    const receipt = await tx.wait(1)
    if (!receipt || receipt.status !== 1) {
      throw new Error(`Transaction reverted on Sepolia: ${tx.hash}`)
    }
    return { txHash: tx.hash, receipt }
  }
}
