import { catalogKey, uniqueScraperIdentity } from './config';
import type { ComposerConfig, ManifestCatalog, ManifestScraper, PluginManifest } from './types';

export function bumpPluginVersion(baseVersion: string, suffix: string, counter: number): string {
  if (!counter || counter <= 0) return baseVersion;
  return `${baseVersion}${suffix || '-custom'}.${counter}`;
}

export function applyScraperCatalogEdits(scraper: ManifestScraper, config: ComposerConfig): ManifestScraper {
  if (!Array.isArray(scraper.catalogs)) return scraper;
  const hidden = new Set(config.catalogs.hidden);
  const rename = config.catalogs.rename || {};
  let cats = scraper.catalogs
    .filter((c) => !hidden.has(catalogKey(scraper.id, c.id)))
    .map((c) => {
      const key = catalogKey(scraper.id, c.id);
      const n = rename[key];
      return n && n.trim() ? { ...c, name: n.trim() } : c;
    });
  // Order: keys for this scraper in global order list come first, unlisted keep original order.
  const positions = new Map<string, number>();
  config.catalogs.order.forEach((key, idx) => {
    if (key.startsWith(`${scraper.id}::`)) positions.set(key.slice(scraper.id.length + 2), idx);
  });
  if (positions.size) {
    cats = cats
      .map((c, i) => ({ c, i, p: positions.has(c.id) ? positions.get(c.id)! : Number.MAX_SAFE_INTEGER }))
      .sort((a, b) => (a.p !== b.p ? a.p - b.p : a.i - b.i))
      .map((x) => x.c);
  }
  return { ...scraper, catalogs: cats };
}

export function orderBaseScrapers(scrapers: ManifestScraper[], config: ComposerConfig): ManifestScraper[] {
  const excluded = new Set(config.scrapers.excluded);
  const byId = new Map(scrapers.map((s) => [s.id, s]));
  const ordered: ManifestScraper[] = [];
  const used = new Set<string>();
  for (const id of config.scrapers.order) {
    const s = byId.get(id);
    if (s && !excluded.has(id) && !used.has(id)) {
      ordered.push(s);
      used.add(id);
    }
  }
  for (const s of scrapers) {
    if (!excluded.has(s.id) && !used.has(s.id)) {
      ordered.push(s);
      used.add(s.id);
    }
  }
  return ordered;
}

export interface ComposeManifestExtras {
  imported?: ManifestScraper[];
  custom?: ManifestScraper[];
  stremio?: ManifestScraper[];
}

export function composeManifest(base: PluginManifest, config: ComposerConfig, extras: ComposeManifestExtras = {}): PluginManifest {
  const baseOrdered = orderBaseScrapers(base.scrapers || [], config).map((s) => applyScraperCatalogEdits(s, config));

  const usedIds = new Set<string>();
  const usedNames = new Set<string>();
  for (const s of baseOrdered) {
    usedIds.add(s.id);
    usedNames.add(s.name);
  }

  const tail: ManifestScraper[] = [];
  for (const s of [...(extras.imported || []), ...(extras.custom || []), ...(extras.stremio || [])]) {
    const ident = uniqueScraperIdentity(s.id, s.name, usedIds, usedNames);
    tail.push({ ...s, id: ident.id, name: ident.name });
  }

  const out: PluginManifest = {
    ...base,
    version: bumpPluginVersion(String(base.version || '1.0.0'), config.plugin.versionSuffix, config.plugin.publishCounter),
    scrapers: [...baseOrdered, ...tail],
  };
  if (config.plugin.name.trim()) out.name = config.plugin.name.trim();
  if (config.plugin.description.trim()) out.description = config.plugin.description.trim();
  if (config.plugin.logo.trim()) out.logo = config.plugin.logo.trim();
  if (config.plugin.author.trim()) out.author = config.plugin.author.trim();
  return out;
}

export function reorderCatalogEntries(catalogs: ManifestCatalog[]): ManifestCatalog[] {
  // Reserved helper: some providers emit catalogs with unknown extra fields; keep untouched.
  return catalogs.slice();
}
