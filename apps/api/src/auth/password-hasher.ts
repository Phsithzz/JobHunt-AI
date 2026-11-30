import { Injectable } from '@nestjs/common';
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

// OWASP's scrypt minimum: N=2^17, r=8, p=1. That needs ~128 MiB, above Node's 32 MiB default maxmem.
const N = 2 ** 17;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const MAX_MEMORY = 256 * 1024 * 1024;
const MAX_ACCEPTED_N = 2 ** 20; // bounds the work a stored value can demand

function deriveKey(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, { ...options, maxmem: MAX_MEMORY }, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

/** Stored as `scrypt$N$r$p$salt$hash` (base64), so the parameters can be raised later. */
@Injectable()
export class PasswordHasher {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(SALT_LENGTH);
    const key = await deriveKey(password, salt, { N, r: R, p: P });
    return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
  }

  async verify(password: string, stored: string): Promise<boolean> {
    try {
      const [scheme, n, r, p, salt, hash] = stored.split('$');
      const params = { N: Number(n), r: Number(r), p: Number(p) };
      if (scheme !== 'scrypt' || !salt || !hash || !(params.N <= MAX_ACCEPTED_N)) return false;
      const expected = Buffer.from(hash, 'base64');
      const actual = await deriveKey(password, Buffer.from(salt, 'base64'), params);
      return actual.length === expected.length && timingSafeEqual(actual, expected);
    } catch {
      return false; // unreadable stored value or invalid parameters
    }
  }
}
