import { loadCsPluginsFromRepoLike, parseCsPluginList, parseCsRepoJson, parseNuvioTrRepoList, resolveRelative, toCorsFriendlyUrl } from './cs';
import { uniqueScraperIdentity, uniqueSlug } from './config';
import { loadNuvioPluginImport, parseNuvioManifestText } from './importers';
import { manifestSupports, normalizeStremioManifest } from './stremio';
import type { CsPlugin, ComposerConfig, PluginManifest } from './types';

export type DetectKind = 'nuvio' | 'stremio' | 'cloudstream';

export interface DetectedItem {
  /** nuvio: scraper id, cloudstream: internalName */
  id: string;
  name: string;
  detail: string;
}

export interface DetectResult {
  kind: DetectKind;
  title: string;
  summary: string;
  url: string;
  items: DetectedItem[];
  nuvioManifest?: PluginManifest;
  stremioManifest?: Record<string, any>;
  csPlugins?: CsPlugin[];
  warnings: string[];
}

export type FetchLike = (input: string | URL, init?: any) => Promise<any>;

const defaultFetch: FetchLike = (url) =>
  fetch(String(url), { headers: { Accept: 'application/json, text/plain, */*' }, cache: 'no-store' });

function isPlainObject(v: unknown): v is Record<string, any> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNuvioManifest(data: any): boolean {
  return isPlainObject(data) && Array.isArray(data.scrapers);
}

function isNuvioTrRepoList(data: any): boolean {
  return (
    isPlainObject(data) &&
    Array.isArray(data.plugins) &&
    data.plugins.some((p: any) => p && String(p.origin || '').toLowerCase().includes('cloud'))
  );
}

function isCsPluginList(data: any): boolean {
  const arr = Array.isArray(data) ? data : isPlainObject(data) && Array.isArray(data.plugins) ? data.plugins : null;
  if (!arr || !arr.length) return false;
  const first = arr[0];
  return isPlainObject(first) && typeof first.url === 'string' && typeof (first.internalName || first.name) === 'string';
}

function isStremioManifest(data: any): boolean {
  return (
    isPlainObject(data) &&
    typeof data.id === 'string' &&
    typeof data.name === 'string' &&
    typeof data.version === 'string' &&
    Array.isArray(data.resources) &&
    Array.isArray(data.types)
  );
}

function csItems(plugins: CsPlugin[]): DetectedItem[] {
  return plugins.map((p) => ({
    id: p.internalName,
    name: p.name || p.internalName,
    detail: [p.internalName, p.version != null ? `v${p.version}` : '', p.language || ''].filter(Boolean).join(' · '),
  }));
}

