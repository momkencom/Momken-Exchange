import http from 'node:http';
import type { IngestedEmailEnvelope } from '../../../packages/types/src/index';

// MOCKED — in-memory, data lost on container sleep
const store = new Map<string, unknown>();
export const redis = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown) => {
    store.set(k, v);
    return 'OK';
  },
  del: async (k: string) => store.delete(k),
  incr: async (k: string) => {
    const n = (Number(store.get(k)) || 0) + 1;
    store.set(k, n);
    return n;
  },
};

export async function handleInboundJob(envelope: IngestedEmailEnvelope) {
  console.log(
    `[worker:smtp-inbound] Indexing message ${envelope.internetMessageId} for org=${envelope.organizationId}`
  );
  return { indexed: true, organizationId: envelope.organizationId };
}

export async function handleOutboundJob(jobId?: string) {
  console.log(`[worker:smtp-outbound] Dispatching queued outbound job ${jobId ?? 'inline'}`);
  return { dispatched: true };
}

export function startExchangeWorkers() {
  return {
    inboundWorker: { process: handleInboundJob },
    outboundWorker: { process: handleOutboundJob },
  };
}

const isDirectExecution =
  typeof require !== 'undefined' &&
  typeof module !== 'undefined' &&
  require.main === module;

if (isDirectExecution) {
  startExchangeWorkers();
  const healthPort = Number(process.env.WORKER_HEALTH_PORT ?? 8086);
  const server = http.createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/health' || path === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'vanguard-worker' }));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  server.listen(healthPort, '0.0.0.0', () => {
    console.log(`[worker] Background mail worker & health probe listening on 0.0.0.0:${healthPort}`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

