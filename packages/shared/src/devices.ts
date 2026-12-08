import { z } from 'zod';

/** FCM tokens are about 160 characters today; this leaves room without accepting junk. */
export const MAX_DEVICE_TOKEN_CHARS = 4096;

/** A phone's push token (PUT and DELETE /api/devices). */
export const deviceTokenSchema = z.object({
  token: z.string().trim().min(1).max(MAX_DEVICE_TOKEN_CHARS),
});

export type DeviceTokenInput = z.infer<typeof deviceTokenSchema>;
