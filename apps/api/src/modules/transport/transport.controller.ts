import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import type { IngestedEmailEnvelope } from '../../../../../packages/types/src/index';
import { verifyIngestionSignature } from '../../../../mail-server/src/hmac-signer';
import { TransportService } from './transport.service';

@Controller('api/v1/transport')
export class TransportController {
  constructor(private readonly transportService: TransportService) {}

  /**
   * Internal webhook invoked exclusively by apps/mail-server after SMTP MIME stream parsing.
   */
  @Post('ingest')
  @HttpCode(HttpStatus.ACCEPTED)
  async ingestInboundEmail(
    @Headers('x-vanguard-signature') signature: string | undefined,
    @Headers('x-vanguard-organization-id') headerOrgId: string | undefined,
    @Body() envelope: IngestedEmailEnvelope
  ) {
    const secret = process.env.INGEST_SHARED_SECRET ?? 'dev-ingest-hmac-secret';
    const rawBody = JSON.stringify(envelope);

    if (!signature || !verifyIngestionSignature(rawBody, signature, secret)) {
      throw new UnauthorizedException('Invalid mail-server HMAC ingestion signature.');
    }
    if (headerOrgId && headerOrgId !== envelope.organizationId) {
      throw new UnauthorizedException('Tenant organization header mismatch on SMTP ingestion.');
    }

    return this.transportService.persistIngestedEnvelope(envelope);
  }
}
