import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ACCESS_COOKIE } from './auth-cookies';
import { IS_PUBLIC_KEY } from './public.decorator';
import { TokenService } from './token.service';

export type AuthenticatedRequest = Request & { userId?: string };

/** Registered globally: routes are private unless marked @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token: unknown = req.cookies?.[ACCESS_COOKIE];
    const verified = typeof token === 'string' ? await this.tokens.verifyAccess(token) : null;
    if (!verified) throw new UnauthorizedException();

    req.userId = verified.userId;
    return true;
  }
}
