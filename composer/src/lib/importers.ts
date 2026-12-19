import { slugify } from './config';
import { baseUrlFromManifest } from './stremio';
import type { ImportedScraper, ManifestCatalog, ManifestScraper, PluginManifest } from './types';

export const TIMER_SHIM_MARKER = '/*NUVIO_TIMER_SHIM*/';
const TIMER_SHIM = `${TIMER_SHIM_MARKER}
(function(){
  var g = typeof globalThis !== 'undefined' ? globalThis : (typeof global !== 'undefined' ? global : this);
  if (!g || typeof g.setTimeout === 'function') return;
  var q = {}, nextId = 1, ticks = 0, pumping = false, HOPS = 128;
  function keys(o){ var a = []; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) a.push(k); return a; }
  function run(){
    var ids = keys(q);
    if (!ids.length) { pumping = false; return; }
    ticks++;
    for (var i = 0; i < ids.length; i++) {
      var t = q[ids[i]];
      if (t && t.at <= ticks) {
        delete q[ids[i]];
        try { t.fn.apply(null, t.args); }
        catch (e) { try { console.error('timer error:', e && e.message ? e.message : e); } catch (_) {} }
      }
    }
    if (keys(q).length) Promise.resolve().then(run);
    else pumping = false;
  }
  g.setTimeout = function(fn, ms){
    var id = nextId++;
    q[id] = { fn: typeof fn === 'function' ? fn : function(){}, args: Array.prototype.slice.call(arguments, 2), at: ticks + HOPS };
    if (!pumping) { pumping = true; Promise.resolve().then(run); }
    return id;
  };
  g.clearTimeout = function(id){ delete q[id]; };
})();
`;

