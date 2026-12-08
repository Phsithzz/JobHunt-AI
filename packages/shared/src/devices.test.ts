import { deviceTokenSchema, MAX_DEVICE_TOKEN_CHARS } from './devices';

describe('device tokens', () => {
  it('a token is trimmed and must not be empty', () => {
    expect(deviceTokenSchema.parse({ token: ' fcm-token-a ' })).toEqual({ token: 'fcm-token-a' });
    expect(deviceTokenSchema.safeParse({ token: '   ' }).success).toBe(false);
    expect(deviceTokenSchema.safeParse({}).success).toBe(false);
  });

  it('a token is at most 4096 characters', () => {
    expect(MAX_DEVICE_TOKEN_CHARS).toBe(4096);
    expect(deviceTokenSchema.safeParse({ token: 'x'.repeat(4096) }).success).toBe(true);
    expect(deviceTokenSchema.safeParse({ token: 'x'.repeat(4097) }).success).toBe(false);
  });
});
