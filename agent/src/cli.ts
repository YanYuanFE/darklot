import { DEFAULT_RPC, MODES, ROLES, SCOUTS, type GameMode, type RoleName, type ScoutName } from './config.js'
import { DarkLotAgentClient } from './client.js'
import { ConfirmingError, OkxAgenticSigner, PrivateKeySigner, type AgentSigner } from './signer.js'
import { ethers } from 'ethers'

type ParsedArgs = {
  command?: string
  flags: Record<string, string | boolean>
}

function parseArgs(argv: string[]): ParsedArgs {
  const flags: Record<string, string | boolean> = {}
  let command: string | undefined
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=')
      if (eq > 0) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1)
      } else {
        const key = arg.slice(2)
        const next = argv[i + 1]
        if (next && !next.startsWith('--')) {
          flags[key] = next
          i++
        } else {
          flags[key] = true
        }
      }
    } else if (!command) {
      command = arg
    }
  }
  return { command, flags }
}

function strFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const v = flags[key]
  return typeof v === 'string' ? v : undefined
}

function numFlag(flags: Record<string, string | boolean>, key: string): number | undefined {
  const s = strFlag(flags, key)
  if (s === undefined) return undefined
  const n = Number(s)
  if (!Number.isFinite(n)) throw new Error(`Invalid number for --${key}: ${s}`)
  return n
}

function boolFlag(flags: Record<string, string | boolean>, key: string): boolean {
  return flags[key] === true || flags[key] === 'true'
}

function printHelp() {
  console.log(`DarkLot Agent CLI (Zama FHEVM on Sepolia + OKX Agentic Wallet)

Usage: darklot <command> [options]

Global options:
  --signer <okx|local>   Wallet backend (default: okx via onchainos; local uses DARKLOT_PRIVATE_KEY)
  --rpc <url>            Sepolia RPC URL (default: DARKLOT_RPC_URL or publicnode)
  --force                Pass --force to onchainos only after confirming exit code 2

Commands:
  status [--decrypt]                                  Show wallet, ETH/cUSDT, tickets, chips, active tables & unclaimed lots
  permit                                              Sign & cache 7-day Zama EIP-712 decryption permit
  faucet                                              Claim 10 test cUSDT from CUSDTFaucet
  buy-tickets [--count 5]                             Buy & confirm tickets with encrypted cUSDT
  confirm-order --order <id>                          Confirm an unconfirmed ticket purchase order
  claim-relief                                        Claim 400 relief chips if balance < 400
  join --mode <bots|pvp> --role <role> [--scout <s>]  Seat at a table (roles: ${ROLES.join('|')}; scouts: ${SCOUTS.join('|')})
  leave --table <id>                                  Leave a seating table before it fills
  state --table <id>                                  Read & decrypt current round state, clues, and valuation hint
  wait-round --table <id> [--timeout 150] [--auto-advance]
                                                      Wait until it is your turn to bid or the lot finishes
  bid --table <id> --amount <0..400> [--scout <s> | --voucher]
                                                      Submit an encrypted sealed bid (+ optional next-round scout)
  advance --table <id>                                Call closeRound or finalizeRound when ready
  warehouse                                           List unclaimed won lots and owned collectibles
  claim-lot --table <id>                              Claim 8 verified collectibles from a won lot
  sell --ids <1,2,3|all>                              Sell owned collectibles to the house for chips
  redeem [--ids <1,2,3>]                              Redeem 3 genuine Rare items for 1 Sample Voucher
`)
}

function makeSigner(kind: string, rpcUrl: string): AgentSigner {
  const provider = new ethers.JsonRpcProvider(rpcUrl)
  if (kind === 'local') {
    const pk = process.env.DARKLOT_PRIVATE_KEY
    if (!pk) throw new Error('--signer local requires DARKLOT_PRIVATE_KEY env var.')
    return new PrivateKeySigner(pk, provider)
  }
  if (kind !== 'okx') {
    throw new Error(`Unknown --signer: ${kind}. Use okx or local.`)
  }
  return new OkxAgenticSigner(provider)
}

