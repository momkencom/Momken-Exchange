import { Module } from '@nestjs/common';
import { TransportModule } from './modules/transport/transport.module';
import { AuthModule } from './modules/auth/auth.module';

/**
 * Root NestJS Application Module.
 * Domain boundaries are formally declared in ./domain-boundaries.ts across all 20 bounded contexts.
 */
@Module({
  imports: [AuthModule, TransportModule],
})
export class AppModule {}
