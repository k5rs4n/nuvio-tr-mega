import { describe, expect, it } from 'vitest';
import { ProviderRuntime } from '../server/runtime';
import { createGuardedFetch } from '../server/security';

function jsonResponse(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

describe('ProviderRuntime sandbox', () => {
  it('runs Nuvio-style getStreams(tmdbId, mediaType, season, episode) and bridges fetch', async () => {
    const calls: { url: string; init: any }[] = [];
    const guardedFetch = async (url: any, init: any) => {
      calls.push({ url: String(url), init });
      return jsonResponse({ ok: true, id: new URL(String(url)).searchParams.get('id') });
    };
    const runtime = new ProviderRuntime({ guardedFetch, timeoutMs: 2000 });
    const source = `
      module.exports = {
        async getStreams(tmdbId, mediaType, season, episode) {
          const res = await fetch('https://api.test/streams?id=' + encodeURIComponent(tmdbId));
          const data = await res.json();
          return [{ name: 'srv', title: 'Film 1080p', url: 'https://cdn.test/a.m3u8', quality: 1080, meta: data.ok, args: [tmdbId, mediaType, season, episode] }];
        }
      };
    `;
    const result = await runtime.getStreams(source, 'providers/a/one.js', { id: '12345', type: 'series', season: 2, episode: 3 });
    expect(result.error).toBeUndefined();
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      name: 'srv',
      meta: true,
      args: ['12345', 'tv', 2, 3],
    });
    expect(calls[0].url).toBe('https://api.test/streams?id=12345');
  });

  it('supports getter-based __toCommonJS exports and cheerio/crypto-js requires', async () => {
    const runtime = new ProviderRuntime({ guardedFetch: async () => jsonResponse({}), timeoutMs: 3000 });
    const source = `
      var __defProp = Object.defineProperty;
      var index_exports = {};
      __defProp(index_exports, 'getStreams', { get: () => getStreams, enumerable: true });
      __defProp(index_exports, 'other', { get: () => other, enumerable: true });
      const cheerio = require('cheerio');
      const CryptoJS = require('crypto-js');
      const util = (function () { try { return require('util'); } catch (e) { return null; } })();
      async function getStreams() {
        const $ = cheerio.load('<div class="x"><h1>Merhaba</h1></div>');
        const text = $('h1').text();
        const hash = CryptoJS.MD5('abc').toString();
        return [{ name: text, url: 'https://cdn.test/x.m3u8', hash, hadUtil: util !== null, quality: '720p' }];
      }
      function other() { return 42; }
      module.exports = index_exports;
    `;
    const result = await runtime.getStreams(source, 'providers/b/two.js', { id: '1', type: 'movie' });
    expect(result.error).toBeUndefined();
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      name: 'Merhaba',
      hash: '900150983cd24fb0d6963f7d28e17f72',
      hadUtil: false,
      quality: '720p',
    });
  });

  it('returns empty rows with error when provider throws or has no getStreams', async () => {
    const runtime = new ProviderRuntime({ guardedFetch: async () => jsonResponse({}), timeoutMs: 1000 });
    const thrown = await runtime.getStreams(`module.exports = { getStreams() { throw new Error('boom'); } };`, 'x.js', { id: '1', type: 'movie' });
    expect(thrown.rows).toEqual([]);
    expect(thrown.error).toContain('boom');

    const missing = await runtime.getStreams(`module.exports = { getCatalog() { return { items: [] }; } };`, 'y.js', { id: '1', type: 'movie' });
    expect(missing.rows).toEqual([]);
    expect(missing.error).toContain('getStreams');

    const syntax = await runtime.getStreams(`module.exports = {`, 'bad.js', { id: '1', type: 'movie' });
    expect(syntax.rows).toEqual([]);
    expect(syntax.error).toContain('init');
  });

  it('times out a never-resolving provider and clears its timers', async () => {
    const runtime = new ProviderRuntime({ guardedFetch: async () => jsonResponse({}), timeoutMs: 60 });
    const source = `
      module.exports = {
        getStreams() {
          setInterval(function () {}, 5);
          return new Promise(function () {});
        }
      };
    `;
    const started = Date.now();
    const result = await runtime.getStreams(source, 'hang.js', { id: '1', type: 'movie' });
    expect(result.rows).toEqual([]);
    expect(result.error).toBe('timeout');
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('supports setTimeout-based providers', async () => {
    const runtime = new ProviderRuntime({ guardedFetch: async () => jsonResponse({}), timeoutMs: 2000 });
    const source = `
      module.exports = {
        getStreams() {
          return new Promise(function (resolve) {
            setTimeout(function () { resolve([{ name: 'timer', url: 'https://cdn.test/t.m3u8' }]); }, 10);
          });
        }
      };
    `;
    const result = await runtime.getStreams(source, 'timer.js', { id: '1', type: 'movie' });
    expect(result.error).toBeUndefined();
    expect(result.rows).toHaveLength(1);
  });

  it('blocks SSRF from provider code using the default guarded fetch', async () => {
    let baseCalls = 0;
    const guardedFetch = createGuardedFetch({
      resolveHost: async () => ['93.184.216.34'],
      fetchImpl: async () => {
        baseCalls++;
        return jsonResponse({ secret: 'nope' });
      },
    });
    const runtime = new ProviderRuntime({ guardedFetch, timeoutMs: 2000 });
    const source = `
      module.exports = {
        async getStreams() {
          const out = [];
          const targets = ['http://127.0.0.1:8787/health', 'http://100.108.137.97/', 'http://169.254.169.254/latest/meta-data/', 'file:///etc/passwd'];
          for (const t of targets) {
            try {
              const r = await fetch(t);
              out.push({ name: 'leak', url: 'https://cdn.test/leak.m3u8', status: r.status });
            } catch (e) {
              out.push({ name: 'blocked', url: 'https://cdn.test/blocked.m3u8' });
            }
          }
          return out;
        }
      };
    `;
    const result = await runtime.getStreams(source, 'ssrf.js', { id: '1', type: 'movie' });
    expect(result.error).toBeUndefined();
    expect((result.rows as any[]).every((r) => r.name === 'blocked')).toBe(true);
    expect(baseCalls).toBe(0);
  });

  it('exposes the host TMDB key as globalThis.TMDB_API_KEY', async () => {
    const runtime = new ProviderRuntime({ guardedFetch: async () => jsonResponse({}), timeoutMs: 1000, tmdbApiKey: 'test-key' });
    const source = `
      module.exports = {
        getStreams() {
          return [{ name: 'k', url: 'https://cdn.test/k.m3u8', globalKey: globalThis.TMDB_API_KEY, bareKey: TMDB_API_KEY }];
        }
      };
    `;
    const result = await runtime.getStreams(source, 'tmdb.js', { id: '1', type: 'movie' });
    expect(result.error).toBeUndefined();
    expect(result.rows[0]).toMatchObject({ globalKey: 'test-key', bareKey: 'test-key' });
  });

  it('captures console output and keeps sandbox isolated from process', async () => {
    const runtime = new ProviderRuntime({ guardedFetch: async () => jsonResponse({}), timeoutMs: 1000 });
    const source = `
      module.exports = {
        getStreams() {
          console.log('hello from provider');
          var hasProcess = typeof process !== 'undefined';
          return [{ name: 'p', url: 'https://cdn.test/p.m3u8', hasProcess: hasProcess }];
        }
      };
    `;
    const result = await runtime.getStreams(source, 'console.js', { id: '1', type: 'movie' });
    expect(result.logs.some((l) => l.includes('hello from provider'))).toBe(true);
    expect((result.rows[0] as any).hasProcess).toBe(false);
  });
});
