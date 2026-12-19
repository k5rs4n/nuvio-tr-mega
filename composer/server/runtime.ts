import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createGuardedFetch, GuardError, type FetchLike } from './security';

const requireFromHere = createRequire(import.meta.url);

export interface StreamCallArgs {
  id: string;
  type: string; // movie | tv | series (normalized to tv for providers)
  season?: number | null;
  episode?: number | null;
}

export interface ProviderRunResult {
  rows: unknown[];
  error?: string;
  logs: string[];
}

export interface ProviderRuntimeOptions {
  /** Guarded fetch used by the sandbox; defaults to the SSRF-guarded implementation. */
  guardedFetch?: FetchLike;
  /** Per-call timeout for getStreams (ms). */
  timeoutMs?: number;
  /** Synchronous module init timeout (ms). */
  initTimeoutMs?: number;
  /** Max response body size accepted by the fetch bridge (bytes). */
  maxResponseBytes?: number;
  /** Max captured console lines per run. */
  logLimit?: number;
  /** Host-provided TMDB v3 key exposed as globalThis.TMDB_API_KEY (as Nuvio does). */
  tmdbApiKey?: string;
}

interface SandboxMessage {
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  follow?: boolean;
}

const SANDBOX_PRELUDE = `
(function () {
  var g = globalThis;
  if (typeof g.global === 'undefined') g.global = g;
  if (typeof g.window === 'undefined') g.window = g;
  if (typeof g.self === 'undefined') g.self = g;

  function toBase64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function fromBase64(b64) {
    var bin = atob(b64 || '');
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function normHeaders(h, out) {
    out = out || {};
    if (!h) return out;
    if (typeof h.forEach === 'function') {
      h.forEach(function (v, k) { out[String(k).toLowerCase()] = String(v); });
      return out;
    }
    if (Array.isArray(h)) {
      for (var i = 0; i < h.length; i++) if (h[i] && h[i].length >= 2) out[String(h[i][0]).toLowerCase()] = String(h[i][1]);
      return out;
    }
    Object.keys(h).forEach(function (k) { out[String(k).toLowerCase()] = String(h[k]); });
    return out;
  }
  function normBody(body) {
    if (body === undefined || body === null) return '';
    if (typeof body === 'string') return body;
    if (typeof ArrayBuffer !== 'undefined') {
      if (body instanceof ArrayBuffer) return '__B64__' + toBase64(new Uint8Array(body));
      if (ArrayBuffer.isView && ArrayBuffer.isView(body)) return '__B64__' + toBase64(new Uint8Array(body.buffer, body.byteOffset, body.byteLength));
    }
    return String(body);
  }

  g.fetch = function (input, init) {
    init = init || {};
    var url = typeof input === 'string' ? input : (input && input.url ? String(input.url) : String(input));
    if (init.signal && init.signal.aborted) return Promise.reject(new Error('Aborted'));
    var headers = normHeaders(init.headers);
    var payload = JSON.stringify({
      url: url,
      method: String(init.method || 'GET').toUpperCase(),
      headers: headers,
      body: normBody(init.body),
      follow: init.redirect !== 'manual'
    });
    return Promise.resolve(__host_fetch(payload)).then(function (json) {
      var r = JSON.parse(json);
      var bytes = fromBase64(r.bodyBase64 || '');
      return {
        ok: !!r.ok,
        status: r.status,
        statusText: r.statusText || '',
        url: r.url || url,
        headers: {
          get: function (name) {
            var key = String(name).toLowerCase();
            return Object.prototype.hasOwnProperty.call(r.headers || {}, key) ? r.headers[key] : null;
          },
          has: function (name) { return this.get(name) !== null; },
          forEach: function (cb) {
            Object.keys(r.headers || {}).forEach(function (k) { cb(r.headers[k], k); });
          }
        },
        text: function () { return Promise.resolve(r.body == null ? '' : r.body); },
        json: function () {
          try {
            if (r.body == null || r.body === '') return Promise.reject(new SyntaxError('Unexpected end of JSON input'));
            return Promise.resolve(JSON.parse(r.body));
          } catch (e) { return Promise.reject(e); }
        },
        arrayBuffer: function () {
          var copy = new Uint8Array(bytes.length);
          copy.set(bytes);
          return Promise.resolve(copy.buffer);
        }
      };
    });
  };

  var __timerId = 0;
  var __timers = {};
  g.setTimeout = function (fn, ms) {
    var id = ++__timerId;
    var args = Array.prototype.slice.call(arguments, 2);
    var delay = Number(ms);
    if (!isFinite(delay) || delay < 0) delay = 0;
    delay = Math.min(Math.floor(delay), 15000);
    __timers[id] = __host_setTimeout(function () {
      delete __timers[id];
      if (typeof fn === 'function') fn.apply(g, args);
    }, delay);
    return id;
  };
  g.clearTimeout = function (id) {
    if (__timers[id] != null) { __host_clearTimeout(__timers[id]); delete __timers[id]; }
  };
  g.setInterval = function (fn, ms) {
    var id = ++__timerId;
    var args = Array.prototype.slice.call(arguments, 2);
    var delay = Number(ms);
    if (!isFinite(delay) || delay < 1) delay = 1;
    delay = Math.min(Math.floor(delay), 15000);
    __timers[id] = __host_setInterval(function () {
      if (typeof fn === 'function') fn.apply(g, args);
    }, delay);
    return id;
  };
  g.clearInterval = function (id) {
    if (__timers[id] != null) { __host_clearTimeout(__timers[id]); delete __timers[id]; }
  };

  var AbortSignalPoly = function () { this.aborted = false; this.reason = undefined; this._listeners = []; };
  AbortSignalPoly.prototype.addEventListener = function (type, listener) {
    if (type === 'abort' && typeof listener === 'function') this._listeners.push(listener);
  };
  AbortSignalPoly.prototype.removeEventListener = function (type, listener) {
    if (type !== 'abort') return;
    this._listeners = this._listeners.filter(function (l) { return l !== listener; });
  };
  var AbortControllerPoly = function () { this.signal = new AbortSignalPoly(); };
  AbortControllerPoly.prototype.abort = function (reason) {
    if (this.signal.aborted) return;
    this.signal.aborted = true;
    this.signal.reason = reason;
    this.signal._listeners.slice().forEach(function (l) { try { l.call(this.signal, { type: 'abort' }); } catch (e) {} });
  };
  g.AbortController = AbortControllerPoly;

  g.require = function (name) {
    if (name === 'cheerio' || name === 'cheerio-without-node-native' || name === 'react-native-cheerio') return __host_require('cheerio');
    if (name === 'crypto-js') return __host_require('crypto-js');
    throw new Error("Module '" + name + "' is not available");
  };
})();
`;

