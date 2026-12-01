import { chatMessageSchema, chatStreamEventSchema, sendChatMessageSchema } from './chat';

const answer = {
  id: 'm2',
  role: 'ASSISTANT',
  content: 'This job asks for Flutter and Dart.',
  status: 'DONE',
  error: null,
  usage: { promptTokens: 1512, outputTokens: 297, durationMs: 34956 },
  createdAt: '2026-12-01T10:00:00.000Z',
};
const question = { ...answer, id: 'm1', role: 'USER', content: 'What does it need?', usage: null };

describe('sendChatMessageSchema', () => {
  it('trims and accepts 1..4000 characters', () => {
    expect(sendChatMessageSchema.parse({ content: '  hi ' })).toEqual({ content: 'hi' });
    expect(sendChatMessageSchema.safeParse({ content: '   ' }).success).toBe(false);
    expect(sendChatMessageSchema.safeParse({ content: 'x'.repeat(4000) }).success).toBe(true);
    expect(sendChatMessageSchema.safeParse({ content: 'x'.repeat(4001) }).success).toBe(false);
  });
});

describe('chatMessageSchema', () => {
  it('accepts an assistant answer with usage and a user message without', () => {
    expect(chatMessageSchema.parse(answer)).toEqual(answer);
    expect(chatMessageSchema.parse(question)).toEqual(question);
    expect(chatMessageSchema.safeParse({ ...answer, status: 'PENDING' }).success).toBe(false);
  });
});

describe('chatStreamEventSchema', () => {
  it('parses each type and rejects an unknown type', () => {
    const events = [
      { type: 'started', userMessage: question, assistantMessageId: 'm2' },
      { type: 'waiting' },
      { type: 'delta', text: 'ไทย' },
      { type: 'done', message: answer },
      { type: 'error', message: 'The AI service is not reachable. Is Ollama running?' },
    ];
    for (const event of events) expect(chatStreamEventSchema.parse(event)).toEqual(event);
    expect(chatStreamEventSchema.safeParse({ type: 'ping' }).success).toBe(false);
    expect(chatStreamEventSchema.safeParse({ type: 'delta' }).success).toBe(false);
  });
});
