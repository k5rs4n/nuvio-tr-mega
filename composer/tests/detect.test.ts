import { describe, expect, it } from 'vitest';
import { applyDetection, detectSource, type FetchLike } from '../src/lib/detect';
import { defaultConfig } from '../src/lib/config';

function jsonResponse(data: any, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(data),
  } as any;
}

function routedFetch(routes: Record<string, any>): { fetchImpl: FetchLike; calls: string[] } {
  const calls: string[] = [];
  const fetchImpl: FetchLike = async (url: any) => {
    const key = String(url);
    calls.push(key);
    const hit = routes[key];
    if (hit === undefined) return jsonResponse({ message: 'not found' }, 404);
    return typeof hit === 'function' ? hit() : jsonResponse(hit);
  };
  return { fetchImpl, calls };
}

const nuvioManifest = {
  name: 'Mega Test',
  version: '1.0.0',
  scrapers: [
    { id: 'p1', name: 'Provider One', filename: 'providers/p1.js', supportsStreams: true },
    { id: 'p2', name: 'Provider Two', filename: 'providers/p2.js', supportsStreams: true },
  ],
};

const stremioManifest = {
  id: 'org.test.addon',
  name: 'Test Addon',
  version: '2.0.0',
  resources: ['catalog', 'stream'],
  types: ['movie'],
  catalogs: [{ type: 'movie', id: 'top', name: 'Popüler' }],
};

const csRepo = {
  name: 'BronzeCloud',
  description: 'desc',
  manifestVersion: 1,
  pluginLists: ['https://github.com/dr-octagon/Cloudstream-BronzeCloud/raw/refs/heads/builds/plugins_stable.json'],
};

const csPlugins = [
  { internalName: 'AlbaniaLive', name: 'AlbaniaLive', url: 'https://cdn.test/AlbaniaLive.cs3', version: 2 },
  { internalName: 'AniWatchTR', name: 'AniWatchTR', url: 'https://cdn.test/AniWatchTR.cs3', version: 7 },
];

const rawListUrl = 'https://raw.githubusercontent.com/dr-octagon/Cloudstream-BronzeCloud/builds/plugins_stable.json';

describe('detectSource', () => {
  it('detects a Nuvio plugin manifest', async () => {
    const { fetchImpl } = routedFetch({ 'https://x/manifest.json': nuvioManifest });
    const r = await detectSource('https://x/manifest.json', fetchImpl);
    expect(r.kind).toBe('nuvio');
    expect(r.title).toBe('Mega Test');
    expect(r.summary).toBe('2 kaynak');
    expect(r.items.map((i) => i.id)).toEqual(['p1', 'p2']);
  });

  it('detects a Stremio addon manifest', async () => {
    const { fetchImpl } = routedFetch({ 'https://x/stremio.json': stremioManifest });
    const r = await detectSource('https://x/stremio.json', fetchImpl);
    expect(r.kind).toBe('stremio');
    expect(r.title).toBe('Test Addon');
    expect(r.summary).toBe('1 katalog · v2.0.0');
    expect(r.items).toEqual([]);
  });

  it('detects a CloudStream repo.json and follows its plugin list', async () => {
    const { fetchImpl, calls } = routedFetch({ 'https://x/repo.json': csRepo, [rawListUrl]: csPlugins });
    const r = await detectSource('https://x/repo.json', fetchImpl);
    expect(r.kind).toBe('cloudstream');
    expect(r.title).toBe('BronzeCloud');
    expect(r.summary).toBe('2 eklenti');
    expect(r.items.map((i) => i.id)).toEqual(['AlbaniaLive', 'AniWatchTR']);
    expect(r.warnings).toEqual([]);
    // github.com list URL is rewritten to a CORS-friendly raw URL
    expect(calls).toEqual(['https://x/repo.json', rawListUrl]);
  });

  it('detects a CloudStream repo given by its github.com URL', async () => {
    const { fetchImpl, calls } = routedFetch({ [rawListUrl]: csPlugins, 'https://raw.githubusercontent.com/o/r/master/repo.json': csRepo });
    await detectSource('https://github.com/o/r/raw/refs/heads/master/repo.json', fetchImpl);
    expect(calls[0]).toBe('https://raw.githubusercontent.com/o/r/master/repo.json');
  });

  it('detects a NuvioTR repos.json by aggregating its CloudStream sources', async () => {
    const nuviotr = {
      plugins: [
        { id: 'a', name: 'CS A', origin: 'Cloudstream', manifestUrl: 'https://x/cs-a.json' },
        { id: 'b', name: 'Nuvio B', origin: 'Nuvio', manifestUrl: 'https://x/nuvio.json' },
      ],
    };
    const { fetchImpl } = routedFetch({ 'https://x/repos.json': nuviotr, 'https://x/cs-a.json': csPlugins });
    const r = await detectSource('https://x/repos.json', fetchImpl);
    expect(r.kind).toBe('cloudstream');
    expect(r.summary).toBe('2 eklenti');
  });

  it('reports unrecognized content and bad input clearly', async () => {
    const { fetchImpl } = routedFetch({ 'https://x/other.json': { hello: 'world' } });
    await expect(detectSource('https://x/other.json', fetchImpl)).rejects.toThrow(/tanınmadı/);
    await expect(detectSource('ftp://x/y.json', fetchImpl)).rejects.toThrow(/http/);
    const notFound = await routedFetch({});
    await expect(detectSource('https://x/missing.json', notFound.fetchImpl)).rejects.toThrow(/HTTP 404/);
    const broken = routedFetch({ 'https://x/broken.json': () => ({ ok: true, status: 200, text: async () => '<html>' }) });
    await expect(detectSource('https://x/broken.json', broken.fetchImpl)).rejects.toThrow(/JSON/);
  });
});

