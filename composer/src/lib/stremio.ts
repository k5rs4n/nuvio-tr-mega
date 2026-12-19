import { jsString } from './wrap';
import { RANK_FN_SOURCE, qualityRulesActive, rankStreams } from './quality';
import type {
  CatalogItem,
  CustomStremioAddon,
  ManifestScraper,
  QualityRules,
  StreamRow,
  StremioAddonConfig,
  StremioCatalogEdit,
} from './types';

export type FetchLike = (input: string | URL, init?: any) => Promise<Response>;

export function baseUrlFromManifest(manifestUrl: string): string {
  let u = manifestUrl.trim().replace(/[?#].*$/, '');
  u = u.replace(/\/manifest\.json$/i, '');
  return u.replace(/\/+$/, '');
}

export function normalizeStremioManifest(raw: unknown): Record<string, any> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Stremio addon manifesti bir nesne olmalı.');
  const m = raw as any;
  if (!m.id || typeof m.id !== 'string') throw new Error('Addon manifestinde "id" eksik.');
  if (!m.name || typeof m.name !== 'string') throw new Error('Addon manifestinde "name" eksik.');
  if (!m.version || typeof m.version !== 'string') throw new Error('Addon manifestinde "version" eksik.');
  const out: Record<string, any> = { ...m };
  out.resources = Array.isArray(m.resources) ? m.resources : [];
  out.types = Array.isArray(m.types) ? m.types : [];
  out.catalogs = Array.isArray(m.catalogs) ? m.catalogs.filter((c: any) => c && c.id && c.type) : [];
  return out;
}

export function mapStremioSupportedType(t: string): string {
  if (t === 'series' || t === 'tv') return 'series';
  if (t === 'movie') return 'movie';
  return t;
}

export function manifestSupports(manifest: Record<string, any>, resource: string): boolean {
  const res = Array.isArray(manifest.resources) ? manifest.resources : [];
  return res.some((r: any) => (typeof r === 'string' ? r === resource : r && r.name === resource));
}

export function catalogKeyOf(type: string, id: string): string {
  return `${type}:${id}`;
}

export interface EffectiveStremioCatalog {
  key: string;
  type: string;
  id: string;
  name: string;
  originalName: string;
  extra: any[];
}

export function effectiveCatalogs(addon: StremioAddonConfig): EffectiveStremioCatalog[] {
  const edit: StremioCatalogEdit = addon.catalogs || { hidden: [], rename: {}, order: [] };
  const hidden = new Set(edit.hidden || []);
  const rawCatalogs: any[] = Array.isArray(addon.manifest.catalogs) ? addon.manifest.catalogs : [];
  let list: EffectiveStremioCatalog[] = rawCatalogs.map((c: any) => {
    const key = catalogKeyOf(String(c.type), String(c.id));
    return {
      key,
      type: String(c.type),
      id: String(c.id),
      name: (edit.rename && edit.rename[key] && edit.rename[key].trim()) || String(c.name || c.id),
      originalName: String(c.name || c.id),
      extra: Array.isArray(c.extra) ? c.extra : [],
    } as EffectiveStremioCatalog;
  });
  list = list.filter((c) => !hidden.has(c.key));
  const positions = new Map<string, number>();
  (edit.order || []).forEach((k, i) => positions.set(k, i));
  if (positions.size) {
    list = list
      .map((c, i) => ({ c, i, p: positions.has(c.key) ? positions.get(c.key)! : Number.MAX_SAFE_INTEGER }))
      .sort((a, b) => (a.p !== b.p ? a.p - b.p : a.i - b.i))
      .map((x) => x.c);
  }
  return list;
}

export function stremioCatalogUrl(base: string, type: string, id: string, extra?: string): string {
  const cleanBase = base.replace(/\/+$/, '');
  let url = `${cleanBase}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(id)}`;
  if (extra) url += `/${extra}`;
  return url + '.json';
}

export function stremioStreamUrl(base: string, type: string, id: string): string {
  return `${base.replace(/\/+$/, '')}/stream/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`;
}

export function detectQualityFromText(text: string): number | undefined {
  const t = text.toLowerCase();
  if (/2160p?|4k|uhd/.test(t)) return 2160;
  if (/1080p?/.test(t)) return 1080;
  if (/720p?/.test(t)) return 720;
  if (/480p?/.test(t)) return 480;
  if (/360p?/.test(t)) return 360;
  return undefined;
}

export function guessStreamType(url: string): string {
  if (/\.m3u8(\?|#|$)/i.test(url)) return 'hls';
  if (/\.(mp4|mkv|webm)(\?|#|$)/i.test(url)) return 'mp4';
  return 'hls';
}

export function mapStremioStream(raw: any, addonName: string): StreamRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const url = typeof raw.url === 'string' ? raw.url.trim() : '';
  if (!url) return null; // infoHash/ytId streams are not directly playable through Nuvio providers
  const title = String(raw.title || raw.description || raw.name || '');
  const name = String(raw.name || addonName || 'Stremio');
  const description = String(raw.description || raw.title || '');
  const quality = detectQualityFromText(`${raw.name || ''} ${raw.title || ''} ${raw.description || ''}`);
  const headers = raw.behaviorHints?.proxyHeaders?.request || raw.behaviorHints?.headers || undefined;
  const subtitles = Array.isArray(raw.subtitles)
    ? raw.subtitles
        .filter((s: any) => s && s.url)
        .map((s: any) => ({ url: String(s.url), language: String(s.lang || s.language || ''), label: String(s.label || s.lang || '') }))
    : undefined;
  const row: StreamRow = {
    name,
    title: title || name,
    description,
    url,
    type: guessStreamType(url),
  };
  if (quality != null) row.quality = quality;
  if (headers && typeof headers === 'object') row.headers = headers;
  if (subtitles && subtitles.length) row.subtitles = subtitles;
  return row;
}

export function mapStremioMeta(raw: any, slug: string, defaultType: string, posterShape?: string): CatalogItem | null {
  if (!raw || typeof raw !== 'object' || !raw.id || !raw.name) return null;
  const type = mapStremioSupportedType(String(raw.type || defaultType));
  const externalIds: Record<string, string> = {};
  const idStr = String(raw.id);
  if (/^tt\d+/.test(idStr)) externalIds.imdbId = idStr.split(':')[0];
  if (/^\d+$/.test(idStr)) externalIds.tmdbId = idStr;
  const year = parseInt(String(raw.year ?? raw.releaseInfo ?? ''), 10);
  const item: CatalogItem = {
    id: `${slug}:${type}:${idStr}`,
    name: String(raw.name),
    type,
    ...(raw.poster ? { poster: String(raw.poster) } : {}),
    ...(raw.description ? { description: String(raw.description) } : {}),
    ...(!Number.isNaN(year) ? { year } : {}),
  };
  if (Object.keys(externalIds).length) item.externalIds = externalIds;
  return item;
}

// ---------------------------------------------------------------------------
// Static Nuvio provider generated from an imported Stremio addon
// ---------------------------------------------------------------------------

export function buildStremioScraperEntry(addon: StremioAddonConfig): ManifestScraper {
  const manifest = addon.manifest || {};
  const effective = addon.includeCatalogs ? effectiveCatalogs(addon) : [];
  const toPluginType = (t: string) => (mapStremioSupportedType(t) === 'series' ? 'tv' : 'movie');
  const supportedTypes = Array.from(
    new Set([
      ...effective.map((c) => toPluginType(c.type)),
      ...(addon.includeStreams && manifestSupports(manifest, 'stream') ? (manifest.types || ['movie', 'series']).map(toPluginType) : []),
    ])
  );
  return {
    id: `stremio-${addon.slug}`,
    name: `Stremio: ${manifest.name || addon.slug}`,
    logo: manifest.logo || undefined,
    version: String(manifest.version || '1.0.0'),
    filename: `providers/_imports/stremio/${addon.slug}.js`,
    supportedTypes: supportedTypes.length ? supportedTypes : ['movie'],
    contentLanguage: ['tr'],
    supportsStreams: !!(addon.includeStreams && manifestSupports(manifest, 'stream')),
    supportsSearch: false,
    supportsComments: false,
    catalogs: effective.map((c) => ({
      id: c.key,
      name: c.name,
      type: mapStremioSupportedType(c.type),
      supportsPagination: true,
    })),
    author: 'Stremio Addon',
    description: `İçe aktarılan Stremio addonu: ${manifest.description || manifest.name || addon.slug}`,
    enabled: true,
  };
}

export function buildStremioProvider(addon: StremioAddonConfig, quality: QualityRules): string {
  const base = baseUrlFromManifest(addon.manifestUrl);
  const catalogs: Record<string, { type: string; id: string }> = {};
  for (const c of effectiveCatalogs(addon)) catalogs[c.key] = { type: c.type, id: c.id };
  const manifest = addon.manifest || {};
  const streamTypes: string[] = (manifest.types || ['movie', 'series']).map(mapStremioSupportedType);
  const prefixes: string[] = Array.isArray(manifest.idPrefixes) ? manifest.idPrefixes.map(String) : [];
  return `"use strict";
// Generated by Nuvio Plugin Composer: Stremio addon "${addon.slug}"
var BASE = ${jsString(base)};
var SLUG = ${jsString(addon.slug)};
var ADDON_NAME = ${jsString(String(manifest.name || addon.slug))};
var CATALOGS = JSON.parse(${jsString(JSON.stringify(catalogs))});
var INCLUDE_CATALOGS = ${addon.includeCatalogs ? 'true' : 'false'};
var INCLUDE_STREAMS = ${addon.includeStreams && manifestSupports(manifest, 'stream') ? 'true' : 'false'};
var STREAM_TYPES = JSON.parse(${jsString(JSON.stringify(streamTypes))});
var ID_PREFIXES = JSON.parse(${jsString(JSON.stringify(prefixes))});
var RULES = ${qualityRulesActive(quality) ? `JSON.parse(${jsString(JSON.stringify(quality))})` : 'null'};
var rankStreams = (${RANK_FN_SOURCE});

function mapType(t) { t = String(t || ''); if (t === 'series' || t === 'tv') return 'series'; if (t === 'movie') return 'movie'; return t; }
function detectQuality(text) {
  var t = String(text || '').toLowerCase();
  if (/2160p?|4k|uhd/.test(t)) return 2160;
  if (/1080p?/.test(t)) return 1080;
  if (/720p?/.test(t)) return 720;
  if (/480p?/.test(t)) return 480;
  if (/360p?/.test(t)) return 360;
  return undefined;
}
function mapMeta(m, defaultType) {
  if (!m || !m.id || !m.name) return null;
  var type = mapType(m.type || defaultType);
  var ext = {};
  var idStr = String(m.id);
  if (/^tt\\d+/.test(idStr)) ext.imdbId = idStr.split(':')[0];
  if (/^\\d+$/.test(idStr)) ext.tmdbId = idStr;
  var item = { id: SLUG + ':' + type + ':' + idStr, name: String(m.name), type: type };
  if (m.poster) item.poster = String(m.poster);
  if (m.description) item.description = String(m.description);
  var y = parseInt(String(m.year != null ? m.year : (m.releaseInfo != null ? m.releaseInfo : '')), 10);
  if (!isNaN(y)) item.year = y;
  if (Object.keys(ext).length) item.externalIds = ext;
  return item;
}
function mapStream(s) {
  if (!s || typeof s !== 'object') return null;
  var url = typeof s.url === 'string' ? s.url.trim() : '';
  if (!url) return null;
  var title = String(s.title || s.description || s.name || '');
  var name = String(s.name || ADDON_NAME);
  var row = { name: name, title: title || name, description: String(s.description || s.title || ''), url: url,
    type: /\\.m3u8(\\?|#|$)/i.test(url) ? 'hls' : (/\\.(mp4|mkv|webm)(\\?|#|$)/i.test(url) ? 'mp4' : 'hls') };
  var q = detectQuality((s.name || '') + ' ' + (s.title || '') + ' ' + (s.description || ''));
  if (q != null) row.quality = q;
  var headers = (s.behaviorHints && s.behaviorHints.proxyHeaders && s.behaviorHints.proxyHeaders.request) || (s.behaviorHints && s.behaviorHints.headers) || null;
  if (headers && typeof headers === 'object') row.headers = headers;
  if (Array.isArray(s.subtitles)) {
    var subs = [];
    for (var i = 0; i < s.subtitles.length; i++) {
      var sub = s.subtitles[i];
      if (sub && sub.url) subs.push({ url: String(sub.url), language: String(sub.lang || sub.language || ''), label: String(sub.label || sub.lang || '') });
    }
    if (subs.length) row.subtitles = subs;
  }
  return row;
}

module.exports = {
  async getCatalog(params) {
    try {
      if (!INCLUDE_CATALOGS) return { items: [], nextPageToken: null };
      var catalogId = params && params.catalogId ? String(params.catalogId) : '';
      var info = CATALOGS[catalogId];
      if (!info) return { items: [], nextPageToken: null };
      var skip = 0;
      if (params && params.pageToken) skip = parseInt(String(params.pageToken), 10) || 0;
      if (skip < 0) skip = 0;
      var url = BASE + '/catalog/' + encodeURIComponent(info.type) + '/' + encodeURIComponent(info.id);
      if (skip > 0) url += '/skip=' + skip;
      url += '.json';
      var res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res || !res.ok) return { items: [], nextPageToken: null };
      var data = await res.json();
      var metas = Array.isArray(data && data.metas) ? data.metas : [];
      var items = [];
      for (var i = 0; i < metas.length; i++) {
        var item = mapMeta(metas[i], info.type);
        if (item) items.push(item);
      }
      var next = items.length > 0 ? String(skip + items.length) : null;
      return { items: items, nextPageToken: next };
    } catch (e) {
      return { items: [], nextPageToken: null };
    }
  },
  async getStreams(id, type, season, episode) {
    try {
      if (!INCLUDE_STREAMS) return [];
      var mediaType = mapType(type) === 'movie' ? 'movie' : 'series';
      if (STREAM_TYPES.length && STREAM_TYPES.indexOf(mediaType) < 0 && STREAM_TYPES.indexOf(type) < 0) return [];
      var baseId = id == null ? '' : String(id);
      if (!baseId) return [];
      if (ID_PREFIXES.length) {
        var okPrefix = false;
        for (var p = 0; p < ID_PREFIXES.length; p++) { if (baseId.indexOf(ID_PREFIXES[p]) === 0) { okPrefix = true; break; } }
        if (!okPrefix) return [];
      }
      var streamId = baseId;
      if (mediaType === 'series' && season != null && episode != null && baseId.indexOf(':') < 0) {
        streamId = baseId + ':' + season + ':' + episode;
      }
      var url = BASE + '/stream/' + encodeURIComponent(mediaType) + '/' + encodeURIComponent(streamId) + '.json';
      var res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res || !res.ok) return [];
      var data = await res.json();
      var streams = Array.isArray(data && data.streams) ? data.streams : [];
      var rows = [];
      for (var i = 0; i < streams.length; i++) {
        var row = mapStream(streams[i]);
        if (row) rows.push(row);
      }
      return RULES ? rankStreams(rows, RULES) : rows;
    } catch (e) {
      return [];
    }
  }
};
`;
}

// ---------------------------------------------------------------------------
// Custom combined Stremio addon served by the publisher server
// ---------------------------------------------------------------------------

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64: string): string {
  let s = b64.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeCatalogId(slug: string, type: string, id: string): string {
  return 'c_' + toBase64Url(JSON.stringify([slug, type, id]));
}

export function decodeCatalogId(encoded: string): { slug: string; type: string; id: string } | null {
  try {
    if (!encoded.startsWith('c_')) return null;
    const arr = JSON.parse(fromBase64Url(encoded.slice(2)));
    if (!Array.isArray(arr) || arr.length !== 3) return null;
    return { slug: String(arr[0]), type: String(arr[1]), id: String(arr[2]) };
  } catch {
    return null;
  }
}

export interface CustomAddonCatalogEntry {
  sourceSlug: string;
  type: string;
  id: string;
  name: string;
  encodedId: string;
}

export function customAddonCatalogEntries(addon: CustomStremioAddon, addons: StremioAddonConfig[]): CustomAddonCatalogEntry[] {
  const out: CustomAddonCatalogEntry[] = [];
  for (const slug of addon.stremioSlugs || []) {
    const src = addons.find((a) => a.slug === slug && a.enabled && a.includeCatalogs);
    if (!src) continue;
    for (const c of effectiveCatalogs(src)) {
      out.push({ sourceSlug: slug, type: c.type, id: c.id, name: c.name, encodedId: encodeCatalogId(slug, c.type, c.id) });
    }
  }
  return out;
}

export function buildCustomAddonManifest(addon: CustomStremioAddon, addons: StremioAddonConfig[]): Record<string, any> {
  const entries = customAddonCatalogEntries(addon, addons);
  const types = new Set<string>();
  for (const e of entries) types.add(e.type);
  const sources = (addon.stremioSlugs || [])
    .map((s) => addons.find((a) => a.slug === s && a.enabled))
    .filter((a): a is StremioAddonConfig => !!a);
  const hasStreams = sources.some((a) => a.includeStreams && manifestSupports(a.manifest, 'stream'));
  const streamTypes = new Set<string>();
  for (const s of sources) {
    if (!s.includeStreams || !manifestSupports(s.manifest, 'stream')) continue;
    for (const t of s.manifest.types || []) streamTypes.add(mapStremioSupportedType(t));
  }
  for (const t of streamTypes) types.add(t);
  const resources: string[] = [];
  if (entries.length) resources.push('catalog');
  if (hasStreams) resources.push('stream');
  if (!resources.length) resources.push('catalog');
  return {
    id: `composer.${addon.slug}`,
    version: '1.0.0',
    name: addon.name,
    description: addon.description || 'Nuvio Plugin Composer ile birleştirilmiş Stremio addonu',
    logo: addon.logo || undefined,
    resources,
    types: Array.from(types).length ? Array.from(types) : ['movie'],
    catalogs: entries.map((e) => ({
      type: e.type,
      id: e.encodedId,
      name: e.name,
      extra: [{ name: 'search' }, { name: 'skip' }],
    })),
  };
}

export async function proxyStremioCatalog(
  source: StremioAddonConfig,
  origType: string,
  origId: string,
  extraSegments: string | null,
  fetchImpl: FetchLike = (u, init) => fetch(u, init)
): Promise<any> {
  const base = baseUrlFromManifest(source.manifestUrl);
  let url = `${base}/catalog/${encodeURIComponent(origType)}/${encodeURIComponent(origId)}`;
  if (extraSegments) url += `/${extraSegments}`;
  url += '.json';
  const res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
  if (!res || !res.ok) throw new Error(`Kaynak addon katalog isteği başarısız (HTTP ${res ? res.status : 'yok'})`);
  return res.json();
}

/** Collects unranked stream rows from enabled Stremio source addons. */
export async function collectStremioSourceStreams(
  sources: StremioAddonConfig[],
  type: string,
  id: string,
  fetchImpl: FetchLike = (u, init) => fetch(u, init)
): Promise<StreamRow[]> {
  const jobs = sources.map(async (src) => {
    const manifest = src.manifest || {};
    if (!manifestSupports(manifest, 'stream')) return [];
    const types: string[] = (manifest.types || []).map(mapStremioSupportedType);
    if (types.length && !types.includes(mapStremioSupportedType(type))) return [];
    if (Array.isArray(manifest.idPrefixes) && manifest.idPrefixes.length && !manifest.idPrefixes.some((p: string) => id.startsWith(p))) return [];
    try {
      const res = await fetchImpl(stremioStreamUrl(baseUrlFromManifest(src.manifestUrl), type, id), { headers: { Accept: 'application/json' } });
      if (!res || !res.ok) return [];
      const data = await res.json();
      const streams = Array.isArray(data && data.streams) ? data.streams : [];
      const rows: StreamRow[] = [];
      for (const s of streams) {
        const row = mapStremioStream(s, String(manifest.name || src.slug));
        if (row) rows.push(row);
      }
      return rows;
    } catch {
      return [];
    }
  });
  return (await Promise.all(jobs)).flat();
}

export async function collectCustomAddonStreams(
  addon: CustomStremioAddon,
  addons: StremioAddonConfig[],
  type: string,
  id: string,
  fetchImpl: FetchLike = (u, init) => fetch(u, init)
): Promise<StreamRow[]> {
  const sources = (addon.stremioSlugs || [])
    .map((s) => addons.find((a) => a.slug === s && a.enabled && a.includeStreams))
    .filter((a): a is StremioAddonConfig => !!a);
  const all = await collectStremioSourceStreams(sources, type, id, fetchImpl);
  return rankStreams(all, addon.quality).slice(0, addon.maxResults > 0 ? addon.maxResults : 50);
}

export function stremioAddonUrls(serverBase: string, addon: CustomStremioAddon): { manifestUrl: string; baseUrl: string } {
  const base = `${serverBase.replace(/\/+$/, '')}/addons/${encodeURIComponent(addon.slug)}/${encodeURIComponent(addon.token)}`;
  return { manifestUrl: `${base}/manifest.json`, baseUrl: base };
}
