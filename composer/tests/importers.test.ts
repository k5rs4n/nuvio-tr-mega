import { describe, expect, it } from 'vitest';
import {
  applyTimerShim,
  collectRelativeRequires,
  createSingleScraperImport,
  loadNuvioPluginImport,
  parseNuvioManifestText,
  resolveImportUrl,
  TIMER_SHIM_MARKER,
} from '../src/lib/importers';
import type { PluginManifest } from '../src/lib/types';

describe('timer shim', () => {
  it('adds shim after leading comments and use strict when setTimeout is used', () => {
    const code = '"use strict";\n// comment\nconst x = setTimeout(fn, 10);';
    const out = applyTimerShim(code);
    expect(out).toContain(TIMER_SHIM_MARKER);
    expect(out.indexOf('"use strict"')).toBeLessThan(out.indexOf(TIMER_SHIM_MARKER));
    expect(out).toContain('const x = setTimeout(fn, 10);');
    expect(applyTimerShim(out)).toBe(out);
  });

  it('skips files without setTimeout or with own override', () => {
    expect(applyTimerShim('var a = 1;')).toBe('var a = 1;');
    const own = 'globalThis.setTimeout = function(){}; setTimeout(a, 1);';
    expect(applyTimerShim(own)).toBe(own);
  });
});

describe('import helpers', () => {
  it('collects relative requires only', () => {
    const code = `require('./a'); require("../lib/b.js"); require('util'); require('cheerio'); require("./c")`;
    expect(collectRelativeRequires(code).sort()).toEqual(['../lib/b.js', './a', './c']);
  });
  it('resolves import urls against base', () => {
    expect(resolveImportUrl('https://raw.test/repo/main/', 'a/b.js')).toBe('https://raw.test/repo/main/a/b.js');
    expect(resolveImportUrl('https://raw.test/repo/main/', 'https://cdn.test/x.js')).toBe('https://cdn.test/x.js');
  });
  it('parses Nuvio manifest and rejects invalid JSON or addon manifest', () => {
    expect(parseNuvioManifestText('{"name":"x","version":"1","scrapers":[]}').name).toBe('x');
    expect(() => parseNuvioManifestText('nope')).toThrow(/JSON/);
    expect(() => parseNuvioManifestText('{"id":"addon","name":"x","version":"1"}')).toThrow(/scrapers/);
  });
});

describe('loadNuvioPluginImport', () => {
  const manifest: PluginManifest = {
    name: 'Harici',
    version: '1.0.0',
    scrapers: [
      { id: 'ext-1', name: 'Harici Bir', filename: 'scrapers/one.js', supportedTypes: ['movie'], supportsStreams: true },
      { id: 'ext-2', name: 'Harici İki', filename: 'https://cdn.test/two.js' },
    ],
  };

  it('downloads manifest-relative files, relative require deps and applies timer shim', async () => {
    const requested: string[] = [];
    const files: Record<string, string> = {
      'https://raw.test/plug/': '',
      'https://raw.test/plug/scrapers/one.js': `const helper = require('../lib/helper'); setTimeout(() => {}, 5);`,
      'https://raw.test/plug/lib/helper.js': `module.exports = 1;`,
      'https://cdn.test/two.js': `module.exports = { getStreams() { return []; } };`,
    };
    const result = await loadNuvioPluginImport(manifest, 'https://raw.test/plug/manifest.json', {
      slug: 'Harici',
      fetchText: async (url) => {
        requested.push(url);
        const key = url.replace(/\/manifest\.json$/, '/');
        if (url in files) return files[url];
        if (key in files) return files[key];
        if (url === 'https://raw.test/plug/lib/helper') return files['https://raw.test/plug/lib/helper.js'];
        throw new Error('404 ' + url);
      },
    });
    expect(result.errors).toEqual([]);
    expect(result.scrapers).toHaveLength(2);
    expect(result.scrapers[0].scraper.filename).toBe('providers/_imports/harici/ext-1.js');
    expect(Object.keys(result.scrapers[0].files).sort()).toEqual(['providers/_imports/harici/deps/lib/helper.js', 'providers/_imports/harici/ext-1.js']);
    expect(result.scrapers[0].files['providers/_imports/harici/ext-1.js']).toContain(TIMER_SHIM_MARKER);
    expect(result.scrapers[1].scraper.filename).toBe('providers/_imports/harici/ext-2.js');
    expect(requested).toContain('https://cdn.test/two.js');
  });

  it('filters by selectedIds and records download errors without throwing', async () => {
    const result = await loadNuvioPluginImport(manifest, 'https://raw.test/plug/manifest.json', {
      slug: 'x',
      selectedIds: ['ext-2'],
      fetchText: async () => {
        throw new Error('network down');
      },
    });
    expect(result.scrapers).toEqual([]);
    expect(result.errors[0]).toContain('ext-2');
  });
});

describe('single scraper import', () => {
  it('creates manifest entry and payload with timer shim', () => {
    const imp = createSingleScraperImport({ id: 'tek', name: 'Tekil', supportsSearch: true }, 'setTimeout(f, 1); module.exports={};', 'Tekil');
    expect(imp.scraper).toMatchObject({ id: 'tek', name: 'Tekil', filename: 'providers/_imports/tekil/tek.js', supportsStreams: true, supportsSearch: true });
    expect(imp.files['providers/_imports/tekil/tek.js']).toContain(TIMER_SHIM_MARKER);
  });
  it('rejects missing required fields', () => {
    expect(() => createSingleScraperImport({ id: '', name: 'x' }, 'code', 'x')).toThrow(/id/);
    expect(() => createSingleScraperImport({ id: 'a', name: '' }, 'code', 'x')).toThrow(/adı/);
    expect(() => createSingleScraperImport({ id: 'a', name: 'b' }, '  ', 'x')).toThrow(/JS/);
  });
});
