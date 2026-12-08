// Long-running Sepolia bot. Works locally and in the Dokploy container.
import fs from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { Wallet } from "ethers";
import { botWalletKeys } from "./bot-wallets.mts";

const { BOT_PRIVATE_KEYS, BOT_KEYS, BOT_MNEMONIC, BOT_MNEMONIC_FILE } = process.env;
const source = BOT_PRIVATE_KEYS?.trim() || (BOT_KEYS && fs.readFileSync(BOT_KEYS, "utf8"));
let mnemonic = BOT_MNEMONIC;
if (!source && !mnemonic?.trim() && BOT_MNEMONIC_FILE) {
  mnemonic = fs.readFileSync(BOT_MNEMONIC_FILE, "utf8");
}
const keys = botWalletKeys(source, mnemonic);
if (process.argv.includes("--addresses")) {
  for (const key of keys) console.log(new Wallet(key).address);
} else {
  const { createBot } = await import("./bot-worker.mts");
  const bot = await createBot({
    keys,
    rpcUrl: process.env.RPC_URL || undefined,
    gameAddress: process.env.GAME || undefined,
    seatWait: Number(process.env.SEAT_WAIT ?? 5),
  });
  const pollMs = Number(process.env.POLL ?? 5) * 1000;
  const shutdown = new AbortController();
  const stop = () => shutdown.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  console.log(`DarkLot bot started with ${keys.length} Sepolia wallet(s).`);

  try {
    while (!shutdown.signal.aborted) {
      try {
        await bot.tick(() => !shutdown.signal.aborted);
      } catch (error) {
        const name = error instanceof Error ? error.name : "Unknown error";
        console.error(`Bot tick failed (${name}); retrying on the next tick.`);
      }
      try {
        await delay(pollMs, undefined, { signal: shutdown.signal });
      } catch (error) {
        if (!shutdown.signal.aborted) throw error;
      }
    }
  } finally {
    bot.stop();
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}
