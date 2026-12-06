import { describe, expect, it } from 'vitest';
import { describeDevice, deviceInfo, newSessionId } from './sessions';

describe('session devices', () => {
  it('names the browser and the system from the User-Agent', () => {
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36')).toBe('Chrome on Windows');
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0')).toBe('Edge on Windows');
    expect(describeDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe('Safari on iOS');
    expect(describeDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0')).toBe('Firefox on macOS');
    expect(describeDevice('Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36')).toBe('Samsung Internet on Android');
    expect(describeDevice('curl/8.7.1')).toBe('Unknown device');
  });

  it('keeps the city and country from Cloudflare, and no IP address', () => {
    const request = Object.assign(new Request('https://api.example/auth/login', { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36', 'CF-Connecting-IP': '203.0.113.9' } }), { cf: { city: 'Johannesburg', country: 'ZA' } });
    expect(deviceInfo(request)).toEqual({ device: 'Chrome on Windows', location: 'Johannesburg, ZA' });
    expect(deviceInfo(new Request('https://api.example/'))).toEqual({ device: 'Unknown device', location: '' });
  });

  it('makes long random session IDs', () => {
    const id = newSessionId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(newSessionId()).not.toBe(id);
  });
});