function errorSummary(err: unknown): string {
  if (err instanceof GuardError) return err.code;
  const msg = err && typeof err === 'object' && 'message' in err ? String((err as any).message) : String(err);
  // Keep messages short and never include stack traces with query strings.
  return msg.replace(/\s+/g, ' ').slice(0, 160);
}

function normalizeMediaType(type: string): string {
  const t = String(type || '').toLowerCase();
  if (t === 'series' || t === 'tv' || t === 'show') return 'tv';
  return 'movie';
}

/**
 * Executes Nuvio provider CommonJS bundles inside a fresh `node:vm` context per
 * call. Trust boundary: provider code comes from the configured repository
 * (`custom` branch); the sandbox has no process/fs/child_process access, its
 * `fetch` is SSRF-guarded and timers are tracked and cleared after each call.
 */
export class ProviderRuntime {
  private guardedFetch: FetchLike;
  private timeoutMs: number;
  private initTimeoutMs: number;
  private maxResponseBytes: number;
  private logLimit: number;
  private tmdbApiKey: string;

  constructor(opts: ProviderRuntimeOptions = {}) {
    this.guardedFetch = opts.guardedFetch || createGuardedFetch();
    this.timeoutMs = opts.timeoutMs ?? 12000;
    this.initTimeoutMs = opts.initTimeoutMs ?? 5000;
    this.maxResponseBytes = opts.maxResponseBytes ?? 8 * 1024 * 1024;
    this.logLimit = opts.logLimit ?? 40;
    this.tmdbApiKey = opts.tmdbApiKey || '';
  }

