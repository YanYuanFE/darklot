import { createHmac } from "node:crypto";
import { ethers } from "ethers";
import { createInstance, SepoliaConfig } from "@zama-fhe/relayer-sdk/node";
import { abi, CUSDT, DARKLOT, FAUCET } from "../../web/src/chain/darklot.ts";
import {
  botBid,
  botScout,
  clampBid,
  decodeScout,
  emptyIntel,
  estimate,
  mulberry32,
  PERSONAS,
  ROLES,
  scoutId,
  type Intel,
  type Persona,
  type Tier,
} from "../../web/src/game/engine.ts";

const DEFAULT_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const RESTOCK = 10;
const TICKET_PRICE = 1_000_000n;
const RECENT = 10;
const INITIAL_LOOKBACK = 50;
const MAX_PUBLIC_CACHE = 512;
const PURCHASE_LOOKBACK = 4_000;
const TX_TIMEOUT = 60_000;
const JOIN_GAS_CAP = 16_777_216n;

const [BIDDING, RESOLVING, DONE] = [1n, 2n, 3n];
const [BOTS_MODE, PVP_MODE] = [0, 1];
const [EYE, COUNTER, SCAVENGER, RUNNER, OWL, APPRAISER] = [0, 1, 2, 3, 4, 5];
const ZERO = ethers.ZeroHash;
const BOT_PERSONAS: Persona[] = [PERSONAS.nit, PERSONAS.balanced, PERSONAS.maniac];
const DAYS = 7;

type Auth = { kp: { publicKey: string; privateKey: string }; sig: string; start: number };
type Play = { seat: number; role: number; seed: number; persona: Persona; intel: Intel; bid: number; learned: number };

