FROM node:24-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/content/package.json packages/content/package.json
COPY packages/game-core/package.json packages/game-core/package.json
COPY packages/protocol/package.json packages/protocol/package.json
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci

COPY . .
RUN npm run build

FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001

COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/content/package.json ./packages/content/package.json
COPY --from=build /app/packages/content/src ./packages/content/src
COPY --from=build /app/packages/game-core/package.json ./packages/game-core/package.json
COPY --from=build /app/packages/game-core/src ./packages/game-core/src
COPY --from=build /app/packages/protocol/package.json ./packages/protocol/package.json
COPY --from=build /app/packages/protocol/src ./packages/protocol/src
COPY --from=build /app/apps/server/package.json ./apps/server/package.json
COPY --from=build /app/apps/server/src ./apps/server/src
COPY --from=build /app/apps/server/migrations ./apps/server/migrations
COPY --from=build /app/apps/web/dist ./apps/web/dist

EXPOSE 3001
CMD ["node", "--import", "tsx", "apps/server/src/main.ts"]
