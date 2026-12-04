// DarkLot bot process (DESIGN §7.6): fills waiting tables, plays its seats with the shared engine, and drives
// closeRound / finalizeRound for every recent table.
// Run: BOT_KEYS=keys.json node scripts/bot.ts   (keys.json = JSON array of private keys)
import fs from "node:fs";
import { ethers } from "ethers";
import { createInstance, SepoliaConfig } from "@zama-fhe/relayer-sdk/node";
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
  type Rng,
  type Tier,
} from "../../web/src/game/engine.ts";

const RPC = process.env.RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
const deployment = JSON.parse(fs.readFileSync(new URL("../deployments/sepolia/DarkLot.json", import.meta.url), "utf8"));
const GAME: string = process.env.GAME ?? deployment.address;
const CUSDT: string = deployment.args[0];
const FAUCET: string = JSON.parse(
  fs.readFileSync(new URL("../deployments/sepolia/CUSDTFaucet.json", import.meta.url), "utf8"),
).address;
const RESTOCK = 10; // tickets bought at a time: one faucet drip of 10 cUSDT
const TICKET_PRICE = 1_000_000n;
const KEYS_FILE = process.env.BOT_KEYS;
if (!KEYS_FILE) throw new Error("BOT_KEYS (path to a JSON array of private keys) is required");
const SEAT_WAIT = Number(process.env.SEAT_WAIT ?? 5); // seconds a vs-bots table waits for more humans before bots sit
const POLL_MS = Number(process.env.POLL ?? 5) * 1000;
const JOIN_GAS = 30_000_000;
const RECENT = 10; // how many tables back (both modes) to keep driving

const [BIDDING, RESOLVING] = [1n, 2n];
const BOTS_MODE = 0; // bots only ever sit at vs-bots tables, never PvP
const [EYE, COUNTER, SCAVENGER, RUNNER, OWL, APPRAISER] = [0, 1, 2, 3, 4, 5];
const ZERO = ethers.ZeroHash;
const BOT_PERSONAS: Persona[] = [PERSONAS.nit, PERSONAS.balanced, PERSONAS.maniac];

const provider = new ethers.JsonRpcProvider(RPC);
const wallets = (JSON.parse(fs.readFileSync(KEYS_FILE, "utf8")) as string[]).map((k) => new ethers.Wallet(k, provider));
const game = new ethers.Contract(GAME, deployment.abi, provider);
const scoutView = new ethers.Contract(GAME, ["function seatScouts(uint256,uint8) view returns (uint8[3])"], provider);
const scoutTools = await scoutView.seatScouts(0, 0).then(() => true, (error: unknown) => {
  if (ethers.isError(error, "CALL_EXCEPTION")) return false; // earlier Sepolia deployment
  throw error;
});
const token = new ethers.Contract(
  CUSDT,
  ["function confidentialTransferAndCall(address to, bytes32 amount, bytes proof, bytes data) returns (bytes32)"],
  provider,
);
const faucet = new ethers.Contract(FAUCET, ["function drip()"], provider);
const fhe = await createInstance({ ...SepoliaConfig, network: RPC });
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------------------------------------------------------------- decryption

type Auth = { kp: { publicKey: string; privateKey: string }; sig: string; start: number };
const DAYS = 7;
const auths = new Map<string, Auth>();

async function authFor(w: ethers.Wallet): Promise<Auth> {
  let a = auths.get(w.address);
  if (!a) {
    const kp = fhe.generateKeypair();
    const start = Math.floor(Date.now() / 1000);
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
  }
  return publicCache.get(h)!;
}

// ---------------------------------------------------------------- per-seat play

type Play = {
  seat: number;
  role: number;
  persona: Persona;
  rng: Rng;
  intel: Intel;
  bid: number;
  learned: number; // last round whose intel has been gathered
};
const plays = new Map<string, Play>(); // `${tableId}:${address}`

