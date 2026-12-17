import { Module } from '@nestjs/common';
import { AccessTokenGuard } from './access-token.guard';
import { PermissionsGuard } from './permissions.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, AccessTokenGuard, PermissionsGuard],
  exports: [AuthService, AccessTokenGuard, PermissionsGuard],
})
export class AuthModule {}
