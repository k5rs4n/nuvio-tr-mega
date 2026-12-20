import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  buildCustomAddonManifest,
  collectCustomAddonStreams,
  mapStremioSupportedType,
  proxyStremioCatalog,
} from '../src/lib/stremio';
import type { StreamRow } from '../src/lib/types';
import type { PublisherLoader, PublisherSnapshot } from './loader';
import { collectProfileStreams, normalizeMediaType, TtlCache, type ProviderRunner } from './profiles';
import { constantTimeEqual, createGuardedFetch, RateLimiter, type FetchLike } from './security';
import { normalizeCatalogResponse, resolveAddonCatalogTarget, streamRowToStremio } from './stremio-addon';

export interface AppOptions {
  loader: PublisherLoader;
  runProvider: ProviderRunner;
  /** Fetch for Stremio upstream requests. Production passes createGuardedFetch(); default is also guarded. */
  fetchImpl?: FetchLike;
  rateLimiter?: RateLimiter;
  rateLimit?: { limit: number; windowMs: number; profileCost?: number; streamCost?: number };
  log?: (line: string) => void;
  now?: () => number;
  trustProxy?: boolean;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function parseSegments(pathname: string): string[] | null {
  const raw = pathname.split('/').filter(Boolean);
  const out: string[] = [];
  for (const seg of raw) {
    try {
      out.push(decodeURIComponent(seg));
    } catch {
      return null;
    }
  }
  return out;
}

function parseIntParam(value: string | null): number | null {
  if (value == null || value === '') return null;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : null;
}

function normalizeIp(ip: string): string {
  const clean = String(ip || '').trim();
  return clean.startsWith('::ffff:') ? clean.slice(7) : clean;
}

function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    const first = Array.isArray(xff) ? xff[0] : xff;
    if (first) {
      const ip = normalizeIp(first.split(',')[0]);
      if (ip) return ip;
    }
  }
  return normalizeIp(req.socket?.remoteAddress || 'unknown');
}

function isCorsRoute(segments: string[]): boolean {
  return segments[0] === 'api' || segments[0] === 'addons' || segments[0] === 'health';
}

const COMPOSER_UI_URL = 'https://k5rs4n.github.io/nuvio-tr-mega/';

