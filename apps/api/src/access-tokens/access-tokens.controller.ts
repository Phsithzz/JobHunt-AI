import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  createAccessTokenSchema,
  type AccessToken,
  type CreateAccessTokenInput,
  type CreatedAccessToken,
} from '@jobhunt/shared';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUserId } from '../auth/current-user.decorator';
import { ACCESS_COOKIE_AUTH } from '../swagger';
import { AccessTokensService } from './access-tokens.service';

/** Managing tokens needs the signed-in session: a token can never create or revoke tokens. */
@ApiTags('tokens')
@ApiCookieAuth(ACCESS_COOKIE_AUTH)
@Controller('tokens')
export class AccessTokensController {
  constructor(private readonly tokens: AccessTokensService) {}

  /** Active tokens, newest first. Never the token itself. */
  @Get()
  list(@CurrentUserId() userId: string): Promise<AccessToken[]> {
    return this.tokens.list(userId);
  }

  /** The answer is the only time the raw token is sent. */
  @Post()
  create(
    @CurrentUserId() userId: string,
    @Body({ schema: createAccessTokenSchema }) input: CreateAccessTokenInput,
  ): Promise<CreatedAccessToken> {
    return this.tokens.create(userId, input.name);
  }

  @Delete(':id')
  @HttpCode(204)
  revoke(@CurrentUserId() userId: string, @Param('id') id: string): Promise<void> {
    return this.tokens.revoke(userId, id);
  }
}
