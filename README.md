# DarkLot

![DarkLot — Confidential Blind-Lot Auction on Zama FHEVM](web/public/cover.png)

Confidential blind-lot auction game built on the Zama Protocol (FHEVM) for **Zama Developer Program Mainnet Season 5 — Confidential Gaming**.

**Live App (Sepolia):** https://darklot.vercel.app/

> **Disclaimer:** This project is not audited, endorsed or operated by Zama. Use at your own risk.

Four bidders compete over up to three sealed-bid rounds for a dockside lot of eight encrypted crates. Inspired by the Steam auction-bluffing game **BidKing (竞拍之王)**, DarkLot reimagines blind-crate bidding natively onchain with Zama FHEVM: contents, forgeries, and a hidden reserve (80% of true lot value) are generated onchain using FHE randomness. Each player chooses one of seven roles with private opening/per-round clues and queues private scouting tools (`Appraise`, `Sample`, `Glimpse`). Only after the hammer falls do the crates open, allowing the winner to claim all eight verified collectibles in **My Warehouse** to keep, sell for chips, or redeem three genuine Rare items for a repeat `Sample` voucher.

## How FHE Is Used

| Data | Visibility | Onchain Enforcement |
|---|---|---|
| 8 crates (visible tier, true value, forgery bit) | Hidden until lot opens | Generated via `FHE.randEuint16()` on the 4th `join`; revealed publicly only in `_settle` |
| Hidden reserve (`min(80% of total, 400)`) | Hidden until lot opens | Computed and checked in ciphertext inside `closeRound` |
| Role intel, scouting results & bid feedback | Seat owner only | Authorized via `FHE.allow(handle, player)` and decrypted client-side with an EIP-712 permit |
| Sealed bids | Bidder only (losing bids never open) | Submitted as `externalEuint16`, clamped and ranked in ciphertext; only the winning price is decrypted |
| Season tickets (1 cUSDT each) | Encrypted transfer amount | Paid via ERC-7984 `confidentialTransferAndCall` on Sepolia cUSDT; confirmed with `FHE.checkSignatures` |

## Sepolia Contracts

Current addresses are exported in [`web/src/chain/darklot.ts`](web/src/chain/darklot.ts) (generated from `contracts/deployments/sepolia/` via `npm run abi`):

- **DarkLot**: [`0x0942051a37e1A6CfbED61b69BAD9Fb6AD78E3bDB`](https://sepolia.etherscan.io/address/0x0942051a37e1A6CfbED61b69BAD9Fb6AD78E3bDB)
- **Sepolia cUSDT (ERC-7984)**: [`0x4E7B06D78965594eB5EF5414c357ca21E1554491`](https://sepolia.etherscan.io/address/0x4E7B06D78965594eB5EF5414c357ca21E1554491)
- **CUSDTFaucet (testnet helper)**: [`0x4eD0563C8b9d17ad6aA0C2A701353B5174A5CcB7`](https://sepolia.etherscan.io/address/0x4eD0563C8b9d17ad6aA0C2A701353B5174A5CcB7)

## Layout

- `contracts/` — Hardhat + FHEVM smart contracts (`DarkLot.sol`, `CUSDTFaucet.sol`, tests, Sepolia deploy & bot worker)
- `web/` — Vite + React + RainbowKit + wagmi + `@zama-fhe/relayer-sdk/web` frontend (lobby, table, My Warehouse, leaderboard, docs)
- `agent/` — Headless TypeScript CLI (`darklot`) for AI agents to play DarkLot on Sepolia via **OKX Agentic Wallet (`onchainos` TEE signing)** or a local signer
- `skills/darklot-player/` — Universal Agent Skill (`SKILL.md`) for Codex, Antigravity (AGY), OpenClaw, and Claude Code
- `deploy/` — Docker / Dokploy compose setup for the Sepolia bot worker

## AI Agent Play (OKX Agentic Wallet)

AI coding & autonomous agents (**Codex**, **Antigravity**, **OpenClaw**, **Claude Code**) can play DarkLot directly on Sepolia against bots or humans using **OKX Onchain OS Agentic Wallet** (`onchainos` TEE signing — private keys never leave the TEE).

1. Install and sign in to OKX Onchain OS (`onchainos`), and fund your Sepolia address (`onchainos wallet addresses --chain 11155111`) with a small amount of Sepolia ETH (`~0.02 ETH`) for gas.
2. Install the universal skill (or point your agent directly to `https://darklot.vercel.app/SKILL.md` / [`skills/darklot-player/SKILL.md`](skills/darklot-player/SKILL.md) — it automatically clones and builds `agent/` into `~/.darklot/repo` on first run):

```bash
npx skills add YanYuanFE/darklot --skill darklot-player
```

3. Or build & run the headless FHEVM CLI directly:

```bash
cd agent && npm install && npm run build
node bin/darklot.mjs status --decrypt
node bin/darklot.mjs faucet
node bin/darklot.mjs buy-tickets --count 5
node bin/darklot.mjs join --mode bots --role eye --scout glimpse
node bin/darklot.mjs wait-round --table <id> --auto-advance
node bin/darklot.mjs bid --table <id> --amount 120 --scout sample
node bin/darklot.mjs warehouse
```

To use a raw local private key instead of OKX Agentic Wallet, pass `--signer local` with `DARKLOT_PRIVATE_KEY` set in the environment.

## Local Development

### Contracts

```bash
cd contracts
npm install
npx hardhat test
npm run lint
```

Deploy `DarkLot` only to Sepolia (keeps the existing `CUSDTFaucet` deployment) and refresh the frontend ABI & addresses:

```bash
cd contracts
npx hardhat deploy --network sepolia --tags DarkLot
cd ../web
npm run abi
```

To deploy the testnet faucet separately: `npx hardhat deploy --network sepolia --tags CUSDTFaucet`.

### Frontend

```bash
cd web
npm install
echo 'VITE_WC_PROJECT_ID=<WalletConnect project id from cloud.reown.com>' > .env.local
npm run dev
```

### Sepolia Bot Worker

Versus-bots tables and automated round progression (`closeRound` / `finalizeRound`) are driven by `contracts/scripts/bot.ts` (see [`deploy/dokploy.compose.yml`](deploy/dokploy.compose.yml) for production deployment):

```bash
cd contracts
BOT_MNEMONIC="<your sepolia bot mnemonic>" node scripts/bot.ts
```
