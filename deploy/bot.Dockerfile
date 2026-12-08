FROM node:22-bookworm-slim

WORKDIR /app
COPY contracts/package.json contracts/package-lock.json ./contracts/
RUN npm ci --prefix contracts --omit=dev --no-audit --no-fund

COPY contracts/scripts/bot.ts contracts/scripts/bot-wallets.mts contracts/scripts/bot-worker.mts ./contracts/scripts/
COPY web/package.json ./web/
COPY web/src/chain/darklot.ts ./web/src/chain/
COPY web/src/game/engine.ts ./web/src/game/
COPY web/src/i18n.ts ./web/src/

USER node
CMD ["node", "contracts/scripts/bot.ts"]
