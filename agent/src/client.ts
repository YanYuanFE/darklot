import { ethers } from 'ethers'
import {
  CHAIN_ID,
  CUSDT,
  CUSDT_ABI,
  DARKLOT,
  DARKLOT_ABI,
  DEPLOY_BLOCK,
  EXPECTED_BY_TIER,
  EXPECTED_UNSEEN_CRATE,
  FAUCET,
  FAUCET_ABI,
  MODES,
  PHASES,
  ROLES,
  ROUNDS,
  SAMPLE_VOUCHER_RECIPE,
  SCOUTS,
  SEAL_GAS_LIMIT,
  SEATS,
  SLOTS,
  STAKE,
  TICKET_PRICE,
  TIER_NAMES,
  decodeScoutCode,
  describeFeedback,
  itemFromReveal,
  type GameMode,
  type PhaseName,
  type RevealedItem,
  type RoleName,
  type ScoutName,
  type TierIndex,
} from './config.js'
import { FheHelper } from './fhe.js'
import { ConfirmingError, type AgentSigner } from './signer.js'

const LOG_CHUNK = 40_000

async function queryLogsChunked(
  contract: ethers.Contract,
  filter: ethers.DeferredTopicFilter,
  fromBlock: number,
  toBlock: number,
): Promise<ethers.EventLog[]> {
  const all: ethers.EventLog[] = []
  for (let start = fromBlock; start <= toBlock; start += LOG_CHUNK) {
    const end = Math.min(toBlock, start + LOG_CHUNK - 1)
    const logs = await contract.queryFilter(filter, start, end)
    for (const log of logs) {
      if ('args' in log) all.push(log as ethers.EventLog)
    }
  }
  return all
}

export class DarkLotAgentClient {
  readonly provider: ethers.JsonRpcProvider
  readonly signer: AgentSigner
  readonly fhe: FheHelper
  readonly darklot: ethers.Contract
  readonly cusdt: ethers.Contract
  readonly faucetContract: ethers.Contract

  constructor(rpcUrl: string, signer: AgentSigner) {
    this.provider = new ethers.JsonRpcProvider(rpcUrl)
    this.signer = signer
    this.fhe = new FheHelper(rpcUrl, signer)
    this.darklot = new ethers.Contract(DARKLOT, DARKLOT_ABI, this.provider)
    this.cusdt = new ethers.Contract(CUSDT, CUSDT_ABI, this.provider)
    this.faucetContract = new ethers.Contract(FAUCET, FAUCET_ABI, this.provider)
  }

  private async ensureSepolia(): Promise<void> {
    const net = await this.provider.getNetwork()
    if (Number(net.chainId) !== CHAIN_ID) {
      throw new Error(`RPC is on chain ${net.chainId}, expected Ethereum Sepolia (${CHAIN_ID}).`)
    }
  }

