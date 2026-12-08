import { Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import { AccessTokensService } from '../access-tokens/access-tokens.service';
import { ACCESS_COOKIE } from '../auth/auth-cookies';
import { TokenService } from '../auth/token.service';

/**
 * Counts requests per signed-in user instead of per IP. It reads the user from the verified
 * access cookie itself, because this guard may run before JwtAuthGuard has set req.userId. A
 * forged or expired cookie falls back to the IP, so nobody can spend another user's allowance.
 * A personal access token counts against its owner, sharing the limits of their session.
 * A route-level getTracker (login counts per email) still takes precedence.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storage: ThrottlerStorage,
    reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly accessTokens: AccessTokensService,
  ) {
    super(options, storage, reflector);
  }

  protected async getTracker(req: Record<string, any>): Promise<string> {
    const bearer = await this.accessTokens.fromRequest(req as { headers: Record<string, unknown> });
    if (bearer.kind === 'valid') return `user:${bearer.token.userId}`;
    if (bearer.kind === 'invalid') return super.getTracker(req);
    const token: unknown = req.cookies?.[ACCESS_COOKIE];
    if (typeof token === 'string') {
      const verified = await this.tokens.verifyAccess(token);
      if (verified) return `user:${verified.userId}`;
    }
    return super.getTracker(req);
  }
}
