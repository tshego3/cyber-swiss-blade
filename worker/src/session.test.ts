import { describe, expect, it } from 'vitest';
import { derivePasswordKey } from '../../shared/auth';
import { SESSION_MAX_MS, TOKEN_LIFETIME_MS, issueToken, passwordVerifier, sameSecret, verifyToken } from './session';

const SECRET = 'a-test-secret-that-is-long-enough-1234';
const NOW = Date.parse('2026-11-17T08:00:00.000Z');

describe('session tokens', () => {
  it('round-trips the user and version until expiry', async () => {
    const { token, expiresAt } = await issueToken(SECRET, 'user-1', 3, NOW, NOW, 'sid-1');
    expect(Date.parse(expiresAt)).toBe(NOW + TOKEN_LIFETIME_MS);
    expect(await verifyToken(SECRET, token, NOW + 1000)).toEqual({ sub: 'user-1', ver: 3, exp: NOW + TOKEN_LIFETIME_MS, auth: NOW, sid: 'sid-1' });
    expect(await verifyToken(SECRET, token, NOW + TOKEN_LIFETIME_MS + 1)).toBeNull();
  });

  it('lasts 1 hour, and a renewal keeps the sign-in time until the 8-hour limit', async () => {
    expect(TOKEN_LIFETIME_MS).toBe(60 * 60 * 1000);
    const renewedAt = NOW + SESSION_MAX_MS - 10 * 60 * 1000;
    const renewed = await issueToken(SECRET, 'user-1', 3, renewedAt, NOW, 'sid-1');
    expect(Date.parse(renewed.expiresAt)).toBe(NOW + SESSION_MAX_MS);
    expect((await verifyToken(SECRET, renewed.token, renewedAt + 1000))?.auth).toBe(NOW);
    expect(await verifyToken(SECRET, renewed.token, NOW + SESSION_MAX_MS)).toBeNull();
  });

  it('rejects a token from before the 1-hour limit', async () => {
    const encode = (value: object): string => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    const sign = async (body: string): Promise<string> => {
      const key = await crypto.subtle.importKey('raw', new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`csb-session:${SECRET}`))), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
      return btoa(String.fromCharCode(...bytes)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    };
    const old = encode({ sub: 'user-1', ver: 1, exp: NOW + 30 * 24 * 60 * 60 * 1000 });
    expect(await verifyToken(SECRET, `${old}.${await sign(old)}`, NOW)).toBeNull();
    const long = encode({ sub: 'user-1', ver: 1, exp: NOW + 2 * TOKEN_LIFETIME_MS, auth: NOW, sid: 'sid-1' });
    const noSession = encode({ sub: 'user-1', ver: 1, exp: NOW + TOKEN_LIFETIME_MS, auth: NOW });
    expect(await verifyToken(SECRET, `${noSession}.${await sign(noSession)}`, NOW)).toBeNull();
    expect(await verifyToken(SECRET, `${long}.${await sign(long)}`, NOW)).toBeNull();
  });

  it('rejects a token signed with another secret or changed in transit', async () => {
    const { token } = await issueToken(SECRET, 'user-1', 1, NOW, NOW, 'sid-1');
    expect(await verifyToken(`${SECRET}x`, token, NOW)).toBeNull();
    const [body = '', signature = ''] = token.split('.');
    const forged = `${btoa(JSON.stringify({ sub: 'admin', ver: 1, exp: NOW + 10_000 })).replace(/=+$/, '')}.${signature}`;
    expect(await verifyToken(SECRET, forged, NOW)).toBeNull();
    expect(await verifyToken(SECRET, `${body}.${signature}.extra`, NOW)).toBeNull();
    expect(await verifyToken(SECRET, 'garbage', NOW)).toBeNull();
  });
});

describe('password verifier', () => {
  it('matches only the same derived key and salt', async () => {
    const key = await derivePasswordKey('Admin', 'correct horse battery');
    expect(key).toBe(await derivePasswordKey(' admin ', 'correct horse battery'));
    const salt = 'AAAAAAAAAAAAAAAAAAAAAA==';
    const verifier = await passwordVerifier(salt, key);
    expect(await sameSecret(verifier, await passwordVerifier(salt, key))).toBe(true);
    expect(await sameSecret(verifier, await passwordVerifier(salt, await derivePasswordKey('admin', 'wrong password!')))).toBe(false);
    expect(await sameSecret(verifier, '')).toBe(false);
  });
});
