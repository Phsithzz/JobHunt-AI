import {
  accessTokenListSchema,
  accessTokenSchema,
  createAccessTokenSchema,
  createdAccessTokenSchema,
  MAX_ACCESS_TOKENS,
  MAX_TOKEN_NAME_CHARS,
} from './access-tokens';

const ISO = '2026-12-07T10:00:00.000Z';

describe('access tokens', () => {
  it('a token name is trimmed and must be 1–60 characters', () => {
    expect(createAccessTokenSchema.parse({ name: '  Claude Code ' })).toEqual({
      name: 'Claude Code',
    });
    expect(createAccessTokenSchema.safeParse({ name: '   ' }).success).toBe(false);
    expect(createAccessTokenSchema.safeParse({ name: 'x'.repeat(61) }).success).toBe(false);
    expect(MAX_TOKEN_NAME_CHARS).toBe(60);
    expect(MAX_ACCESS_TOKENS).toBe(10);
  });

  it('a created token carries the raw token; a listed one does not', () => {
    const listed = {
      id: 't1',
      name: 'Claude Code',
      prefix: 'abcd1234',
      createdAt: ISO,
      lastUsedAt: null,
    };
    expect(accessTokenSchema.parse(listed)).toEqual(listed);
    expect(accessTokenListSchema.parse([listed])).toEqual([listed]);
    expect(createdAccessTokenSchema.safeParse(listed).success).toBe(false);
    expect(createdAccessTokenSchema.parse({ ...listed, token: 'jh_x' }).token).toBe('jh_x');
  });
});
