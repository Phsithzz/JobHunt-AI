import { PasswordHasher } from './password-hasher';

describe('PasswordHasher', () => {
  const hasher = new PasswordHasher();

  it('stores scrypt with its parameters, salt and hash', async () => {
    const stored = await hasher.hash('correct horse');
    const parts = stored.split('$');
    expect(parts).toHaveLength(6);
    expect(stored.startsWith('scrypt$131072$8$1$')).toBe(true);
    expect(stored).not.toContain('correct horse');
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const stored = await hasher.hash('correct horse');
    await expect(hasher.verify('correct horse', stored)).resolves.toBe(true);
    await expect(hasher.verify('wrong horse', stored)).resolves.toBe(false);
  });

  it('uses a new salt every time', async () => {
    const [a, b] = await Promise.all([hasher.hash('same'), hasher.hash('same')]);
    expect(a).not.toBe(b);
  });

  it('returns false for a stored value it cannot read', async () => {
    await expect(hasher.verify('x', 'garbage')).resolves.toBe(false);
    await expect(hasher.verify('x', 'scrypt$1$8$1$AAAA$AAAA')).resolves.toBe(false);
  });
});