function landingPage(profileCount: number, addonCount: number): string {
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Nuvio Plugin Composer - Yayinci Sunucusu</title>
<style>
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: #0f1216; color: #e6e9ef; }
  main { max-width: 640px; margin: 0 auto; padding: 48px 20px; }
  h1 { font-size: 1.5rem; margin: 0 0 8px; }
  p { color: #a9b1bd; line-height: 1.5; }
  a.btn { display: inline-block; margin-top: 20px; padding: 12px 18px; border-radius: 8px; background: #3b82f6; color: #fff; text-decoration: none; font-weight: 600; }
  code { background: #1b2028; padding: 2px 6px; border-radius: 4px; overflow-wrap: anywhere; }
  ul { color: #a9b1bd; line-height: 1.7; padding-left: 20px; }
</style>
</head>
<body>
<main>
  <h1>Nuvio Plugin Composer &mdash; Yay&#305;nc&#305; Sunucusu</h1>
  <p>Sunucu &#231;al&#305;&#351;&#305;yor. Bu adres Nuvio eklentileri i&#231;in bir API sunucusudur; aray&#252;z ayr&#305; adreste a&#231;&#305;l&#305;r.</p>
  <p>Aktif yay&#305;n i&#231;eri&#287;i: <strong>${profileCount}</strong> profil, <strong>${addonCount}</strong> &#246;zel Stremio eklentisi.</p>
  <a class="btn" href="${COMPOSER_UI_URL}">Nuvio Plugin Composer aray&#252;z&#252;n&#252; a&#231;</a>
  <ul>
    <li>Durum kontrol&#252;: <code>/health</code></li>
    <li>Profil ak&#305;&#351;lar&#305;: <code>/api/p/&lt;slug&gt;/streams?id=&amp;type=&amp;token=</code></li>
    <li>Stremio eklentisi: <code>/addons/&lt;slug&gt;/&lt;token&gt;/manifest.json</code></li>
  </ul>
</main>
</body>
</html>`;
}

/**
 * Creates the Node HTTP request handler for the publisher server.
 * Routes:
 *   GET /health
 *   GET /api/p/:slug/streams?id=&type=&season=&episode=&token=
 *   GET /addons/:slug/:token/manifest.json
 *   GET /addons/:slug/:token/catalog/:type/:encodedId.json[/:extra]
 *   GET /addons/:slug/:token/stream/:type/:id.json
 */
export function createHandler(options: AppOptions): (req: IncomingMessage, res: ServerResponse) => void {
  const now = options.now || Date.now;
  const log = options.log || (() => {});
  const fetchImpl = options.fetchImpl || createGuardedFetch();
  const rateLimiter =
    options.rateLimiter ||
    new RateLimiter(options.rateLimit?.limit ?? 180, options.rateLimit?.windowMs ?? 60_000, now);
  const profileCost = options.rateLimit?.profileCost ?? 4;
  const streamCost = options.rateLimit?.streamCost ?? 2;
  const trustProxy = options.trustProxy ?? false;

  const profileCache = new TtlCache<StreamRow[]>(now);
  const addonCatalogCache = new TtlCache<{ metas: Record<string, any>[] }>(now);
  const addonStreamCache = new TtlCache<StreamRow[]>(now);

  function sendJson(
    res: ServerResponse,
    status: number,
    payload: unknown,
    cors = true,
    extraHeaders: Record<string, string> = {}
  ): void {
    if (res.headersSent) {
      res.end();
      return;
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      ...(cors ? CORS_HEADERS : {}),
      ...extraHeaders,
    };
    res.writeHead(status, headers);
    res.end(JSON.stringify(payload));
  }

  function limitOr429(req: IncomingMessage, res: ServerResponse, cost: number): boolean {
    const result = rateLimiter.consume(clientIp(req, trustProxy), cost);
    if (result.allowed) return true;
    sendJson(res, 429, { error: 'rate_limited' }, true, { 'Retry-After': String(result.retryAfterSec) });
    return false;
  }

  async function safeSnapshot(): Promise<PublisherSnapshot | null> {
    try {
      return await options.loader.getSnapshot();
    } catch {
      return null;
    }
  }

  async function handleProfileStream(
    req: IncomingMessage,
    res: ServerResponse,
    url: URL,
    slug: string
  ): Promise<void> {
    if (!limitOr429(req, res, profileCost)) return;
    const snapshot = await safeSnapshot();
    if (!snapshot) return sendJson(res, 503, { error: 'config_unavailable' });
    const profile = (snapshot.config.publisher.profiles || []).find((p) => p.slug === slug && p.enabled);
    if (!profile) return sendJson(res, 404, { error: 'not_found' });
    const token = url.searchParams.get('token') || '';
    if (!profile.token || !constantTimeEqual(token, profile.token)) {
      return sendJson(res, 401, { error: 'unauthorized' });
    }
    const id = (url.searchParams.get('id') || '').trim();
    if (!id || id.length > 200 || !/^[A-Za-z0-9:_.-]+$/.test(id)) {
      return sendJson(res, 400, { error: 'bad_request' });
    }
    const rawType = (url.searchParams.get('type') || 'movie').toLowerCase();
    if (!['movie', 'tv', 'series', 'show'].includes(rawType)) {
      return sendJson(res, 400, { error: 'bad_type' });
    }
    const season = parseIntParam(url.searchParams.get('season'));
    const episode = parseIntParam(url.searchParams.get('episode'));
    const type = normalizeMediaType(rawType);
    const cacheKey = `p:${slug}:${type}:${season ?? ''}:${episode ?? ''}:${id}`;
    try {
      const rows = await profileCache.getOrLoad(cacheKey, profile.cacheTtlSec ?? 0, async () => {
        const result = await collectProfileStreams(
          profile,
          { id, type, season, episode },
          {
            snapshot,
            runProvider: options.runProvider,
            getProviderSource: (filename) => options.loader.getProviderSource(filename),
            fetchImpl,
          }
        );
        return result.rows;
      });
      return sendJson(res, 200, { streams: rows, count: rows.length });
    } catch {
      return sendJson(res, 502, { error: 'scan_failed' });
    }
  }

  async function handleAddon(
    req: IncomingMessage,
    res: ServerResponse,
    slug: string,
    token: string,
    rest: string[]
  ): Promise<void> {
    const isStream = rest[0] === 'stream';
    if (!limitOr429(req, res, isStream ? streamCost : 1)) return;
    const snapshot = await safeSnapshot();
    if (!snapshot) return sendJson(res, 503, { error: 'config_unavailable' });
    const addon = (snapshot.config.publisher.addons || []).find((a) => a.slug === slug && a.enabled);
    if (!addon) return sendJson(res, 404, { error: 'not_found' });
    if (!addon.token || !constantTimeEqual(token, addon.token)) {
      return sendJson(res, 401, { error: 'unauthorized' });
    }

    if (rest.length === 1 && rest[0] === 'manifest.json') {
      return sendJson(res, 200, buildCustomAddonManifest(addon, snapshot.config.stremio || []));
    }

    if (rest[0] === 'catalog' && (rest.length === 3 || rest.length === 4)) {
      const pathType = rest[1];
      // Stremio format: /catalog/:type/:id.json or /catalog/:type/:id/:extra.json
      // (also accept /catalog/:type/:id.json/:extra for tolerant clients)
      let encodedId = '';
      let extra: string | null = null;
      if (rest.length === 3) {
        if (!rest[2].endsWith('.json')) return sendJson(res, 404, { error: 'not_found' });
        encodedId = rest[2].slice(0, -5);
      } else if (rest[2].endsWith('.json')) {
        encodedId = rest[2].slice(0, -5);
        extra = rest[3] || null;
      } else {
        if (!rest[3].endsWith('.json')) return sendJson(res, 404, { error: 'not_found' });
        encodedId = rest[2];
        extra = rest[3].slice(0, -5);
      }
      if (!encodedId) return sendJson(res, 404, { error: 'not_found' });
      if (extra != null && !/^[A-Za-z0-9_=&%+.,:-]{1,300}$/.test(extra)) {
        return sendJson(res, 400, { error: 'bad_extra' });
      }
      const target = resolveAddonCatalogTarget(addon, snapshot.config.stremio || [], pathType, encodedId);
      if (!target) return sendJson(res, 404, { error: 'unknown_catalog' });
      const cacheKey = `cat:${addon.slug}:${encodedId}:${extra || ''}`;
      let payload: { metas: Record<string, any>[] };
      try {
        payload = await addonCatalogCache.getOrLoad(cacheKey, addon.cacheTtlSec ?? 0, async () => {
          const data = await proxyStremioCatalog(target.source, target.type, target.id, extra, fetchImpl);
          return normalizeCatalogResponse(data, target.type);
        });
      } catch {
        payload = { metas: [] };
      }
      return sendJson(res, 200, payload);
    }

    if (rest[0] === 'stream' && rest.length === 3) {
      const pathType = rest[1];
      const file = rest[2];
      if (!file.endsWith('.json')) return sendJson(res, 404, { error: 'not_found' });
      const mediaId = file.slice(0, -5);
      if (!mediaId || mediaId.length > 300 || !/^[A-Za-z0-9:_.-]+$/.test(mediaId)) {
        return sendJson(res, 400, { error: 'bad_id' });
      }
      const type = mapStremioSupportedType(pathType) === 'series' ? 'series' : 'movie';
      const cacheKey = `str:${addon.slug}:${type}:${mediaId}`;
      try {
        const rows = await addonStreamCache.getOrLoad(cacheKey, addon.cacheTtlSec ?? 0, () =>
          collectCustomAddonStreams(addon, snapshot.config.stremio || [], type, mediaId, fetchImpl)
        );
        const streams = rows.map(streamRowToStremio).filter(Boolean);
        return sendJson(res, 200, { streams });
      } catch {
        return sendJson(res, 200, { streams: [] });
      }
    }

    return sendJson(res, 404, { error: 'not_found' });
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const started = Date.now();
    const method = (req.method || 'GET').toUpperCase();
    let label = 'unknown';
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const segments = parseSegments(url.pathname);
      if (!segments) {
        label = 'bad-request';
        return sendJson(res, 400, { error: 'bad_request' }, false);
      }

      if (method === 'OPTIONS' && isCorsRoute(segments)) {
        label = 'preflight';
        res.writeHead(204, { ...CORS_HEADERS, 'X-Content-Type-Options': 'nosniff' });
        res.end();
        return;
      }

      if (segments.length === 0) {
        label = 'root';
        if (method !== 'GET' && method !== 'HEAD') {
          return sendJson(res, 405, { error: 'method_not_allowed' }, false, { Allow: 'GET, HEAD' });
        }
        const snapshot = await safeSnapshot();
        const profiles = (snapshot?.config.publisher.profiles || []).filter((p) => p.enabled).length;
        const addons = (snapshot?.config.publisher.addons || []).filter((a) => a.enabled).length;
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Cache-Control': 'no-store',
        });
        res.end(landingPage(profiles, addons));
        return;
      }

      if (segments.length === 1 && segments[0] === 'health') {
        label = 'health';
        if (method !== 'GET' && method !== 'HEAD') {
          return sendJson(res, 405, { error: 'method_not_allowed' }, true, { Allow: 'GET, OPTIONS' });
        }
        return sendJson(res, 200, { ok: true, service: 'nuvio-plugin-composer-publisher' });
      }

      if (segments[0] === 'api' && segments[1] === 'p' && segments.length === 4) {
        label = `profile:${segments[2]}`;
        if (segments[3] !== 'streams') return sendJson(res, 404, { error: 'not_found' });
        if (method !== 'GET') return sendJson(res, 405, { error: 'method_not_allowed' }, true, { Allow: 'GET, OPTIONS' });
        return await handleProfileStream(req, res, url, segments[2]);
      }

      if (segments[0] === 'addons' && segments.length >= 4) {
        const slug = segments[1];
        const rest = segments.slice(3);
        const kind = rest[0] === 'manifest.json' ? 'manifest' : rest[0] || 'unknown';
        label = `addon:${slug}:${kind}`;
        if (method !== 'GET') return sendJson(res, 405, { error: 'method_not_allowed' }, true, { Allow: 'GET, OPTIONS' });
        return await handleAddon(req, res, slug, segments[2], rest);
      }

      label = 'not-found';
      return sendJson(res, 404, { error: 'not_found' }, isCorsRoute(segments));
    } finally {
      // Labels never contain query strings, tokens or request bodies.
      log(`${method} ${label} ${res.statusCode} ${Date.now() - started}ms`);
    }
  }

  return (req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: 'internal_error' });
      else res.end();
    });
  };
}