  async status(opts?: { decrypt?: boolean; force?: boolean }) {
    await this.ensureSepolia()
    const address = await this.signer.getAddress()
    const latestBlock = await this.provider.getBlockNumber()

    const [
      ethBalanceWei,
      balance,
      registered,
      tickets,
      vouchers,
      grant,
      bidCap,
      feePct,
      openBots,
      openPvp,
      tableCount,
      cusdtHandle,
      hasPermit,
    ] = await Promise.all([
      this.provider.getBalance(address),
      this.darklot.balanceOf(address) as Promise<bigint>,
      this.darklot.registered(address) as Promise<boolean>,
      this.darklot.tickets(address) as Promise<bigint>,
      this.darklot.sampleVouchers(address) as Promise<bigint>,
      this.darklot.GRANT() as Promise<bigint>,
      this.darklot.BID_CAP() as Promise<bigint>,
      this.darklot.FEE_PCT() as Promise<bigint>,
      this.darklot.openTable(0) as Promise<bigint>,
      this.darklot.openTable(1) as Promise<bigint>,
      this.darklot.tableCount() as Promise<bigint>,
      this.cusdt.confidentialBalanceOf(address) as Promise<string>,
      this.fhe.hasPermit(),
    ])

    let cusdtBalance: string | null = null
    if (cusdtHandle === ethers.ZeroHash) {
      cusdtBalance = '0.00'
    } else if (hasPermit || opts?.decrypt) {
      const dec = await this.fhe.userDecrypt([cusdtHandle], CUSDT, { force: opts?.force })
      const raw = dec[cusdtHandle]
      if (typeof raw === 'bigint') cusdtBalance = (Number(raw) / 1e6).toFixed(2)
    }

    const [joinedLogs, orderLogs] = await Promise.all([
      queryLogsChunked(this.darklot, this.darklot.filters.Joined(null, null, address), DEPLOY_BLOCK, latestBlock),
      queryLogsChunked(this.darklot, this.darklot.filters.TicketsOrdered(null, address), DEPLOY_BLOCK, latestBlock),
    ])

    const joinedIds = [...new Set(joinedLogs.map((l) => Number(l.args.id)))].sort((a, b) => b - a)
    const activeTables: Array<{ id: number; mode: GameMode; phase: PhaseName; round: number; seated: number }> = []
    const unclaimedLots: Array<{ tableId: number; value: number; price: number }> = []

    for (const id of joinedIds) {
      const info = await this.darklot.tableInfo(id)
      const phase = PHASES[Number(info.phase)]
      const mode = MODES[Number(info.mode)]
      if (phase !== 'done') {
        activeTables.push({ id, mode, phase, round: Number(info.round), seated: Number(info.seated) })
      } else if (info.sold) {
        const winnerSeat = await this.darklot.seatInfo(id, Number(info.winner))
        if (winnerSeat.player.toLowerCase() === address.toLowerCase()) {
          const claimed = (await this.darklot.lotItemsClaimed(id)) as boolean
          if (!claimed) {
            unclaimedLots.push({ tableId: id, value: Number(info.value), price: Number(info.price) })
          }
        }
      }
    }

    const pendingOrders: Array<{ orderId: number; count: number }> = []
    for (const log of orderLogs.slice(-10)) {
      const orderId = Number(log.args.id)
      const p = await this.darklot.purchases(orderId)
      if (!p.confirmed) pendingOrders.push({ orderId, count: Number(p.count) })
    }

    const [botsInfo, pvpInfo] = await Promise.all([
      this.darklot.tableInfo(openBots),
      this.darklot.tableInfo(openPvp),
    ])

    return {
      ok: true,
      signer: this.signer.kind,
      chainId: CHAIN_ID,
      address,
      ethBalance: ethers.formatEther(ethBalanceWei),
      cusdtBalance,
      permitCached: hasPermit || Boolean(opts?.decrypt),
      registered,
      chips: Number(registered ? balance : grant),
      tickets: Number(tickets),
      sampleVouchers: Number(vouchers),
      rules: { stake: STAKE, bidCap: Number(bidCap), feePct: Number(feePct), rounds: ROUNDS, slots: SLOTS },
      openTables: {
        bots: { id: Number(openBots), seated: Number(botsInfo.seated) },
        pvp: { id: Number(openPvp), seated: Number(pvpInfo.seated) },
      },
      tableCount: Number(tableCount),
      activeTables,
      pendingOrders,
      unclaimedLots,
    }
  }

  async permit(opts?: { force?: boolean }) {
    await this.ensureSepolia()
    const p = await this.fhe.ensurePermit(opts)
    return {
      ok: true,
      address: p.user,
      validUntil: new Date((p.start + p.days * 86400) * 1000).toISOString(),
      contracts: p.contracts,
    }
  }

  async faucet(opts?: { force?: boolean }) {
    await this.ensureSepolia()
    const data = this.faucetContract.interface.encodeFunctionData('drip')
    const { txHash, receipt } = await this.signer.sendContractCall(FAUCET, data, { force: opts?.force })
    return { ok: true, action: 'faucet', txHash, blockNumber: receipt.blockNumber, amount: '10.00 cUSDT' }
  }

  async confirmOrder(orderId: number, opts?: { force?: boolean }) {
    await this.ensureSepolia()
    const p = await this.darklot.purchases(orderId)
    if (p.confirmed) {
      return { ok: true, action: 'confirmTickets', orderId, alreadyConfirmed: true }
    }
    const pub = await this.fhe.publicDecryptWithProof([p.paid])
    const data = this.darklot.interface.encodeFunctionData('confirmTickets', [
      orderId,
      pub.abiEncodedClearValues,
      pub.decryptionProof,
    ])
    const { txHash, receipt } = await this.signer.sendContractCall(DARKLOT, data, { force: opts?.force })
    const address = await this.signer.getAddress()
    const tickets = Number(await this.darklot.tickets(address))
    return { ok: true, action: 'confirmTickets', orderId, txHash, blockNumber: receipt.blockNumber, tickets }
  }

