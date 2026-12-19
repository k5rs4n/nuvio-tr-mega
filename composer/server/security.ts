import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';

export type FetchLike = (input: any, init?: any) => Promise<Response>;

export class GuardError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message || code);
    this.name = 'GuardError';
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// IP classification (SSRF guard)
// ---------------------------------------------------------------------------

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let out = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    out = (out * 256 + n) >>> 0;
  }
  return out;
}

const BLOCKED_V4: [string, number][] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // CGNAT + Tailscale
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local + cloud metadata
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
  ['255.255.255.255', 32],
];

function isBlockedV4Int(n: number): boolean {
  for (const [base, prefix] of BLOCKED_V4) {
    const b = ipv4ToInt(base)!;
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    if ((n & mask) >>> 0 === (b & mask) >>> 0) return true;
  }
  return false;
}

function parseIpv6Bytes(ip: string): number[] | null {
  let s = ip.toLowerCase().split('%')[0];
  // Embedded IPv4 tail (e.g. ::ffff:127.0.0.1 or 64:ff9b::1.2.3.4)
  let tailV4: number[] | null = null;
  const lastColon = s.lastIndexOf(':');
  const tail = s.slice(lastColon + 1);
  if (tail.includes('.')) {
    const n = ipv4ToInt(tail);
    if (n === null) return null;
    tailV4 = [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
    s = s.slice(0, lastColon + 1) + '0:0';
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  // The IPv4 tail was replaced with '0:0' above, so it already occupies 2 groups.
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (missing < 0) return null;
  const groups = [...left, ...Array(Math.max(0, missing)).fill('0'), ...right];
  const bytes: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    const n = parseInt(g, 16);
    bytes.push((n >>> 8) & 0xff, n & 0xff);
  }
  if (bytes.length !== 16) return null;
  if (tailV4) {
    // The IPv4 tail was replaced with two placeholder groups; overwrite the last 4 bytes.
    bytes[12] = tailV4[0];
    bytes[13] = tailV4[1];
    bytes[14] = tailV4[2];
    bytes[15] = tailV4[3];
  }
  return bytes;
}

function isBlockedV6Bytes(b: number[]): boolean {
  const allZero = (from: number, to: number) => b.slice(from, to).every((x) => x === 0);
  // :: and ::1
  if (allZero(0, 15) && b[15] <= 1) return true;
  // IPv4-mapped ::ffff:a.b.c.d
  if (allZero(0, 10) && b[10] === 0xff && b[11] === 0xff) return isBlockedV4Int(((b[12] << 24) | (b[13] << 16) | (b[14] << 8) | b[15]) >>> 0);
  // NAT64 64:ff9b::/96
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b && allZero(4, 12)) {
    return isBlockedV4Int(((b[12] << 24) | (b[13] << 16) | (b[14] << 8) | b[15]) >>> 0);
  }
  // 6to4 2002::/16 embeds IPv4
  if (b[0] === 0x20 && b[1] === 0x02) return isBlockedV4Int(((b[2] << 24) | (b[3] << 16) | (b[4] << 8) | b[5]) >>> 0);
  // Unique local fc00::/7
  if ((b[0] & 0xfe) === 0xfc) return true;
  // Link-local fe80::/10
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return true;
  // Multicast ff00::/8
  if (b[0] === 0xff) return true;
  // Documentation 2001:db8::/32
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) return true;
  // Discard 100::/64
  if (b[0] === 0x01 && b[1] === 0x00 && allZero(2, 8)) return true;
  return false;
}

/** Returns true when the IP (v4 or v6) must not be reached by provider fetches. */
export function isBlockedIp(ip: string): boolean {
  const clean = String(ip || '').trim().replace(/^\[|\]$/g, '');
  const kind = isIP(clean.split('%')[0]);
  if (kind === 4) {
    const n = ipv4ToInt(clean);
    return n === null ? true : isBlockedV4Int(n);
  }
  if (kind === 6) {
    const bytes = parseIpv6Bytes(clean);
    return bytes === null ? true : isBlockedV6Bytes(bytes);
  }
  return true; // not an IP -> fail closed
}

const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.home.arpa', '.ts.net', '.onion'];

export function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h) return true;
  if (h === 'localhost' || h === 'metadata' || h === 'metadata.google.internal') return true;
  if (BLOCKED_HOST_SUFFIXES.some((s) => h.endsWith(s))) return true;
  if (isIP(h)) return isBlockedIp(h);
  return false;
}

export type HostResolver = (hostname: string) => Promise<string[]>;

export const defaultResolveHost: HostResolver = async (hostname: string) => {
  const results = await lookup(hostname, { all: true, verbatim: true });
  return results.map((r) => r.address);
};

export interface GuardOptions {
  fetchImpl?: FetchLike;
  resolveHost?: HostResolver;
  timeoutMs?: number;
  maxRedirects?: number;
}

