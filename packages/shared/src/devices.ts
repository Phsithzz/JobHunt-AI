import { z } from 'zod';

/** The push id is a Firebase Installation ID (22 characters today); this leaves plenty of room. */
export const MAX_DEVICE_TOKEN_CHARS = 4096;

/**
 * A phone's push id (PUT and DELETE /api/devices): the Firebase Installation ID it registered with
 * FCM. Called "token" because FCM targets were registration tokens before they were deprecated.
 */
export const deviceTokenSchema = z.object({
  token: z.string().trim().min(1).max(MAX_DEVICE_TOKEN_CHARS),
});

export type DeviceTokenInput = z.infer<typeof deviceTokenSchema>;
