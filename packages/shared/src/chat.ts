import { z } from 'zod';

export const CHAT_ROLES = ['USER', 'ASSISTANT'] as const;
export const chatRoleSchema = z.enum(CHAT_ROLES);
export type ChatRole = z.infer<typeof chatRoleSchema>;

/** STREAMING while the model writes; STOPPED keeps a partial answer (Stop, disconnect, error). */
export const CHAT_MESSAGE_STATUSES = ['STREAMING', 'DONE', 'STOPPED', 'FAILED'] as const;
export const chatMessageStatusSchema = z.enum(CHAT_MESSAGE_STATUSES);
export type ChatMessageStatus = z.infer<typeof chatMessageStatusSchema>;

export const MAX_CHAT_MESSAGE_CHARS = 4_000;

export const sendChatMessageSchema = z.object({
  content: z.string().trim().min(1).max(MAX_CHAT_MESSAGE_CHARS),
});
export type SendChatMessageInput = z.infer<typeof sendChatMessageSchema>;

/** What one answer cost. Tokens are null when the answer was cut off before the model counted. */
export const chatUsageSchema = z.object({
  promptTokens: z.int().nullable(),
  outputTokens: z.int().nullable(),
  durationMs: z.int(),
});
export type ChatUsage = z.infer<typeof chatUsageSchema>;

export const chatMessageSchema = z.object({
  id: z.string(),
  role: chatRoleSchema,
  content: z.string(),
  status: chatMessageStatusSchema,
  error: z.string().nullable(),
  usage: chatUsageSchema.nullable(),
  createdAt: z.iso.datetime(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const chatMessageListSchema = z.array(chatMessageSchema);

/** The events of one streamed answer, in order: started, [waiting], delta…, then done or error. */
export const chatStreamEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('started'),
    userMessage: chatMessageSchema,
    assistantMessageId: z.string(),
  }),
  z.object({ type: z.literal('waiting') }),
  z.object({ type: z.literal('delta'), text: z.string() }),
  z.object({ type: z.literal('done'), message: chatMessageSchema }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);
export type ChatStreamEvent = z.infer<typeof chatStreamEventSchema>;
