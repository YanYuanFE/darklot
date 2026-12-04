# DarkLot

Confidential blind-lot auction game on the Zama Protocol (FHEVM), built for Zama Developer Program Mainnet Season 5.

Four bidders compete for a lot whose contents are generated onchain and stay encrypted. Scouting abilities reveal partial facts about the lot to one player only. Bids are sealed and played for chips; every seat costs a 1 cUSDT ticket (ERC-7984 confidential token) that funds the season prize pool. The lot is opened only after the hammer falls.

## Layout

- `contracts/` — Hardhat workspace (Zama FHEVM template)
- `web/` — frontend (Vite + React): home `#/`, rules `#/docs`, table `#/play` with practice (offline), versus-bots and players-only tables on Sepolia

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

Sepolia tables need the bot process running (`contracts/scripts/bot.ts`): it fills empty seats at versus-bots tables and closes rounds at every table.
