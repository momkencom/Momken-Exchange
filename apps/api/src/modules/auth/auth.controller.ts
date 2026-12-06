import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UnauthorizedException,
  ForbiddenException,
  UseGuards,
} from '@nestjs/common';
import {
  AuthLoginSchema,
  DisableMfaSchema,
  MfaCodeSchema,
} from '@vanguard/validators';
import { AuthService, type AuthRequestMetadata } from './auth.service';
import { AccessTokenGuard } from './access-token.guard';
import { CurrentPrincipal } from './auth.decorators';
import type { AuthenticatedPrincipal } from './auth.types';

const REFRESH_COOKIE = 'vanguard_refresh';
const REFRESH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

interface AuthHttpRequest {
  headers: {
    cookie?: string;
    'user-agent'?: string;
    authorization?: string;
    origin?: string;
  };
  ip?: string;
  url?: string;
}

interface AuthHttpResponse {
  cookie(
    name: string,
    value: string,
    options: {
      httpOnly: boolean;
      secure: boolean;
      sameSite: 'strict';
      path: string;
      maxAge: number;
    }
  ): void;
  clearCookie(
    name: string,
    options: { httpOnly: boolean; secure: boolean; sameSite: 'lax'; path: string }
  ): void;
}

function requestMetadata(request: AuthHttpRequest): AuthRequestMetadata {
  return {
    ipAddress: request.ip,
    userAgent: request.headers['user-agent']?.slice(0, 512),
  };
}

function assertTrustedRefreshOrigin(request: AuthHttpRequest): void {
  const origin = request.headers.origin;
  const allowedOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
  let normalizedOrigin = '';
  let normalizedAllowedOrigin = '';
  try {
    normalizedOrigin = new URL(origin ?? '').origin;
    normalizedAllowedOrigin = new URL(allowedOrigin).origin;
  } catch {
    throw new ForbiddenException('Refresh requests must originate from the configured web application.');
  }
  if (!origin || normalizedOrigin !== normalizedAllowedOrigin) {
    throw new ForbiddenException('Refresh requests must originate from the configured web application.');
  }
}

function readRefreshCookie(request: AuthHttpRequest): string | undefined {
  const cookieHeader = request.headers.cookie;
  if (!cookieHeader) return undefined;

  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== REFRESH_COOKIE) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function parseBody<T>(
  schema: { safeParse(value: unknown): { success: true; data: T } | { success: false; error: { flatten(): unknown } } },
  body: unknown
): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new BadRequestException(result.error.flatten());
  return result.data;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private setRefreshCookie(response: AuthHttpResponse, refreshToken: string): void {
    response.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/auth',
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });
  }

  private clearRefreshCookie(response: AuthHttpResponse): void {
    response.clearCookie(REFRESH_COOKIE, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/auth',
    });
  }

  @Post('login')
  async login(
    @Req() request: AuthHttpRequest,
    @Res({ passthrough: true }) response: AuthHttpResponse,
    @Body() body: unknown
  ) {
    const input = parseBody(AuthLoginSchema, body);
    const result = await this.authService.login(input, requestMetadata(request));
    this.setRefreshCookie(response, result.refreshToken);
    const { refreshToken: _refreshToken, ...publicResult } = result;
    return publicResult;
  }

  @Post('refresh')
  async refresh(
    @Req() request: AuthHttpRequest,
    @Res({ passthrough: true }) response: AuthHttpResponse
  ) {
    assertTrustedRefreshOrigin(request);
    const refreshToken = readRefreshCookie(request);
    if (!refreshToken) throw new UnauthorizedException('A refresh session is required.');

    const result = await this.authService.refresh(
      refreshToken,
      requestMetadata(request)
    );
    this.setRefreshCookie(response, result.refreshToken);
    const { refreshToken: _refreshToken, ...publicResult } = result;
    return publicResult;
  }

  @Post('logout')
  @UseGuards(AccessTokenGuard)
  async logout(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Req() request: AuthHttpRequest,
    @Res({ passthrough: true }) response: AuthHttpResponse
  ) {
    await this.authService.logout(principal, requestMetadata(request));
    this.clearRefreshCookie(response);
    return { success: true };
  }

  @Get('me')
  @UseGuards(AccessTokenGuard)
  me(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.authService.getCurrentUser(principal);
  }

  @Post('mfa/enroll')
  @UseGuards(AccessTokenGuard)
  beginMfaEnrollment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Req() request: AuthHttpRequest
  ) {
    return this.authService.beginMfaEnrollment(principal, requestMetadata(request));
  }

  @Post('mfa/verify-enrollment')
  @UseGuards(AccessTokenGuard)
  async verifyMfaEnrollment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() body: unknown,
    @Req() request: AuthHttpRequest
  ) {
    const input = parseBody(MfaCodeSchema, body);
    return this.authService.verifyMfaEnrollment(principal, input.code, requestMetadata(request));
  }

  @Post('mfa/disable')
  @UseGuards(AccessTokenGuard)
  async disableMfa(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() body: unknown,
    @Req() request: AuthHttpRequest,
    @Res({ passthrough: true }) response: AuthHttpResponse
  ) {
    const input = parseBody(DisableMfaSchema, body);
    await this.authService.disableMfa(principal, input, requestMetadata(request));
    this.clearRefreshCookie(response);
    return { success: true, reauthenticationRequired: true };
  }
}
