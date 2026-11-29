import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  loginSchema,
  registerSchema,
  type AuthResponse,
  type LoginInput,
  type RegisterInput,
} from '@jobhunt/shared';
import type { Request, Response } from 'express';
import { AUTH_CONFIG, type AuthConfig } from './auth.config';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from './auth-cookies';
import { AuthService } from './auth.service';
import { CurrentUserId } from './current-user.decorator';
import { ACCESS_COOKIE_AUTH } from '../swagger';
import { Public } from './public.decorator';
import { TokenService } from './token.service';

const CREDENTIALS_LIMIT = { default: { limit: 5, ttl: 60_000 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  @Public()
  @Throttle(CREDENTIALS_LIMIT)
  @Post('register')
  async register(
    @Body({ schema: registerSchema }) input: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const user = await this.auth.register(input);
    setAuthCookies(res, await this.tokens.issueForUser(user.id), this.config);
    return { user };
  }

  @Public()
  @Throttle(CREDENTIALS_LIMIT)
  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: loginSchema }) input: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const user = await this.auth.login(input);
    setAuthCookies(res, await this.tokens.issueForUser(user.id), this.config);
    return { user };
  }

  /** Called by the web app's proxy on page loads and by the browser client after a 401. */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const refreshToken: unknown = req.cookies?.[REFRESH_COOKIE];
    const result =
      typeof refreshToken === 'string'
        ? await this.tokens.rotate(refreshToken)
        : ({ ok: false } as const);
    const user = result.ok ? await this.auth.findUser(result.userId) : null;
    if (!result.ok || !user) {
      clearAuthCookies(res, this.config); // a dead session should not keep being retried
      throw new UnauthorizedException();
    }
    setAuthCookies(res, result.tokens, this.config);
    return { user };
  }

  /** Public and idempotent: signing out twice, or with no session, still clears the cookies. */
  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const refreshToken: unknown = req.cookies?.[REFRESH_COOKIE];
    if (typeof refreshToken === 'string') await this.tokens.revokeFamily(refreshToken, 'LOGOUT');
    clearAuthCookies(res, this.config);
  }

  @ApiCookieAuth(ACCESS_COOKIE_AUTH)
  @Get('me')
  async me(@CurrentUserId() userId: string): Promise<AuthResponse> {
    const user = await this.auth.findUser(userId);
    if (!user) throw new UnauthorizedException(); // the account was deleted after sign-in
    return { user };
  }
}
