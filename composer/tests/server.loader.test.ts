import { describe, expect, it } from 'vitest';
import { ConfigLoader } from '../server/loader';

const configJson = JSON.stringify({
  schemaVersion: 1,
  publisher: { serverBase: 'https://m2.test.ts.net', profiles: [], addons: [] },
});
const manifestJson = JSON.stringify({ name: 'Mega', version: '1.0.0', scrapers: [{ id: 's1', name: 'S1', filename: 'providers/a/one.js' }] });

function makeFetch(handler: (url: string, init: any) => Response) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const impl = async (input: any, init: any = {}) => {
    const url = String(input);
    calls.push({ url, headers: init.headers || {} });
    return handler(url, init);
  };
  return { impl, calls };
}

describe('ConfigLoader', () => {
  it('loads config + manifest from the custom branch and caches within TTL', async () => {
    let now = 0;
    const { impl, calls } = makeFetch((url) => {
      if (url.endsWith('/_custom/config.json')) return new Response(configJson, { status: 200, headers: { etag: '"c1"' } });
      if (url.endsWith('/manifest.json')) return new Response(manifestJson, { status: 200, headers: { etag: '"m1"' } });
      return new Response('nope', { status: 404 });
    });
    const loader = new ConfigLoader({ owner: 'k5rs4n', repo: 'nuvio-tr-mega', branch: 'custom', fetchImpl: impl as any, refreshTtlSec: 60, now: () => now });
    const snap = await loader.getSnapshot();
    expect(snap?.config.repo.owner).toBe('k5rs4n');
    expect(snap?.config.publisher.serverBase).toBe('https://m2.test.ts.net');
    expect(snap?.manifest.scrapers).toHaveLength(1);
    expect(calls.map((c) => c.url).sort()).toEqual([
      'https://raw.githubusercontent.com/k5rs4n/nuvio-tr-mega/custom/_custom/config.json',
      'https://raw.githubusercontent.com/k5rs4n/nuvio-tr-mega/custom/manifest.json',
    ]);

    now += 30_000;
    const again = await loader.getSnapshot();
    expect(again).toBe(snap);
    expect(calls).toHaveLength(2);

    // After TTL, conditional requests are sent; 304 reuses cached text.
    now += 31_000;
    const callsBefore = calls.length;
    const conditional = makeFetch((url, init) => {
      if (url.endsWith('_custom/config.json')) return new Response(configJson, { status: 200 });
      return new Response(manifestJson, { status: 200 });
    });
    loader['fetchImpl'] = conditional.impl as any;
    const refreshed = await loader.getSnapshot();
    expect(refreshed?.manifest.name).toBe('Mega');
    expect(conditional.calls).toHaveLength(2);
    expect(conditional.calls.every((c) => c.headers['If-None-Match'])).toBe(true);
    expect(callsBefore).toBe(2);
  });

  it('reuses cached text on 304 responses', async () => {
    let now = 0;
    let serve200 = true;
    const seen: Record<string, string>[] = [];
    const impl = async (url: any, init: any = {}) => {
      seen.push(init.headers || {});
      if (url.endsWith('config.json') && !serve200) return new Response(null, { status: 304 });
      if (url.endsWith('config.json')) return new Response(configJson, { status: 200, headers: { etag: '"c1"' } });
      if (url.endsWith('manifest.json') && !serve200) return new Response(null, { status: 304 });
      return new Response(manifestJson, { status: 200, headers: { etag: '"m1"' } });
    };
    const loader = new ConfigLoader({ owner: 'o', repo: 'r', branch: 'custom', fetchImpl: impl as any, refreshTtlSec: 10, now: () => now });
    const first = await loader.getSnapshot();
    now += 11_000;
    serve200 = false;
    const second = await loader.getSnapshot();
    expect(second?.config.publisher.serverBase).toBe(first?.config.publisher.serverBase);
    expect(second?.manifest.name).toBe('Mega');
    expect(seen[2]['If-None-Match']).toBe('"c1"');
    expect(seen[3]['If-None-Match']).toBe('"m1"');
  });

  it('returns stale last-known-good snapshot when refresh fails, and null when nothing was loaded', async () => {
    let now = 0;
    let fail = false;
    const impl = async (url: any) => {
      if (fail) throw new Error('network down');
      if (String(url).endsWith('config.json')) return new Response(configJson, { status: 200 });
      return new Response(manifestJson, { status: 200 });
    };
    const logs: string[] = [];
    const loader = new ConfigLoader({ owner: 'o', repo: 'r', branch: 'custom', fetchImpl: impl as any, refreshTtlSec: 10, now: () => now, log: (l) => logs.push(l) });
    const first = await loader.getSnapshot();
    expect(first).not.toBeNull();
    now += 11_000;
    fail = true;
    const stale = await loader.getSnapshot();
    expect(stale).toMatchObject({ stale: true, manifest: { name: 'Mega' } });
    expect(logs.some((l) => l.includes('config refresh failed'))).toBe(true);

    const emptyLoader = new ConfigLoader({ owner: 'o', repo: 'r', branch: 'custom', fetchImpl: impl as any, refreshTtlSec: 10, now: () => now });
    expect(await emptyLoader.getSnapshot()).toBeNull();
  });

  it('treats invalid manifest/config JSON as failure', async () => {
    const impl = async (url: any) => {
      if (String(url).endsWith('config.json')) return new Response('{bad json', { status: 200 });
      return new Response(manifestJson, { status: 200 });
    };
    const loader = new ConfigLoader({ owner: 'o', repo: 'r', branch: 'custom', fetchImpl: impl as any, refreshTtlSec: 10 });
    expect(await loader.getSnapshot()).toBeNull();
  });

  it('fetches and caches provider sources with path validation and last-known-good fallback', async () => {
    let now = 0;
    let fail = false;
    const calls: string[] = [];
    const impl = async (url: any) => {
      calls.push(String(url));
      if (fail) throw new Error('offline');
      return new Response('module.exports = {};', { status: 200 });
    };
    const loader = new ConfigLoader({ owner: 'o', repo: 'r', branch: 'custom', fetchImpl: impl as any, providerTtlSec: 60, now: () => now });
    const src = await loader.getProviderSource('providers/a/one.js');
    expect(src).toBe('module.exports = {};');
    expect(calls[0]).toBe('https://raw.githubusercontent.com/o/r/custom/providers/a/one.js');
    await loader.getProviderSource('providers/a/one.js');
    expect(calls).toHaveLength(1);
    now += 61_000;
    fail = true;
    expect(await loader.getProviderSource('providers/a/one.js')).toBe('module.exports = {};');
    await expect(loader.getProviderSource('providers/b/missing.js')).rejects.toThrow(/provider fetch failed/);
    await expect(loader.getProviderSource('../secrets.txt')).rejects.toThrow(/invalid provider path/);
    await expect(loader.getProviderSource('providers\\..\\x.js')).rejects.toThrow(/invalid provider path/);
  });
});
