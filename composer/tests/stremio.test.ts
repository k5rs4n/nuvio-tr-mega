import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import {
  baseUrlFromManifest,
  buildCustomAddonManifest,
  buildStremioProvider,
  buildStremioScraperEntry,
  collectCustomAddonStreams,
  decodeCatalogId,
  effectiveCatalogs,
  encodeCatalogId,
  normalizeStremioManifest,
  proxyStremioCatalog,
} from '../src/lib/stremio';
import { defaultQualityRules } from '../src/lib/quality';
import type { CustomStremioAddon, StremioAddonConfig } from '../src/lib/types';

const rawManifest = {
  id: 'org.test.addon',
  version: '1.2.3',
  name: 'Test Addon',
  description: 'desc',
  resources: ['catalog', 'stream'],
  types: ['movie', 'series'],
  catalogs: [
    { type: 'movie', id: 'top', name: 'Popüler Filmler', extra: [{ name: 'search' }, { name: 'skip' }] },
    { type: 'series', id: 'top', name: 'Popüler Diziler' },
  ],
};

function makeAddon(overrides: Partial<StremioAddonConfig> = {}): StremioAddonConfig {
  return {
    slug: 'test-addon',
    manifestUrl: 'https://addon.test/abc/manifest.json',
    manifest: normalizeStremioManifest(rawManifest),
    includeCatalogs: true,
    includeStreams: true,
    enabled: true,
    catalogs: { hidden: [], rename: {}, order: [] },
    ...overrides,
  };
}

function runProvider(code: string, fetchImpl: any) {
  const module = { exports: {} as any };
  const ctx: any = {
    module,
    exports: module.exports,
    Promise,
    Object,
    Array,
    String,
    RegExp,
    JSON,
    URL,
    encodeURIComponent,
    parseInt,
    isNaN,
    console,
    fetch: fetchImpl,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return module.exports;
}

function jsonResponse(data: any, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data, text: async () => JSON.stringify(data) } as any;
}

describe('Stremio manifest helpers', () => {
  it('derives base URL from manifest URL', () => {
    expect(baseUrlFromManifest('https://addon.test/abc/manifest.json?x=1')).toBe('https://addon.test/abc');
    expect(baseUrlFromManifest('https://addon.test/')).toBe('https://addon.test');
  });

  it('validates manifest', () => {
    expect(normalizeStremioManifest(rawManifest).catalogs).toHaveLength(2);
    expect(() => normalizeStremioManifest({ name: 'x' })).toThrow(/id/);
    expect(() => normalizeStremioManifest(null)).toThrow();
  });

  it('applies hidden/rename/order catalog edits', () => {
    const addon = makeAddon({ catalogs: { hidden: ['series:top'], rename: { 'movie:top': 'Öne Çıkanlar' }, order: [] } });
    const cats = effectiveCatalogs(addon);
    expect(cats.map((c) => c.key)).toEqual(['movie:top']);
    expect(cats[0].name).toBe('Öne Çıkanlar');
  });

  it('builds scraper entry with plugin-compatible supportedTypes', () => {
    const entry = buildStremioScraperEntry(makeAddon());
    expect(entry.id).toBe('stremio-test-addon');
    expect(entry.filename).toBe('providers/_imports/stremio/test-addon.js');
    expect(entry.supportedTypes).toEqual(expect.arrayContaining(['movie', 'tv']));
    expect(entry.catalogs).toHaveLength(2);
    expect(entry.supportsStreams).toBe(true);
  });

  it('encodes and decodes catalog ids', () => {
    const enc = encodeCatalogId('addon-1', 'movie', 'top');
    expect(enc).toMatch(/^c_/);
    expect(decodeCatalogId(enc)).toEqual({ slug: 'addon-1', type: 'movie', id: 'top' });
    expect(decodeCatalogId('bad')).toBeNull();
  });
});

