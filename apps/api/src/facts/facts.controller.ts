import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  createFactSchema,
  updateFactSchema,
  type CreateFactInput,
  type Fact,
  type UpdateFactInput,
} from '@jobhunt/shared';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUserId } from '../auth/current-user.decorator';
import { TokenAllowed } from '../auth/token-allowed.decorator';
import { ACCESS_COOKIE_AUTH } from '../swagger';
import { FactsService } from './facts.service';

@ApiTags('facts')
@ApiCookieAuth(ACCESS_COOKIE_AUTH)
@Controller('facts')
export class FactsController {
  constructor(private readonly facts: FactsService) {}

  /** Grouped by project (A–Z), newest first inside each. */
  @Get()
  @TokenAllowed()
  list(@CurrentUserId() userId: string): Promise<Fact[]> {
    return this.facts.list(userId);
  }

  @Post()
  create(
    @CurrentUserId() userId: string,
    @Body({ schema: createFactSchema }) input: CreateFactInput,
  ): Promise<Fact> {
    return this.facts.create(userId, input);
  }

  @Patch(':id')
  update(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Body({ schema: updateFactSchema }) input: UpdateFactInput,
  ): Promise<Fact> {
    return this.facts.update(userId, id, input);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUserId() userId: string, @Param('id') id: string): Promise<void> {
    return this.facts.remove(userId, id);
  }
}
