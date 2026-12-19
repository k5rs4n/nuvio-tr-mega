import { decodeCatalogId, effectiveCatalogs, mapStremioSupportedType } from '../src/lib/stremio';
import type { CustomStremioAddon, StreamRow, StremioAddonConfig } from '../src/lib/types';

export interface AddonCatalogTarget {
  source: StremioAddonConfig;
  type: string;
  id: string;
}

/**
 * Maps an opaque catalog id from a custom addon manifest back to a configured
 * source addon + catalog. Unknown slugs/catalogs are rejected so the endpoint
 * can never be used as an arbitrary upstream proxy.
 */
export function resolveAddonCatalogTarget(
  addon: CustomStremioAddon,
  addons: StremioAddonConfig[],
  pathType: string,
  encodedCatalogId: string
): AddonCatalogTarget | null {
  const decoded = decodeCatalogId(encodedCatalogId);
  if (!decoded) return null;
  if (!(addon.stremioSlugs || []).includes(decoded.slug)) return null;
  const source = addons.find((a) => a.slug === decoded.slug && a.enabled && a.includeCatalogs);
  if (!source) return null;
  if (mapStremioSupportedType(pathType) !== mapStremioSupportedType(decoded.type)) return null;
  const catalog = effectiveCatalogs(source).find((c) => c.type === decoded.type && c.id === decoded.id);
  if (!catalog) return null;
  return { source, type: decoded.type, id: decoded.id };
}

/** Normalizes an upstream Stremio catalog payload; never throws on bad shapes. */
export function normalizeCatalogResponse(data: any, fallbackType: string): { metas: Record<string, any>[] } {
  const raw = Array.isArray(data?.metas) ? data.metas : [];
  const metas: Record<string, any>[] = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object' || !m.id || !m.name) continue;
    metas.push({
      ...m,
      type: mapStremioSupportedType(String(m.type || fallbackType)),
    });
  }
  return { metas };
}

/** Converts an internal StreamRow into a Stremio stream object. */
export function streamRowToStremio(row: StreamRow): Record<string, any> | null {
  if (!row || typeof row !== 'object' || typeof row.url !== 'string' || !row.url.trim()) return null;
  const url = row.url.trim();
  const out: Record<string, any> = {
    name: String(row.name || 'Composer'),
    url,
  };
  const title = row.title || row.description || row.name || (row.quality != null ? String(row.quality) : '');
  if (title) out.title = String(title);
  if (row.description && String(row.description) !== String(title)) out.description = String(row.description);
  if (row.headers && typeof row.headers === 'object' && !Array.isArray(row.headers)) {
    const request: Record<string, string> = {};
    for (const [k, v] of Object.entries(row.headers)) {
      if (v != null) request[k] = String(v);
    }
    if (Object.keys(request).length) out.behaviorHints = { proxyHeaders: { request } };
  }
  if (Array.isArray(row.subtitles)) {
    const subs: Record<string, any>[] = [];
    for (const s of row.subtitles) {
      if (!s || typeof s !== 'object' || !(s as any).url) continue;
      const sub: Record<string, any> = {
        url: String((s as any).url),
        lang: String((s as any).lang || (s as any).language || 'und'),
      };
      if ((s as any).id != null) sub.id = String((s as any).id);
      if ((s as any).label) sub.label = String((s as any).label);
      subs.push(sub);
    }
    if (subs.length) out.subtitles = subs;
  }
  return out;
}
