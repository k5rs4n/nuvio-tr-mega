import type { CsConfig, CsPlugin, CsSelection, FileMap } from './types';

export type FetchLike = (input: string | URL, init?: any) => Promise<Response>;

export interface CsRepoMeta {
  name: string;
  description: string;
  iconUrl: string;
  manifestVersion?: number;
  pluginLists: string[];
}

export interface CsRepoImportResult {
  repoName: string;
  repoIconUrl: string;
  repoDescription: string;
  plugins: CsPlugin[];
  errors: string[];
}

export function normalizeCsPlugin(raw: any): CsPlugin | null {
  if (!raw || typeof raw !== 'object') return null;
  const url = String(raw.url || '').trim();
  const internalName = String(raw.internalName || raw.name || '').trim();
  if (!url || !internalName) return null;
  const plugin: CsPlugin = {
    ...raw,
    internalName,
    name: String(raw.name || internalName).trim(),
    url,
  };
  if (raw.iconUrl) plugin.iconUrl = String(raw.iconUrl);
  if (raw.description) plugin.description = String(raw.description);
  return plugin;
}

export function parseCsPluginList(input: unknown): CsPlugin[] {
  const arr = Array.isArray(input) ? input : input && typeof input === 'object' && Array.isArray((input as any).plugins) ? (input as any).plugins : [];
  const out: CsPlugin[] = [];
  const seen = new Set<string>();
  for (const raw of arr) {
    const p = normalizeCsPlugin(raw);
    if (!p) continue;
    const key = csSelectionKey(p);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

export function parseCsRepoJson(input: unknown): CsRepoMeta {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('CloudStream repo.json bir nesne olmalı.');
  }
  const obj = input as any;
  const lists: string[] = [];
  const rawLists = Array.isArray(obj.pluginLists) ? obj.pluginLists : [];
  for (const item of rawLists) {
    if (typeof item === 'string' && item.trim()) lists.push(item.trim());
    else if (item && typeof item === 'object' && typeof item.url === 'string') lists.push(item.url.trim());
  }
  return {
    name: String(obj.name || 'CloudStream Deposu'),
    description: String(obj.description || ''),
    iconUrl: String(obj.iconUrl || ''),
    manifestVersion: obj.manifestVersion,
    pluginLists: lists,
  };
}

export interface NuvioTrCsSource {
  id: string;
  name: string;
  description: string;
  iconUrl: string;
  repoUrl: string;
  manifestUrl: string;
  shortCode?: string;
}

/** Extracts Cloudstream-origin plugin repositories from NuvioTR repos.json. */
export function parseNuvioTrRepoList(input: unknown): NuvioTrCsSource[] {
  if (!input || typeof input !== 'object') return [];
  const plugins = Array.isArray((input as any).plugins) ? (input as any).plugins : [];
  return plugins
    .filter((p: any) => p && typeof p.manifestUrl === 'string' && String(p.origin || '').toLowerCase().includes('cloud'))
    .map((p: any) => ({
      id: String(p.id || p.name || p.manifestUrl),
      name: String(p.name || p.id || 'CloudStream Deposu'),
      description: String(p.description || ''),
      iconUrl: String(p.iconUrl || ''),
      repoUrl: String(p.repoUrl || ''),
      manifestUrl: String(p.manifestUrl),
      shortCode: p.shortCode ? String(p.shortCode) : undefined,
    }));
}

/**
 * Rewrites github.com page URLs to their raw.githubusercontent.com equivalent.
 * github.com answers with no CORS headers (and a 301 for renamed repos), so a
 * browser fetch of `github.com/<o>/<r>/raw/<ref>/<path>` fails with "Failed to fetch".
 */
export function toCorsFriendlyUrl(url: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  if (u.hostname !== 'github.com' && u.hostname !== 'www.github.com') return url;
  const parts = u.pathname.split('/').filter(Boolean);
  // <owner>/<repo>/(raw|blob)/...
  if (parts.length < 4) return url;
  const kind = parts[2];
  if (kind !== 'raw' && kind !== 'blob') return url;
  let rest = parts.slice(3);
  // Accept the "refs/heads/<branch>" form that GitHub's UI produces.
  if (rest[0] === 'refs' && rest[1] === 'heads') rest = rest.slice(2);
  if (rest.length < 2) return url;
  const [branch, ...path] = rest;
  return `https://raw.githubusercontent.com/${parts[0]}/${parts[1]}/${branch}/${path.join('/')}`;
}

/** Resolves a relative plugin list URL against the repo URL. */
export function resolveRelative(baseUrl: string, ref: string): string {
  try {
    return toCorsFriendlyUrl(new URL(ref, baseUrl).toString());
  } catch {
    return toCorsFriendlyUrl(ref);
  }
}

async function readJsonResponse(res: Response, label: string): Promise<any> {
  if (!res || !res.ok) throw new Error(`${label}: HTTP ${res ? res.status : 'yanıt yok'}`);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label}: geçersiz JSON`);
  }
}

export async function loadCsPluginsFromRepoLike(
  manifestUrl: string,
  fetchImpl: FetchLike = (u, init) => fetch(u, init)
): Promise<CsRepoImportResult> {
  const errors: string[] = [];
  const sourceUrl = toCorsFriendlyUrl(manifestUrl);
  const res = await fetchImpl(sourceUrl, { headers: { Accept: 'application/json' } });
  const data = await readJsonResponse(res, 'CloudStream deposu');

  // Case 1: NuvioTR repos.json (has plugins[] with origin Cloudstream)
  const nuviotrSources = parseNuvioTrRepoList(data);
  if (nuviotrSources.length) {
    const all: CsPlugin[] = [];
    for (const src of nuviotrSources) {
      try {
        const sub = await loadCsPluginsFromRepoLike(src.manifestUrl, fetchImpl);
        all.push(...sub.plugins);
        errors.push(...sub.errors);
      } catch (e: any) {
        errors.push(`${src.name}: ${e?.message || e}`);
      }
    }
    return { repoName: 'NuvioTR CloudStream Depoları', repoIconUrl: '', repoDescription: 'NuvioTR deposundan alınan CloudStream eklentileri', plugins: dedupePlugins(all), errors };
  }

  // Case 2: direct plugins.json array
  if (Array.isArray(data)) {
    return { repoName: 'CloudStream Eklentileri', repoIconUrl: '', repoDescription: '', plugins: parseCsPluginList(data), errors };
  }

  // Case 3: repo.json with pluginLists
  const meta = parseCsRepoJson(data);
  if (!meta.pluginLists.length) {
    // maybe a plugins.json wrapped as {plugins: [...]}
    const direct = parseCsPluginList(data);
    if (direct.length) return { repoName: meta.name, repoIconUrl: meta.iconUrl, repoDescription: meta.description, plugins: direct, errors };
    throw new Error('CloudStream repo.json içinde pluginLists bulunamadı.');
  }
  const all: CsPlugin[] = [];
  for (const listRef of meta.pluginLists) {
    const listUrl = resolveRelative(manifestUrl, listRef);
    try {
      const listRes = await fetchImpl(listUrl, { headers: { Accept: 'application/json' } });
      const listData = await readJsonResponse(listRes, `Eklenti listesi (${listUrl})`);
      all.push(...parseCsPluginList(listData));
    } catch (e: any) {
      errors.push(`${listUrl}: ${e?.message || e}`);
    }
  }
  return { repoName: meta.name, repoIconUrl: meta.iconUrl, repoDescription: meta.description, plugins: dedupePlugins(all), errors };
}

function dedupePlugins(list: CsPlugin[]): CsPlugin[] {
  const seen = new Set<string>();
  const out: CsPlugin[] = [];
  for (const p of list) {
    const key = csSelectionKey(p);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

export function csSelectionKey(p: CsPlugin): string {
  return `${p.internalName}|${p.url}`;
}

export function csSelection(cs: CsConfig | undefined, p: CsPlugin): CsSelection | undefined {
  return cs?.selections.find((s) => s.key === csSelectionKey(p));
}

export function csPluginDisplayName(sel: CsSelection): string {
  return (sel.name || sel.plugin.name || sel.plugin.internalName || '').trim() || sel.plugin.internalName;
}

export function csRepoUrl(owner: string, repo: string, branch: string): string {
  return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/_custom/cs/repo.json`;
}

/**
 * Static CloudStream repository files. The .cs3 binaries stay at their original
 * URLs (hashes unchanged); only repository metadata and ordering are customized.
 */
export function buildCsRepoFiles(cs: CsConfig, opts: { owner: string; repo: string; branch: string }): FileMap {
  const enabled = (cs.selections || []).filter((s) => s.enabled && s.plugin && s.plugin.url);
  const plugins = enabled.map((sel) => ({
    ...sel.plugin,
    name: csPluginDisplayName(sel),
    internalName: sel.plugin.internalName,
    url: sel.plugin.url,
  }));
  const repo = {
    name: cs.repoName || 'Özel CloudStream Depom',
    description: cs.repoDescription || 'Nuvio Plugin Composer ile oluşturulmuş özel CloudStream deposu',
    iconUrl: cs.repoIconUrl || '',
    manifestVersion: 1,
    pluginLists: [csRepoUrl(opts.owner, opts.repo, opts.branch).replace(/repo\.json$/, 'plugins.json')],
  };
  return {
    '_custom/cs/repo.json': JSON.stringify(repo, null, 2) + '\n',
    '_custom/cs/plugins.json': JSON.stringify(plugins, null, 2) + '\n',
  };
}