/** Validates URL protocol/credentials/hostname and resolves DNS to public IPs only. */
export async function assertPublicUrl(rawUrl: string, resolveHost: HostResolver = defaultResolveHost): Promise<URL> {
  let u: URL;
  try {
    u = new URL(String(rawUrl));
  } catch {
    throw new GuardError('invalid_url', 'Geçersiz URL');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new GuardError('blocked_protocol', 'Sadece http/https izinli');
  if (u.username || u.password) throw new GuardError('blocked_credentials', 'URL içinde kimlik bilgisi kullanılamaz');
  const host = u.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (!host) throw new GuardError('invalid_url', 'Host yok');
  if (isIP(host)) {
    if (isBlockedIp(host)) throw new GuardError('blocked_ip', 'Özel ağ IP adresi engellendi');
    return u;
  }
  if (host === 'localhost' || host.endsWith('.localhost')) throw new GuardError('blocked_host', 'Yerel adres engellendi');
  if (isBlockedHostname(host) || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) {
    throw new GuardError('blocked_host', 'Özel ağ adresi engellendi');
  }
  let addresses: string[];
  try {
    addresses = await resolveHost(host);
  } catch {
    throw new GuardError('dns_failed', 'DNS çözümlenemedi');
  }
  if (!addresses || !addresses.length) throw new GuardError('dns_failed', 'DNS sonucu yok');
  for (const addr of addresses) {
    if (isBlockedIp(addr)) throw new GuardError('blocked_ip', 'Alan adı özel ağ adresine çözümleniyor');
  }
  return u;
}

function stripSensitiveHeaders(init: any): any {
  const headers: Record<string, string> = {};
  const source = init?.headers;
  const add = (k: string, v: string) => {
    const lk = k.toLowerCase();
    if (lk === 'authorization' || lk === 'cookie' || lk === 'proxy-authorization') return;
    headers[k] = String(v);
  };
  if (source) {
    if (typeof source.forEach === 'function') source.forEach((v: string, k: string) => add(String(k), v));
    else for (const [k, v] of Object.entries(source)) add(String(k), String(v));
  }
  return { ...init, headers };
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Fetch wrapper for untrusted provider/addon URLs. Every hop is re-validated and
 * private, loopback, link-local, CGNAT/Tailscale and DNS-resolved private
 * addresses are blocked. Redirects are followed manually.
 */
export function createGuardedFetch(opts: GuardOptions = {}): FetchLike {
  const baseFetch: FetchLike = opts.fetchImpl || ((input, init) => fetch(input, init));
  const resolveHost = opts.resolveHost || defaultResolveHost;
  const timeoutMs = opts.timeoutMs ?? 15000;
  const maxRedirects = opts.maxRedirects ?? 5;

  return async function guardedFetch(input: any, init: any = {}): Promise<Response> {
    let currentUrl = typeof input === 'string' ? input : input?.url ? String(input.url) : String(input);
    let currentInit: any = { ...init };
    for (let hop = 0; hop <= maxRedirects; hop++) {
      await assertPublicUrl(currentUrl, resolveHost);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let res: Response;
      try {
        res = await baseFetch(currentUrl, { ...currentInit, redirect: 'manual', signal: controller.signal });
      } catch {
        throw new GuardError('fetch_failed', 'Ağ isteği başarısız');
      } finally {
        clearTimeout(timer);
      }
      const location = res.headers?.get?.('location');
      if (REDIRECT_STATUSES.has(res.status) && location) {
        if (hop === maxRedirects) throw new GuardError('too_many_redirects', 'Çok fazla yönlendirme');
        let nextUrl: string;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          throw new GuardError('invalid_redirect', 'Geçersiz yönlendirme');
        }
        const method = String(currentInit.method || 'GET').toUpperCase();
        if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
          currentInit = { ...currentInit, method: 'GET', body: undefined };
        }
        try {
          if (new URL(nextUrl).host !== new URL(currentUrl).host) currentInit = stripSensitiveHeaders(currentInit);
        } catch {
          throw new GuardError('invalid_redirect', 'Geçersiz yönlendirme');
        }
        currentUrl = nextUrl;
        continue;
      }
      return res;
    }
    throw new GuardError('too_many_redirects', 'Çok fazla yönlendirme');
  };
}

// ---------------------------------------------------------------------------
// Rate limiting / token helpers
// ---------------------------------------------------------------------------

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/** In-memory sliding-window rate limiter keyed by client IP. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private readonly limit: number, private readonly windowMs: number, private readonly now: () => number = Date.now) {}

  consume(key: string, cost = 1): RateLimitResult {
    const t = this.now();
    const cutoff = t - this.windowMs;
    let list = this.hits.get(key) || [];
    list = list.filter((ts) => ts > cutoff);
    if (list.length + cost > this.limit) {
      const oldest = list.length ? list[0] : t;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - t) / 1000));
      this.hits.set(key, list);
      return { allowed: false, remaining: 0, retryAfterSec };
    }
    for (let i = 0; i < cost; i++) list.push(t);
    this.hits.set(key, list);
    if (this.hits.size > 5000) this.prune(cutoff);
    return { allowed: true, remaining: Math.max(0, this.limit - list.length), retryAfterSec: 0 };
  }

  private prune(cutoff: number): void {
    for (const [k, list] of this.hits) {
      const kept = list.filter((ts) => ts > cutoff);
      if (kept.length) this.hits.set(k, kept);
      else this.hits.delete(k);
    }
  }
}

/** Length-independent constant-time-ish string compare for tokens. */
export function constantTimeEqual(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const max = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < max; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}
