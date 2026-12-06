import { Module } from '@nestjs/common';
import { TransportModule } from './modules/transport/transport.module';

/**
 * Root NestJS Application Module.
 * Domain boundaries are formally declared in ./domain-boundaries.ts across all 20 bounded contexts.
 */
@Module({
  imports: [TransportModule],
})
export class AppModule {}
