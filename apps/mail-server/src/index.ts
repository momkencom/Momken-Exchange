export * from './config';
export * from './hmac-signer';
export * from './mime-parser';
export * from './smtp-ingestion.server';
export * from './outbound-relay.service';

import { loadMailServerConfig } from './config';
import {
  SmtpIngestionServer,
  createHttpBackendIngestDispatcher,
} from './smtp-ingestion.server';
import type { TenantDomainLookupEntry } from '../../../packages/mail-core/src/index';

// Standalone daemon entrypoint when launched via `node` / `tsx src/index.ts` inside Docker
const isDirectExecution =
  typeof require !== 'undefined' &&
  typeof module !== 'undefined' &&
  require.main === module;

if (isDirectExecution) {
  const cfg = loadMailServerConfig();
  const dispatcher = createHttpBackendIngestDispatcher(cfg.apiIngestUrl);

  const defaultDirectory: TenantDomainLookupEntry[] = [
    {
      organizationId: 'org_meridian',
      domainName: 'meridian-aero.com',
      mailboxes: [
        {
          mailboxId: 'mbx_nadia',
          primaryAddress: 'nadia.khoury@meridian-aero.com',
          aliases: ['postmaster@meridian-aero.com', 'security@meridian-aero.com'],
        },
        {
          mailboxId: 'mbx_elena',
          primaryAddress: 'elena.rostova@meridian-aero.com',
          aliases: ['ops@meridian-aero.com'],
        },
      ],
    },
    {
      organizationId: 'org_nordic',
      domainName: 'nordicbio.eu',
      mailboxes: [
        {
          mailboxId: 'mbx_henrik',
          primaryAddress: 'henrik.lindqvist@nordicbio.eu',
          aliases: ['admin@nordicbio.eu'],
        },
      ],
    },
  ];

  const daemon = new SmtpIngestionServer({
    port: cfg.inboundPort,
    host: cfg.host,
    bannerName: cfg.bannerName,
    maxSizeBytes: cfg.maxMessageSizeBytes,
    ingestSharedSecret: cfg.ingestSharedSecret,
    getTenantDirectory: () => defaultDirectory,
    onEnvelopeIngested: dispatcher,
  });

  daemon
    .start()
    .then(({ host, port }) => {
      console.log(`[mail-server] SMTP ingestion listening on ${host}:${port}`);
    })
    .catch((err) => {
      console.error('[mail-server] Failed to start SMTP server:', err);
      process.exit(1);
    });
}
