import { emailSchema, loginSchema, registerSchema } from './auth';

describe('emailSchema', () => {
  it('trims and lowercases the address', () => {
    expect(emailSchema.parse(' Alice@Example.COM ')).toBe('alice@example.com');
  });

  it('rejects something that is not an email', () => {
    expect(emailSchema.safeParse('alice').success).toBe(false);
  });
});

describe('registerSchema', () => {
  it('rejects a password shorter than 8 characters', () => {
    const result = registerSchema.safeParse({ email: 'a@b.co', password: '1234567' });
    expect(result.success).toBe(false);
  });

  it('accepts an 8 character password', () => {
    expect(registerSchema.safeParse({ email: 'a@b.co', password: '12345678' }).success).toBe(true);
  });
});

describe('loginSchema', () => {
  it('accepts any non-empty password', () => {
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true);
  });

  it('rejects an empty password', () => {
    expect(loginSchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
  });
});
