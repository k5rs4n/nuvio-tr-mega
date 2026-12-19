import { defaultQualityRules } from './quality';
import type {
  ComposerConfig,
  CustomCatalog,
  CustomStremioAddon,
  ManifestScraper,
  PublisherProfile,
  QualityKey,
  QualityRules,
} from './types';

export const DRAFT_STORAGE_KEY = 'nuvio-composer:draft:v1';
export const PAYLOADS_STORAGE_KEY = 'nuvio-composer:payloads:v1';
export const PAT_STORAGE_KEY = 'nuvio-composer:pat:v1';
export const RAW_BASE = 'https://raw.githubusercontent.com';

export function defaultConfig(): ComposerConfig {
  return {
    schemaVersion: 1,
    repo: { owner: 'k5rs4n', name: 'nuvio-tr-mega', baseBranch: 'main', targetBranch: 'custom' },
    plugin: {
      name: '',
      description: '',
      logo: '',
      author: '',
      versionSuffix: '-custom',
      publishCounter: 0,
    },
    scrapers: { excluded: [], order: [] },
    quality: defaultQualityRules(),
    catalogs: { hidden: [], rename: {}, order: [] },
    customCatalogs: [],
    importedScrapers: [],
    cs: { repoName: 'Özel CloudStream Depom', repoIconUrl: '', repoDescription: '', selections: [] },
    stremio: [],
    publisher: { serverBase: '', profiles: [], addons: [] },
  };
}

function isObj(v: unknown): v is Record<string, any> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Shallow-merge known nested sections so old drafts keep working after upgrades. */
export function mergeConfig(raw: unknown): ComposerConfig {
  const def = defaultConfig();
  if (!isObj(raw)) return def;
  const out: any = { ...def };
  for (const key of Object.keys(def) as (keyof ComposerConfig)[]) {
    const val = (raw as any)[key];
    if (isObj(val) && isObj((def as any)[key])) out[key] = { ...(def as any)[key], ...val };
    else if (Array.isArray((def as any)[key])) out[key] = Array.isArray(val) ? val : (def as any)[key];
    else if (val !== undefined) out[key] = val;
  }
  out.schemaVersion = 1;
  out.quality = normalizeQualityRules(out.quality);
  for (const suffix of ['excluded', 'order'] as const) {
    if (!Array.isArray(out.scrapers?.[suffix])) out.scrapers[suffix] = [];
  }
  if (!isObj(out.catalogs)) out.catalogs = def.catalogs;
  if (!Array.isArray(out.catalogs.hidden)) out.catalogs.hidden = [];
  if (!isObj(out.catalogs.rename)) out.catalogs.rename = {};
  if (!Array.isArray(out.catalogs.order)) out.catalogs.order = [];
  if (!Array.isArray(out.customCatalogs)) out.customCatalogs = [];
  if (!Array.isArray(out.importedScrapers)) out.importedScrapers = [];
  if (!isObj(out.cs)) out.cs = def.cs;
  if (!Array.isArray(out.cs.selections)) out.cs.selections = [];
  if (!Array.isArray(out.stremio)) out.stremio = [];
  if (!isObj(out.publisher)) out.publisher = def.publisher;
  if (!Array.isArray(out.publisher.profiles)) out.publisher.profiles = [];
  if (!Array.isArray(out.publisher.addons)) out.publisher.addons = [];
  return out as ComposerConfig;
}

export function normalizeQualityRules(raw: unknown): QualityRules {
  const def = defaultQualityRules();
  if (!isObj(raw)) return def;
  const order: QualityKey[] =
    Array.isArray(raw.order) && raw.order.length
      ? (raw.order.filter((q: unknown) => typeof q === 'string') as QualityKey[])
      : def.order;
  const minQuality = typeof raw.minQuality === 'string' && raw.minQuality ? raw.minQuality : null;
  const maxPerScraper = typeof raw.maxPerScraper === 'number' && raw.maxPerScraper > 0 ? Math.floor(raw.maxPerScraper) : 0;
  const preferAudio = raw.preferAudio === 'dub' || raw.preferAudio === 'sub' ? raw.preferAudio : 'none';
  return { order, minQuality: minQuality as QualityRules['minQuality'], maxPerScraper, preferAudio };
}

export function catalogKey(scraperId: string, catalogId: string): string {
  return `${scraperId}::${catalogId}`;
}

const TR_MAP: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', İ: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', Ö: 'o', Ş: 's', Ü: 'u' };

export function slugify(input: string): string {
  return input
    .split('')
    .map((ch) => TR_MAP[ch] ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'item';
}

export function randomToken(bytes = 12): string {
  const arr = new Uint8Array(bytes);
  try {
    globalThis.crypto.getRandomValues(arr);
  } catch {
    for (let i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function newProfile(name = 'Yeni Profil'): PublisherProfile {
  const base = slugify(name);
  return {
    slug: base,
    name,
    logo: '',
    description: '',
    enabled: true,
    token: randomToken(),
    scraperIds: [],
    stremioSlugs: [],
    quality: { ...defaultQualityRules(), minQuality: '4k' },
    maxResults: 5,
    cacheTtlSec: 300,
  };
}

export function newCustomAddon(name = 'Yeni Addon'): CustomStremioAddon {
  const base = slugify(name);
  return {
    slug: base,
    name,
    logo: '',
    description: '',
    enabled: true,
    token: randomToken(),
    stremioSlugs: [],
    quality: defaultQualityRules(),
    maxResults: 20,
    cacheTtlSec: 300,
  };
}

export function uniqueSlug(base: string, existing: string[]): string {
  let slug = slugify(base);
  if (!existing.includes(slug)) return slug;
  let i = 2;
  while (existing.includes(`${slug}-${i}`)) i++;
  return `${slug}-${i}`;
}

/** Pick a unique scraper id/name deterministically against already used lists. */
export function uniqueScraperIdentity(
  id: string,
  name: string,
  usedIds: Set<string>,
  usedNames: Set<string>
): { id: string; name: string } {
  let outId = id;
  let n = 2;
  while (usedIds.has(outId)) outId = `${id}-${n++}`;
  let outName = name;
  n = 2;
  while (usedNames.has(outName)) outName = `${name} (${n++})`;
  usedIds.add(outId);
  usedNames.add(outName);
  return { id: outId, name: outName };
}

export function scraperGroup(scraper: ManifestScraper): string {
  const m = /^providers\/([^/]+)\//.exec(scraper.filename || '');
  if (m) return m[1];
  if (/^providers\/_imports\//.test(scraper.filename || '')) return 'içe aktarılanlar';
  if (/^providers\/_custom\//.test(scraper.filename || '')) return 'özel kataloglar';
  return 'diğer';
}

export function listCustomCatalogSlugs(config: ComposerConfig): string[] {
  return config.customCatalogs.map((c: CustomCatalog) => c.slug);
}
