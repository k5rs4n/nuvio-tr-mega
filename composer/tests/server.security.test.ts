import { describe, expect, it } from 'vitest';
import {
  assertPublicUrl,
  constantTimeEqual,
  createGuardedFetch,
  GuardError,
  isBlockedHostname,
  isBlockedIp,
  RateLimiter,
} from '../server/security';

describe('SSRF guard: IP classification', () => {
  it('blocks loopback, private, CGNAT/Tailscale, link-local, metadata and reserved v4 ranges', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '100.64.0.1',
      '100.108.137.97', // M2 Tailscale IP
      '100.127.255.254',
      '169.254.169.254',
      '0.0.0.0',
      '224.0.0.1',
      '255.255.255.255',
      '198.18.0.1',
      '192.0.2.10',
    ]) {
      expect(isBlockedIp(ip), ip).toBe(true);
    }
  });

  it('allows public v4 addresses', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '100.63.255.255', '100.128.0.1', '93.184.216.34']) {
      expect(isBlockedIp(ip), ip).toBe(false);
    }
  });

  it('handles v6 loopback, ULA, link-local, multicast and IPv4-mapped addresses', () => {
    for (const ip of ['::', '::1', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:100.108.137.97', '64:ff9b::192.168.1.1', 'not-an-ip']) {
      expect(isBlockedIp(ip), ip).toBe(true);
    }
    for (const ip of ['2606:4700:4700::1111', '2001:4860:4860::8888', '::ffff:8.8.8.8']) {
      expect(isBlockedIp(ip), ip).toBe(false);
    }
  });

  it('blocks special hostnames and Tailscale MagicDNS', () => {
    expect(isBlockedHostname('localhost')).toBe(true);
    expect(isBlockedHostname('foo.local')).toBe(true);
    expect(isBlockedHostname('server.tail1234.ts.net')).toBe(true);
    expect(isBlockedHostname('example.com')).toBe(false);
  });
});

describe('assertPublicUrl', () => {
  const publicResolver = async () => ['93.184.216.34'];

  it('rejects non-http protocols and credentials', async () => {
    await expect(assertPublicUrl('file:///etc/passwd', publicResolver)).rejects.toMatchObject({ code: 'blocked_protocol' });
    await expect(assertPublicUrl('ftp://example.com/x', publicResolver)).rejects.toMatchObject({ code: 'blocked_protocol' });
    await expect(assertPublicUrl('https://user:pass@example.com/', publicResolver)).rejects.toMatchObject({ code: 'blocked_credentials' });
  });

  it('rejects localhost, ts.net and private IP literals before DNS', async () => {
    await expect(assertPublicUrl('http://localhost:8787/', publicResolver)).rejects.toMatchObject({ code: 'blocked_host' });
    await expect(assertPublicUrl('https://m2.tail.ts.net/', publicResolver)).rejects.toMatchObject({ code: 'blocked_host' });
    await expect(assertPublicUrl('http://127.0.0.1/', publicResolver)).rejects.toMatchObject({ code: 'blocked_ip' });
    await expect(assertPublicUrl('http://100.108.137.97/', publicResolver)).rejects.toMatchObject({ code: 'blocked_ip' });
    await expect(assertPublicUrl('http://[::1]/', publicResolver)).rejects.toMatchObject({ code: 'blocked_ip' });
  });

  it('rejects hostnames that resolve to any private address', async () => {
    await expect(assertPublicUrl('https://evil.test/', async () => ['10.0.0.5'])).rejects.toMatchObject({ code: 'blocked_ip' });
    await expect(assertPublicUrl('https://evil.test/', async () => ['93.184.216.34', '127.0.0.1'])).rejects.toMatchObject({ code: 'blocked_ip' });
    await expect(assertPublicUrl('https://evil.test/', async () => [])).rejects.toMatchObject({ code: 'dns_failed' });
    await expect(assertPublicUrl('https://evil.test/', async () => { throw new Error('nx'); })).rejects.toMatchObject({ code: 'dns_failed' });
  });

  it('accepts public hostnames', async () => {
    const u = await assertPublicUrl('https://raw.githubusercontent.com/a/b/main/manifest.json', publicResolver);
    expect(u.hostname).toBe('raw.githubusercontent.com');
  });
});

