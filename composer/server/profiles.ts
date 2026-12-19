import { rankStreams } from '../src/lib/quality';
import { collectStremioSourceStreams } from '../src/lib/stremio';
import type { PublisherProfile, StreamRow } from '../src/lib/types';
import type { PublisherSnapshot } from './loader';
import type { FetchLike } from './security';

export interface ProviderCallArgs {
  id: string;
  type: string;
  season?: number | null;
  episode?: number | null;
}

export type ProviderRunner = (
  input: { id: string; filename: string; source: string },
  args: ProviderCallArgs
) => Promise<{ rows: unknown[]; error?: string }>;

export interface ProfileStreamQuery {
  id: string;
  type: string; // movie | tv | series
  season?: number | null;
  episode?: number | null;
}

export interface ProfileStreamDeps {
  snapshot: PublisherSnapshot;
  runProvider: ProviderRunner;
  getProviderSource: (filename: string) => Promise<string>;
  fetchImpl: FetchLike;
}

export interface ProfileStreamResult {
  rows: StreamRow[];
  errors: string[];
}

export function normalizeMediaType(type: string): 'movie' | 'tv' {
  const t = String(type || '').toLowerCase();
  return t === 'tv' || t === 'series' || t === 'show' ? 'tv' : 'movie';
}

function stremioType(type: string): 'movie' | 'series' {
  return normalizeMediaType(type) === 'tv' ? 'series' : 'movie';
}

/**
 * Scans the scrapers and Stremio sources configured for a publisher profile,
 * ranks the merged rows with the profile's quality rules and limits results.
 * A failing source never fails the whole scan.
 */
export async function collectProfileStreams(
  profile: PublisherProfile,
  query: ProfileStreamQuery,
  deps: ProfileStreamDeps
): Promise<ProfileStreamResult> {
  const errors: string[] = [];
  const { snapshot, runProvider, getProviderSource, fetchImpl } = deps;
  const providers = new Map<string, any>((snapshot.manifest.scrapers || []).map((s) => [s.id, s]));

  // 1. Nuvio providers (base + imported + generated)
  const providerJobs = Array.from(new Set(profile.scraperIds || [])).map(async (scraperId) => {
    const scraper = providers.get(scraperId);
    if (!scraper) {
      errors.push(`${scraperId}: bulunamadı`);
      return [] as unknown[];
    }
    if (scraper.supportsStreams === false) {
      errors.push(`${scraperId}: stream desteklemiyor`);
      return [] as unknown[];
    }
    try {
      const source = await getProviderSource(scraper.filename);
      const result = await runProvider(
        { id: scraper.id, filename: scraper.filename, source },
        { id: query.id, type: normalizeMediaType(query.type), season: query.season ?? null, episode: query.episode ?? null }
      );
      if (result.error) errors.push(`${scraperId}: ${result.error}`);
      return Array.isArray(result.rows) ? result.rows : [];
    } catch (e: any) {
      errors.push(`${scraperId}: ${e?.message ? String(e.message).slice(0, 100) : 'hata'}`);
      return [] as unknown[];
    }
  });

  // 2. Stremio source addons
  const stremioSlugs = Array.from(new Set(profile.stremioSlugs || []));
  const stremioSources = stremioSlugs
    .map((slug) => (snapshot.config.stremio || []).find((a) => a.slug === slug && a.enabled && a.includeStreams))
    .filter((a): a is NonNullable<typeof a> => !!a);
  const stremioJob = stremioSources.length
    ? collectStremioSourceStreams(stremioSources, stremioType(query.type), query.id, fetchImpl).catch((e: any) => {
        errors.push(`stremio: ${e?.message ? String(e.message).slice(0, 100) : 'hata'}`);
        return [] as StreamRow[];
      })
    : Promise.resolve([] as StreamRow[]);

  const [providerResults, stremioRows] = await Promise.all([Promise.all(providerJobs), stremioJob]);

  const merged: StreamRow[] = [];
  for (const rows of providerResults) {
    for (const r of rows) {
      if (r && typeof r === 'object' && !Array.isArray(r)) merged.push(r as StreamRow);
    }
  }
  for (const r of stremioRows) {
    if (r && typeof r === 'object' && !Array.isArray(r)) merged.push(r);
  }

  const ranked = rankStreams(merged, profile.quality);
  const limit = profile.maxResults > 0 ? profile.maxResults : 100;
  return { rows: ranked.slice(0, limit), errors };
}

/** Small TTL cache with in-flight de-duplication. TTL <= 0 disables caching. */
export class TtlCache<T> {
  private store = new Map<string, { value: T; expiresAt: number }>();
  private inflight = new Map<string, Promise<T>>();

  constructor(private readonly now: () => number = Date.now, private readonly maxEntries = 500) {}

  get(key: string): T | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt <= this.now()) {
      this.store.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key: string, value: T, ttlSec: number): void {
    if (!(ttlSec > 0)) return;
    this.store.delete(key);
    this.store.set(key, { value, expiresAt: this.now() + ttlSec * 1000 });
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  getOrLoad(key: string, ttlSec: number, loader: () => Promise<T>): Promise<T> {
    if (ttlSec > 0) {
      const hit = this.get(key);
      if (hit !== undefined) return Promise.resolve(hit);
      const running = this.inflight.get(key);
      if (running) return running;
    }
    const p = loader().then(
      (value) => {
        this.inflight.delete(key);
        if (ttlSec > 0) this.set(key, value, ttlSec);
        return value;
      },
      (err) => {
        this.inflight.delete(key);
        throw err;
      }
    );
    if (ttlSec > 0) this.inflight.set(key, p);
    return p;
  }

  clear(): void {
    this.store.clear();
    this.inflight.clear();
  }
}
