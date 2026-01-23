FROM node:24-bookworm-slim AS build

WORKDIR /usr/src/app

COPY package*.json ./

RUN npm ci

COPY . .

RUN npm run build

FROM node:24-bookworm-slim AS production

ENV NODE_ENV=production

WORKDIR /usr/src/app

RUN apt-get update && apt-get install -y --no-install-recommends \
    dumb-init \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./

RUN npm ci --omit=dev --ignore-scripts

COPY --from=build /usr/src/app/dist ./dist

COPY --from=build /usr/src/app/k8s ./k8s

USER node

EXPOSE 3000

ENTRYPOINT ["/usr/bin/dumb-init", "--"]

CMD ["node", "dist/index.js"]