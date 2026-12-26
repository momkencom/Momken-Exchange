FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY apps/worker ./apps/worker
COPY apps/mail-server ./apps/mail-server
COPY packages/mail-core ./packages/mail-core
COPY packages/types ./packages/types
COPY packages/database ./packages/database

RUN npm install --no-audit --no-fund && npm run db:generate:postgresql --workspace=@vanguard/database && npm install --no-save tsx@4.19.3
RUN mkdir -p /data/attachments && chown -R node:node /app /data/attachments

USER node
EXPOSE 8086

HEALTHCHECK --interval=20s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8086/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npx", "tsx", "apps/worker/src/index.ts"]
