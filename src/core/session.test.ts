import { describe, expect, it } from 'vitest';
import { isExpired, localExpiry, needsRenewal, type Session } from './session';

const NOW = Date.parse('2026-12-06T08:00:00.000Z');

function session(expiresInMs: number): Session {
  return {
    token: 'token',
    expiresAt: new Date(NOW + expiresInMs).toISOString(),
    user: { id: 'user-1', username: 'user', displayName: 'User', email: '', phone: '', roles: [] },
    grants: {},
  };
}

describe('session lifetime', () => {
  it('renews a token when less than 30 minutes are left', () => {
    expect(needsRenewal(session(60 * 60 * 1000), NOW)).toBe(false);
    expect(needsRenewal(session(31 * 60 * 1000), NOW)).toBe(false);
    expect(needsRenewal(session(29 * 60 * 1000), NOW)).toBe(true);
  });

  it('ends a session at its expiry time, or when the time cannot be read', () => {
    expect(isExpired(session(1), NOW)).toBe(false);
    expect(isExpired(session(0), NOW)).toBe(true);
    expect(isExpired({ ...session(1), expiresAt: 'not a date' }, NOW)).toBe(true);
  });

  it('counts the expiry on this device clock, so a wrong clock does not end the session', () => {
    const fromServer = { ...session(0), expiresAt: '2026-12-06T07:00:00.000Z', expiresIn: 60 * 60 * 1000 };
    expect(localExpiry(fromServer, NOW)).toBe(new Date(NOW + 60 * 60 * 1000).toISOString());
    const oldWorker = { ...session(0), expiresAt: '2026-12-06T09:00:00.000Z' };
    expect(localExpiry(oldWorker, NOW)).toBe('2026-12-06T09:00:00.000Z');
    expect(localExpiry({ ...oldWorker, expiresIn: -5 }, NOW)).toBe('2026-12-06T09:00:00.000Z');
  });
});