  async getStreams(source: string, filename: string, args: StreamCallArgs): Promise<ProviderRunResult> {
    const logs: string[] = [];
    let alive = true;
    const timerHandles = new Set<NodeJS.Timeout>();

    const capture = (level: string) => (...parts: unknown[]) => {
      if (logs.length >= this.logLimit) return;
      const text = parts.map((p) => (typeof p === 'string' ? p : safeStringify(p))).join(' ').slice(0, 300);
      logs.push(`[${level}] ${text}`);
    };
    const silentConsole = {
      log: capture('log'),
      info: capture('info'),
      warn: capture('warn'),
      error: capture('error'),
      debug: () => {},
    };

    const render = (value: unknown): string => {
      if (value === undefined) return 'undefined';
      try {
        return typeof value === 'string' ? value : JSON.stringify(value);
      } catch {
        return String(value);
      }
    };

    const hostFetch = async (payloadJson: string): Promise<string> => {
      if (!alive) throw new Error('sandbox disposed');
      let msg: SandboxMessage;
      try {
        msg = JSON.parse(String(payloadJson));
      } catch {
        throw new Error('invalid fetch payload');
      }
      const url = String(msg.url || '');
      const method = String(msg.method || 'GET').toUpperCase();
      const headers: Record<string, string> = { ...(msg.headers || {}) };
      let body: any = undefined;
      if (typeof msg.body === 'string' && msg.body.length) {
        if (msg.body.startsWith('__B64__')) body = Buffer.from(msg.body.slice(7), 'base64');
        else body = msg.body;
      }
      const res = await this.guardedFetch(url, { method, headers, body, redirect: 'manual' });
      // Buffer the body with a hard size limit.
      const ab = await res.arrayBuffer();
      const buf = Buffer.from(ab);
      if (buf.byteLength > this.maxResponseBytes) throw new Error('response too large');
      const outHeaders: Record<string, string> = {};
      res.headers.forEach((v, k) => (outHeaders[String(k).toLowerCase()] = v));
      const text = buf.toString('utf8');
      return JSON.stringify({
        ok: !!res.ok,
        status: res.status,
        statusText: res.statusText || '',
        url: res.url || url,
        headers: outHeaders,
        body: text,
        bodyBase64: buf.toString('base64'),
      });
    };

    let cheerio: any = null;
    let cryptoJs: any = null;
    const hostRequire = (name: string) => {
      if (name === 'cheerio') {
        if (!cheerio) cheerio = requireFromHere('cheerio');
        return cheerio;
      }
      if (name === 'crypto-js') {
        if (!cryptoJs) cryptoJs = requireFromHere('crypto-js');
        return cryptoJs;
      }
      throw new Error('host module not available');
    };

    const hostSetTimeout = (fn: (...a: unknown[]) => void, ms: number) => {
      const handle = setTimeout(() => {
        timerHandles.delete(handle);
        if (alive) {
          try {
            fn();
          } catch {
            /* ignored */
          }
        }
      }, Math.max(0, Number(ms) || 0));
      timerHandles.add(handle);
      return handle;
    };
    const hostSetInterval = (fn: (...a: unknown[]) => void, ms: number) => {
      const handle = setInterval(() => {
        if (alive) {
          try {
            fn();
          } catch {
            /* ignored */
          }
        }
      }, Math.max(1, Number(ms) || 1));
      timerHandles.add(handle);
      return handle;
    };
    const hostClearTimeout = (handle: any) => {
      if (handle && timerHandles.has(handle)) {
        clearTimeout(handle as NodeJS.Timeout);
        clearInterval(handle as NodeJS.Timeout);
        timerHandles.delete(handle);
      }
    };

    const sandbox: Record<string, any> = {
      console: silentConsole,
      __host_fetch: hostFetch,
      __host_require: hostRequire,
      __host_setTimeout: hostSetTimeout,
      __host_setInterval: hostSetInterval,
      __host_clearTimeout: hostClearTimeout,
      URL,
      URLSearchParams,
      TextEncoder,
      TextDecoder,
      atob,
      btoa,
      AbortController,
      Buffer,
      crypto: globalThis.crypto,
      structuredClone: globalThis.structuredClone,
      TMDB_API_KEY: this.tmdbApiKey,
      module: { exports: {} },
      exports: {},
      __filename: filename,
      __dirname: filename.split('/').slice(0, -1).join('/'),
    };
    sandbox.exports = sandbox.module.exports;

    let worked = false;
    try {
      const ctx = vm.createContext(sandbox, { name: `provider:${filename}` });
      vm.runInContext(SANDBOX_PRELUDE, ctx, { filename: 'composer-sandbox-prelude.js' });
      const script = new vm.Script(String(source), { filename });
      script.runInContext(ctx, { timeout: this.initTimeoutMs });

      const exported = sandbox.module.exports;
      const getterTarget = exported && (typeof exported === 'object' || typeof exported === 'function') ? exported : sandbox;
      let fn: any;
      try {
        fn = getterTarget.getStreams || sandbox.getStreams;
      } catch {
        fn = undefined;
      }
      if (typeof fn !== 'function') {
        return { rows: [], error: 'getStreams bulunamadı', logs };
      }
      worked = true;
      const tmdbId = String(args.id ?? '');
      const mediaType = normalizeMediaType(args.type);
      const season = args.season == null ? undefined : args.season;
      const episode = args.episode == null ? undefined : args.episode;

      let timeoutHandle: NodeJS.Timeout | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => reject(new Error('timeout')), this.timeoutMs);
      });
      let rawResult: unknown;
      try {
        rawResult = await Promise.race([Promise.resolve(fn.call(getterTarget, tmdbId, mediaType, season, episode)), timeoutPromise]);
      } catch (e) {
        const msg = errorSummary(e);
        return { rows: [], error: msg, logs };
      } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle);
      }
      let rows: unknown[] = [];
      if (Array.isArray(rawResult)) {
        try {
          rows = JSON.parse(JSON.stringify(rawResult));
        } catch {
          rows = [];
        }
      }
      return { rows: Array.isArray(rows) ? rows : [], logs };
    } catch (e) {
      return { rows: [], error: worked ? errorSummary(e) : `init: ${errorSummary(e)}`, logs };
    } finally {
      alive = false;
      for (const h of timerHandles) {
        clearTimeout(h);
        clearInterval(h);
      }
      timerHandles.clear();
    }
  }
}

function safeStringify(value: unknown): string {
  try {
    return typeof value === 'string' ? value : JSON.stringify(value);
  } catch {
    return String(value);
  }
}
