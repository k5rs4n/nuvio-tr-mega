import { describe, expect, it } from 'vitest';
import { composeBundle } from '../src/lib/compose';
import { defaultConfig, newProfile, newCustomAddon } from '../src/lib/config';
import { csSelectionKey, parseCsPluginList } from '../src/lib/cs';
import { normalizeStremioManifest } from '../src/lib/stremio';
import { createSingleScraperImport } from '../src/lib/importers';
import { WRAP_MARKER, buildWrappedProvider } from '../src/lib/wrap';
import type { ComposerConfig, PluginManifest } from '../src/lib/types';

const baseManifest: PluginManifest = {
  name: 'Mega',
  version: '1.0.0',
  description: 'base desc',
  scrapers: [
    { id: 's1', name: 'Bir', filename: 'providers/a/one.js', supportedTypes: ['movie', 'tv'], catalogs: [{ id: 'c1', name: 'C1', type: 'movie' }, { id: 'c2', name: 'C2', type: 'series' }] },
    { id: 's2', name: 'İki', filename: 'providers/b/two.js', supportsStreams: true },
  ],
};

const originalOne = `module.exports = { async getStreams() { return [{ name: 'x', quality: 720 }, { name: 'y', quality: '1080p' }]; } };`;

function fixtureConfig(): ComposerConfig {
  const cfg = defaultConfig();
  cfg.plugin.publishCounter = 3;
  cfg.plugin.name = 'Benim Mega';
  cfg.scrapers.excluded = ['s2'];
  cfg.quality = { order: ['4k', '1080p', '720p', '480p', '360p', 'unknown'], minQuality: '1080p', maxPerScraper: 0, preferAudio: 'none' };
  cfg.catalogs.hidden = ['s1::c2'];
  cfg.catalogs.rename = { 's1::c1': 'Öne Çıkanlar' };
  cfg.customCatalogs = [
    { kind: 'list', slug: 'favori', name: 'Favorilerim', catalogName: 'Favori Filmler', type: 'movie', items: [{ name: 'Inception', imdbId: 'tt1375666' }], enabled: true },
  ];
  const single = createSingleScraperImport({ id: 'single', name: 'Tekil' }, 'module.exports={getStreams(){return[]}};', 'Tekil');
  cfg.importedScrapers = [single.scraper];
  const csPlugins = parseCsPluginList([{ internalName: 'DiziYou', name: 'DiziYou', url: 'https://cdn.test/DiziYou.cs3', fileHash: 'sha256-a' }]);
  cfg.cs.selections = [{ key: csSelectionKey(csPlugins[0]), plugin: csPlugins[0], enabled: true, name: 'DiziYou Özel' }];
  cfg.stremio = [
    {
      slug: 'test-addon',
      manifestUrl: 'https://addon.test/abc/manifest.json',
      manifest: normalizeStremioManifest({ id: 'org.t', version: '1.0.0', name: 'Test Addon', resources: ['catalog', 'stream'], types: ['movie'], catalogs: [{ type: 'movie', id: 'top', name: 'Top' }] }),
      includeCatalogs: true,
      includeStreams: true,
      enabled: true,
      catalogs: { hidden: [], rename: {}, order: [] },
    },
  ];
  const profile = newProfile('4keklentisi');
  profile.slug = '4keklentisi';
  profile.token = 'tok123';
  profile.scraperIds = ['s1'];
  cfg.publisher.serverBase = 'https://m2.test.ts.net';
  cfg.publisher.profiles = [profile];
  const addon = newCustomAddon('Birleşik');
  addon.slug = 'birlesik';
  addon.token = 'addtok';
  addon.stremioSlugs = ['test-addon'];
  cfg.publisher.addons = [addon];
  return cfg;
}

