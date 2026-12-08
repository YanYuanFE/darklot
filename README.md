# DarkLot

Confidential blind-lot auction game on the Zama Protocol (FHEVM), built for Zama Developer Program Mainnet Season 5.

Four bidders compete for a lot whose contents are generated onchain and stay encrypted. Scouting abilities reveal partial facts about the lot to one player only. Bids are sealed and played for chips; every seat costs a 1 cUSDT ticket (ERC-7984 confidential token) that funds the season prize pool. The lot is opened only after the hammer falls.

## Layout

- `contracts/` — Hardhat workspace (Zama FHEVM template)
- `web/` — frontend (Vite + React): home `/`, rules `/docs`, table `/play`, warehouse `/warehouse`, and ranking `/leaderboard`. The table supports offline practice and two Sepolia modes.

## Develop

```bash
cd contracts
npm install
npx hardhat test
```

```bash
cd web
npm install
echo 'VITE_WC_PROJECT_ID=<WalletConnect project id from cloud.reown.com>' > .env.local
npm run dev        # npm run abi after a redeploy refreshes src/chain/darklot.ts
```

When serving `web/dist` on a static host, configure an SPA fallback to `index.html` so routes such as `/docs/roles` can load directly.

Sepolia tables use the standalone bot in `contracts/scripts/bot.ts`. It fills empty seats on bot tables and advances rounds for both modes. The browser and the worker read the same Sepolia contract.

## Frontend on Vercel

Connect `YanYuanFE/darklot` to Vercel with **`web`** as the Root Directory and **`main`** as the Production Branch. Browser wallets work by default. To enable WalletConnect QR codes, set `VITE_WC_PROJECT_ID` in the project's environment. `web/vercel.json` builds the Vite app and rewrites deep links such as `/docs/roles` to the SPA.

## Bot on Dokploy

In the Dokploy Compose service, select GitHub as the source, `YanYuanFE/darklot` as the repository, `main` as the branch, and `./deploy/dokploy.compose.yml` as the Compose Path. Enable Autodeploy with the On Push trigger. Dokploy builds the bot image on the VPS from `deploy/bot.Dockerfile`.

The Compose service mounts a dedicated English BIP-39 recovery phrase from `/etc/dokploy/darklot-bot/wallet.mnemonic` on the VPS. Store the phrase as a single line in a file readable by the container's `node` user (UID 1000). The worker derives three wallets at `m/44'/60'/0'/0/0` through `m/44'/60'/0'/0/2`.

Optional Dokploy settings:

| Setting | Purpose |
| --- | --- |
| `DARKLOT_BOT_MNEMONIC_PATH` | Absolute path to the mnemonic file on the VPS. |
| `RPC_URL` | Optional Sepolia RPC for the worker. Defaults to publicnode. |
| `GAME` | Optional contract override. Deploy the frontend with matching contract addresses when using an override. |
| `DARKLOT_BOT_IMAGE` | Optional image tag. Defaults to `darklot-bot:local`. |

The worker runs continuously and polls Sepolia every five seconds by default. Use one runner per bot wallet set, and stop the old runner before switching to the Dokploy service. Check the Dokploy logs for `DarkLot bot started`, then open a human-vs-bot table to verify seating.

Each bot wallet needs Sepolia ETH for gas. On the VPS, run `docker compose -f deploy/dokploy.compose.yml run --rm bot node contracts/scripts/bot.ts --addresses` from the repository root to list the public addresses for funding.

From `contracts/`, run `node --env-file=.env scripts/bot.ts` with Node.js 22 or later to start the worker locally. The local runner accepts `BOT_MNEMONIC`, `BOT_MNEMONIC_FILE`, `BOT_PRIVATE_KEYS` (a JSON array), or `BOT_KEYS` (the path to a JSON file containing the array). Append `--addresses` to list public addresses.
