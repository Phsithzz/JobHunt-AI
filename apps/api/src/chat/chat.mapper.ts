import type { ChatMessage } from '@jobhunt/shared';
import type { ChatMessage as ChatMessageRow, LlmCall } from '../generated/prisma/client';

/** The api's view of a chat message: ISO date, usage from its model call, no owner or job id. */
export function toChatMessageDto(row: ChatMessageRow & { llmCall: LlmCall | null }): ChatMessage {
  const call = row.llmCall;
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    status: row.status,
    error: row.error,
    usage: call
      ? {
          promptTokens: call.promptTokens,
          outputTokens: call.outputTokens,
          durationMs: call.durationMs,
        }
      : null,
    createdAt: row.createdAt.toISOString(),
  };
}
