import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import {
  buildListCatalogProvider,
  buildSiteCatalogProvider,
  parseListItems,
  validateRegexPattern,
} from '../src/lib/catalog';
import type { ListCatalog, SiteCatalog } from '../src/lib/types';

function loadProvider(code: string, fetchImpl?: any) {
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
    parseInt,
    isNaN,
    console,
    fetch: fetchImpl || (async () => ({ ok: false, status: 404, text: async () => '', json: async () => ({}) })),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return module.exports;
}

describe('parseListItems', () => {
  it('parses CSV with Turkish headers', () => {
    const csv = 'başlık,yıl,tür,afis,imdb\nInception,2010,film,https://p/1.jpg,tt1375666\nBreaking Bad,2008,dizi,,tt0903747';
    const items = parseListItems(csv);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ name: 'Inception', year: 2010, type: 'movie', poster: 'https://p/1.jpg', imdbId: 'tt1375666' });
    expect(items[1]).toMatchObject({ name: 'Breaking Bad', year: 2008, type: 'series', imdbId: 'tt0903747' });
  });

  it('parses JSON with both external ids and ignores nameless rows', () => {
    const items = parseListItems(JSON.stringify([{ name: 'X', year: '2020', tmdbId: 123, imdbId: 'tt0055555' }, { year: 2000 }]));
    expect(items).toEqual([{ name: 'X', year: 2020, imdbId: 'tt0055555', tmdbId: '123' }]);
  });
});

describe('list catalog provider', () => {
  it('returns items with opaque ids and externalIds, paginates by 50', async () => {
    const items = Array.from({ length: 55 }, (_, i) => ({ name: `Film ${i}`, imdbId: `tt${1000000 + i}`, tmdbId: String(500 + i) }));
    const catalog: ListCatalog = { kind: 'list', slug: 'favoriler', name: 'Favorilerim', catalogName: 'Favoriler', type: 'movie', items, enabled: true };
    const exp = loadProvider(buildListCatalogProvider(catalog));
    const page0 = await exp.getCatalog({ catalogId: 'favoriler-list', type: 'movie' });
    expect(page0.items).toHaveLength(50);
    expect(page0.nextPageToken).toBe('1');
    expect(page0.items[0]).toMatchObject({
      id: 'favoriler:movie:500',
      name: 'Film 0',
      externalIds: { imdbId: 'tt1000000', tmdbId: '500' },
    });
    const page1 = await exp.getCatalog({ catalogId: 'favoriler-list', pageToken: '1' });
    expect(page1.items).toHaveLength(5);
    expect(page1.nextPageToken).toBeNull();
  });
});

describe('site catalog provider', () => {
  const site: SiteCatalog = {
    kind: 'site',
    slug: 'ornek-site',
    name: 'Örnek Site',
    catalogName: 'Popüler',
    type: 'movie',
    urlTemplate: 'https://site.test/populer?sayfa={page}',
    pattern: '<a href="(?<url>/film/[^"]+)"[^>]*><img src="(?<poster>[^"]+)"[^>]*><h3>(?<title>[^<]+)</h3><span>(?<year>\\d{4})</span>',
    flags: 'i',
    enabled: true,
  };

  it('validates regex', () => {
    expect(validateRegexPattern('(abc')).not.toBeNull();
    expect(validateRegexPattern('(?<title>.+)')).toBeNull();
  });

  it('fetches page and maps named groups with relative URL resolution', async () => {
    const html =
      '<a href="/film/inception-izle"><img src="/img/1.jpg"><h3>Inception</h3><span>2010</span></a>' +
      '<a href="https://www.themoviedb.org/movie/27205"><img src="https://cdn/2.jpg"><h3>Yanlış</h3></a>';
    const calls: string[] = [];
    const exp = loadProvider(buildSiteCatalogProvider(site), async (url: string) => {
      calls.push(url);
      return { ok: true, text: async () => html };
    });
    const res = await exp.getCatalog({ catalogId: 'ornek-site-site', pageToken: '1' });
    expect(calls[0]).toBe('https://site.test/populer?sayfa=1');
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      id: 'ornek-site:movie:/film/inception-izle',
      name: 'Inception',
      year: 2010,
      poster: 'https://site.test/img/1.jpg',
      url: 'https://site.test/film/inception-izle',
    });
    expect(res.nextPageToken).toBe('2');
  });

  it('returns empty result on network error', async () => {
    const exp = loadProvider(buildSiteCatalogProvider(site), async () => {
      throw new Error('fail');
    });
    expect(await exp.getCatalog({ catalogId: 'x', pageToken: '1' })).toEqual({ items: [], nextPageToken: null });
  });
});
