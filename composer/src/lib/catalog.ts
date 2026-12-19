import { jsString } from './wrap';
import type {
  CatalogItem,
  CatalogResult,
  CustomCatalog,
  ListCatalog,
  ListCatalogItemInput,
  ManifestScraper,
  SiteCatalog,
} from './types';

// ---------------------------------------------------------------------------
// List catalog parsing (CSV / JSON)
// ---------------------------------------------------------------------------

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',' || ch === ';' || ch === '\t') {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const TR_FOLD: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', İ: 'i', Ç: 'c', Ğ: 'g', Ö: 'o', Ş: 's', Ü: 'u' };

function normHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .split('')
    .map((ch) => TR_FOLD[ch] ?? ch)
    .join('')
    .replace(/[^a-z0-9]/g, '');
}

const HEADER_ALIASES: Record<string, keyof ListCatalogItemInput> = {
  name: 'name',
  baslik: 'name',
  title: 'name',
  ad: 'name',
  year: 'year',
  yil: 'year',
  type: 'type',
  tur: 'type',
  poster: 'poster',
  afis: 'poster',
  image: 'poster',
  description: 'description',
  aciklama: 'description',
  overview: 'description',
  imdbid: 'imdbId',
  imdb: 'imdbId',
  tmdbid: 'tmdbId',
  tmdb: 'tmdbId',
  id: 'id',
};

function normalizeItem(raw: Record<string, unknown>): ListCatalogItemInput | null {
  const name = String(raw.name ?? raw.title ?? raw.ad ?? raw.baslik ?? '').trim();
  if (!name) return null;
  const item: ListCatalogItemInput = { name };
  const yearRaw = raw.year ?? raw.yil ?? raw.releaseInfo;
  if (yearRaw != null && String(yearRaw).trim()) {
    const y = parseInt(String(yearRaw), 10);
    if (!Number.isNaN(y)) item.year = y;
  }
  const typeRaw = String(raw.type ?? raw.tur ?? '').toLowerCase();
  if (typeRaw) item.type = /series|tv|dizi/.test(typeRaw) ? 'series' : 'movie';
  const poster = raw.poster ?? raw.afis ?? raw.image;
  if (poster) item.poster = String(poster).trim();
  const desc = raw.description ?? raw.aciklama ?? raw.overview;
  if (desc) item.description = String(desc).trim();
  const imdb = raw.imdbId ?? raw.imdb ?? raw.imdbid;
  if (imdb) item.imdbId = String(imdb).trim();
  const tmdb = raw.tmdbId ?? raw.tmdb ?? raw.tmdbid;
  if (tmdb != null && String(tmdb).trim()) item.tmdbId = String(tmdb).trim();
  const id = raw.id;
  if (id != null && String(id).trim()) item.id = String(id).trim();
  if (!item.imdbId && item.id && /^tt\d{6,}$/.test(item.id)) item.imdbId = item.id;
  return item;
}

/** Parses user list input as JSON array or CSV/TSV with a header row. */
export function parseListItems(input: string): ListCatalogItemInput[] {
  const text = input.replace(/^\uFEFF/, '').trim();
  if (!text) return [];
  if (text.startsWith('[') || text.startsWith('{')) {
    const parsed = JSON.parse(text);
    const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.items) ? parsed.items : [parsed];
    return arr
      .filter((r: unknown) => r && typeof r === 'object')
      .map((r: any) => normalizeItem(r))
      .filter((r: ListCatalogItemInput | null): r is ListCatalogItemInput => r !== null);
  }
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((h) => HEADER_ALIASES[normHeader(h)]);
  const out: ListCatalogItemInput[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]);
    const raw: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (h) raw[h] = cells[idx];
    });
    const item = normalizeItem(raw);
    if (item) out.push(item);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Provider generation: list catalogs
// ---------------------------------------------------------------------------

export function listCatalogManifestEntry(catalog: ListCatalog): ManifestScraper {
  return {
    id: `custom-list-${catalog.slug}`,
    name: catalog.name,
    version: '1.0.0',
    filename: `providers/_custom/catalogs/${catalog.slug}.js`,
    supportedTypes: ['movie', 'tv'],
    contentLanguage: ['tr'],
    supportsStreams: false,
    supportsSearch: false,
    supportsComments: false,
    catalogs: [{ id: `${catalog.slug}-list`, name: catalog.catalogName || catalog.name, type: catalog.type, supportsPagination: catalog.items.length > 50 }],
    author: 'Nuvio Plugin Composer',
    description: 'Kullanıcı listesinden oluşturulmuş özel katalog.',
    enabled: true,
  };
}

function toProviderItem(slug: string, type: string, item: ListCatalogItemInput, idx: number): CatalogItem {
  const externalIds: Record<string, string> = {};
  if (item.imdbId) externalIds.imdbId = item.imdbId;
  if (item.tmdbId) externalIds.tmdbId = item.tmdbId;
  const key = item.tmdbId || item.imdbId || item.id || `${slug}-${idx}`;
  return {
    id: `${slug}:${type}:${key}`,
    name: item.name,
    type: item.type || type,
    ...(item.year != null ? { year: item.year } : {}),
    ...(item.description ? { description: item.description } : {}),
    ...(item.poster ? { poster: item.poster } : {}),
    ...(Object.keys(externalIds).length ? { externalIds } : {}),
  };
}

