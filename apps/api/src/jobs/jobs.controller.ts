import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  createJobSchema,
  listJobsQuerySchema,
  updateJobSchema,
  type CreateJobInput,
  type Job,
  type UpdateJobInput,
} from '@jobhunt/shared';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { z } from 'zod';
import { CurrentUserId } from '../auth/current-user.decorator';
import { TokenAllowed } from '../auth/token-allowed.decorator';
import { ACCESS_COOKIE_AUTH } from '../swagger';
import { JobsService } from './jobs.service';

@ApiTags('jobs')
@ApiCookieAuth(ACCESS_COOKIE_AUTH)
@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Get()
  @TokenAllowed()
  list(
    @CurrentUserId() userId: string,
    @Query({ schema: listJobsQuerySchema }) query: z.infer<typeof listJobsQuerySchema>,
  ): Promise<Job[]> {
    return this.jobs.list(userId, query.status);
  }

  @Post()
  create(
    @CurrentUserId() userId: string,
    @Body({ schema: createJobSchema }) input: CreateJobInput,
  ): Promise<Job> {
    return this.jobs.create(userId, input);
  }

  @Get(':id')
  @TokenAllowed()
  get(@CurrentUserId() userId: string, @Param('id') id: string): Promise<Job> {
    return this.jobs.get(userId, id);
  }

  @Patch(':id')
  update(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Body({ schema: updateJobSchema }) input: UpdateJobInput,
  ): Promise<Job> {
    return this.jobs.update(userId, id, input);
  }

  /** Queues the post for (re-)analysis; the result arrives later on GET /jobs/:id. */
  @Post(':id/extract')
  @HttpCode(202)
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) // each call can cost ~30 s of GPU time
  extract(@CurrentUserId() userId: string, @Param('id') id: string): Promise<Job> {
    return this.jobs.queueExtraction(userId, id);
  }

  /** Queues a match against the user's facts; the result arrives later on GET /jobs/:id. */
  @Post(':id/match')
  @HttpCode(202)
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) // each call is a model call on the GPU
  match(@CurrentUserId() userId: string, @Param('id') id: string): Promise<Job> {
    return this.jobs.queueMatch(userId, id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUserId() userId: string, @Param('id') id: string): Promise<void> {
    return this.jobs.remove(userId, id);
  }
}
