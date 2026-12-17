import { Module } from '@nestjs/common';
import { AccessTokenGuard } from './access-token.guard';
import { PermissionsGuard } from './permissions.guard';

@Module({
  providers: [AccessTokenGuard, PermissionsGuard],
  exports: [AccessTokenGuard, PermissionsGuard],
})
export class AuthModule {}