export async function createBot({
  keys,
  rpcUrl = DEFAULT_RPC,
  gameAddress = DARKLOT,
  seatWait = 5,
}: {
  keys: string[];
  rpcUrl?: string;
  gameAddress?: string;
  seatWait?: number;
}) {
  const RPC = rpcUrl;
  const GAME = ethers.getAddress(gameAddress);
  const provider = new ethers.JsonRpcProvider(RPC);
  const wallets = keys.map((key) => new ethers.Wallet(key, provider));
  if (!wallets.length) throw new Error("At least one bot wallet is required.");
  if ((await provider.getNetwork()).chainId !== 11155111n) throw new Error("Bot RPC must connect to Sepolia.");

  const game = new ethers.Contract(GAME, abi, provider);
  const [bidCap, feePct, stake, reliefCooldown, cusdtAddress] = await Promise.all([
    game.BID_CAP().then(Number),
    game.FEE_PCT().then(Number),
    game.STAKE() as Promise<bigint>,
    game.RELIEF_COOLDOWN() as Promise<bigint>,
    (game.cusdt() as Promise<string>).catch(() => CUSDT),
  ]);
  const scoutView = new ethers.Contract(GAME, ["function seatScouts(uint256,uint8) view returns (uint8[3])"], provider);
  const scoutTools = await scoutView.seatScouts(0, 0).then(() => true, (error: unknown) => {
    if (ethers.isError(error, "CALL_EXCEPTION")) return false; // earlier Sepolia deployment
    throw error;
  });
  const inventorySupported = await game.lotItemsClaimed(0).then(() => true, (error: unknown) => {
    if (ethers.isError(error, "CALL_EXCEPTION")) return false;
    throw error;
  });
  const token = new ethers.Contract(
    cusdtAddress,
    ["function confidentialTransferAndCall(address to, bytes32 amount, bytes proof, bytes data) returns (bytes32)"],
    provider,
  );
  const faucet = new ethers.Contract(FAUCET, ["function drip()"], provider);
  const fhe = await createInstance({ ...SepoliaConfig, network: RPC });
  const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

  // ---------------------------------------------------------------- decryption

  const auths = new Map<string, Auth>();

  async function authFor(w: ethers.Wallet): Promise<Auth> {
    const start = Math.floor(Date.now() / 1000);
    let a = auths.get(w.address);
    if (!a || start >= a.start + DAYS * 86400 - 300) {
      const kp = fhe.generateKeypair();
      const eip = fhe.createEIP712(kp.publicKey, [GAME], start, DAYS);
      const sig = await w.signTypedData(
        eip.domain,
        { UserDecryptRequestVerification: [...eip.types.UserDecryptRequestVerification] },
        eip.message,
      );
      a = { kp, sig: sig.replace("0x", ""), start };
      auths.set(w.address, a);
    }
    return a;
  }

  /** Decrypts handles this wallet is allowed to read; uninitialized handles read as 0. */
  async function userDecrypt(w: ethers.Wallet, handles: string[]): Promise<Record<string, bigint | boolean>> {
    const live = [...new Set(handles.filter((h) => h !== ZERO))];
    if (!live.length) return {};
    const a = await authFor(w);
    const res = await fhe.userDecrypt(
      live.map((handle) => ({ handle, contractAddress: GAME })),
      a.kp.privateKey,
      a.kp.publicKey,
      a.sig,
      [GAME],
      w.address,
      a.start,
      DAYS,
    );
    return res as Record<string, bigint | boolean>;
  }

  const publicCache = new Map<string, bigint | boolean>();
  async function publicValue(h: string) {
    if (!publicCache.has(h)) {
      const res = await fhe.publicDecrypt([h]);
      publicCache.set(h, res.clearValues[h as `0x${string}`] as bigint | boolean);
      if (publicCache.size > MAX_PUBLIC_CACHE) {
        const oldest = publicCache.keys().next().value;
        if (oldest !== undefined) publicCache.delete(oldest);
      }
    }
    return publicCache.get(h)!;
  }

  // ---------------------------------------------------------------- per-seat play

  const plays = new Map<string, Play>(); // `${tableId}:${address}`

  function newPlay(id: bigint, w: ethers.Wallet, seat: number, role: number): Play {
    const seed = createHmac("sha256", w.privateKey).update(`${GAME}:${id}`).digest().readUInt32BE();
    return {
      seat,
      role,
      persona: BOT_PERSONAS[seed % BOT_PERSONAS.length],
      seed,
      intel: emptyIntel(),
      bid: 0,
      learned: 0,
    };
  }

  /** Pulls everything this seat may know before bidding in `round` into its engine Intel. */
  async function learn(id: bigint, w: ethers.Wallet, p: Play, round: number) {
    const lot = await game.lotHandles(id);
    const { runnerStart, clue1, clue2 } = await game.lotSlots(id);
    const intel = p.intel;
    const want: string[] = [];
    const tierSlots: number[] = [];

    intel.scrap = Number(await publicValue(lot.scrapCount));
    if (p.learned === 0) {
      const roleHandle = {
        [EYE]: lot.maxTier,
        [COUNTER]: lot.rarePlus,
        [SCAVENGER]: lot.low,
        [APPRAISER]: lot.fakeCount,
      }[p.role];
      if (roleHandle) want.push(roleHandle);
    }
    if (p.role === RUNNER) for (let k = 0; k <= round; k++) tierSlots.push((Number(runnerStart) + k) % 8);
    if (p.role === OWL && round === 3) for (let i = 0; i < 8; i++) tierSlots.push(i);
    const tierH = await Promise.all(tierSlots.map(async (s) => (await game.itemHandles(id, s))[0] as string));
    want.push(...tierH);
    const [previousBid, scoutResults] = await game.seatHandles(id, p.seat);
    want.push(previousBid);
    const codes: bigint[] = scoutTools ? await scoutView.seatScouts(id, p.seat) : [];
    const reveals = await Promise.all(
      codes.slice(p.learned, round).map(async (code, i) => {
        const scout = decodeScout(Number(code));
        if (!scout) return;
        if (scout.kind === "appraise") return { ...scout, handles: [scoutResults[p.learned + i]] as string[] };
        const items = await Promise.all(scout.slots.map((slot) => game.itemHandles(id, slot)));
        const handles = scout.kind === "sample" ? [...items[0]] : items.map((item) => item[0]);
        return { ...scout, handles: handles as string[] };
      }),
    );
    for (const reveal of reveals) if (reveal) want.push(...reveal.handles);

    const v = await userDecrypt(w, want);
    p.bid = previousBid === ZERO ? 0 : Number(v[previousBid]);
    if (p.learned === 0) {
      if (p.role === EYE) intel.maxTier = Number(v[lot.maxTier]) as Tier;
      if (p.role === COUNTER) intel.rarePlus = Number(v[lot.rarePlus]);
      if (p.role === SCAVENGER) intel.low = Number(v[lot.low]);
      if (p.role === APPRAISER) intel.fakes = Number(v[lot.fakeCount]);
    }
    tierSlots.forEach((s, i) => (intel.tiers[s] = Number(v[tierH[i]]) as Tier));
    for (const reveal of reveals) {
      if (!reveal) continue;
      const [first, value, fake] = reveal.handles;
      if (reveal.kind === "appraise") intel.rareValue = Number(v[first]);
      else if (reveal.kind === "sample") {
        intel.known[reveal.slots[0]] = { tier: Number(v[first]) as Tier, value: Number(v[value]), fake: v[fake] === true, kind: 0 };
      } else reveal.slots.forEach((s, i) => (intel.tiers[s] = Number(v[reveal.handles[i]]) as Tier));
    }

    // Public clues: a tier after round 1, a full item after round 2.
    if (round >= 2)
      intel.tiers[Number(clue1)] = Number(await publicValue((await game.itemHandles(id, clue1))[0])) as Tier;
    if (round >= 3) {
      const [t, val, fake] = await game.itemHandles(id, clue2);
      intel.known[Number(clue2)] = {
        tier: Number(await publicValue(t)) as Tier,
        value: Number(await publicValue(val)),
        fake: (await publicValue(fake)) === true,
        kind: 0,
      };
    }
  }

  async function playRound(id: bigint, w: ethers.Wallet, p: Play, round: number) {
    if (p.learned < round) {
      await learn(id, w, p, round);
      p.learned = round;
    }
    const rng = mulberry32(p.seed ^ Math.imul(round, 0x9e3779b9));
    const { mean } = estimate(p.intel, rng);
    const floor = round === 3 ? Math.floor(mean * 0.8) : 0;
    const bid = clampBid(Math.max(botBid(round, mean, p.persona, rng, feePct), floor), p.bid, bidCap);
    const next = scoutId(scoutTools && round < 3 ? botScout(round + 1, ROLES[p.role]) : undefined);
    const enc = await fhe.createEncryptedInput(GAME, w.address).add16(bid).encrypt();
    await send(w, "bid", [id, enc.handles[0], ZERO, enc.inputProof, next, 0]);
    p.bid = bid;
    log(`table ${id} r${round} seat ${p.seat} sealed a bid`);
  }

  // ---------------------------------------------------------------- loop

  /** Derive each transaction from current chain state and wait for its receipt before reusing the signer. */
  async function sendContract(
    w: ethers.Wallet,
    contract: ethers.Contract,
    method: string,
    args: readonly unknown[],
    gasLimit?: bigint,
  ) {
    if (await hasPendingTransaction(w)) throw new Error("Wallet already has a pending transaction.");
    const c = contract.connect(w) as ethers.Contract;
    if (gasLimit === undefined) {
      const gas: bigint = await c[method].estimateGas(...args);
      const buffered = (gas * 13n) / 10n;
      gasLimit = buffered > JOIN_GAS_CAP ? JOIN_GAS_CAP : buffered;
    }
    return (await c[method](...args, { gasLimit })).wait(1, TX_TIMEOUT);
  }

  function send(w: ethers.Wallet, method: string, args: readonly unknown[], gasLimit?: bigint) {
    return sendContract(w, game, method, args, gasLimit);
  }

  let operatorCursor = 0;
  async function pickOperator(): Promise<ethers.Wallet> {
    let fallback: ethers.Wallet | undefined;
    for (let offset = 0; offset < wallets.length; offset++) {
      const idx = (operatorCursor + offset) % wallets.length;
      const w = wallets[idx];
      if (await hasPendingTransaction(w)) continue;
      const balance = await provider.getBalance(w.address);
      if (balance > 0n) {
        operatorCursor = (idx + 1) % wallets.length;
        return w;
      }
      fallback ??= w;
    }
    return fallback ?? wallets[0];
  }

  async function confirmPurchase(w: ethers.Wallet, id: bigint, handle: string) {
    const res = await fhe.publicDecrypt([handle as `0x${string}`]);
    await send(w, "confirmTickets", [id, res.abiEncodedClearValues, res.decryptionProof]);
  }

  async function restock(w: ethers.Wallet, blockNumber: number) {
    // Recover a purchase mined before the previous invocation could confirm it.
    const orders = await game.queryFilter(game.filters.TicketsOrdered(null, w.address), Math.max(0, blockNumber - PURCHASE_LOOKBACK), blockNumber);
    for (const order of orders.reverse()) {
      if (!("args" in order)) continue;
      const [id] = order.args;
      const purchase = await game.purchases(id);
      if (purchase.confirmed) break;
      await confirmPurchase(w, id, purchase.paid);
      if ((await game.tickets(w.address)) > 0n) return;
    }

    // Request the proof first so a relayer outage does not spend gas on repeated faucet calls.
    const enc = await fhe.createEncryptedInput(cusdtAddress, w.address).add64(BigInt(RESTOCK) * TICKET_PRICE).encrypt();
    await sendContract(w, faucet, "drip", []);
    const data = ethers.AbiCoder.defaultAbiCoder().encode(["uint32"], [RESTOCK]);
    const receipt = await sendContract(w, token, "confidentialTransferAndCall", [GAME, enc.handles[0], enc.inputProof, data]);
    const ordered = receipt.logs
      .filter((l: ethers.Log) => l.address.toLowerCase() === GAME.toLowerCase())
      .map((l: ethers.Log) => game.interface.parseLog(l))
      .find((e: ethers.LogDescription | null) => e?.name === "TicketsOrdered");
    if (!ordered) throw new Error("Ticket purchase confirmation event missing.");
    const id = ordered.args.purchaseId as bigint;
    await confirmPurchase(w, id, (await game.purchases(id)).paid);
    log(`bot ${w.address} confirmed ticket order ${id}`);
  }

  function logFailure(action: string, error: unknown) {
    const message = error instanceof Error
      ? (error as { shortMessage?: string }).shortMessage ?? error.message
      : "Unknown error";
    log(`${action}: ${message.split("\n")[0].replace(/https?:\/\/[^\s"']+/g, "[URL]").slice(0, 200)}`);
  }

  async function hasPendingTransaction(w: ethers.Wallet) {
    const [pending, latest] = await Promise.all([
      provider.getTransactionCount(w.address, "pending"),
      provider.getTransactionCount(w.address, "latest"),
    ]);
    return pending > latest;
  }

  async function eligible(w: ethers.Wallet, block: ethers.Block) {
    try {
      const [registered, balance, tickets, lastRelief, pending] = await Promise.all([
        game.registered(w.address), game.balanceOf(w.address), game.tickets(w.address),
        game.lastRelief(w.address) as Promise<bigint>,
        hasPendingTransaction(w),
      ]);
      if (pending) return false;
      if (registered && balance < stake) {
        if (BigInt(block.timestamp) < lastRelief + reliefCooldown) return false;
        await send(w, "claimRelief", []);
        if ((await game.balanceOf(w.address)) < stake) return false;
      }
      if (tickets === 0n) await restock(w, block.number);
      return (await game.tickets(w.address)) > 0n;
    } catch (error) {
      logFailure(`bot ${w.address} could not prepare for seating`, error);
      return false;
    }
  }

  let seating: { id: bigint; since: number } | undefined;

  async function fillSeats(block: ethers.Block, canStart: () => boolean) {
    const id: bigint = await game.openTable(BOTS_MODE);
    const { seated } = await game.tableInfo(id);
    if (!seated) {
      seating = undefined;
      return false;
    }
    if (seating?.id !== id) seating = { id, since: block.timestamp };
    if (!canStart() || block.timestamp - seating.since < seatWait) return true;

    const seats = await Promise.all(Array.from({ length: Number(seated) }, (_, index) => game.seatInfo(id, index)));
    const taken = new Set(seats.map((seat) => seat.player.toLowerCase()));
    const available = wallets.filter((wallet) => !taken.has(wallet.address.toLowerCase()));
    const free = 4 - Number(seated);
    const checked = await Promise.all(available.map(async (wallet) => ({ wallet, ready: await eligible(wallet, block) })));
    const ready = checked.filter(({ ready }) => ready).slice(0, free);

    // join uses the currently open table. Recheck before each transaction so a completed table does not
    // send a full batch of bots into the next table, and so one bad signer does not block the others.
    for (const { wallet } of ready) {
      if (!canStart()) break;
      const current: bigint = await game.openTable(BOTS_MODE);
      const currentSeated = (await game.tableInfo(id)).seated;
      if (current !== id || currentSeated === 0n) break;
      const role = Math.floor(Math.random() * ROLES.length);
      const scout = scoutId(scoutTools ? botScout(1, ROLES[role]) : undefined);
      try {
        // Reserve the 16.77M EIP-7825 cap only when this join can land as the 4th (sealing) seat.
        await send(wallet, "join", [BOTS_MODE, role, scout, 0, ZERO, "0x"], currentSeated >= 2n ? JOIN_GAS_CAP : undefined);
        log(`bot ${wallet.address} joined human-vs-bot table ${id}`);
      } catch (error) {
        logFailure(`table ${id} bot join failed`, error);
      }
    }
    return true;
  }

  async function drive(id: bigint, phase: bigint, round: number, deadline: number, now: number) {
    if (phase === BIDDING) {
      const seats = await Promise.all(Array.from({ length: 4 }, (_, index) => game.seatInfo(id, index)));
      const pending = seats.flatMap((seat, index) => {
        if (seat.bidThisRound || now >= deadline) return [];
        const wallet = wallets.find((w) => w.address.toLowerCase() === seat.player.toLowerCase());
        if (!wallet) return [];
        return [{ wallet, index, role: Number(seat.role) }];
      });
      const submitted = await Promise.allSettled(pending.map(async ({ wallet, index, role }) => {
        const key = `${id}:${wallet.address}`;
        const play = plays.get(key) ?? newPlay(id, wallet, index, role);
        plays.set(key, play);
        await playRound(id, wallet, play, round);
      }));
      for (const result of submitted) {
        if (result.status === "rejected") logFailure(`table ${id} r${round} bid failed`, result.reason);
      }
      const bidCount = seats.filter((seat) => seat.bidThisRound).length + submitted.filter((result) => result.status === "fulfilled").length;
      if (bidCount === 4 || now >= deadline) {
        const op = await pickOperator();
        await send(op, "closeRound", [id]);
        log(`table ${id} r${round} closed`);
      }
    } else if (phase === RESOLVING) {
      const res = await fhe.publicDecrypt(await game.roundHandles(id));
      const op = await pickOperator();
      await send(op, "finalizeRound", [id, res.abiEncodedClearValues, res.decryptionProof]);
      log(`table ${id} r${round} finalized`);
    }
  }

  /** Claims and sells collectibles for bot-won lots so bot chip balances recycle instead of bleeding out. */
  async function liquidateBotLot(id: bigint, winnerSeat: number): Promise<boolean> {
    const winnerAddr = (await game.seatInfo(id, winnerSeat)).player as string;
    const w = wallets.find((wallet) => wallet.address.toLowerCase() === winnerAddr.toLowerCase());
    if (!w) return true;
    const claimed: boolean = await game.lotItemsClaimed(id);
    if (!claimed) {
      const handles: string[] = await game.lotItemHandles(id);
      const res = await fhe.publicDecrypt(handles);
      await send(w, "claimLotItems", [id, res.abiEncodedClearValues, res.decryptionProof]);
    }
    const itemIds = Array.from({ length: 8 }, (_, slot) => id * 8n + BigInt(slot));
    const items = await Promise.all(itemIds.map((itemId) => game.collectibles(itemId)));
    const owned = itemIds.filter((_, index) => (items[index].owner as string).toLowerCase() === w.address.toLowerCase());
    if (owned.length) {
      await send(w, "sellItems", [owned]);
      log(`table ${id} bot liquidated ${owned.length} won collectibles`);
    }
    return true;
  }

  const trackedTables = new Set<bigint>();
  let initialized = false;

  async function tick(canStart = () => true) {
    const block = await provider.getBlock("latest");
    if (!block) throw new Error("Sepolia did not return a latest block.");
    const [count, openBots, openPvp]: [bigint, bigint, bigint] = await Promise.all([
      game.tableCount(),
      game.openTable(BOTS_MODE),
      game.openTable(PVP_MODE),
    ]);
    const lookback = BigInt(initialized ? RECENT : INITIAL_LOOKBACK);
    initialized = true;
    const first = count > lookback ? count - lookback : 0n;
    for (let id = first; id < count; id++) trackedTables.add(id);
    trackedTables.add(openBots);
    trackedTables.add(openPvp);

    const ids = [...trackedTables].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const tables = await Promise.all(ids.map(async (id) => ({ id, info: await game.tableInfo(id) })));
    for (const { id, info } of tables) {
      if (info.phase !== DONE || id === openBots || id === openPvp) continue;
      if (inventorySupported && info.sold) {
        if (!canStart()) continue;
        try {
          if (!(await liquidateBotLot(id, Number(info.winner)))) continue;
        } catch (error) {
          logFailure(`table ${id} bot liquidation failed`, error);
          continue;
        }
      }
      trackedTables.delete(id);
    }
    const active = tables.filter(({ info }) => info.phase === BIDDING || info.phase === RESOLVING);
    const live = new Set(active.map(({ id }) => id.toString()));
    for (const key of plays.keys()) if (!live.has(key.split(":")[0])) plays.delete(key);
    for (const { id, info } of active) {
      if (!canStart()) break;
      try {
        const now = (await provider.getBlock("latest"))?.timestamp ?? block.timestamp;
        await drive(id, info.phase, Number(info.round), Number(info.deadline), now);
      } catch (error) {
        logFailure(`table ${id} could not advance`, error);
      }
    }

    const waitingForBots = await fillSeats(block, canStart);
    return { activeTables: active.length, waitingForBots };
  }

  return { tick, stop: () => provider.destroy() };
}
