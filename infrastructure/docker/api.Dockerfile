FROM node:22-alpine AS builder
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY apps/api ./apps/api
COPY packages ./packages

RUN npm install --include=dev --no-audit --no-fund
RUN npm run --prefix packages/database db:generate:postgresql
RUN npm run build --workspace=apps/api
RUN npm prune --omit=dev

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder --chown=node:node /app/packages ./packages

USER node
EXPOSE 4000

HEALTHCHECK --interval=20s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "const s=require('node:net').connect(4000,'127.0.0.1',()=>{s.end();process.exit(0)});s.on('error',()=>process.exit(1))"

CMD ["node", "--import", "tsx", "apps/api/dist/apps/api/src/main.js"]
