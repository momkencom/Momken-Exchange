import { afterEach, describe, expect, it } from 'bun:test';
import {
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import type { IngestedEmailEnvelope } from '../../../../../packages/types/src/index';
import { signIngestionPayload } from '../../../../mail-server/src/hmac-signer';
import { TransportController } from './transport.controller';

const secret = 'test-only-ingestion-secret-with-more-than-32-characters';
const envelope = { organizationId: 'org-alpha' } as IngestedEmailEnvelope;

function createController() {
  const persistIngestedEnvelope = async (value: IngestedEmailEnvelope) => ({
    persisted: true,
    organizationId: value.organizationId,
  });
  return new TransportController({ persistIngestedEnvelope } as never);
}

afterEach(() => {
  delete process.env.INGEST_SHARED_SECRET;
});

describe('TransportController SMTP ingestion security', () => {
  it('fails closed when the shared secret is not configured', async () => {
    const controller = createController();

    await expect(
      controller.ingestInboundEmail('signature', 'org-alpha', envelope)
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('rejects weak shared secrets instead of using a development fallback', async () => {
    process.env.INGEST_SHARED_SECRET = 'too-short';
    const controller = createController();

    await expect(
      controller.ingestInboundEmail('signature', 'org-alpha', envelope)
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('rejects missing or invalid HMAC signatures', async () => {
    process.env.INGEST_SHARED_SECRET = secret;
    const controller = createController();

    await expect(
      controller.ingestInboundEmail(undefined, 'org-alpha', envelope)
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      controller.ingestInboundEmail('not-a-valid-signature', 'org-alpha', envelope)
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('requires a tenant header that matches the signed envelope tenant', async () => {
    process.env.INGEST_SHARED_SECRET = secret;
    const signature = signIngestionPayload(JSON.stringify(envelope), secret);
    const controller = createController();

    await expect(
      controller.ingestInboundEmail(signature, undefined, envelope)
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      controller.ingestInboundEmail(signature, 'org-beta', envelope)
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('persists only a correctly signed envelope with a matching tenant header', async () => {
    process.env.INGEST_SHARED_SECRET = secret;
    const signature = signIngestionPayload(JSON.stringify(envelope), secret);
    const controller = createController();

    await expect(
      controller.ingestInboundEmail(signature, 'org-alpha', envelope)
    ).resolves.toEqual({ persisted: true, organizationId: 'org-alpha' });
  });
});