export async function main(argv: string[]): Promise<void> {
  const { command, flags } = parseArgs(argv)
  if (!command || command === 'help' || boolFlag(flags, 'help')) {
    printHelp()
    return
  }

  const rpcUrl = strFlag(flags, 'rpc') ?? DEFAULT_RPC
  const signerKind = strFlag(flags, 'signer') ?? (process.env.DARKLOT_SIGNER ?? 'okx')
  const force = boolFlag(flags, 'force')
  const signer = makeSigner(signerKind, rpcUrl)
  const client = new DarkLotAgentClient(rpcUrl, signer)

  try {
    let result: unknown
    switch (command) {
      case 'status':
        result = await client.status({ decrypt: boolFlag(flags, 'decrypt'), force })
        break
      case 'permit':
        result = await client.permit({ force })
        break
      case 'faucet':
        result = await client.faucet({ force })
        break
      case 'buy-tickets':
        result = await client.buyTickets(numFlag(flags, 'count') ?? 5, { force })
        break
      case 'confirm-order': {
        const orderId = numFlag(flags, 'order')
        if (orderId === undefined) throw new Error('--order <id> is required.')
        result = await client.confirmOrder(orderId, { force })
        break
      }
      case 'claim-relief':
        result = await client.claimRelief({ force })
        break
      case 'join': {
        const mode = (strFlag(flags, 'mode') ?? 'bots') as GameMode
        const role = (strFlag(flags, 'role') ?? 'eye') as RoleName
        const scout = (strFlag(flags, 'scout') ?? 'none') as ScoutName
        if (!MODES.includes(mode)) throw new Error(`Invalid --mode ${mode}`)
        if (!ROLES.includes(role)) throw new Error(`Invalid --role ${role}`)
        if (!SCOUTS.includes(scout)) throw new Error(`Invalid --scout ${scout}`)
        result = await client.join({ mode, role, scout, force })
        break
      }
      case 'leave': {
        const tableId = numFlag(flags, 'table')
        if (tableId === undefined) throw new Error('--table <id> is required.')
        result = await client.leave(tableId, { force })
        break
      }
      case 'state': {
        const tableId = numFlag(flags, 'table')
        if (tableId === undefined) throw new Error('--table <id> is required.')
        result = await client.state(tableId, { force })
        break
      }
      case 'wait-round': {
        const tableId = numFlag(flags, 'table')
        if (tableId === undefined) throw new Error('--table <id> is required.')
        result = await client.waitRound(tableId, {
          timeoutSec: numFlag(flags, 'timeout') ?? 150,
          autoAdvance: boolFlag(flags, 'auto-advance'),
          force,
        })
        break
      }
      case 'bid': {
        const tableId = numFlag(flags, 'table')
        const amount = numFlag(flags, 'amount')
        if (tableId === undefined) throw new Error('--table <id> is required.')
        if (amount === undefined) throw new Error('--amount <0..400> is required.')
        const useVoucher = boolFlag(flags, 'voucher')
        const scout = (strFlag(flags, 'scout') ?? 'none') as ScoutName
        result = await client.bid({ tableId, amount, scout, useVoucher, force })
        break
      }
      case 'advance': {
        const tableId = numFlag(flags, 'table')
        if (tableId === undefined) throw new Error('--table <id> is required.')
        result = await client.advance(tableId, { force })
        break
      }
      case 'warehouse':
        result = await client.warehouse()
        break
      case 'claim-lot': {
        const tableId = numFlag(flags, 'table')
        if (tableId === undefined) throw new Error('--table <id> is required.')
        result = await client.claimLot(tableId, { force })
        break
      }
      case 'sell': {
        const idsRaw = strFlag(flags, 'ids')
        if (!idsRaw) throw new Error('--ids <1,2,3|all> is required.')
        const ids = idsRaw === 'all' ? 'all' : idsRaw.split(',').map((s) => Number(s.trim())).filter(Number.isInteger)
        result = await client.sellItems(ids, { force })
        break
      }
      case 'redeem': {
        const idsRaw = strFlag(flags, 'ids')
        const ids = idsRaw ? idsRaw.split(',').map((s) => Number(s.trim())).filter(Number.isInteger) : undefined
        result = await client.redeemVoucher(ids, { force })
        break
      }
      default:
        throw new Error(`Unknown command: ${command}. Run \`darklot help\`.`)
    }
    console.log(JSON.stringify(result, null, 2))
  } catch (err) {
    if (err instanceof ConfirmingError) {
      console.log(JSON.stringify({ ok: false, confirming: true, message: err.message, next: err.next }))
      process.exit(2)
    }
    throw err
  }
}
