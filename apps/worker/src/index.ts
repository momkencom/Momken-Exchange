import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import type { IngestedEmailEnvelope } from '../../../packages/types/src/index';

const connection = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
});

export function startExchangeWorkers() {
  const inboundWorker = new Worker<IngestedEmailEnvelope>(
    'smtp-inbound',
    async (job) => {
      const envelope = job.data;
      console.log(
        `[worker:smtp-inbound] Indexing message ${envelope.internetMessageId} for org=${envelope.organizationId}`
      );
      return { indexed: true, organizationId: envelope.organizationId };
    },
    { connection, concurrency: 10 }
  );

  const outboundWorker = new Worker(
    'smtp-outbound',
    async (job) => {
      console.log(`[worker:smtp-outbound] Dispatching queued outbound job ${job.id}`);
      return { dispatched: true };
    },
    { connection, concurrency: 10 }
  );

  return { inboundWorker, outboundWorker };
}