describe('composeBundle', () => {
  it('generates manifest, wrappers, payloads, catalogs, CS repo and publisher artifacts', async () => {
    const cfg = fixtureConfig();
    const payloadFiles = { 'providers/_imports/tekil/single.js': 'module.exports={getStreams(){return[]}};' };
    const res = await composeBundle({
      config: cfg,
      baseManifest,
      payloads: { schemaVersion: 1, files: payloadFiles },
      fetchBaseProvider: async (fn) => {
        if (fn === 'providers/a/one.js') return originalOne;
        throw new Error('unexpected ' + fn);
      },
    });
    const { files, manifest, summary } = res;

    // Manifest
    expect(manifest.version).toBe('1.0.0-custom.3');
    expect(manifest.name).toBe('Benim Mega');
    expect(manifest.scrapers.map((s) => s.id)).toEqual(['s1', 'single', 'custom-list-favori', 'stremio-test-addon']);
    expect(manifest.scrapers[0].catalogs).toEqual([{ id: 'c1', name: 'Öne Çıkanlar', type: 'movie' }]);
    expect(manifest.scrapers.find((s) => s.id === 'stremio-test-addon')!.catalogs).toHaveLength(1);

    // Wrapper only on included base provider with quality rules active
    expect(files['providers/a/one.js']).toContain(WRAP_MARKER);
    expect(files['providers/b/two.js']).toBeUndefined();
    expect(files['manifest.json']).toBeUndefined(); // added by publish step, not part of bundle files
    expect(files['manifest.json']).not.toBeDefined();

    // Payload + generated files
    expect(files['providers/_imports/tekil/single.js']).toBe(payloadFiles['providers/_imports/tekil/single.js']);
    expect(files['providers/_custom/catalogs/favori.js']).toContain('Inception');
    expect(files['providers/_imports/stremio/test-addon.js']).toContain('INCLUDE_STREAMS = true');

    // CloudStream
    const csPlugins = JSON.parse(files['_custom/cs/plugins.json']);
    expect(csPlugins[0]).toMatchObject({ name: 'DiziYou Özel', url: 'https://cdn.test/DiziYou.cs3', fileHash: 'sha256-a' });
    expect(JSON.parse(files['_custom/cs/repo.json']).pluginLists[0]).toContain('/custom/_custom/cs/plugins.json');

    // Publisher profile + package
    const profManifest = JSON.parse(files['_custom/published/4keklentisi/manifest.json']);
    expect(profManifest.scrapers[0]).toMatchObject({ id: 'pub-4keklentisi', name: '4keklentisi', filename: 'provider.js', supportsStreams: true });
    const provider = files['_custom/published/4keklentisi/provider.js'];
    expect(provider).toContain('https://m2.test.ts.net');
    expect(provider).toContain('4keklentisi');
    expect(provider).toContain('tok123');
    const pkg = JSON.parse(files['_custom/published/_all/manifest.json']);
    expect(pkg.scrapers[0].filename).toBe('providers/4keklentisi.js');
    expect(files['_custom/published/_all/providers/4keklentisi.js']).toBe(provider);

    // Config + payloads
    expect(JSON.parse(files['_custom/config.json']).publisher.profiles[0].slug).toBe('4keklentisi');
    expect(JSON.parse(files['_custom/payloads.json']).files).toEqual(payloadFiles);

    // Summary
    expect(summary).toMatchObject({
      wrappedProviders: 1,
      customCatalogs: 1,
      importedScrapers: 1,
      stremioProviders: 1,
      publisherProfiles: 1,
      customAddons: 1,
      csPlugins: 1,
      warnings: [],
    });
    expect(summary.nuvioManifestUrl).toBe('https://raw.githubusercontent.com/k5rs4n/nuvio-tr-mega/custom/manifest.json');
    expect(summary.profiles[0].manifestUrl).toBe('https://raw.githubusercontent.com/k5rs4n/nuvio-tr-mega/custom/_custom/published/4keklentisi/manifest.json');
    expect(summary.addons[0].manifestUrl).toBe('https://m2.test.ts.net/addons/birlesik/addtok/manifest.json');
    expect(summary.csRepoUrl).toBe('https://raw.githubusercontent.com/k5rs4n/nuvio-tr-mega/custom/_custom/cs/repo.json');
    expect(summary.nuvioManifestUrl).toBe('https://raw.githubusercontent.com/k5rs4n/nuvio-tr-mega/custom/manifest.json');
  });

  it('skips wrappers when quality rules are default and warns when publisher server is missing', async () => {
    const cfg = defaultConfig();
    cfg.quality = { order: ['4k', '1080p', '720p', '480p', '360p', 'unknown'], minQuality: null, maxPerScraper: 0, preferAudio: 'none' };
    cfg.publisher.serverBase = '';
    cfg.publisher.profiles = [newProfile('profil')];
    let fetched = 0;
    const res = await composeBundle({
      config: cfg,
      baseManifest,
      fetchBaseProvider: async () => {
        fetched++;
        return originalOne;
      },
    });
    expect(fetched).toBe(0);
    expect(res.files['providers/a/one.js']).toBeUndefined();
    expect(res.summary.wrappedProviders).toBe(0);
    expect(res.summary.warnings.some((w) => w.includes('sunucu adresi'))).toBe(true);
    expect(res.files['_custom/published/_all/manifest.json']).toBeDefined();
    expect(JSON.parse(res.files['manifest.json'] ?? 'null')).toBeNull();
  });

  it('records warning when base provider cannot be fetched and still publishes manifest', async () => {
    const cfg = fixtureConfig();
    const res = await composeBundle({
      config: cfg,
      baseManifest,
      fetchBaseProvider: async () => {
        throw new Error('offline');
      },
    });
    expect(res.summary.wrappedProviders).toBe(0);
    expect(res.summary.warnings.some((w) => w.includes('sarılamadı'))).toBe(true);
    expect(res.manifest.scrapers[0].id).toBe('s1');
  });
});
