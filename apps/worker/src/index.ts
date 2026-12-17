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
