import type { ChatMessage as ChatMessageRow, LlmCall } from '../generated/prisma/client';
import { toChatMessageDto } from './chat.mapper';

const createdAt = new Date('2026-12-01T10:00:00.000Z');
const row: ChatMessageRow = {
  id: 'm2',
  jobId: 'job1',
  userId: 'user1',
  role: 'ASSISTANT',
  content: 'This job asks for Flutter.',
  status: 'DONE',
  error: null,
  llmCallId: 'call1',
  createdAt,
};
const call: LlmCall = {
  id: 'call1',
  userId: 'user1',
  jobId: 'job1',
  purpose: 'chat',
  model: 'qwen3.5:4b-q4_K_M',
  promptTokens: 1512,
  outputTokens: 297,
  durationMs: 34956,
  outcome: 'ok',
  error: null,
  createdAt,
};

describe('toChatMessageDto', () => {
  it('takes usage from the linked LlmCall', () => {
    expect(toChatMessageDto({ ...row, llmCall: call }).usage).toEqual({
      promptTokens: 1512,
      outputTokens: 297,
      durationMs: 34956,
    });
  });

  it('has no usage without an LlmCall', () => {
    const dto = toChatMessageDto({ ...row, role: 'USER', llmCallId: null, llmCall: null });
    expect(dto.usage).toBeNull();
  });

  it('sends createdAt as ISO and no userId or jobId', () => {
    const dto = toChatMessageDto({ ...row, llmCall: call });
    expect(dto).toEqual({
      id: 'm2',
      role: 'ASSISTANT',
      content: 'This job asks for Flutter.',
      status: 'DONE',
      error: null,
      usage: { promptTokens: 1512, outputTokens: 297, durationMs: 34956 },
      createdAt: '2026-12-01T10:00:00.000Z',
    });
  });
});