describe('applyDetection', () => {
  it('adds a detected Stremio addon and switches to its tab', async () => {
    const { fetchImpl } = routedFetch({ 'https://x/stremio.json': stremioManifest });
    const detected = await detectSource('https://x/stremio.json', fetchImpl);
    const cfg = defaultConfig();
    const out = await applyDetection(detected, [], cfg, fetchImpl);
    expect(out.tab).toBe('stremio');
    expect(out.config.stremio).toHaveLength(1);
    expect(out.config.stremio[0]).toMatchObject({ slug: 'test-addon', manifestUrl: 'https://x/stremio.json', enabled: true });
    // original config is untouched
    expect(cfg.stremio).toHaveLength(0);
  });

  it('adds only the selected CloudStream plugins and skips duplicates', async () => {
    const { fetchImpl } = routedFetch({ 'https://x/repo.json': csRepo, [rawListUrl]: csPlugins });
    const detected = await detectSource('https://x/repo.json', fetchImpl);
    const cfg = defaultConfig();
    const first = await applyDetection(detected, ['AlbaniaLive'], cfg, fetchImpl);
    expect(first.tab).toBe('cloudstream');
    expect(first.config.cs.selections.map((s) => s.plugin.internalName)).toEqual(['AlbaniaLive']);

    const again = await applyDetection(detected, ['AlbaniaLive'], first.config, fetchImpl);
    expect(again.config.cs.selections).toHaveLength(1);
    expect(again.message).toMatch(/zaten ekliydi/);

    const both = await applyDetection(detected, ['AlbaniaLive', 'AniWatchTR'], first.config, fetchImpl);
    expect(both.config.cs.selections).toHaveLength(2);
  });

  it('imports the selected Nuvio scrapers with their payload files', async () => {
    const routes: Record<string, any> = {
      'https://x/manifest.json': nuvioManifest,
      'https://x/providers/p1.js': () => ({ ok: true, status: 200, text: async () => 'module.exports={getStreams:async()=>[]}' }),
      'https://x/providers/p2.js': () => ({ ok: true, status: 200, text: async () => 'module.exports={getStreams:async()=>[]}' }),
    };
    const { fetchImpl } = routedFetch(routes);
    const detected = await detectSource('https://x/manifest.json', fetchImpl);
    const out = await applyDetection(detected, ['p1'], defaultConfig(), fetchImpl);
    expect(out.tab).toBe('import');
    expect(out.config.importedScrapers).toHaveLength(1);
    expect(out.config.importedScrapers[0].id).toBe('p1');
    expect(Object.keys(out.files)).toHaveLength(1);
    expect(Object.keys(out.files)[0]).toMatch(/^providers\/_imports\/mega-test\//);
    // p2 was not selected, so it was never downloaded
    expect(Object.values(out.files).join()).not.toContain('p2');
  });

  it('refuses to apply when nothing is selected', async () => {
    const { fetchImpl } = routedFetch({ 'https://x/manifest.json': nuvioManifest });
    const detected = await detectSource('https://x/manifest.json', fetchImpl);
    await expect(applyDetection(detected, [], defaultConfig(), fetchImpl)).rejects.toThrow(/kaynak seçilmedi/);
  });
});
