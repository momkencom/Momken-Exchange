export * from './config';
export * from './hmac-signer';
export * from './mime-parser';
export * from './smtp-ingestion.server';
export * from './smtp-submission.server';
export * from './outbound-relay.service';

import http from 'node:http';
import { loadMailServerConfig } from './config';
import {
  SmtpIngestionServer,
  createHttpBackendIngestDispatcher,
} from './smtp-ingestion.server';
import {
  SmtpSubmissionServer,
  timingSafeCredentialEqual,
} from './smtp-submission.server';
import { OutboundRelayService } from './outbound-relay.service';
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

  const inboundServer = new SmtpIngestionServer({
    port: cfg.inboundPort,
    host: cfg.host,
    bannerName: cfg.bannerName,
    maxSizeBytes: cfg.maxMessageSizeBytes,
    ingestSharedSecret: cfg.ingestSharedSecret,
    rateLimitMaxPerMinute: cfg.rateLimitMaxPerMinute,
    tlsKeyPem: cfg.tlsKeyPem,
    tlsCertPem: cfg.tlsCertPem,
    getTenantDirectory: () => defaultDirectory,
    onEnvelopeIngested: dispatcher,
  });

  const relayService = new OutboundRelayService({
    host: cfg.relayHost,
    port: cfg.relayPort,
    secure: cfg.relaySecure,
    captureStreamOnly: process.env.SMTP_RELAY_CAPTURE_ONLY === 'true',
    dkim:
      cfg.dkimDomain && cfg.dkimPrivateKey
        ? {
            domainName: cfg.dkimDomain,
            keySelector: cfg.dkimSelector,
            privateKey: cfg.dkimPrivateKey,
          }
        : undefined,
  });

  const submissionServer = new SmtpSubmissionServer({
    port: cfg.submissionPort,
    host: cfg.host,
    bannerName: cfg.bannerName,
    maxSizeBytes: cfg.maxMessageSizeBytes,
    tlsKeyPem: cfg.tlsKeyPem,
    tlsCertPem: cfg.tlsCertPem,
    relayService,
    verifyCredentials: (username, password) => {
      const expected = cfg.submissionUsers[username.toLowerCase()];
      if (!expected) return false;
      return timingSafeCredentialEqual(expected, password);
    },
  });

  const healthServer = http.createServer((req, res) => {
    const reqPath = (req.url ?? '/').split('?')[0];
    if (reqPath === '/health' || reqPath === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          service: 'vanguard-mail-server',
          hostname: cfg.bannerName,
          inbound: inboundServer.getMetrics(),
          submission: submissionServer.getMetrics(),
        })
      );
      return;
    }

    if (reqPath === '/metrics') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          inbound: inboundServer.getMetrics(),
          submission: submissionServer.getMetrics(),
          recentTransactions: inboundServer.getRecentTransactions(),
        })
      );
      return;
    }

    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  Promise.all([
    inboundServer.start(),
    submissionServer.start(),
    new Promise<void>((resolve, reject) => {
      healthServer.once('error', reject);
      healthServer.listen(cfg.healthPort, cfg.host, () => resolve());
    }),
  ])
    .then(([inboundAddr, submissionAddr]) => {
      console.log(
        `[mail-server] Inbound SMTP listening on ${inboundAddr.host}:${inboundAddr.port}`
      );
      console.log(
        `[mail-server] Submission SMTP listening on ${submissionAddr.host}:${submissionAddr.port}`
      );
      console.log(
        `[mail-server] Health & metrics probe listening on ${cfg.host}:${cfg.healthPort}`
      );
    })
    .catch((err) => {
      console.error('[mail-server] Failed to start SMTP services:', err);
      process.exit(1);
    });

  const shutdown = async () => {
    await Promise.allSettled([
      inboundServer.stop(),
      submissionServer.stop(),
      new Promise<void>((resolve) => healthServer.close(() => resolve())),
    ]);
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
