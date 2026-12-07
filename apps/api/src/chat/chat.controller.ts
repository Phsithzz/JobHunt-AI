import { Body, Controller, Delete, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import {
  sendChatMessageSchema,
  type ChatMessage,
  type SendChatMessageInput,
} from '@jobhunt/shared';
import { ApiCookieAuth, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUserId } from '../auth/current-user.decorator';
import { ACCESS_COOKIE_AUTH } from '../swagger';
import { ChatService } from './chat.service';
import { SseWriter } from './sse-writer';

@ApiTags('chat')
@ApiCookieAuth(ACCESS_COOKIE_AUTH)
@Controller('jobs/:id')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get('messages')
  list(@CurrentUserId() userId: string, @Param('id') id: string): Promise<ChatMessage[]> {
    return this.chat.list(userId, id);
  }

  @Delete('messages')
  @HttpCode(204)
  clear(@CurrentUserId() userId: string, @Param('id') id: string): Promise<void> {
    return this.chat.clear(userId, id);
  }

  /**
   * Answers as Server-Sent Events: `started`, maybe `waiting`, `delta`s, then `done` or `error`.
   * Closing the connection stops the answer and keeps what was written.
   */
  @Post('chat')
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) // each answer can hold the GPU for a minute
  @ApiProduces('text/event-stream')
  async send(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Body({ schema: sendChatMessageSchema }) input: SendChatMessageInput,
    @Res() res: Response,
  ): Promise<void> {
    // Before the stream opens, so a refusal (400, 404, 409) is still a normal JSON error.
    const started = await this.chat.start(userId, id, input.content);

    const sse = new SseWriter(res);
    const stop = new AbortController();
    sse.onClientGone(() => stop.abort());
    sse.open();
    try {
      sse.send({
        type: 'started',
        userMessage: started.userMessage,
        assistantMessageId: started.assistantMessageId,
      });
      await this.chat.stream(userId, started, stop.signal, (event) => sse.send(event));
    } finally {
      sse.end();
    }
  }
}
