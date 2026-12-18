FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY apps/mcp-server ./apps/mcp-server
COPY packages/types ./packages/types

RUN npm install --no-audit --no-fund && npm install --no-save tsx@4.19.3
RUN chown -R node:node /app

USER node
EXPOSE 8090

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8090/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npx", "tsx", "apps/mcp-server/src/index.ts"]