/** Port of Add-TimerShim from Build-NuvioMegaPlugin.ps1. */
export function applyTimerShim(text: string): string {
  if (!text || text.includes(TIMER_SHIM_MARKER)) return text;
  if (!text.includes('setTimeout')) return text;
  const ownRe = /__NUVIO_FAKE_SETTIMEOUT__|globalThis(\.|\[['"]?)setTimeout['"]?\]?\s*=|global\[['"]setTimeout/;
  if (ownRe.test(text)) return text;
  const headRe = /^(?:\uFEFF)?(?:[ \t]*(?:\/\/[^\r\n]*(?:\r?\n|$)|\/\*[\s\S]*?\*\/)\s*)*(?:["']use strict["']\s*;?)?/;
  const m = headRe.exec(text);
  const head = m ? m[0] : '';
  return head + '\n' + TIMER_SHIM + text.slice(head.length);
}

export function resolveImportUrl(baseUrl: string, filename: string): string {
  if (/^https?:\/\//i.test(filename)) return filename;
  try {
    return new URL(filename, baseUrl).toString();
  } catch {
    return filename;
  }
}

export function manifestBaseUrl(manifestUrl: string): string {
  if (!manifestUrl) return '';
  try {
    const u = new URL(manifestUrl);
    if (/manifest\.json$/i.test(u.pathname)) return u.toString().replace(/manifest\.json$/i, '');
    return u.toString().endsWith('/') ? u.toString() : u.toString().replace(/[^/]*$/, '');
  } catch {
    return baseUrlFromManifest(manifestUrl) + '/';
  }
}

export function collectRelativeRequires(code: string): string[] {
  const out = new Set<string>();
  const re = /require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) out.add(m[1]);
  return Array.from(out);
}

function safeDepPath(rel: string): string {
  return rel
    .replace(/\\/g, '/')
    .replace(/^(\.\/)+/, '')
    .replace(/^(\.\.\/)+/, '')
    .replace(/[^a-zA-Z0-9_./-]/g, '_')
    .replace(/\/+/g, '/');
}

function depFilePath(slug: string, rel: string): string {
  let p = `providers/_imports/${slug}/deps/${safeDepPath(rel)}`;
  if (!/\.(c?js|mjs)$/i.test(p)) p += '.js';
  return p;
}

export interface ImportLoadOptions {
  slug: string;
  selectedIds?: string[];
  fetchText?: (url: string) => Promise<string>;
  maxDepth?: number;
}

async function defaultFetchText(url: string): Promise<string> {
  const res = await fetch(url, { headers: { Accept: '*/*' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return res.text();
}

export function parseNuvioManifestText(text: string): PluginManifest {
  let data: any;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Manifest geçerli bir JSON değil.');
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.scrapers)) {
    throw new Error('Nuvio plugin manifesti değil (scrapers dizisi yok).');
  }
  return data as PluginManifest;
}

export interface NuvioImportResult {
  manifest: PluginManifest;
  scrapers: ImportedScraper[];
  errors: string[];
}

/** Loads selected scrapers (plus relative `require` targets) from a Nuvio plugin manifest. */
export async function loadNuvioPluginImport(
  manifest: PluginManifest,
  manifestUrl: string,
  opts: ImportLoadOptions
): Promise<NuvioImportResult> {
  const fetchText = opts.fetchText || defaultFetchText;
  const base = manifestBaseUrl(manifestUrl);
  const selected = opts.selectedIds && opts.selectedIds.length ? new Set(opts.selectedIds) : null;
  const slug = slugify(opts.slug);
  const errors: string[] = [];
  const scrapers: ImportedScraper[] = [];
  let idx = 0;

  for (const rawScraper of manifest.scrapers || []) {
    if (selected && !selected.has(rawScraper.id)) continue;
    idx++;
    const filename = String(rawScraper.filename || '');
    if (!filename) {
      errors.push(`${rawScraper.id}: filename yok, atlandı`);
      continue;
    }
    const url = resolveImportUrl(base, filename);
    const mainPath = `providers/_imports/${slug}/${slugify(rawScraper.id || `scraper-${idx}`)}.js`;
    const files: Record<string, string> = {};
    try {
      const code = applyTimerShim(await fetchText(url));
      files[mainPath] = code;

      // Relative requires (depth-limited, cycle-safe)
      const visited = new Set<string>([url]);
      let frontier: { code: string; relBase: string; depth: number }[] = [{ code, relBase: url, depth: 0 }];
      const maxDepth = opts.maxDepth ?? 4;
      while (frontier.length) {
        const next: typeof frontier = [];
        for (const item of frontier) {
          if (item.depth >= maxDepth) continue;
          for (const rel of collectRelativeRequires(item.code)) {
            const depUrl = resolveImportUrl(item.relBase, rel);
            if (visited.has(depUrl)) continue;
            visited.add(depUrl);
            try {
              let depText: string;
              try {
                depText = await fetchText(depUrl);
              } catch (e) {
                // try .js suffix when the raw require has no extension
                if (!/\.[a-z0-9]+$/i.test(depUrl)) {
                  const depUrlJs = depUrl + '.js';
                  if (visited.has(depUrlJs)) continue;
                  visited.add(depUrlJs);
                  depText = await fetchText(depUrlJs);
                } else throw e;
              }
              const depCode = applyTimerShim(depText);
              files[depFilePath(slug, rel)] = depCode;
              next.push({ code: depCode, relBase: depUrl, depth: item.depth + 1 });
            } catch (e: any) {
              errors.push(`${rawScraper.id}: göreli require indirilemedi (${rel}): ${e?.message || e}`);
            }
          }
        }
        frontier = next;
      }

      const entry: ManifestScraper = {
        ...rawScraper,
        filename: mainPath,
        supportedTypes: Array.isArray(rawScraper.supportedTypes) && rawScraper.supportedTypes.length ? rawScraper.supportedTypes : ['movie', 'tv'],
        enabled: rawScraper.enabled !== false,
      };
      scrapers.push({ scraper: entry, files });
    } catch (e: any) {
      errors.push(`${rawScraper.id}: dosya indirilemedi (${url}): ${e?.message || e}`);
    }
  }
  return { manifest, scrapers, errors };
}

export interface SingleScraperMeta {
  id: string;
  name: string;
  logo?: string;
  description?: string;
  author?: string;
  version?: string;
  supportedTypes?: string[];
  contentLanguage?: string[];
  supportsStreams?: boolean;
  supportsSearch?: boolean;
  supportsComments?: boolean;
  catalogs?: ManifestCatalog[];
}

/** Builds an imported scraper from a standalone JS file with manual metadata. */
export function createSingleScraperImport(meta: SingleScraperMeta, js: string, slug: string): ImportedScraper {
  const cleanSlug = slugify(slug || meta.id || meta.name);
  const id = String(meta.id || '').trim();
  const name = String(meta.name || '').trim();
  if (!id) throw new Error('Eklenti kimliği (id) zorunlu.');
  if (!name) throw new Error('Eklenti adı zorunlu.');
  if (!js || !js.trim()) throw new Error('Sağlayıcı JS içeriği boş.');
  const path = `providers/_imports/${cleanSlug}/${slugify(id)}.js`;
  const scraper: ManifestScraper = {
    id,
    name,
    logo: meta.logo || undefined,
    version: meta.version || '1.0.0',
    filename: path,
    supportedTypes: meta.supportedTypes && meta.supportedTypes.length ? meta.supportedTypes : ['movie', 'tv'],
    contentLanguage: meta.contentLanguage && meta.contentLanguage.length ? meta.contentLanguage : ['tr'],
    supportsStreams: meta.supportsStreams !== false,
    supportsSearch: !!meta.supportsSearch,
    supportsComments: !!meta.supportsComments,
    catalogs: meta.catalogs || [],
    author: meta.author || 'İçe Aktarılan',
    description: meta.description || 'Tekil JS dosyasından içe aktarıldı.',
    enabled: true,
  };
  return { scraper, files: { [path]: applyTimerShim(js) } };
}

export function importedScraperPaths(scraper: ManifestScraper): string {
  return scraper.filename;
}