function newPlay(seat: number, role: number): Play {
  const rng = mulberry32((Math.random() * 2 ** 32) >>> 0);
  return {
    seat,
    role,
    persona: BOT_PERSONAS[Math.floor(rng() * 3)],
    rng,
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
  const [, scoutResults] = await game.seatHandles(id, p.seat);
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
  const { mean } = estimate(p.intel, p.rng);
  // DESIGN §7.6: in the last round bots lift to 80% of their estimate, since the hidden reserve is 80% of the true total.
  // ponytail: bot-only, the simulator's botBid does not do this; move it into engine.ts if sim numbers should include it.
  const floor = round === 3 ? Math.floor(mean * 0.8) : 0;
  p.bid = clampBid(Math.max(botBid(round, mean, p.persona, p.rng), floor), p.bid);
  const next = scoutId(scoutTools && round < 3 ? botScout(round + 1, ROLES[p.role]) : undefined);
  const enc = await fhe.createEncryptedInput(GAME, w.address).add16(p.bid).encrypt();
  await send(w, "bid", id, enc.handles[0], ZERO, enc.inputProof, next, 0);
  log(`table ${id} r${round} seat ${p.seat} bid ${p.bid} (est ${mean.toFixed(0)})`);
}

// ---------------------------------------------------------------- loop

/** Sends with 30% gas headroom: txs landing in the same block can use more than estimateGas saw. */
async function send(w: ethers.Wallet, method: string, ...args: unknown[]) {
  const c = game.connect(w) as ethers.Contract;
  const gas: bigint = await c[method].estimateGas(...args);
  return (await c[method](...args, { gasLimit: (gas * 13n) / 10n })).wait();
}

/** Drips 10 test cUSDT and spends it on tickets: order through transferAndCall, then confirm the public `paid` flag. */
async function restock(w: ethers.Wallet) {
  await (await (faucet.connect(w) as ethers.Contract).drip()).wait();
  const enc = await fhe
    .createEncryptedInput(CUSDT, w.address)
    .add64(BigInt(RESTOCK) * TICKET_PRICE)
    .encrypt();
  const data = ethers.AbiCoder.defaultAbiCoder().encode(["uint32"], [RESTOCK]);
  const r = await (
    await (token.connect(w) as ethers.Contract).confidentialTransferAndCall(GAME, enc.handles[0], enc.inputProof, data)
  ).wait();
  const ordered = r.logs
    .filter((l: ethers.Log) => l.address.toLowerCase() === GAME.toLowerCase())
    .map((l: ethers.Log) => game.interface.parseLog(l))
    .find((e: ethers.LogDescription | null) => e?.name === "TicketsOrdered");
  const pid = ordered.args.purchaseId as bigint;
  const res = await fhe.publicDecrypt([(await game.purchases(pid)).paid]);
  await send(w, "confirmTickets", pid, res.abiEncodedClearValues, res.decryptionProof);
  log(`bot ${w.address} bought ${RESTOCK} tickets (order ${pid})`);
}

const restocking = new Set<string>();
const firstSeen = new Map<bigint, number>();

/** Keeps every bot stocked with tickets ahead of time, so a human never waits on a purchase. */
async function restockAll() {
  for (const w of wallets) {
    if (restocking.has(w.address) || (await game.tickets(w.address)) > 0n) continue;
    restocking.add(w.address);
    restock(w)
      .catch((e) => log(`bot ${w.address} restock failed: ${(e as Error).message.slice(0, 200)}`))
      .finally(() => restocking.delete(w.address));
  }
}

async function fillSeats(now: number) {
  await restockAll();
  const id: bigint = await game.openTable(BOTS_MODE);
  const info = await game.tableInfo(id);
  const seated = Number(info.seated);
  if (seated === 0) return; // bots never start a table on their own
  if (!firstSeen.has(id)) firstSeen.set(id, now);
  if (now - firstSeen.get(id)! < SEAT_WAIT) return;

  const taken = new Set<string>();
  for (let s = 0; s < seated; s++) taken.add((await game.seatInfo(id, s)).player);
  const ready: ethers.Wallet[] = [];
  for (const w of wallets) {
    if (ready.length === 4 - seated) break;
    if (taken.has(w.address)) continue;
    if (restocking.has(w.address) || (await game.tickets(w.address)) === 0n) continue;
    const bal: bigint = await game.balanceOf(w.address);
    if ((await game.registered(w.address)) && bal < 400n) {
      try {
        await send(w, "claimRelief");
        log(`bot ${w.address} short of chips (${bal}), claimed relief`);
      } catch (e) {
        log(`bot ${w.address} short of chips (${bal}), relief not available: ${(e as Error).message.slice(0, 100)}`);
      }
      continue;
    }
    ready.push(w);
  }
  // All empty seats are taken at once, so the fixed gas limit covers whichever join lands last and seals the lot
  // (12-14M gas on Sepolia, worst case untested); only the gas actually used is charged.
  const results = await Promise.allSettled(
    ready.map(async (w) => {
      const role = Math.floor(Math.random() * 7);
      const c = game.connect(w) as ethers.Contract;
      const first = scoutId(scoutTools ? botScout(1, ROLES[role]) : undefined);
      const r = await (await c.join(BOTS_MODE, role, first, 0, ZERO, "0x", { gasLimit: JOIN_GAS })).wait();
      const joined = r.logs
        .map((l: ethers.Log) => game.interface.parseLog(l))
        .find((e: ethers.LogDescription | null) => e?.name === "Joined");
      const [tableId, seat] = [joined.args.tableId as bigint, Number(joined.args.seat)];
      plays.set(`${tableId}:${w.address}`, newPlay(seat, role));
      log(`table ${tableId} bot joined seat ${seat} role ${role} gas ${r.gasUsed}`);
    }),
  );
  for (const r of results)
    if (r.status === "rejected") log(`table ${id} bot join failed: ${(r.reason as Error).message.slice(0, 200)}`);
}

async function drive(id: bigint, now: number) {
  const info = await game.tableInfo(id);
  if (info.phase === BIDDING) {
    const round = Number(info.round);
    let bids = 0;
    const mine: Promise<void>[] = [];
    for (let s = 0; s < 4; s++) {
      const seat = await game.seatInfo(id, s);
      if (seat.bidThisRound) {
        bids++;
        continue;
      }
      const w = wallets.find((x) => x.address === seat.player);
      if (!w || now >= Number(info.deadline)) continue;
      const key = `${id}:${w.address}`;
      if (!plays.has(key)) plays.set(key, newPlay(s, Number(seat.role)));
      mine.push(playRound(id, w, plays.get(key)!, round));
    }
    // Seats bid in parallel: each one waits ~30s on the relayer (decrypt + input proof).
    const results = await Promise.allSettled(mine);
    for (const r of results) {
      if (r.status === "fulfilled") bids++;
      else log(`table ${id} r${round} bid failed: ${(r.reason as Error).message.slice(0, 200)}`);
    }
    if (bids === 4 || now >= Number(info.deadline)) {
      await send(wallets[0], "closeRound", id);
      log(`table ${id} r${round} closed`);
    }
  } else if (info.phase === RESOLVING) {
    const res = await fhe.publicDecrypt(await game.roundHandles(id));
    await send(wallets[0], "finalizeRound", id, res.abiEncodedClearValues, res.decryptionProof);
    const [leader, sold, price, value] = ethers.AbiCoder.defaultAbiCoder().decode(
      ["uint8", "bool", "uint16", "uint16"],
      res.abiEncodedClearValues,
    );
    log(`table ${id} r${info.round} result leader=${leader} sold=${sold} price=${price} value=${value}`);
  }
}

log(`bots ${wallets.map((w) => w.address).join(", ")} on ${GAME}`);
for (;;) {
  try {
    const now = (await provider.getBlock("latest"))!.timestamp;
    await fillSeats(now);
    const count: bigint = await game.tableCount(); // drives both modes
    for (let id = count > BigInt(RECENT) ? count - BigInt(RECENT) : 0n; id < count; id++) await drive(id, now);
  } catch (e) {
    // Process boundary: log and retry next tick (RPC hiccups, relayer timeouts, races with other callers).
    log("tick failed:", (e as Error).message.slice(0, 300));
  }
  await new Promise((r) => setTimeout(r, POLL_MS));
}