function dedupeCs(list: CsPlugin[]): CsPlugin[] {
  const seen = new Set<string>();
  const out: CsPlugin[] = [];
  for (const p of list) {
    const key = `${p.internalName}|${p.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/**
 * Fetches a URL once and works out what kind of repository it is, without
 * touching the draft. The caller shows the preview and then applies it.
 */
export async function detectSource(url: string, fetchImpl: FetchLike = defaultFetch): Promise<DetectResult> {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) throw new Error('Geçerli bir http(s) adresi gir.');
  // github.com serves raw files without CORS headers; always fetch the raw host.
  const sourceUrl = toCorsFriendlyUrl(trimmed);

  const res = await fetchImpl(sourceUrl);
  if (res && typeof res.ok === 'boolean' && !res.ok) throw new Error(`Adres yanıt vermedi (HTTP ${res.status}).`);
  const text = String(await res.text());
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Adresteki içerik geçerli bir JSON değil.');
  }

  if (isNuvioManifest(data)) {
    const manifest = parseNuvioManifestText(text);
    return {
      kind: 'nuvio',
      title: manifest.name || 'Nuvio eklentisi',
      summary: `${manifest.scrapers.length} kaynak`,
      url: trimmed,
      items: manifest.scrapers.map((s) => ({
        id: s.id,
        name: s.name || s.id,
        detail: [s.filename || '', s.supportsStreams === false ? 'katalog' : 'stream'].filter(Boolean).join(' · '),
      })),
      nuvioManifest: manifest,
      warnings: [],
    };
  }

  if (isStremioManifest(data)) {
    const manifest = normalizeStremioManifest(data);
    return {
      kind: 'stremio',
      title: manifest.name,
      summary: `${(manifest.catalogs || []).length} katalog · v${manifest.version}`,
      url: trimmed,
      items: [],
      stremioManifest: manifest,
      warnings: [],
    };
  }

  if (isNuvioTrRepoList(data)) {
    const plugins: CsPlugin[] = [];
    const warnings: string[] = [];
    for (const src of parseNuvioTrRepoList(data)) {
      try {
        const sub = await loadCsPluginsFromRepoLike(src.manifestUrl, fetchImpl);
        plugins.push(...sub.plugins);
        warnings.push(...sub.errors);
      } catch (e: any) {
        warnings.push(`${src.name}: ${e?.message || e}`);
      }
    }
    const list = dedupeCs(plugins);
    return {
      kind: 'cloudstream',
      title: 'NuvioTR CloudStream Depoları',
      summary: `${list.length} eklenti`,
      url: trimmed,
      items: csItems(list),
      csPlugins: list,
      warnings,
    };
  }

  // CloudStream repo.json: follow its plugin lists with the data we already fetched.
  if (isPlainObject(data) && Array.isArray(data.pluginLists)) {
    const meta = parseCsRepoJson(data);
    const plugins: CsPlugin[] = [];
    const warnings: string[] = [];
    for (const listRef of meta.pluginLists) {
      const listUrl = resolveRelative(sourceUrl, listRef);
      try {
        const listData = await readJson(await fetchImpl(listUrl));
        plugins.push(...parseCsPluginList(listData));
      } catch (e: any) {
        warnings.push(`${listUrl}: ${e?.message || e}`);
      }
    }
    const list = dedupeCs(plugins);
    return {
      kind: 'cloudstream',
      title: meta.name,
      summary: `${list.length} eklenti`,
      url: trimmed,
      items: csItems(list),
      csPlugins: list,
      warnings,
    };
  }

  // CloudStream plugins.json (array or { plugins: [] })
  if (isCsPluginList(data)) {
    const list = dedupeCs(parseCsPluginList(data));
    return {
      kind: 'cloudstream',
      title: 'CloudStream eklenti listesi',
      summary: `${list.length} eklenti`,
      url: trimmed,
      items: csItems(list),
      csPlugins: list,
      warnings: [],
    };
  }

  throw new Error('Bu adres tanınmadı. Nuvio manifesti, Stremio addon manifesti veya CloudStream deposu bekleniyor.');
}

export interface DetectionOutcome {
  /** Tab the UI should switch to after applying. */
  tab: 'import' | 'cloudstream' | 'stremio';
  message: string;
  /** Payload files to merge into localStorage (nuvio imports only). */
  files: Record<string, string>;
  /** Applies the change to a new config object (mutating a copy is fine). */
  config: ComposerConfig;
}

/**
 * Applies the selected items of a detection result to the draft config and
 * returns a new config plus any payload files the caller must merge.
 */
export async function applyDetection(
  result: DetectResult,
  selectedIds: string[],
  config: ComposerConfig,
  fetchImpl: FetchLike = defaultFetch
): Promise<DetectionOutcome> {
  const wanted = new Set(selectedIds);

  if (result.kind === 'stremio') {
    const manifest = result.stremioManifest;
    if (!manifest) throw new Error('Stremio manifesti okunamadı.');
    const slug = uniqueSlug(manifest.name || 'addon', config.stremio.map((a) => a.slug));
    const next: ComposerConfig = {
      ...config,
      stremio: [
        ...config.stremio,
        {
          slug,
          manifestUrl: result.url,
          manifest,
          includeCatalogs: manifestSupports(manifest, 'catalog') && (manifest.catalogs || []).length > 0,
          includeStreams: manifestSupports(manifest, 'stream'),
          enabled: true,
          catalogs: { hidden: [], rename: {}, order: [] },
        },
      ],
    };
    return { tab: 'stremio', message: `"${manifest.name}" Stremio addonlarına eklendi (${slug}).`, files: {}, config: next };
  }

  if (result.kind === 'cloudstream') {
    const plugins = (result.csPlugins || []).filter((p) => wanted.has(p.internalName));
    if (!plugins.length) throw new Error('Hiç eklenti seçilmedi.');
    const selections = [...config.cs.selections];
    const existing = new Set(selections.map((s) => s.key));
    let added = 0;
    for (const plugin of plugins) {
      const key = `${plugin.internalName}|${plugin.url}`;
      if (existing.has(key)) continue;
      existing.add(key);
      selections.push({ key, plugin, enabled: true, name: plugin.name || plugin.internalName });
      added++;
    }
    return {
      tab: 'cloudstream',
      message: added
        ? `${added} CloudStream eklentisi eklendi (toplam ${selections.length} seçili).`
        : 'Seçilen eklentiler zaten ekliydi.',
      files: {},
      config: { ...config, cs: { ...config.cs, selections } },
    };
  }

  const manifest = result.nuvioManifest;
  if (!manifest) throw new Error('Nuvio manifesti okunamadı.');
  const scrapers = (manifest.scrapers || []).filter((s) => wanted.has(s.id));
  if (!scrapers.length) throw new Error('Hiç kaynak seçilmedi.');

  const imported = await loadNuvioPluginImport({ ...manifest, scrapers }, result.url, {
    slug: uniqueSlug(manifest.name || 'import', importSlugs(config)),
    selectedIds: scrapers.map((s) => s.id),
    fetchText: async (u) => readText(await fetchImpl(u)),
  });

  const usedIds = new Set<string>([...(config.importedScrapers || []).map((s) => s.id)]);
  const usedNames = new Set<string>([...(config.importedScrapers || []).map((s) => s.name)]);
  const files: Record<string, string> = {};
  const added: ComposerConfig['importedScrapers'] = [];
  for (const entry of imported.scrapers) {
    const ident = uniqueScraperIdentity(entry.scraper.id, entry.scraper.name, usedIds, usedNames);
    added.push({ ...entry.scraper, id: ident.id, name: ident.name });
    Object.assign(files, entry.files);
  }
  if (!added.length) throw new Error(imported.errors[0] || 'Hiçbir kaynak indirilemedi.');

  return {
    tab: 'import',
    message: `${added.length} kaynak içe aktarıldı (${Object.keys(files).length} dosya).${
      imported.errors.length ? ` ${imported.errors.length} uyarı var.` : ''
    }`,
    files,
    config: { ...config, importedScrapers: [...config.importedScrapers, ...added] },
  };
}

function importSlugs(config: ComposerConfig): string[] {
  const out = new Set<string>();
  for (const s of config.importedScrapers || []) {
    const m = /^providers\/_imports\/([^/]+)\//.exec(s.filename || '');
    if (m) out.add(m[1]);
  }
  return Array.from(out);
}

async function readText(res: any): Promise<string> {
  if (res && typeof res.ok === 'boolean' && !res.ok) throw new Error(`HTTP ${res.status}`);
  return String(await res.text());
}

async function readJson(res: any): Promise<any> {
  if (res && typeof res.ok === 'boolean' && !res.ok) throw new Error(`HTTP ${res.status}`);
  const text = String(await res.text());
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('geçersiz JSON');
  }
}
