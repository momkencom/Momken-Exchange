import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  InternalServerErrorException,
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
   * The shared secret and tenant header are mandatory: no development credentials are
   * silently substituted in a deployed environment.
   */
  @Post('ingest')
  @HttpCode(HttpStatus.ACCEPTED)
  async ingestInboundEmail(
    @Headers('x-vanguard-signature') signature: string | undefined,
    @Headers('x-vanguard-organization-id') headerOrgId: string | undefined,
    @Body() envelope: IngestedEmailEnvelope
  ) {
    const secret = process.env.INGEST_SHARED_SECRET;

    if (!secret || secret.length < 32) {
      throw new InternalServerErrorException(
        'SMTP ingestion is not configured: INGEST_SHARED_SECRET must contain at least 32 characters.'
      );
    }

    if (!signature || !verifyIngestionSignature(JSON.stringify(envelope), signature, secret)) {
      throw new UnauthorizedException('Invalid mail-server HMAC ingestion signature.');
    }

    if (!headerOrgId || headerOrgId !== envelope.organizationId) {
      throw new UnauthorizedException('Missing or mismatched tenant organization header on SMTP ingestion.');
    }

    return this.transportService.persistIngestedEnvelope(envelope);
  }
}
