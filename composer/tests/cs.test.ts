import { describe, expect, it } from 'vitest';
import {
  buildCsRepoFiles,
  csSelectionKey,
  loadCsPluginsFromRepoLike,
  parseCsRepoJson,
  parseNuvioTrRepoList,
  toCorsFriendlyUrl,
} from '../src/lib/cs';
import { defaultConfig } from '../src/lib/config';

const repoJson = {
  name: 'Manitux CS',
  description: 'desc',
  iconUrl: 'https://icon',
  manifestVersion: 1,
  pluginLists: ['https://cdn.test/plugins.json'],
};
const pluginList = [
  { internalName: 'DiziYou', name: 'DiziYou', url: 'https://cdn.test/DiziYou.cs3', fileHash: 'sha256-abc', version: 9, tvTypes: ['TvSeries'], fileSize: 100 },
  { internalName: 'FilmMakinesi', name: 'FilmMakinesi', url: 'https://cdn.test/FilmMakinesi.cs3', fileHash: 'sha256-def', version: 16, tvTypes: ['Movie', 'TvSeries'] },
];

function jsonResponse(data: any, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(data) } as any;
}

describe('CloudStream imports', () => {
  it('parses repo.json', () => {
    expect(parseCsRepoJson(repoJson)).toMatchObject({ name: 'Manitux CS', pluginLists: ['https://cdn.test/plugins.json'] });
    expect(() => parseCsRepoJson([])).toThrow();
  });

  it('extracts Cloudstream sources from NuvioTR repos.json', () => {
    const list = parseNuvioTrRepoList({
      plugins: [
        { id: 'a', name: 'CS A', origin: 'Cloudstream', manifestUrl: 'https://x/repo.json' },
        { id: 'b', name: 'Nuvio B', origin: 'Nuvio', manifestUrl: 'https://y/manifest.json' },
      ],
    });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'CS A', manifestUrl: 'https://x/repo.json' });
  });

  it('loads repo.json then plugin lists', async () => {
    const urls: string[] = [];
    const result = await loadCsPluginsFromRepoLike('https://raw.test/repo.json', async (url: any) => {
      urls.push(String(url));
      if (String(url).endsWith('repo.json')) return jsonResponse(repoJson);
      return jsonResponse(pluginList);
    });
    expect(urls).toEqual(['https://raw.test/repo.json', 'https://cdn.test/plugins.json']);
    expect(result.repoName).toBe('Manitux CS');
    expect(result.plugins.map((p) => p.internalName)).toEqual(['DiziYou', 'FilmMakinesi']);
    expect(result.errors).toEqual([]);
  });

  it('also accepts a direct plugins.json array', async () => {
    const result = await loadCsPluginsFromRepoLike('https://cdn.test/plugins.json', async () => jsonResponse(pluginList));
    expect(result.plugins).toHaveLength(2);
  });

  it('collects errors for failing plugin lists without throwing', async () => {
    const result = await loadCsPluginsFromRepoLike('https://raw.test/repo.json', async (url: any) => {
      if (String(url).endsWith('repo.json')) return jsonResponse(repoJson);
      return jsonResponse({ message: 'nope' }, 500);
    });
    expect(result.plugins).toEqual([]);
    expect(result.errors[0]).toContain('500');
  });
});