describe('generated Stremio provider', () => {
  it('mapStremioProvider fetch calls: catalog + streams mapping/ranking', async () => {
    const quality = { ...defaultQualityRules(), minQuality: '1080p' as const };
    const code = buildStremioProvider(makeAddon(), quality);
    const calls: string[] = [];
    const exp = runProvider(code, async (url: string) => {
      calls.push(String(url));
      if (String(url).includes('/catalog/')) {
        return jsonResponse({ metas: [{ id: 'tt1375666', type: 'movie', name: 'Inception', poster: 'https://p.jpg', releaseInfo: '2010' }] });
      }
      return jsonResponse({
        streams: [
          { name: 'Addon 720p', title: '720p', url: 'https://s/720.m3u8' },
          { name: 'Addon 1080p', title: '1080p Türkçe Dublaj', url: 'https://s/1080.m3u8', subtitles: [{ url: 'https://s/tr.vtt', lang: 'tr' }] },
        ],
      });
    });
    const cat = await exp.getCatalog({ catalogId: 'movie:top', type: 'movie' });
    expect(calls[0]).toBe('https://addon.test/abc/catalog/movie/top.json');
    expect(cat.items[0]).toMatchObject({
      id: 'test-addon:movie:tt1375666',
      name: 'Inception',
      year: 2010,
      externalIds: { imdbId: 'tt1375666' },
    });
    const rows = await exp.getStreams('tt1375666', 'movie');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ url: 'https://s/1080.m3u8', quality: 1080, type: 'hls' });
    expect(rows[0].subtitles[0].language).toBe('tr');
    expect(rows[0].headers).toBeUndefined();
    // series adds season:episode
    await exp.getStreams('tt0903747', 'tv', 1, 2);
    expect(calls[calls.length - 1]).toBe('https://addon.test/abc/stream/series/tt0903747%3A1%3A2.json');
  });
});

describe('custom combined Stremio addon', () => {
  const addonConfig: CustomStremioAddon = {
    slug: 'birlesik',
    name: 'Birleşik Addon',
    logo: '',
    description: '',
    enabled: true,
    token: 'tok',
    stremioSlugs: ['test-addon'],
    quality: { ...defaultQualityRules(), minQuality: '1080p' as const },
    maxResults: 5,
    cacheTtlSec: 0,
  };
  const sources = [makeAddon()];

  it('builds manifest with proxied catalog entries and resources', () => {
    const m = buildCustomAddonManifest(addonConfig, sources);
    expect(m.id).toBe('composer.birlesik');
    expect(m.resources).toEqual(['catalog', 'stream']);
    expect(m.types).toEqual(expect.arrayContaining(['movie', 'series']));
    expect(m.catalogs).toHaveLength(2);
    expect(decodeCatalogId(m.catalogs[0].id)).toEqual({ slug: 'test-addon', type: 'movie', id: 'top' });
  });

  it('proxies catalog with extra segments', async () => {
    let called = '';
    const data = await proxyStremioCatalog(sources[0], 'movie', 'top', 'search=matrix&skip=10', async (url: any) => {
      called = String(url);
      return jsonResponse({ metas: [] });
    });
    expect(called).toBe('https://addon.test/abc/catalog/movie/top/search=matrix&skip=10.json');
    expect(data).toEqual({ metas: [] });
  });

  it('collects streams from source addons and applies quality filter', async () => {
    const rows = await collectCustomAddonStreams(addonConfig, sources, 'movie', 'tt1375666', async (url: any) => {
      expect(String(url)).toBe('https://addon.test/abc/stream/movie/tt1375666.json');
      return jsonResponse({
        streams: [
          { name: 's1', title: '720p', url: 'https://s/720.mp4' },
          { name: 's2', title: '1080p', url: 'https://s/1080.m3u8' },
          { name: 's3', title: '4K', url: 'https://s/4k.m3u8' },
          { name: 'magnet', infoHash: 'abc' },
        ],
      });
    });
    expect(rows.map((r) => r.url)).toEqual(['https://s/4k.m3u8', 'https://s/1080.m3u8']);
  });

  it('ignores disabled/missing source addons and non-matching idPrefixes', async () => {
    const rows = await collectCustomAddonStreams(
      addonConfig,
      [makeAddon({ manifest: normalizeStremioManifest({ ...rawManifest, idPrefixes: ['tt'] }) })],
      'movie',
      '12345',
      async () => {
        throw new Error('should not fetch');
      }
    );
    expect(rows).toEqual([]);
  });
});
