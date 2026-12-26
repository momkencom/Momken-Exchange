export * from './config';
export * from './hmac-signer';
export * from './mime-parser';
export * from './smtp-ingestion.server';
export * from './smtp-submission.server';
export * from './outbound-relay.service';
export * from './direct-mx-delivery.service';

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
import type {
  TenantDomainLookupEntry,
  TransportRuleDescriptor,
} from '../../../packages/mail-core/src/index';

interface DirectoryCacheSnapshot {
  fetchedAtMs: number;
  directory: TenantDomainLookupEntry[];
  transportRulesByOrg: Record<string, TransportRuleDescriptor[]>;
}

// Standalone daemon entrypoint when launched via `node` / `tsx src/index.ts` inside Docker
const isDirectExecution =
  typeof require !== 'undefined' &&
  typeof module !== 'undefined' &&
  require.main === module;

if (isDirectExecution) {
  const cfg = loadMailServerConfig();
  const dispatcher = createHttpBackendIngestDispatcher(cfg.apiIngestUrl);

  let cache: DirectoryCacheSnapshot = {
    fetchedAtMs: 0,
    directory: [],
    transportRulesByOrg: {},
  };

  const loadLiveDirectorySnapshot = async (): Promise<DirectoryCacheSnapshot> => {
    const now = Date.now();
    if (now - cache.fetchedAtMs < 5000) {
      return cache;
    }

    try {
      const response = await fetch(cfg.directoryUrl, {
        method: 'GET',
        headers: {
          'x-vanguard-ingest-secret': cfg.ingestSharedSecret,
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(4000),
      });

      if (response.ok) {
        const json = (await response.json()) as {
          directory?: TenantDomainLookupEntry[];
          transportRulesByOrg?: Record<string, TransportRuleDescriptor[]>;
        };
        cache = {
          fetchedAtMs: now,
          directory: Array.isArray(json.directory) ? json.directory : [],
          transportRulesByOrg: json.transportRulesByOrg ?? {},
        };
      } else {
        console.warn(
          `[mail-server] Directory sync returned HTTP ${response.status}; retaining ${cache.directory.length} cached domain entries`
        );
      }
    } catch (err) {
      console.warn(
        `[mail-server] Directory sync unavailable (${err instanceof Error ? err.message : 'network error'}); retaining ${cache.directory.length} cached entries`
      );
    }

    return cache;
  };

  const inboundServer = new SmtpIngestionServer({
    port: cfg.inboundPort,
    host: cfg.host,
    bannerName: cfg.bannerName,
    maxSizeBytes: cfg.maxMessageSizeBytes,
    ingestSharedSecret: cfg.ingestSharedSecret,
    rateLimitMaxPerMinute: cfg.rateLimitMaxPerMinute,
    tlsKeyPem: cfg.tlsKeyPem,
    tlsCertPem: cfg.tlsCertPem,
    getTenantDirectory: async () => (await loadLiveDirectorySnapshot()).directory,
    getTransportRules: async (orgId) =>
      (await loadLiveDirectorySnapshot()).transportRulesByOrg[orgId] ?? [],
    onEnvelopeIngested: dispatcher,
  });

  const relayAuthUser = process.env.SMTP_RELAY_USER?.trim();
  const relayAuthPass = process.env.SMTP_RELAY_PASS;
  const relayService = new OutboundRelayService({
    host: cfg.relayHost,
    port: cfg.relayPort,
    secure: cfg.relaySecure,
    captureStreamOnly: process.env.SMTP_RELAY_CAPTURE_ONLY === 'true',
    auth: relayAuthUser && relayAuthPass ? { user: relayAuthUser, pass: relayAuthPass } : undefined,
    rejectUnauthorizedTls: process.env.SMTP_RELAY_TLS_REJECT_UNAUTHORIZED !== 'false',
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
          cachedDomains: cache.directory.length,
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
          cachedDomains: cache.directory.length,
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