describe('github.com -> raw.githubusercontent.com rewriting', () => {
  it('rewrites the refs/heads form that GitHub UI produces', () => {
    expect(
      toCorsFriendlyUrl('https://github.com/dr-octagon/Cloudstream-BronzeCloud/raw/refs/heads/builds/plugins_stable.json')
    ).toBe('https://raw.githubusercontent.com/dr-octagon/Cloudstream-BronzeCloud/builds/plugins_stable.json');
  });

  it('rewrites the plain raw and blob forms', () => {
    expect(toCorsFriendlyUrl('https://github.com/o/r/raw/master/repo.json')).toBe(
      'https://raw.githubusercontent.com/o/r/master/repo.json'
    );
    expect(toCorsFriendlyUrl('https://github.com/o/r/blob/main/a/b.json')).toBe(
      'https://raw.githubusercontent.com/o/r/main/a/b.json'
    );
  });

  it('leaves non-github and non-file URLs untouched', () => {
    for (const url of [
      'https://raw.githubusercontent.com/o/r/main/x.json',
      'https://cdn.test/plugins.json',
      'https://github.com/o/r',
      'https://github.com/o/r/tree/main/src',
      'not a url',
    ]) {
      expect(toCorsFriendlyUrl(url)).toBe(url);
    }
  });

  it('loads a repo.json whose pluginList points at github.com', async () => {
    const bronze = {
      name: 'BronzeCloud',
      description: 'desc',
      manifestVersion: 1,
      pluginLists: ['https://github.com/dr-octagon/Cloudstream-BronzeCloud/raw/refs/heads/builds/plugins_stable.json'],
    };
    const urls: string[] = [];
    const result = await loadCsPluginsFromRepoLike('https://raw.test/repo.json', async (url: any) => {
      const u = String(url);
      urls.push(u);
      if (u.includes('github.com') && !u.includes('raw.githubusercontent.com')) {
        throw new Error('Failed to fetch');
      }
      return jsonResponse(u.endsWith('repo.json') ? bronze : pluginList);
    });
    expect(urls).toEqual([
      'https://raw.test/repo.json',
      'https://raw.githubusercontent.com/dr-octagon/Cloudstream-BronzeCloud/builds/plugins_stable.json',
    ]);
    expect(result.repoName).toBe('BronzeCloud');
    expect(result.plugins.map((p) => p.internalName)).toEqual(['DiziYou', 'FilmMakinesi']);
    expect(result.errors).toEqual([]);
  });

  it('normalizes a github.com repo URL given as the scan target', async () => {
    const urls: string[] = [];
    await loadCsPluginsFromRepoLike('https://github.com/o/r/raw/refs/heads/master/repo.json', async (url: any) => {
      urls.push(String(url));
      return jsonResponse(String(url).endsWith('repo.json') ? repoJson : pluginList);
    });
    expect(urls).toEqual(['https://raw.githubusercontent.com/o/r/master/repo.json', 'https://cdn.test/plugins.json']);
  });
});

describe('custom CS repo output', () => {
  it('rewrites names and order, hides disabled plugins, keeps .cs3 urls/hashes unchanged', () => {
    const cfg = defaultConfig();
    const p1 = pluginList[0] as any;
    const p2 = pluginList[1] as any;
    cfg.cs.repoName = 'Benim CS Depom';
    cfg.cs.selections = [
      { key: csSelectionKey(p2), plugin: p2, enabled: true, name: 'Film Makinem' },
      { key: csSelectionKey(p1), plugin: p1, enabled: false, name: 'Gizli' },
      { key: csSelectionKey({ ...p1, internalName: 'DiziYou2', url: 'https://cdn.test/DiziYou2.cs3' }), plugin: { ...p1, internalName: 'DiziYou2', url: 'https://cdn.test/DiziYou2.cs3' }, enabled: true, name: '' },
    ];
    const files = buildCsRepoFiles(cfg.cs, { owner: 'k5rs4n', repo: 'nuvio-tr-mega', branch: 'custom' });
    const repo = JSON.parse(files['_custom/cs/repo.json']);
    expect(repo.name).toBe('Benim CS Depom');
    expect(repo.pluginLists).toEqual(['https://raw.githubusercontent.com/k5rs4n/nuvio-tr-mega/custom/_custom/cs/plugins.json']);
    const plugins = JSON.parse(files['_custom/cs/plugins.json']);
    expect(plugins.map((p: any) => p.name)).toEqual(['Film Makinem', 'DiziYou']);
    expect(plugins[0]).toMatchObject({ internalName: 'FilmMakinesi', url: 'https://cdn.test/FilmMakinesi.cs3', fileHash: 'sha256-def' });
    expect(plugins[0].name).toBe('Film Makinem');
  });
});
