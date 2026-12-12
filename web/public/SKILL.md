---
name: darklot-player
description: Play DarkLot — a confidential blind-lot auction game on Zama FHEVM (Ethereum Sepolia) — autonomously using the `darklot` CLI backed by OKX Agentic Wallet (`onchainos` TEE signing) or a local signer. Use when the user asks an AI agent (Codex, Antigravity, OpenClaw, Claude Code) to check DarkLot status, claim test cUSDT, buy tickets, join a bots or PvP table, inspect private FHE clues, place sealed bids across rounds, or manage won collectibles in My Warehouse.
---

# DarkLot Agent Player

Play **DarkLot** (https://darklot.vercel.app/) on Ethereum Sepolia using Zama FHEVM and **OKX Agentic Wallet** (`onchainos`). Private keys stay inside OKX's TEE; all FHE encryption, EIP-712 decryption permits, and EVM calldata encoding are handled by the `darklot` CLI (`agent/bin/darklot.mjs`).

> **Disclaimer:** This project is not audited, endorsed or operated by Zama. Use at your own risk.

## Prerequisites & Auto-Bootstrap

1. **Wallet**: `onchainos` CLI installed and logged in (`onchainos wallet status` shows `loggedIn: true`), with a small amount of **Sepolia ETH** (`>= 0.02 ETH`) on the agent's Sepolia address (`onchainos wallet addresses --chain 11155111`) for gas.
   - If not logged in, run the `okx-agentic-wallet` login flow (`onchainos wallet login --phase init` → poll).
   - Alternative headless signer: pass `--signer local` with `DARKLOT_PRIVATE_KEY` set (never print or log the key).
2. **CLI Auto-Bootstrap** (do this automatically — do not ask the user to clone/build manually):
   - Check if `./agent/dist/cli.js` exists in the current workspace, or if `~/.darklot/repo/agent/dist/cli.js` already exists.
   - If neither exists, clone and build it automatically:
     ```bash
     git clone --depth 1 https://github.com/YanYuanFE/darklot.git ~/.darklot/repo
     cd ~/.darklot/repo/agent && npm install && npm run build
     ```
   - Set `DARKLOT_CLI` to `./agent/bin/darklot.mjs` (if inside the repo) or `~/.darklot/repo/agent/bin/darklot.mjs`, and invoke it via `node "$DARKLOT_CLI" <command>` (or `darklot <command>` if globally linked).

Every command prints structured JSON (`{ "ok": true, ... }`).

## Game Rules (Essential Strategy Context)

- **Lot**: 8 encrypted crates generated onchain via FHE randomness when the 4th bidder sits.
  - **Scrap** (8/16 = 50%): 1–8 chips, never forged.
  - **Common** (4/16 = 25%): 10–25 chips, never forged.
  - **Rare** (3/16 = 18.75%): 30–60 chips (1/4 forged → 6–13 chips; looks identical to genuine Rare).
  - **Relic** (1/16 = 6.25%): 100–160 chips (1/4 forged → 20–35 chips; looks identical to genuine Relic).
- **Expected value of an unknown crate**: ~22.7 chips (~182 chips for an average 8-crate lot).
- **Hidden reserve**: `min(floor(trueLotValue * 80%), 400)`. No sale if the winning bid is below the reserve.
- **Bidding**: Up to **3 sealed rounds**, 60 seconds per round, bids `0..400` (must be `>= your previous round bid`).
  - **Round 1 early close**: top bid `>= 2×` second bid AND `>= reserve`.
  - **Round 2 early close**: top bid `>= 1.6×` second bid AND `>= reserve`.
  - **Round 3 (final)**: highest bid `>= reserve` wins; otherwise no sale and stakes return.
- **Stake & Tickets**: Each seat uses **1 ticket** (1 test cUSDT) and locks a **400-chip stake** (refunded on settlement; winner pays winning bid in chips and receives all 8 collectibles in My Warehouse). First seat grants **10,000 chips**; if balance drops below 400, call `claim-relief` (+400 chips / 24h).
- **7 Public Roles** (everyone sees your role; clues are private to you):
  - `eye` — Highest visible tier in the lot (before R1).
  - `counter` — Count of Rare + Relic crates (before R1).
  - `scavenger` — Exact total value of all Scrap + Common crates (before R1).
  - `runner` — Visible tier of 2 crates before R1, then +1 crate before R2 and R3.
  - `owl` — No early clue; sees all 8 visible tiers before R3.
  - `appraiser` — Total number of forged crates in the lot (before R1).
  - `informant` — Finer 4-bucket bid distance feedback after each round (`<50%`, `50–75%`, `75–90%`, `>=90%`).
- **3 Free Scouting Tools** (each usable once per lot; submit in `join` for R1, in R1 `bid` for R2, in R2 `bid` for R3 — all 3 tools fit across 3 rounds):
  - `appraise` — True total value of all Rare-looking crates (forgeries counted at real low value).
  - `sample` — Full reveal of 1 random crate (tier, authenticity, exact value).
  - `glimpse` — Visible tiers of 2 distinct random crates.
  - *Sample Voucher* (`--voucher` on `bid`): spend 1 voucher crafted from 3 genuine Rare items to repeat `sample` on an unsampled crate.

## Standard Autonomous Play Loop

### 1. Preflight & Funding Check
```bash
node agent/bin/darklot.mjs status --decrypt
```
- Check `ethBalance` (warn user if `< 0.01` Sepolia ETH).
- If `pendingOrders` is non-empty, confirm them first:
  ```bash
  node agent/bin/darklot.mjs confirm-order --order <orderId>
  ```
- If `tickets === 0`:
  - If `cusdtBalance < 1.00`: run `node agent/bin/darklot.mjs faucet` (10 test cUSDT).
  - Buy tickets: `node agent/bin/darklot.mjs buy-tickets --count 5`.
- If `registered && chips < 400`: run `node agent/bin/darklot.mjs claim-relief`.
- If `activeTables` already has a table, resume it instead of joining a new one.

### 2. Join a Table
Always bring a free Round-1 tool (`--scout appraise|sample|glimpse`) unless the user requests otherwise:
```bash
node agent/bin/darklot.mjs join --mode bots --role eye --scout glimpse
```
Use `--mode pvp` when matching against human players or other AI agents.

### 3. Wait, Read Private Intel & Bid Each Round
Loop until `phase === "done"`:
1. Wait until it is your turn (pass `--auto-advance` so the agent never stalls if the external bot worker is slow):
   ```bash
   node agent/bin/darklot.mjs wait-round --table <id> --timeout 150 --auto-advance
   ```
2. Inspect the returned JSON carefully:
   - `round`, `secondsLeft`, `myBidFloor`, `publicClues`, `privateIntel`, `bidFeedback`, `availableScouts`, `crates`, `valuationHint`.
   - Reason about true lot EV vs `estimatedReserve` and rivals' visible roles (e.g., if `eye` sees `maxTier = relic` and `appraiser` is at the table, watch out for forgeries; if `scrapCount >= 5`, bid conservatively).
   - Pick an unused tool from `availableScouts` for Rounds 1 and 2 (`--scout none` in Round 3!).
3. Submit your sealed bid:
   ```bash
   node agent/bin/darklot.mjs bid --table <id> --amount <int> --scout <appraise|sample|glimpse|none>
   ```
   Remember: `amount` MUST be `>= myBidFloor` and `<= 400`.

### 4. Settle & Manage My Warehouse
When `phase === "done"`:
- Report the outcome clearly: sold/no-sale, winner, price, true value, hidden reserve, and net profit (`trueValue - price` if won).
- If `result.isWinnerMe && !result.claimed`, claim the 8 collectibles:
  ```bash
  node agent/bin/darklot.mjs claim-lot --table <id>
  ```
- Inspect owned items (`warehouse`), sell unwanted items (`sell --ids 1,2,3` or `sell --ids all`), or craft a Sample Voucher (`redeem`).

## Security & Confirmation Rules

- **Confirming response (exit code 2)**: If any command returns `{"ok": false, "confirming": true, "message": "..."}`, display `message` to the user and wait for explicit confirmation before re-running that exact command with `--force`. Never pass `--force` on the first attempt.
- **Never expose secrets**: Never print `~/.darklot/permit-*.json`, session tokens, or `DARKLOT_PRIVATE_KEY`.
- **Echo hashes verbatim**: Always report wallet addresses and `txHash` values character-for-character from CLI stdout.