export function buildListCatalogProvider(catalog: ListCatalog): string {
  const items = catalog.items.map((it, i) => toProviderItem(catalog.slug, catalog.type, it, i));
  return `"use strict";
// Generated by Nuvio Plugin Composer: list catalog "${catalog.slug}"
var CATALOG_ID = ${jsString(catalog.slug + '-list')};
var ITEMS = ${jsString(JSON.stringify(items))};
var PAGE_SIZE = 50;
var ALL = JSON.parse(ITEMS);
module.exports = {
  async getCatalog(params) {
    try {
      var page = 0;
      try { page = parseInt(params && params.pageToken ? String(params.pageToken) : "0", 10) || 0; } catch (e) { page = 0; }
      var start = page * PAGE_SIZE;
      var slice = ALL.slice(start, start + PAGE_SIZE);
      var next = start + PAGE_SIZE < ALL.length ? String(page + 1) : null;
      return { items: slice, nextPageToken: next };
    } catch (e) {
      return { items: [], nextPageToken: null };
    }
  }
};
`;
}

// ---------------------------------------------------------------------------
// Provider generation: site catalogs (fetch page + regex with named groups)
// ---------------------------------------------------------------------------

export function siteCatalogManifestEntry(catalog: SiteCatalog): ManifestScraper {
  return {
    id: `custom-site-${catalog.slug}`,
    name: catalog.name,
    version: '1.0.0',
    filename: `providers/_custom/catalogs/site-${catalog.slug}.js`,
    supportedTypes: ['movie', 'tv'],
    contentLanguage: ['tr'],
    supportsStreams: false,
    supportsSearch: false,
    supportsComments: false,
    catalogs: [{ id: `${catalog.slug}-site`, name: catalog.catalogName || catalog.name, type: catalog.type, supportsPagination: true }],
    author: 'Nuvio Plugin Composer',
    description: 'Siteden regex ile üretilmiş özel katalog.',
    enabled: true,
  };
}

export function customCatalogManifestEntry(catalog: CustomCatalog): ManifestScraper | null {
  if (!catalog.enabled) return null;
  return catalog.kind === 'list' ? listCatalogManifestEntry(catalog) : siteCatalogManifestEntry(catalog);
}

export function customCatalogProviderSource(catalog: CustomCatalog): string {
  return catalog.kind === 'list' ? buildListCatalogProvider(catalog) : buildSiteCatalogProvider(catalog);
}

export function customCatalogFilename(catalog: CustomCatalog): string {
  return (catalog.kind === 'list' ? listCatalogManifestEntry(catalog) : siteCatalogManifestEntry(catalog)).filename;
}

export function buildSiteCatalogProvider(catalog: SiteCatalog): string {
  return `"use strict";
// Generated by Nuvio Plugin Composer: site catalog "${catalog.slug}"
var SLUG = ${jsString(catalog.slug)};
var TYPE = ${jsString(catalog.type)};
var URL_TEMPLATE = ${jsString(catalog.urlTemplate)};
var PATTERN = ${jsString(catalog.pattern)};
var FLAGS = ${jsString(catalog.flags || '')};
function inferExternal(text) {
  var ext = {};
  if (!text) return ext;
  var imdb = /tt\\d{6,}/.exec(String(text));
  if (imdb) ext.imdbId = imdb[0];
  var tmdb = /themoviedb\\.org\\/(?:movie|tv)\\/[^\\/]*?(\\d+)/i.exec(String(text)) || /(?:tmdb|tmdbId)[\\/=:-]?(\\d+)/i.exec(String(text));
  if (tmdb) ext.tmdbId = tmdb[1];
  return ext;
}
function resolveUrl(u, base) {
  if (!u) return "";
  try { return new URL(u, base).toString(); } catch (e) { return u; }
}
module.exports = {
  async getCatalog(params) {
    try {
      var page = 1;
      try { page = parseInt(params && params.pageToken ? String(params.pageToken) : "1", 10) || 1; } catch (e) { page = 1; }
      if (page < 1) page = 1;
      var url = URL_TEMPLATE.replace(/\\{page\\}/g, String(page));
      var res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36" } });
      if (!res || !res.ok) return { items: [], nextPageToken: null };
      var html = await res.text();
      var flags = FLAGS.indexOf("g") >= 0 ? FLAGS : (FLAGS + "g");
      var re = new RegExp(PATTERN, flags);
      var items = [];
      var seen = {};
      var m;
      var guard = 0;
      while ((m = re.exec(html)) !== null && guard < 300) {
        guard++;
        if (m[0] === "") re.lastIndex++;
        var g = m.groups || {};
        var title = (g.title || g.name || "").trim();
        if (!title) continue;
        var rawId = (g.id || "").trim();
        var rawUrlGroup = (g.url || "").trim();
        var rawUrl = resolveUrl(rawUrlGroup, url);
        var poster = resolveUrl((g.poster || g.image || "").trim(), url);
        var key = rawId || rawUrlGroup || title;
        if (seen[key]) continue;
        seen[key] = true;
        var ext = inferExternal(rawId + " " + rawUrl);
        var item = { id: SLUG + ":" + TYPE + ":" + key, name: title, type: TYPE };
        if (rawUrl) item.url = rawUrl;
        if (poster) item.poster = poster;
        if (g.year) { var y = parseInt(g.year, 10); if (!isNaN(y)) item.year = y; }
        if (g.description) item.description = String(g.description).trim();
        if (Object.keys(ext).length) item.externalIds = ext;
        items.push(item);
      }
      var next = items.length > 0 ? String(page + 1) : null;
      return { items: items, nextPageToken: next };
    } catch (e) {
      return { items: [], nextPageToken: null };
    }
  }
};
`;
}

export function validateRegexPattern(pattern: string): string | null {
  try {
    // eslint-disable-next-line no-new
    new RegExp(pattern, 'g');
    return null;
  } catch (e: any) {
    return e?.message ? String(e.message) : 'Geçersiz regex';
  }
}

export function catalogProviderResultContract(): CatalogResult {
  return { items: [], nextPageToken: null };
}
