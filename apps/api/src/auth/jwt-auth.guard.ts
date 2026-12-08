import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AccessTokensService } from '../access-tokens/access-tokens.service';
import { ACCESS_COOKIE } from './auth-cookies';
import { IS_PUBLIC_KEY } from './public.decorator';
import { TOKEN_ALLOWED_KEY, TOKEN_FORBIDDEN } from './token-allowed.decorator';
import { TokenService } from './token.service';

export type AuthenticatedRequest = Request & {
  userId?: string;
  /** Set when a personal access token signed the request in (an MCP server). */
  accessToken?: { id: string; name: string };
};

/**
 * Registered globally: routes are private unless marked @Public(). A request signs in with the
 * access cookie (the web app) or with `Authorization: Bearer jh_…` (a personal access token).
 * A bearer header decides on its own, even next to a cookie, and only reaches routes marked
 * @TokenAllowed().
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly accessTokens: AccessTokensService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const bearer = await this.accessTokens.fromRequest(req);
    if (bearer.kind === 'invalid') throw new UnauthorizedException();
    if (bearer.kind === 'valid') {
      req.userId = bearer.token.userId;
      req.accessToken = { id: bearer.token.id, name: bearer.token.name };
      const allowed = this.reflector.getAllAndOverride<boolean>(TOKEN_ALLOWED_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (!allowed) throw new ForbiddenException(TOKEN_FORBIDDEN);
      return true;
    }

    const token: unknown = req.cookies?.[ACCESS_COOKIE];
    const verified = typeof token === 'string' ? await this.tokens.verifyAccess(token) : null;
    if (!verified) throw new UnauthorizedException();

    req.userId = verified.userId;
    return true;
  }
}
