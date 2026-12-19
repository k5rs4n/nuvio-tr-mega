import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/lib/config';
import { applyScraperCatalogEdits, bumpPluginVersion, composeManifest, orderBaseScrapers } from '../src/lib/manifest';
import type { PluginManifest } from '../src/lib/types';

const base: PluginManifest = {
  name: 'Mega',
  version: '1.0.0',
  scrapers: [
    { id: 's1', name: 'Bir', filename: 'providers/a/1.js', catalogs: [{ id: 'c1', name: 'C1', type: 'movie' }, { id: 'c2', name: 'C2', type: 'series' }] },
    { id: 's2', name: 'İki', filename: 'providers/b/2.js' },
    { id: 's3', name: 'Üç', filename: 'providers/c/3.js' },
  ],
};

describe('manifest composition', () => {
  it('bumps version only when counter > 0', () => {
    expect(bumpPluginVersion('1.2.3', '-custom', 0)).toBe('1.2.3');
    expect(bumpPluginVersion('1.2.3', '-custom', 4)).toBe('1.2.3-custom.4');
  });

  it('orders scrapers, applies exclusions, and keeps new upstream scrapers at the end', () => {
    const cfg = defaultConfig();
    cfg.scrapers.order = ['s3', 'missing', 's1'];
    cfg.scrapers.excluded = ['s2'];
    const ordered = orderBaseScrapers([...base.scrapers, { id: 'new', name: 'Yeni', filename: 'providers/n/n.js' }], cfg);
    expect(ordered.map((s) => s.id)).toEqual(['s3', 's1', 'new']);
  });

  it('edits catalogs: hide, rename, order', () => {
    const cfg = defaultConfig();
    cfg.catalogs.hidden = ['s1::c2'];
    cfg.catalogs.rename = { 's1::c1': 'Yeni Ad' };
    let out = applyScraperCatalogEdits(base.scrapers[0], cfg);
    expect(out.catalogs).toEqual([{ id: 'c1', name: 'Yeni Ad', type: 'movie' }]);

    cfg.catalogs.order = ['s1::c2', 's1::c1'];
    out = applyScraperCatalogEdits(base.scrapers[0], cfg);
    expect(out.catalogs!.map((c) => c.id)).toEqual(['c1']);
    cfg.catalogs.hidden = [];
    out = applyScraperCatalogEdits(base.scrapers[0], cfg);
    expect(out.catalogs!.map((c) => c.id)).toEqual(['c2', 'c1']);
  });

  it('merges imported/custom scrapers with deterministic id/name dedupe', () => {
    const cfg = defaultConfig();
    cfg.scrapers.excluded = ['s2'];
    cfg.plugin.publishCounter = 2;
    cfg.plugin.name = 'Benim Eklentim';
    const manifest = composeManifest(base, cfg, {
      imported: [{ id: 's1', name: 'Bir', filename: 'providers/_imports/x/1.js' }],
      custom: [{ id: 'custom-x', name: 'Özel', filename: 'providers/_custom/catalogs/x.js' }],
    });
    expect(manifest.name).toBe('Benim Eklentim');
    expect(manifest.version).toBe('1.0.0-custom.2');
    expect(manifest.scrapers.map((s) => s.id)).toEqual(['s1', 's3', 's1-2', 'custom-x']);
    expect(manifest.scrapers.map((s) => s.name)).toEqual(['Bir', 'Üç', 'Bir (2)', 'Özel']);
  });
});