describe('createGuardedFetch', () => {
  const resolveHost = async () => ['93.184.216.34'];

  it('fetches allowed URLs directly', async () => {
    const calls: string[] = [];
    const guarded = createGuardedFetch({
      resolveHost,
      fetchImpl: async (url: any) => {
        calls.push(String(url));
        return new Response('hello', { status: 200 });
      },
    });
    const res = await guarded('https://example.com/a');
    expect(await res.text()).toBe('hello');
    expect(calls).toEqual(['https://example.com/a']);
  });

  it('blocks private URLs without calling the underlying fetch', async () => {
    let called = 0;
    const guarded = createGuardedFetch({
      resolveHost,
      fetchImpl: async () => {
        called++;
        return new Response('x');
      },
    });
    await expect(guarded('http://127.0.0.1:8787/health')).rejects.toBeInstanceOf(GuardError);
    await expect(guarded('http://169.254.169.254/latest/meta-data/')).rejects.toBeInstanceOf(GuardError);
    expect(called).toBe(0);
  });

  it('follows redirects only to public hosts and blocks private redirect targets', async () => {
    const seen: string[] = [];
    const guarded = createGuardedFetch({
      resolveHost,
      fetchImpl: async (url: any) => {
        seen.push(String(url));
        if (String(url) === 'https://a.test/start') {
          return new Response(null, { status: 302, headers: { location: 'https://b.test/final' } });
        }
        if (String(url) === 'https://a.test/evil') {
          return new Response(null, { status: 302, headers: { location: 'http://100.108.137.97/secret' } });
        }
        return new Response('ok', { status: 200 });
      },
    });
    const res = await guarded('https://a.test/start');
    expect(await res.text()).toBe('ok');
    expect(seen).toEqual(['https://a.test/start', 'https://b.test/final']);
    await expect(guarded('https://a.test/evil')).rejects.toMatchObject({ code: 'blocked_ip' });
  });

  it('changes POST to GET on 303 and strips auth headers on cross-host redirects', async () => {
    const inits: any[] = [];
    const guarded = createGuardedFetch({
      resolveHost,
      fetchImpl: async (url: any, init: any) => {
        inits.push({ url: String(url), init });
        if (String(url) === 'https://a.test/post') {
          return new Response(null, { status: 303, headers: { location: 'https://b.test/done' } });
        }
        return new Response('done', { status: 200 });
      },
    });
    await guarded('https://a.test/post', { method: 'POST', body: 'abc', headers: { Authorization: 'Bearer secret', 'X-Keep': '1' } });
    expect(inits).toHaveLength(2);
    expect(inits[1].init.method).toBe('GET');
    expect(inits[1].init.body).toBeUndefined();
    expect(inits[1].init.headers.Authorization).toBeUndefined();
    expect(inits[1].init.headers['X-Keep']).toBe('1');
  });

  it('fails after too many redirects', async () => {
    const guarded = createGuardedFetch({
      resolveHost,
      maxRedirects: 2,
      fetchImpl: async (url: any) => new Response(null, { status: 302, headers: { location: String(url) + '/x' } }),
    });
    await expect(guarded('https://a.test/loop')).rejects.toMatchObject({ code: 'too_many_redirects' });
  });
});

describe('RateLimiter + constantTimeEqual', () => {
  it('enforces limit per key within a sliding window', () => {
    let now = 1000;
    const limiter = new RateLimiter(3, 10000, () => now);
    expect(limiter.consume('a').allowed).toBe(true);
    expect(limiter.consume('a', 2).allowed).toBe(true);
    const blocked = limiter.consume('a');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(10);
    expect(limiter.consume('b').allowed).toBe(true);
    now += 10001;
    expect(limiter.consume('a').allowed).toBe(true);
  });

  it('compares tokens in constant time style', () => {
    expect(constantTimeEqual('abc', 'abc')).toBe(true);
    expect(constantTimeEqual('abc', 'abd')).toBe(false);
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);
    expect(constantTimeEqual(null, 'abc')).toBe(false);
    expect(constantTimeEqual('', '')).toBe(true);
  });
});