  async buyTickets(count: number, opts?: { force?: boolean }) {
    await this.ensureSepolia()
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      throw new Error('Ticket count must be an integer between 1 and 50.')
    }
    const totalAmount = BigInt(count) * TICKET_PRICE
    const enc = await this.fhe.encrypt64(CUSDT, totalAmount)
    const encodedCount = ethers.AbiCoder.defaultAbiCoder().encode(['uint32'], [count])
    const transferData = this.cusdt.interface.encodeFunctionData('confidentialTransferAndCall', [
      DARKLOT,
      enc.handle,
      enc.proof,
      encodedCount,
    ])
    const orderTx = await this.signer.sendContractCall(CUSDT, transferData, { force: opts?.force })

    let orderId: number | undefined
    for (const log of orderTx.receipt.logs) {
      if (log.address.toLowerCase() !== DARKLOT.toLowerCase()) continue
      try {
        const parsed = this.darklot.interface.parseLog(log)
        if (parsed?.name === 'TicketsOrdered') orderId = Number(parsed.args.id)
      } catch {
        // Ignore unrelated logs
      }
    }
    if (orderId === undefined) throw new Error('TicketsOrdered event not found in purchase receipt.')

    const confirmRes = await this.confirmOrder(orderId, opts)
    return {
      ok: true,
      action: 'buyTickets',
      count,
      orderId,
      orderTxHash: orderTx.txHash,
      confirmTxHash: 'txHash' in confirmRes ? confirmRes.txHash : undefined,
      tickets: 'tickets' in confirmRes ? confirmRes.tickets : undefined,
    }
  }

  async claimRelief(opts?: { force?: boolean }) {
    await this.ensureSepolia()
    const data = this.darklot.interface.encodeFunctionData('claimRelief')
    const { txHash, receipt } = await this.signer.sendContractCall(DARKLOT, data, { force: opts?.force })
    const address = await this.signer.getAddress()
    const chips = Number(await this.darklot.balanceOf(address))
    return { ok: true, action: 'claimRelief', txHash, blockNumber: receipt.blockNumber, chips }
  }

  async join(params: { mode: GameMode; role: RoleName; scout?: ScoutName; force?: boolean }) {
    await this.ensureSepolia()
    const modeIdx = MODES.indexOf(params.mode)
    const roleIdx = ROLES.indexOf(params.role)
    const scoutIdx = SCOUTS.indexOf(params.scout ?? 'none')
    if (modeIdx < 0) throw new Error(`Invalid mode: ${params.mode}. Use bots or pvp.`)
    if (roleIdx < 0) throw new Error(`Invalid role: ${params.role}. Use one of: ${ROLES.join(', ')}`)
    if (scoutIdx < 0) throw new Error(`Invalid scout: ${params.scout}. Use one of: ${SCOUTS.join(', ')}`)

    const openId = await this.darklot.openTable(modeIdx)
    const openInfo = await this.darklot.tableInfo(openId)
    const isSealingSeat = Number(openInfo.seated) === SEATS - 1

    const data = this.darklot.interface.encodeFunctionData('join', [
      modeIdx,
      roleIdx,
      scoutIdx,
      0,
      ethers.ZeroHash,
      '0x',
    ])
    const { txHash, receipt } = await this.signer.sendContractCall(DARKLOT, data, {
      gasLimit: isSealingSeat ? SEAL_GAS_LIMIT : undefined,
      force: params.force,
    })

    const address = await this.signer.getAddress()
    let tableId = Number(openId)
    let seat = 0
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== DARKLOT.toLowerCase()) continue
      try {
        const parsed = this.darklot.interface.parseLog(log)
        if (parsed?.name === 'Joined' && parsed.args.player.toLowerCase() === address.toLowerCase()) {
          tableId = Number(parsed.args.id)
          seat = Number(parsed.args.seat)
        }
      } catch {
        // Ignore unrelated logs
      }
    }

    return {
      ok: true,
      action: 'join',
      tableId,
      seat,
      mode: params.mode,
      role: params.role,
      firstScout: params.scout ?? 'none',
      txHash,
      blockNumber: receipt.blockNumber,
    }
  }

  async leave(tableId: number, opts?: { force?: boolean }) {
    await this.ensureSepolia()
    const data = this.darklot.interface.encodeFunctionData('leave', [tableId])
    const { txHash, receipt } = await this.signer.sendContractCall(DARKLOT, data, { force: opts?.force })
    return { ok: true, action: 'leave', tableId, txHash, blockNumber: receipt.blockNumber }
  }

  async state(tableId: number, opts?: { force?: boolean }) {
    await this.ensureSepolia()
    const address = await this.signer.getAddress()
    const info = await this.darklot.tableInfo(tableId)
    const mode = MODES[Number(info.mode)]
    const phase = PHASES[Number(info.phase)]
    const round = Math.max(1, Number(info.round))
    const seated = Number(info.seated)
    const deadline = Number(info.deadline)
    const nowSec = Math.floor(Date.now() / 1000)
    const secondsLeft = phase === 'bidding' ? Math.max(0, deadline - nowSec) : 0

    const seats = []
    let me = -1
    for (let s = 0; s < seated; s++) {
      const seatInfo = await this.darklot.seatInfo(tableId, s)
      const isMe = seatInfo.player.toLowerCase() === address.toLowerCase()
      if (isMe) me = s
      seats.push({
        seat: s,
        player: seatInfo.player as string,
        isMe,
        role: ROLES[Number(seatInfo.role)] ?? 'eye',
        bidThisRound: Boolean(seatInfo.bidThisRound),
      })
    }

    if (phase === 'seating') {
      return {
        ok: true,
        tableId,
        mode,
        phase,
        round: 0,
        seated,
        mySeat: me >= 0 ? me : null,
        seats,
      }
    }

    const latestBlock = await this.provider.getBlockNumber()
    const [lotH, slotsRaw, itemHandlesList, roundResultLogs] = await Promise.all([
      this.darklot.lotHandles(tableId),
      this.darklot.lotSlots(tableId),
      Promise.all(Array.from({ length: SLOTS }, (_, s) => this.darklot.itemHandles(tableId, s))),
      queryLogsChunked(this.darklot, this.darklot.filters.RoundResult(tableId), DEPLOY_BLOCK, latestBlock),
    ])

    const [scrapH, rarePlusH, maxTierH, lowH, fakeCountH, totalH, reserveH] = lotH
    const runnerStart = Number(slotsRaw[0])
    const clue1 = Number(slotsRaw[1])
    const clue2 = Number(slotsRaw[2])
    const done = phase === 'done'

    const pubHandles: string[] = [scrapH]
    if (round >= 2) pubHandles.push(itemHandlesList[clue1][0])
    if (round >= 3) pubHandles.push(itemHandlesList[clue2][0], itemHandlesList[clue2][1], itemHandlesList[clue2][2])
    if (done) {
      for (let s = 0; s < SLOTS; s++) {
        pubHandles.push(itemHandlesList[s][0], itemHandlesList[s][1], itemHandlesList[s][2])
      }
      pubHandles.push(totalH, reserveH)
    }
    const pub = await this.fhe.publicDecrypt(pubHandles)

    const roundLeaders: Record<number, number> = {}
    for (const log of roundResultLogs) {
      roundLeaders[Number(log.args.round)] = Number(log.args.leader)
    }

    const knownItems: Record<number, RevealedItem> = {}
    const knownTiers: Record<number, TierIndex> = {}
    const scrapCount = Number(pub[scrapH])
    if (round >= 2) knownTiers[clue1] = Number(pub[itemHandlesList[clue1][0]]) as TierIndex
    if (round >= 3) {
      const it = itemFromReveal(
        pub[itemHandlesList[clue2][0]],
        pub[itemHandlesList[clue2][1]],
        pub[itemHandlesList[clue2][2]],
      )
      knownItems[clue2] = it
      knownTiers[clue2] = it.tier
    }

    let myBid = 0
    let usedScouts: Exclude<ScoutName, 'none'>[] = []
    let privateIntel: Record<string, unknown> | null = null
    let bidFeedback: Array<{ round: number; bucket: number; description: string }> = []

    if (me >= 0) {
      const myRoleIdx = ROLES.indexOf(seats[me].role)
      const [seatH, scoutCodesRaw] = await Promise.all([
        this.darklot.seatHandles(tableId, me),
        this.darklot.seatScouts(tableId, me),
      ])
      const [bidH, scoutResultH, feedbackH] = seatH
      const answered = Array.from(scoutCodesRaw as bigint[])
        .slice(0, round)
        .flatMap((code, idx) => {
          const decoded = decodeScoutCode(Number(code))
          return decoded ? [{ ...decoded, round: idx + 1 }] : []
        })
      usedScouts = [...new Set(answered.map((a) => a.kind))]

      const roleHandleMap: Record<number, string> = {
        0: maxTierH,
        1: rarePlusH,
        2: lowH,
        5: fakeCountH,
      }
      const roleH = roleHandleMap[myRoleIdx]
      const runnerSlots = myRoleIdx === 3 ? Array.from({ length: round + 1 }, (_, k) => (runnerStart + k) % SLOTS) : []
      const owlSlots = myRoleIdx === 4 && round === ROUNDS ? Array.from({ length: SLOTS }, (_, s) => s) : []

      const privHandles: string[] = [bidH]
      if (roleH) privHandles.push(roleH)
      for (const s of [...runnerSlots, ...owlSlots]) privHandles.push(itemHandlesList[s][0])
      for (const a of answered) {
        if (a.kind === 'appraise') privHandles.push(scoutResultH[a.round - 1])
        else if (a.kind === 'sample') {
          const s = a.slots[0]
          privHandles.push(itemHandlesList[s][0], itemHandlesList[s][1], itemHandlesList[s][2])
        } else {
          for (const s of a.slots) privHandles.push(itemHandlesList[s][0])
        }
      }
      for (let k = 1; k < round; k++) privHandles.push(feedbackH[k - 1])

      const priv = await this.fhe.userDecrypt(privHandles, DARKLOT, { force: opts?.force })
      myBid = bidH === ethers.ZeroHash ? 0 : Number(priv[bidH])

      privateIntel = {}
      if (myRoleIdx === 0 && roleH) {
        const tier = Number(priv[roleH]) as TierIndex
        privateIntel.maxTier = { tier, tierName: TIER_NAMES[tier] }
      }
      if (myRoleIdx === 1 && roleH) privateIntel.rareOrBetterCount = Number(priv[roleH])
      if (myRoleIdx === 2 && roleH) privateIntel.scrapAndCommonTotalValue = Number(priv[roleH])
      if (myRoleIdx === 5 && roleH) privateIntel.forgedCount = Number(priv[roleH])

      for (const s of [...runnerSlots, ...owlSlots]) {
        knownTiers[s] = Number(priv[itemHandlesList[s][0]]) as TierIndex
      }

      const scoutResults: Array<Record<string, unknown>> = []
      for (const a of answered) {
        if (a.kind === 'appraise') {
          const rareSubtotal = Number(priv[scoutResultH[a.round - 1]])
          privateIntel.rareSubtotal = rareSubtotal
          scoutResults.push({ round: a.round, kind: 'appraise', rareSubtotal })
        } else if (a.kind === 'sample') {
          const s = a.slots[0]
          const it = itemFromReveal(
            priv[itemHandlesList[s][0]],
            priv[itemHandlesList[s][1]],
            priv[itemHandlesList[s][2]],
          )
          knownItems[s] = it
          knownTiers[s] = it.tier
          scoutResults.push({ round: a.round, kind: 'sample', crate: s + 1, item: it })
        } else {
          const crates = a.slots.map((s) => {
            const tier = Number(priv[itemHandlesList[s][0]]) as TierIndex
            knownTiers[s] = tier
            return { crate: s + 1, tier, tierName: TIER_NAMES[tier] }
          })
          scoutResults.push({ round: a.round, kind: 'glimpse', crates })
        }
      }
      if (scoutResults.length) privateIntel.scouts = scoutResults

      const isInformant = myRoleIdx === 6
      bidFeedback = []
      for (let k = 1; k < round; k++) {
        const bucket = Number(priv[feedbackH[k - 1]])
        const led = roundLeaders[k] === me && bucket === (isInformant ? 3 : 1)
        bidFeedback.push({
          round: k,
          bucket,
          description: led ? `you led round ${k}` : describeFeedback(bucket, isInformant),
        })
      }
    }

    // Simple valuation helper from revealed crates & visible tiers
    let knownValueSum = 0
    let tierOnlyExpected = 0
    let unseenCount = 0
    for (let s = 0; s < SLOTS; s++) {
      if (knownItems[s]) knownValueSum += knownItems[s].value
      else if (knownTiers[s] !== undefined) tierOnlyExpected += EXPECTED_BY_TIER[knownTiers[s]]
      else unseenCount++
    }
    const estimatedExpected = Math.round(knownValueSum + tierOnlyExpected + unseenCount * EXPECTED_UNSEEN_CRATE)

    const crates = Array.from({ length: SLOTS }, (_, s) => {
      if (done) {
        const it = itemFromReveal(
          pub[itemHandlesList[s][0]],
          pub[itemHandlesList[s][1]],
          pub[itemHandlesList[s][2]],
        )
        return { crate: s + 1, status: 'open', ...it }
      }
      if (knownItems[s]) return { crate: s + 1, status: 'inspected', ...knownItems[s] }
      if (knownTiers[s] !== undefined) {
        return { crate: s + 1, status: 'tier_only', tier: knownTiers[s], tierName: TIER_NAMES[knownTiers[s]] }
      }
      return { crate: s + 1, status: 'sealed' }
    })

    const availableScouts =
      me >= 0 && round < ROUNDS
        ? (['appraise', 'sample', 'glimpse'] as const).filter((k) => !usedScouts.includes(k))
        : []

    return {
      ok: true,
      tableId,
      mode,
      phase,
      round,
      seated,
      deadline,
      secondsLeft,
      mySeat: me >= 0 ? me : null,
      myRole: me >= 0 ? seats[me].role : null,
      myBidFloor: myBid,
      myBidSubmittedThisRound: me >= 0 ? seats[me].bidThisRound : false,
      needsMyBid: me >= 0 && phase === 'bidding' && !seats[me].bidThisRound && secondsLeft > 0,
      canAdvance:
        phase === 'resolving' ||
        (phase === 'bidding' && (secondsLeft === 0 || seats.every((s) => s.bidThisRound))),
      seats,
      roundLeaders,
      publicClues: {
        scrapCount,
        round2TierClue: round >= 2 ? { crate: clue1 + 1, tier: knownTiers[clue1], tierName: TIER_NAMES[knownTiers[clue1]] } : null,
        round3FullClue: round >= 3 ? { crate: clue2 + 1, item: knownItems[clue2] } : null,
      },
      privateIntel,
      bidFeedback,
      usedScouts,
      availableScouts,
      crates,
      valuationHint: done
        ? null
        : {
            knownValue: knownValueSum,
            estimatedExpectedValue: estimatedExpected,
            estimatedReserve: Math.min(STAKE, Math.floor((estimatedExpected * 80) / 100)),
          },
      result: done
        ? {
            sold: Boolean(info.sold),
            winnerSeat: Number(info.winner),
            winnerPlayer: seats[Number(info.winner)]?.player ?? null,
            isWinnerMe: Number(info.winner) === me && Boolean(info.sold),
            price: Number(info.price),
            trueValue: Number(info.sold ? info.value : pub[totalH]),
            hiddenReserve: Number(pub[reserveH]),
            claimed: Boolean(await this.darklot.lotItemsClaimed(tableId)),
          }
        : null,
    }
  }

  async advance(tableId: number, opts?: { force?: boolean }) {
    await this.ensureSepolia()
    const info = await this.darklot.tableInfo(tableId)
    const phase = PHASES[Number(info.phase)]
    if (phase === 'bidding') {
      const data = this.darklot.interface.encodeFunctionData('closeRound', [tableId])
      const { txHash, receipt } = await this.signer.sendContractCall(DARKLOT, data, { force: opts?.force })
      return { ok: true, action: 'closeRound', tableId, txHash, blockNumber: receipt.blockNumber }
    }
    if (phase === 'resolving') {
      const handles = (await this.darklot.roundHandles(tableId)) as string[]
      const pub = await this.fhe.publicDecryptWithProof(handles)
      const data = this.darklot.interface.encodeFunctionData('finalizeRound', [
        tableId,
        pub.abiEncodedClearValues,
        pub.decryptionProof,
      ])
      const { txHash, receipt } = await this.signer.sendContractCall(DARKLOT, data, { force: opts?.force })
      return { ok: true, action: 'finalizeRound', tableId, txHash, blockNumber: receipt.blockNumber }
    }
    return { ok: true, action: 'noop', tableId, phase }
  }

  async waitRound(tableId: number, opts?: { timeoutSec?: number; autoAdvance?: boolean; force?: boolean }) {
    await this.ensureSepolia()
    const address = await this.signer.getAddress()
    const deadlineMs = Date.now() + (opts?.timeoutSec ?? 150) * 1000
    let resolvingSince: number | null = null

    while (Date.now() < deadlineMs) {
      const info = await this.darklot.tableInfo(tableId)
      const phase = PHASES[Number(info.phase)]
      const seated = Number(info.seated)
      const nowSec = Math.floor(Date.now() / 1000)

      if (phase === 'done') {
        return this.state(tableId, { force: opts?.force })
      }

      if (phase === 'bidding') {
        resolvingSince = null
        let myBidDone = false
        let allBid = true
        for (let s = 0; s < seated; s++) {
          const seatInfo = await this.darklot.seatInfo(tableId, s)
          if (!seatInfo.bidThisRound) allBid = false
          if (seatInfo.player.toLowerCase() === address.toLowerCase()) myBidDone = Boolean(seatInfo.bidThisRound)
        }
        if (!myBidDone) {
          return this.state(tableId, { force: opts?.force })
        }
        if (opts?.autoAdvance && (allBid || nowSec >= Number(info.deadline) + 5)) {
          try {
            await this.advance(tableId, { force: opts?.force })
          } catch (err) {
            if (err instanceof ConfirmingError) throw err
            // Benign race when another participant or bot worker closes the round first.
          }
        }
      } else if (phase === 'resolving') {
        resolvingSince ??= Date.now()
        if (opts?.autoAdvance && Date.now() - resolvingSince > 15_000) {
          try {
            await this.advance(tableId, { force: opts?.force })
          } catch (err) {
            if (err instanceof ConfirmingError) throw err
            // Benign race when another participant or bot worker finalizes the round first.
          }
          resolvingSince = Date.now()
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 3500))
    }

    return { ...(await this.state(tableId, { force: opts?.force })), timedOut: true }
  }

  async bid(params: { tableId: number; amount: number; scout?: ScoutName; useVoucher?: boolean; force?: boolean }) {
    await this.ensureSepolia()
    const bidCap = Number(await this.darklot.BID_CAP())
    if (!Number.isInteger(params.amount) || params.amount < 0 || params.amount > bidCap) {
      throw new Error(`Bid amount must be an integer between 0 and ${bidCap}.`)
    }
    const enc = await this.fhe.encrypt16(DARKLOT, params.amount)

    let data: string
    if (params.useVoucher) {
      data = this.darklot.interface.encodeFunctionData('bidWithSampleVoucher', [
        params.tableId,
        enc.handle,
        enc.proof,
      ])
    } else {
      const scoutIdx = SCOUTS.indexOf(params.scout ?? 'none')
      if (scoutIdx < 0) throw new Error(`Invalid scout: ${params.scout}. Use one of: ${SCOUTS.join(', ')}`)
      data = this.darklot.interface.encodeFunctionData('bid', [
        params.tableId,
        enc.handle,
        ethers.ZeroHash,
        enc.proof,
        scoutIdx,
        0,
      ])
    }

    const { txHash, receipt } = await this.signer.sendContractCall(DARKLOT, data, { force: params.force })
    return {
      ok: true,
      action: params.useVoucher ? 'bidWithSampleVoucher' : 'bid',
      tableId: params.tableId,
      amount: params.amount,
      nextScout: params.useVoucher ? 'sampleVoucher' : (params.scout ?? 'none'),
      txHash,
      blockNumber: receipt.blockNumber,
    }
  }

  async warehouse() {
    await this.ensureSepolia()
    const address = await this.signer.getAddress()
    const latestBlock = await this.provider.getBlockNumber()
    const [chips, vouchers, joinedLogs] = await Promise.all([
      this.darklot.balanceOf(address) as Promise<bigint>,
      this.darklot.sampleVouchers(address) as Promise<bigint>,
      queryLogsChunked(this.darklot, this.darklot.filters.Joined(null, null, address), DEPLOY_BLOCK, latestBlock),
    ])

    const tableIds = [...new Set(joinedLogs.map((l) => Number(l.args.id)))].sort((a, b) => b - a)
    const pendingLots: Array<{ tableId: number; value: number; price: number }> = []
    const items: Array<RevealedItem & { id: number; lotId: number; slot: number; voucherEligible: boolean }> = []

    for (const tableId of tableIds) {
      const info = await this.darklot.tableInfo(tableId)
      if (PHASES[Number(info.phase)] !== 'done' || !info.sold) continue
      const winnerSeat = await this.darklot.seatInfo(tableId, Number(info.winner))
      if (winnerSeat.player.toLowerCase() !== address.toLowerCase()) continue
      const claimed = (await this.darklot.lotItemsClaimed(tableId)) as boolean
      if (!claimed) {
        pendingLots.push({ tableId, value: Number(info.value), price: Number(info.price) })
        continue
      }
      const firstId = tableId * SLOTS
      const rows = await Promise.all(
        Array.from({ length: SLOTS }, (_, slot) => this.darklot.collectibles(firstId + slot)),
      )
      for (let slot = 0; slot < SLOTS; slot++) {
        const row = rows[slot]
        if (row.owner.toLowerCase() !== address.toLowerCase()) continue
        const item = itemFromReveal(row.tier, row.value, row.fake)
        items.push({
          id: firstId + slot,
          lotId: tableId,
          slot: slot + 1,
          ...item,
          voucherEligible: item.tier === 2 && !item.fake,
        })
      }
    }

    return {
      ok: true,
      address,
      chips: Number(chips),
      sampleVouchers: Number(vouchers),
      pendingLots,
      items,
      totalItemValue: items.reduce((sum, it) => sum + it.value, 0),
      redeemableRareIds: items.filter((it) => it.voucherEligible).map((it) => it.id),
    }
  }

  async claimLot(tableId: number, opts?: { force?: boolean }) {
    await this.ensureSepolia()
    const handles = (await this.darklot.lotItemHandles(tableId)) as string[]
    const pub = await this.fhe.publicDecryptWithProof(handles)
    const data = this.darklot.interface.encodeFunctionData('claimLotItems', [
      tableId,
      pub.abiEncodedClearValues,
      pub.decryptionProof,
    ])
    const { txHash, receipt } = await this.signer.sendContractCall(DARKLOT, data, { force: opts?.force })
    return { ok: true, action: 'claimLot', tableId, txHash, blockNumber: receipt.blockNumber }
  }

  async sellItems(itemIds: number[] | 'all', opts?: { force?: boolean }) {
    await this.ensureSepolia()
    let ids: number[]
    if (itemIds === 'all') {
      const wh = await this.warehouse()
      ids = wh.items.map((it) => it.id)
    } else {
      ids = itemIds
    }
    if (ids.length === 0) throw new Error('No collectible item IDs to sell.')
    const data = this.darklot.interface.encodeFunctionData('sellItems', [ids])
    const { txHash, receipt } = await this.signer.sendContractCall(DARKLOT, data, { force: opts?.force })
    const address = await this.signer.getAddress()
    const chips = Number(await this.darklot.balanceOf(address))
    return { ok: true, action: 'sellItems', soldIds: ids, txHash, blockNumber: receipt.blockNumber, chips }
  }

  async redeemVoucher(itemIds?: number[], opts?: { force?: boolean }) {
    await this.ensureSepolia()
    let ids = itemIds
    if (!ids || ids.length === 0) {
      const wh = await this.warehouse()
      if (wh.redeemableRareIds.length < 3) {
        throw new Error(`Need 3 genuine Rare items to redeem a Sample Voucher (have ${wh.redeemableRareIds.length}).`)
      }
      ids = wh.redeemableRareIds.slice(0, 3)
    }
    if (ids.length !== 3) throw new Error('Exactly 3 genuine Rare item IDs are required.')
    const data = this.darklot.interface.encodeFunctionData('redeemItems', [SAMPLE_VOUCHER_RECIPE, ids])
    const { txHash, receipt } = await this.signer.sendContractCall(DARKLOT, data, { force: opts?.force })
    const address = await this.signer.getAddress()
    const sampleVouchers = Number(await this.darklot.sampleVouchers(address))
    return { ok: true, action: 'redeemVoucher', usedIds: ids, txHash, blockNumber: receipt.blockNumber, sampleVouchers }
  }
}
