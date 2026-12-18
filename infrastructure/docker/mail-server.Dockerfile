FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY apps/mail-server ./apps/mail-server
COPY packages/mail-core ./packages/mail-core
COPY packages/types ./packages/types

RUN npm install --no-audit --no-fund && npm install --no-save tsx@4.19.3
RUN chown -R node:node /app

USER node
EXPOSE 2525 2587 8085

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8085/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npx", "tsx", "apps/mail-server/src/index.ts"]
