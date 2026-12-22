import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mergeConfig } from '../src/lib/config';
import type { ComposerConfig, PluginManifest } from '../src/lib/types';
import type { FetchLike } from './security';

export interface PublisherSnapshot {
  config: ComposerConfig;
  manifest: PluginManifest;
  loadedAt: number;
  stale?: boolean;
}

export interface ConfigLoaderOptions {
  owner: string;
  repo: string;
  branch: string;
  fetchImpl?: FetchLike;
  refreshTtlSec?: number;
  providerTtlSec?: number;
  now?: () => number;
  timeoutMs?: number;
  rawBase?: string;
  providerDir?: string;
  log?: (line: string) => void;
}

interface CacheEntry {
  etag?: string;
  text: string;
  fetchedAt: number;
}

export interface PublisherLoader {
  getSnapshot(): Promise<PublisherSnapshot | null>;
  getProviderSource(filename: string): Promise<string>;
  clear(): void;
}

function safeProviderPath(filename: string): string {
  const clean = String(filename || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.split('/').some((seg) => seg === '..' || seg === '' || seg === '.')) {
    throw new Error('invalid provider path');
  }
  return clean;
}

/**
 * Loads `_custom/config.json`, `manifest.json` and provider files from the
 * published branch (raw.githubusercontent.com) with TTL + ETag caching and a
 * last-known-good fallback when the network or GitHub is unavailable.
 */
export class ConfigLoader implements PublisherLoader {
  private fetchImpl: FetchLike;
  private refreshTtlMs: number;
  private providerTtlMs: number;
  private now: () => number;
  private timeoutMs: number;
  private rawBase: string;
  private providerDir?: string;
  private log: (line: string) => void;

  private snapshot: PublisherSnapshot | null = null;
  private inflight: Promise<PublisherSnapshot | null> | null = null;
  private entries = new Map<string, CacheEntry>();
  private providerCache = new Map<string, { text: string; fetchedAt: number }>();

  constructor(private readonly opts: ConfigLoaderOptions) {
    this.fetchImpl = opts.fetchImpl || ((input, init) => fetch(input, init));
    this.refreshTtlMs = (opts.refreshTtlSec ?? 60) * 1000;
    this.providerTtlMs = (opts.providerTtlSec ?? 300) * 1000;
    this.now = opts.now || Date.now;
    this.timeoutMs = opts.timeoutMs ?? 10000;
    this.rawBase = (opts.rawBase || 'https://raw.githubusercontent.com').replace(/\/+$/, '');
    this.providerDir = opts.providerDir || undefined;
    this.log = opts.log || (() => {});
  }

  private async readConfigAndManifest(): Promise<[string, string]> {
    if (this.providerDir) {
      try {
        const [configText, manifestText] = await Promise.all([
          readFile(join(this.providerDir, '_custom/config.json'), 'utf8'),
          readFile(join(this.providerDir, 'manifest.json'), 'utf8'),
        ]);
        if (configText && manifestText) return [configText, manifestText];
      } catch {
        // bundle missing: fall through to the published branch
      }
    }
    return Promise.all([this.fetchText('_custom/config.json'), this.fetchText('manifest.json')]);
  }

  private rawUrl(path: string): string {
    const encoded = path
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    return `${this.rawBase}/${encodeURIComponent(this.opts.owner)}/${encodeURIComponent(this.opts.repo)}/${encodeURIComponent(this.opts.branch)}/${encoded}`;
  }

  private async fetchText(path: string, allowNotModified = true): Promise<string> {
    const entry = this.entries.get(path);
    const headers: Record<string, string> = { Accept: 'application/json, text/plain, */*', 'User-Agent': 'nuvio-plugin-composer-publisher' };
    if (allowNotModified && entry?.etag) headers['If-None-Match'] = entry.etag;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(this.rawUrl(path), { headers, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 304 && entry) {
      entry.fetchedAt = this.now();
      return entry.text;
    }
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    const text = await res.text();
    const etag = res.headers?.get?.('etag') || undefined;
    this.entries.set(path, { text, etag, fetchedAt: this.now() });
    return text;
  }

  private parseConfig(text: string): ComposerConfig {
    return mergeConfig(JSON.parse(text));
  }

  private parseManifest(text: string): PluginManifest {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || !Array.isArray(data.scrapers)) {
      throw new Error('manifest.json: scrapers dizisi yok');
    }
    return data as PluginManifest;
  }

  async getSnapshot(): Promise<PublisherSnapshot | null> {
    const t = this.now();
    if (this.snapshot && t - this.snapshot.loadedAt < this.refreshTtlMs) return this.snapshot;
    if (this.inflight) return this.inflight;
    this.inflight = (async () => {
      try {
        const [configText, manifestText] = await this.readConfigAndManifest();
        const snap: PublisherSnapshot = {
          config: this.parseConfig(configText),
          manifest: this.parseManifest(manifestText),
          loadedAt: this.now(),
        };
        this.snapshot = snap;
        return snap;
      } catch (e: any) {
        this.log(`config refresh failed: ${e?.message ? String(e.message).slice(0, 120) : 'error'}`);
        if (this.snapshot) return { ...this.snapshot, stale: true };
        return null;
      } finally {
        this.inflight = null;
      }
    })();
    return this.inflight;
  }

  async getProviderSource(filename: string): Promise<string> {
    const path = safeProviderPath(filename);
    const cached = this.providerCache.get(path);
    const t = this.now();
    if (cached && t - cached.fetchedAt < this.providerTtlMs) return cached.text;
    // Prefetched provider bundle (see scripts/fetch-providers.mjs): read from disk
    // instead of downloading each provider from raw.githubusercontent.com at scan time.
    if (this.providerDir) {
      try {
        const local = await readFile(join(this.providerDir, path), 'utf8');
        if (local) {
          this.providerCache.set(path, { text: local, fetchedAt: this.now() });
          return local;
        }
      } catch {
        // not bundled: fall back to the published branch
      }
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs * 2);
      let res: Response;
      try {
        res = await this.fetchImpl(this.rawUrl(path), {
          headers: { Accept: 'text/javascript, text/plain, */*', 'User-Agent': 'nuvio-plugin-composer-publisher' },
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      this.providerCache.set(path, { text, fetchedAt: this.now() });
      if (this.providerCache.size > 300) {
        const oldest = this.providerCache.keys().next().value;
        if (oldest) this.providerCache.delete(oldest);
      }
      return text;
    } catch (e: any) {
      if (cached) return cached.text;
      throw new Error(`provider fetch failed for ${path}: ${e?.message ? String(e.message).slice(0, 80) : 'error'}`);
    }
  }

  clear(): void {
    this.snapshot = null;
    this.entries.clear();
    this.providerCache.clear();
  }
}
