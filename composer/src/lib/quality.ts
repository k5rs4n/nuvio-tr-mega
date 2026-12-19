import type { QualityKey, QualityRules, StreamRow } from './types';

export const QUALITY_KEYS: QualityKey[] = ['4k', '1080p', '720p', '480p', '360p', 'unknown'];

export function defaultQualityRules(): QualityRules {
  return { order: [...QUALITY_KEYS], minQuality: null, maxPerScraper: 0, preferAudio: 'none' };
}

export function normalizeQuality(raw: unknown, hintText = ''): QualityKey {
  const s = String(raw ?? '').trim().toLowerCase();
  if (/2160|4k|uhd/.test(s)) return '4k';
  if (/1080/.test(s)) return '1080p';
  if (/720/.test(s)) return '720p';
  if (/480/.test(s)) return '480p';
  if (/360/.test(s)) return '360p';
  const t = hintText.toLowerCase();
  if (!t) return 'unknown';
  if (/\b(2160p|4k|uhd)\b/.test(t)) return '4k';
  if (/\b1080p?\b/.test(t)) return '1080p';
  if (/\b720p?\b/.test(t)) return '720p';
  if (/\b480p?\b/.test(t)) return '480p';
  if (/\b360p?\b/.test(t)) return '360p';
  return 'unknown';
}

/**
 * Single-source ranking implementation. It is written as a plain ES5 function
 * expression so that it can be embedded verbatim into generated provider JS and
 * also instantiated in TypeScript via `new Function`. Keeping one source avoids
 * drift between client wrappers and the publisher server.
 */
export const RANK_FN_SOURCE = `function (rows, rules) {
  if (!Array.isArray(rows)) return [];
  rules = rules || {};
  var order = Array.isArray(rules.order) && rules.order.length ? rules.order.slice() : ['4k','1080p','720p','480p','360p','unknown'];
  var prefer = rules.preferAudio || 'none';
  var minQ = rules.minQuality || null;
  var maxPer = typeof rules.maxPerScraper === 'number' && rules.maxPerScraper > 0 ? rules.maxPerScraper : 0;
  function norm(r) {
    var raw = r && r.quality;
    var s = String(raw == null ? '' : raw).toLowerCase();
    var q = 'unknown';
    if (/2160|4k|uhd/.test(s)) q = '4k';
    else if (/1080/.test(s)) q = '1080p';
    else if (/720/.test(s)) q = '720p';
    else if (/480/.test(s)) q = '480p';
    else if (/360/.test(s)) q = '360p';
    else {
      var t = ((r && r.title) || '') + ' ' + ((r && r.name) || '') + ' ' + ((r && r.description) || '');
      t = t.toLowerCase();
      if (/\\b(2160p|4k|uhd)\\b/.test(t)) q = '4k';
      else if (/\\b1080p?\\b/.test(t)) q = '1080p';
      else if (/\\b720p?\\b/.test(t)) q = '720p';
      else if (/\\b480p?\\b/.test(t)) q = '480p';
      else if (/\\b360p?\\b/.test(t)) q = '360p';
    }
    return q;
  }
  function audioScore(r) {
    var t = (((r && r.name) || '') + ' ' + ((r && r.title) || '') + ' ' + ((r && r.description) || '')).toLowerCase();
    var dub = /dublaj|dublajl|t[uü]rk[cç]e ses|dual|çift ses|\\bdub\\b/.test(t);
    var sub = /altyaz|subtitle|\\bsub\\b|\\bsubtitles\\b/.test(t);
    if (dub) return 2;
    if (sub) return 1;
    return 0;
  }
  var list = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!r || typeof r !== 'object') continue;
    var q = norm(r);
    list.push({ row: r, q: q, qIdx: order.indexOf(q) < 0 ? order.length : order.indexOf(q), a: audioScore(r), i: i });
  }
  if (minQ && minQ !== 'unknown') {
    var minIdx = order.indexOf(minQ);
    if (minIdx >= 0) {
      list = list.filter(function (x) { return x.qIdx <= minIdx; });
    }
  }
  function aRank(a) {
    if (prefer === 'dub') return a === 2 ? 2 : (a === 1 ? 1 : 0);
    if (prefer === 'sub') return a === 1 ? 2 : (a === 2 ? 0 : 1);
    return 0;
  }
  list.sort(function (x, y) {
    if (x.qIdx !== y.qIdx) return x.qIdx - y.qIdx;
    if (prefer !== 'none') {
      var d = aRank(y.a) - aRank(x.a);
      if (d !== 0) return d;
    }
    return x.i - y.i;
  });
  var out = [];
  for (var k = 0; k < list.length; k++) out.push(list[k].row);
  if (maxPer > 0 && out.length > maxPer) out = out.slice(0, maxPer);
  return out;
}`;

type RankFn = (rows: unknown, rules: Partial<QualityRules> | null | undefined) => StreamRow[];

// Instantiate the exact JS implementation used by generated wrappers.
export const rankStreamsImpl: RankFn = new Function('return (' + RANK_FN_SOURCE + ');')();

export function rankStreams(rows: unknown, rules?: Partial<QualityRules> | null): StreamRow[] {
  const merged: QualityRules = { ...defaultQualityRules(), ...(rules || {}) };
  return rankStreamsImpl(rows, merged);
}

export function qualityRulesActive(rules: QualityRules): boolean {
  const def = defaultQualityRules();
  return (
    rules.minQuality !== def.minQuality ||
    rules.maxPerScraper !== def.maxPerScraper ||
    rules.preferAudio !== def.preferAudio ||
    JSON.stringify(rules.order) !== JSON.stringify(def.order)
  );
}

/** Deterministic hash for cache keys / file change detection. */
export function smallHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
