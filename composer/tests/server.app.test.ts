import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHandler } from '../server/app';
import type { PublisherLoader, PublisherSnapshot } from '../server/loader';
import type { ProviderRunner } from '../server/profiles';
import { defaultConfig, newCustomAddon, newProfile } from '../src/lib/config';
import { defaultQualityRules } from '../src/lib/quality';
import { normalizeStremioManifest } from '../src/lib/stremio';
import type { ComposerConfig, PluginManifest } from '../src/lib/types';

const servers: Server[] = [];

afterEach(async () => {
  while (servers.length) {
    const s = servers.pop()!;
    await new Promise<void>((resolve) => s.close(() => resolve()));
  }
});

function jsonResponse(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

function buildFixture() {
  const config: ComposerConfig = defaultConfig();
  config.stremio = [
    {
      slug: 'st',
      manifestUrl: 'https://addon.test/abc/manifest.json',
      manifest: normalizeStremioManifest({
        id: 'org.test.st',
        version: '1.0.0',
        name: 'Test Stremio',
        resources: ['catalog', 'stream'],
        types: ['movie', 'series'],
        catalogs: [{ type: 'movie', id: 'top', name: 'Popüler' }],
      }),
      includeCatalogs: true,
      includeStreams: true,
      enabled: true,
      catalogs: { hidden: [], rename: {}, order: [] },
    },
  ];
  const profile = newProfile('4K');
  profile.slug = '4k';
  profile.name = '4K';
  profile.token = 'ptok';
  profile.scraperIds = ['prov-good', 'prov-bad'];
  profile.stremioSlugs = ['st'];
  profile.quality = { ...defaultQualityRules(), minQuality: '4k' };
  profile.maxResults = 5;
  profile.cacheTtlSec = 60;

  const profileAll = newProfile('All');
  profileAll.slug = 'all';
  profileAll.name = 'All';
  profileAll.token = 'atok-prof';
  profileAll.scraperIds = ['prov-bad'];
  profileAll.quality = defaultQualityRules();
  profileAll.cacheTtlSec = 0;

  const addon = newCustomAddon('Combo');
  addon.slug = 'combo';
  addon.name = 'Combo';
  addon.token = 'atok';
  addon.stremioSlugs = ['st'];
  addon.quality = { ...defaultQualityRules(), minQuality: '1080p' };
  addon.maxResults = 10;
  addon.cacheTtlSec = 60;

  config.publisher.serverBase = 'https://m2.test.ts.net';
  config.publisher.profiles = [profile, profileAll];
  config.publisher.addons = [addon];

  const manifest: PluginManifest = {
    name: 'Mega',
    version: '1.0.0',
    scrapers: [
      { id: 'prov-good', name: 'Good', filename: 'providers/good.js', supportsStreams: true },
      { id: 'prov-bad', name: 'Bad', filename: 'providers/bad.js', supportsStreams: true },
    ],
  };
  const snapshot: PublisherSnapshot = { config, manifest, loadedAt: 0 };

  const providerCalls: { id: string; filename: string; args: any }[] = [];
  const providerSources: Record<string, string> = {
    'providers/good.js': 'good-source',
    'providers/bad.js': 'bad-source',
  };
  const loader: PublisherLoader = {
    async getSnapshot() {
      return snapshot;
    },
    async getProviderSource(filename: string) {
      if (!(filename in providerSources)) throw new Error('missing ' + filename);
      return providerSources[filename];
    },
    clear() {},
  };
  const runProvider: ProviderRunner = async (input, args) => {
    providerCalls.push({ id: input.id, filename: input.filename, args });
    if (input.id === 'prov-good') {
      return {
        rows: [
          { name: 'Good 720', title: 'Good 720p', url: 'https://cdn.test/g720.m3u8', quality: 720 },
          { name: 'Good 4K', title: 'Good 4K', url: 'https://cdn.test/g4k.m3u8', quality: 2160 },
        ],
      };
    }
    if (input.id === 'prov-bad') throw new Error('scraper exploded');
    return { rows: [] };
  };

  const upstreamCalls: string[] = [];
  const fetchImpl = async (url: any) => {
    upstreamCalls.push(String(url));
    if (String(url).includes('/catalog/')) {
      return jsonResponse({ metas: [{ id: 'tt1', type: 'movie', name: 'Film', poster: 'https://p/1.jpg' }, { bad: true }] });
    }
    if (String(url).includes('/stream/')) {
      return jsonResponse({
        streams: [
          { name: 'ST 4K', title: 'ST 4K Dublaj', url: 'https://cdn.test/st4k.m3u8', behaviorHints: { proxyHeaders: { request: { Referer: 'https://ref.test/' } } }, subtitles: [{ url: 'https://cdn.test/tr.vtt', lang: 'tr' }] },
          { name: 'ST 720', title: 'ST 720p', url: 'https://cdn.test/st720.m3u8' },
        ],
      });
    }
    return jsonResponse({}, 404);
  };

  const logs: string[] = [];
  return { snapshot, loader, runProvider, fetchImpl, providerCalls, upstreamCalls, logs };
}

async function startApp(opts: { rateLimit?: any } = {}) {
  const fx = buildFixture();
  const handler = createHandler({
    loader: fx.loader,
    runProvider: fx.runProvider,
    fetchImpl: fx.fetchImpl as any,
    log: (l) => fx.logs.push(l),
    ...(opts.rateLimit ? { rateLimit: opts.rateLimit } : {}),
  });
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const base = `http://127.0.0.1:${port}`;
  return { base, fx };
}

describe('publisher server HTTP app', () => {
  it('serves /health with CORS and rejects unknown paths/methods', async () => {
    const { base } = await startApp();
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, service: 'nuvio-plugin-composer-publisher' });
    expect(res.headers.get('access-control-allow-origin')).toBe('*');

    const preflight = await fetch(`${base}/api/p/4k/streams`, { method: 'OPTIONS' });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-methods')).toContain('GET');

    expect((await fetch(`${base}/nope`)).status).toBe(404);
    expect((await fetch(`${base}/api/p/4k/streams`, { method: 'POST' })).status).toBe(405);
  });

  it('serves publisher profile streams with token check, quality filter, provider failure isolation and caching', async () => {
    const { base, fx } = await startApp();
    expect((await fetch(`${base}/api/p/4k/streams?id=123&type=movie`)).status).toBe(401);
    expect((await fetch(`${base}/api/p/4k/streams?id=123&type=movie&token=wrong`)).status).toBe(401);
    expect((await fetch(`${base}/api/p/unknown/streams?id=123&type=movie&token=ptok`)).status).toBe(404);
    expect((await fetch(`${base}/api/p/4k/streams?type=movie&token=ptok`)).status).toBe(400);
    expect((await fetch(`${base}/api/p/4k/streams?id=123&type=weird&token=ptok`)).status).toBe(400);

    const res = await fetch(`${base}/api/p/4k/streams?id=123&type=movie&token=ptok`);
    expect(res.status).toBe(200);
    const data = await res.json();
    // 720p filtered; good 4K + stremio 4K remain; bad provider failure is isolated.
    expect(data.streams.map((s: any) => s.name)).toEqual(['Good 4K', 'ST 4K']);
    expect(data.count).toBe(2);
    expect(fx.providerCalls.filter((c) => c.id === 'prov-good')[0].args).toEqual({ id: '123', type: 'movie', season: null, episode: null });
    expect(fx.providerCalls.some((c) => c.id === 'prov-bad')).toBe(true);
    expect(fx.upstreamCalls).toContain('https://addon.test/abc/stream/movie/123.json');

    // Second identical call is served from cache (no new provider or upstream calls).
    const callsBefore = fx.providerCalls.length;
    const upstreamBefore = fx.upstreamCalls.length;
    const cached = await (await fetch(`${base}/api/p/4k/streams?id=123&type=movie&token=ptok`)).json();
    expect(cached.count).toBe(2);
    expect(fx.providerCalls.length).toBe(callsBefore);
    expect(fx.upstreamCalls.length).toBe(upstreamBefore);

    // TV query passes season/episode and type=tv to providers.
    const tvRes = await fetch(`${base}/api/p/4k/streams?id=55&type=series&season=1&episode=2&token=ptok`);
    expect(tvRes.status).toBe(200);
    const tvCall = fx.providerCalls.filter((c) => c.id === 'prov-good').pop()!;
    expect(tvCall.args).toEqual({ id: '55', type: 'tv', season: 1, episode: 2 });

    // A profile whose only provider throws still returns 200 with empty streams.
    const allRes = await fetch(`${base}/api/p/all/streams?id=9&type=movie&token=atok-prof`);
    expect(allRes.status).toBe(200);
    expect((await allRes.json()).streams).toEqual([]);

    // Logs never contain tokens.
    expect(fx.logs.length).toBeGreaterThan(0);
    expect(fx.logs.some((l) => l.includes('ptok') || l.includes('atok'))).toBe(false);
  });

  it('serves a friendly HTML landing page at / and rejects other methods there', async () => {
    const { base } = await startApp();
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).toContain('Nuvio Plugin Composer');
    expect(html).toContain('https://k5rs4n.github.io/nuvio-tr-mega/');
    expect(html).not.toContain('ptok');
    expect((await fetch(`${base}/`, { method: 'POST' })).status).toBe(405);
  });

  it('enforces per-IP rate limits with 429 and Retry-After', async () => {
    const { base } = await startApp({ rateLimit: { limit: 3, windowMs: 60_000, profileCost: 2, streamCost: 1 } });
    const first = await fetch(`${base}/api/p/4k/streams?id=1&type=movie&token=ptok`);
    expect(first.status).toBe(200);
    const second = await fetch(`${base}/api/p/4k/streams?id=2&type=movie&token=ptok`);
    expect(second.status).toBe(429);
    expect(second.headers.get('retry-after')).toMatch(/^\d+$/);
    expect(await second.json()).toEqual({ error: 'rate_limited' });
  });

  it('serves custom addon manifest with token check and only configured catalogs', async () => {
    const { base, fx } = await startApp();
    expect((await fetch(`${base}/addons/combo/badtoken/manifest.json`)).status).toBe(401);
    expect((await fetch(`${base}/addons/nope/atok/manifest.json`)).status).toBe(404);
    const res = await fetch(`${base}/addons/combo/atok/manifest.json`);
    expect(res.status).toBe(200);
    const manifest = await res.json();
    expect(manifest.id).toBe('composer.combo');
    expect(manifest.resources).toEqual(['catalog', 'stream']);
    expect(manifest.catalogs).toHaveLength(1);
    expect(typeof manifest.catalogs[0].id).toBe('string');
    expect(manifest.catalogs[0].id).toMatch(/^c_/);

    const encoded = manifest.catalogs[0].id;

    // Catalog without extra
    const cat = await forChatJson(`${base}/addons/combo/atok/catalog/movie/${encoded}.json`);
    expect(cat.status).toBe(200);
    expect(cat.body.metas).toEqual([{ id: 'tt1', type: 'movie', name: 'Film', poster: 'https://p/1.jpg' }]);
    expect(fx.upstreamCalls).toContain('https://addon.test/abc/catalog/movie/top.json');

    // Catalog with Stremio-style extra segment: /catalog/movie/<id>/skip=10.json
    const catExtra = await forChatJson(`${base}/addons/combo/atok/catalog/movie/${encoded}/skip=10.json`);
    expect(catExtra.status).toBe(200);
    expect(fx.upstreamCalls).toContain('https://addon.test/abc/catalog/movie/top/skip=10.json');

    // Wrong path type or unknown catalog id -> 404 (no arbitrary proxy)
    expect((await fetch(`${base}/addons/combo/atok/catalog/series/${encoded}.json`)).status).toBe(404);
    expect((await fetch(`${base}/addons/combo/atok/catalog/movie/c_${btoa('["other","movie","top"]')}.json`)).status).toBe(404);
    expect((await fetch(`${base}/addons/combo/atok/catalog/movie/bad.json`)).status).toBe(404);
    // Bad extra characters
    expect((await fetch(`${base}/addons/combo/atok/catalog/movie/${encoded}/${encodeURIComponent('../../x')}.json`)).status).toBe(400);
  });

  it('proxies and filters custom addon streams and maps them back to Stremio stream objects', async () => {
    const { base, fx } = await startApp();
    const res = await fetch(`${base}/addons/combo/atok/stream/movie/tt123.json`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.streams).toHaveLength(1);
    expect(data.streams[0]).toMatchObject({
      name: 'ST 4K',
      title: 'ST 4K Dublaj',
      url: 'https://cdn.test/st4k.m3u8',
      behaviorHints: { proxyHeaders: { request: { Referer: 'https://ref.test/' } } },
    });
    expect(data.streams[0].subtitles).toEqual([{ url: 'https://cdn.test/tr.vtt', lang: 'tr', label: 'tr' }]);
    expect(fx.upstreamCalls).toContain('https://addon.test/abc/stream/movie/tt123.json');

    // series id with season/episode passed through as a single id segment
    const series = await fetch(`${base}/addons/combo/atok/stream/series/tt0903747%3A1%3A2.json`);
    expect(series.status).toBe(200);
    expect(fx.upstreamCalls).toContain('https://addon.test/abc/stream/series/tt0903747%3A1%3A2.json');

    // invalid / unknown routes
    expect((await fetch(`${base}/addons/combo/atok/stream/movie/bad%20id.json`)).status).toBe(400);
    expect((await fetch(`${base}/addons/combo/atok/other/x.json`)).status).toBe(404);
    expect(fx.logs.some((l) => l.includes('atok'))).toBe(false);
  });

  it('returns 503 when config is unavailable and 200 empty on upstream failure', async () => {
    const fx = buildFixture();
    const failingLoader: PublisherLoader = {
      async getSnapshot() {
        return null;
      },
      async getProviderSource() {
        throw new Error('no');
      },
      clear() {},
    };
    const handler = createHandler({ loader: failingLoader, runProvider: fx.runProvider, fetchImpl: fx.fetchImpl as any });
    const server = createServer(handler);
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;
    expect((await fetch(`${base}/api/p/4k/streams?id=1&type=movie&token=ptok`)).status).toBe(503);
    expect((await fetch(`${base}/addons/combo/atok/manifest.json`)).status).toBe(503);

    // upstream failure yields graceful empty payloads
    const { base: base2 } = await startApp();
    const handler2 = createHandler({
      loader: buildFixture().loader,
      runProvider: fx.runProvider,
      fetchImpl: (async () => {
        throw new Error('upstream down');
      }) as any,
    });
    const server2 = createServer(handler2);
    servers.push(server2);
    await new Promise<void>((resolve) => server2.listen(0, '127.0.0.1', () => resolve()));
    const port2 = (server2.address() as AddressInfo).port;
    const b2 = `http://127.0.0.1:${port2}`;
    const addonManifest = await (await fetch(`${b2}/addons/combo/atok/manifest.json`)).json();
    const cat = await (await fetch(`${b2}/addons/combo/atok/catalog/movie/${addonManifest.catalogs[0].id}.json`)).json();
    expect(cat).toEqual({ metas: [] });
    const str = await (await fetch(`${b2}/addons/combo/atok/stream/movie/tt1.json`)).json();
    expect(str).toEqual({ streams: [] });
    void base2;
  });
});

async function forChatJson(url: string): Promise<{ status: number; body: any }> {
  const res = await fetch(url);
  return { status: res.status, body: await res.json() };
}
