/* ==== ENGINE-SHAKE-BEGIN ==== */
/* Gomulu engine (tree-shaken): 40 tanim, yalniz bu saglayicinin kullandigi. */

/*NUVIO_TIMER_SHIM*/
(function(){
  var g = typeof globalThis !== 'undefined' ? globalThis : (typeof global !== 'undefined' ? global : this);
  if (!g || typeof g.setTimeout === 'function') return;
  var q = {}, nextId = 1, ticks = 0, pumping = false, HOPS = 128;
  function keys(o){ var a = []; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) a.push(k); return a; }
  function run(){
    var ids = keys(q);
    if (!ids.length) { pumping = false; return; }
    ticks++;
    for (var i = 0; i < ids.length; i++) {
      var t = q[ids[i]];
      if (t && t.at <= ticks) {
        delete q[ids[i]];
        try { t.fn.apply(null, t.args); }
        catch (e) { try { console.error('timer error:', e && e.message ? e.message : e); } catch (_) {} }
      }
    }
    if (keys(q).length) Promise.resolve().then(run);
    else pumping = false;
  }
  g.setTimeout = function(fn, ms){
    var id = nextId++;
    q[id] = { fn: typeof fn === 'function' ? fn : function(){}, args: Array.prototype.slice.call(arguments, 2), at: ticks + HOPS };
    if (!pumping) { pumping = true; Promise.resolve().then(run); }
    return id;
  };
  g.clearTimeout = function(id){ delete q[id]; };
})();var E = (function () {
function base(key) {
  var h = hosts(key);
  return h.length ? 'https://' + h[0] : '';
}


function httpPost(url, body, opts) {
  var o = Object.assign({ method: 'POST' }, opts || {});
  o.headers = Object.assign({ 'Content-Type': 'application/json', 'Accept': 'application/json' }, o.headers || {});
  o.body = body;
  return request(url, o).then(function (r) {
    if (!r.ok) return null;
    try { return JSON.parse(r.text); } catch (e) { return null; }
  });
}

// Promise-only eşzamanlılık sınırlayıcı (sabit limit, async yok).

function unique(arr) {
  var out = [];
  for (var i = 0; i < (arr || []).length; i++) {
    var v = arr[i];
    if (v && out.indexOf(v) === -1) out.push(v);
  }
  return out;
}

/* ------------------------------ skorlama ---------------------------- */


function slugify(s) {
  var out = fold(s).replace(/['"’‘`´]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return out.replace(/-{2,}/g, '-');
}


function httpGet(url, opts) { return request(url, opts); }


function bestTitleScore(candidate, titles, candidateYear, targetYear) {
  var best = 0;
  for (var i = 0; i < (titles || []).length; i++) {
    var s = titleScore(candidate, titles[i], candidateYear, targetYear);
    if (s > best) best = s;
  }
  return best;
}

/* ------------------------------ dil / kart -------------------------- */


function tmdbInfo(tmdbId, mediaType, lang) {
  var id = cleanTmdbId(tmdbId);
  if (!id) return Promise.resolve(null);
  var isMovie = String(mediaType) === 'movie';
  var language = lang || 'tr-TR';
  var key = (isMovie ? 'm' : 't') + ':' + id + ':' + language;

  var store = sharedTmdbStore();
  if (store && store[key]) {
    dbg('tmdb', 'cache HIT ' + key);
    return Promise.resolve(store[key]);
  }

  var cached = tmdbCache.get(key);
  if (cached !== undefined) {
    dbg('tmdb', 'local cache HIT ' + key);
    if (store) store[key] = cached;
    return Promise.resolve(cached);
  }
  dbg('tmdb', 'MISS ' + key + ' (istek)');

  var p;
  if (/^tt\d+$/i.test(id)) {
    p = tmdbGet('/find/' + id + '?external_source=imdb_id').then(function (d) {
      if (!d) return null;
      var list = isMovie ? (d.movie_results || []) : (d.tv_results || []);
      if (!list.length) list = (d.tv_results || []).concat(d.movie_results || []);
      if (!list.length) return null;
      return tmdbGet('/' + (isMovie ? 'movie' : 'tv') + '/' + list[0].id, language)
        .then(function (detail) { return tmdbShape(detail || list[0], isMovie); });
    });
  } else {
    p = tmdbGet('/' + (isMovie ? 'movie' : 'tv') + '/' + id, language).then(function (d) {
      return tmdbShape(d, isMovie);
    });
  }

  return p.then(function (v) {
    if (!v) return v;
    // Yerelleştirilmiş ad Latin dışıysa (ör. İbranice/Kiril) İngilizce adı da ekle:
    // Türk siteleri çoğunlukla Latin başlıkla indeksliyor.
    var hasLatin = false;
    for (var i = 0; i < v.titles.length; i++) {
      if (/[a-z]/i.test(fold(v.titles[i]))) { hasLatin = true; break; }
    }
    if (hasLatin || language === 'en-US') return v;

    var type2 = isMovie ? 'movie' : 'tv';
    return tmdbGet('/' + type2 + '/' + id, 'en-US').then(function (en) {
      if (!en) return v;
      var extra = [en.name, en.title, en.original_name, en.original_title];
      var merged = v.titles.slice();
      for (var k = 0; k < extra.length; k++) {
        var t = extra[k];
        if (t && merged.indexOf(t) === -1) merged.push(t);
      }
      v.titles = merged;
      if (!/[a-z]/i.test(fold(v.primary)) && merged.length) {
        for (var m = 0; m < merged.length; m++) {
          if (/[a-z]/i.test(fold(merged[m]))) { v.primary = merged[m]; break; }
        }
      }
      return v;
    });
  }).then(function (v) {
    if (v) {
      tmdbCache.set(key, v);
      var s = sharedTmdbStore();
      if (s) s[key] = v;
      dbg('tmdb', 'OK ' + key + ' -> ' + (v.primary || '?'));
    } else {
      dbg('tmdb', 'BOS ' + key);
    }
    return v;
  });
}

/* ------------------------------- metin ------------------------------ */


function qualityFromResolution(res) {
  var r = Number(res) || 0;
  if (!r) return 'Auto';
  if (r >= 2160) return '2160p';
  if (r >= 1440) return '1440p';
  if (r >= 1080) return '1080p';
  if (r >= 720) return '720p';
  if (r >= 480) return '480p';
  if (r >= 360) return '360p';
  return r + 'p';
}

// Genişlik + yükseklik: sinemaskop (1920x800) doğru sınıflanır.

function formatSize(bytes) {
  var b = Number(bytes);
  if (!b || b <= 0) return '';
  if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GB';
  if (b >= 1048576) return Math.round(b / 1048576) + ' MB';
  return Math.round(b / 1024) + ' KB';
}

/* ------------------------------ proof-of-work ----------------------- */
/*
 * pichive/np.js oynatıcısı master URL'ine "&p=<nonce>" ekliyor. Nonce,
 * NP_CONFIG.gate.n üzerinde çözülen bir PoW:  sha256(şablon)[idx] & mask === 0
 * NP_GATE fonksiyonu her sayfada rastgeleleştirildiği için salt/idx/şablon
 * sabit kodlanmaz; sayfa kaynağından ayrıştırılır.
 * Saf JS SHA-256 (Int32Array) — Hermes uyumlu, require('crypto') yok.
 */


function makeStream(o) {
  var s = o || {};
  var headers = s.headers || { 'User-Agent': UA };
  var out = {
    name: s.name || 'Kaynak',
    title: s.title || s.name || 'Kaynak',
    url: s.url || '',
    quality: s.quality || 'Auto',
    format: s.format || (/\.m3u8(\?|$)/i.test(String(s.url || '')) ? 'm3u8' : 'mp4'),
    headers: headers,
    behaviorHints: { notWebReady: true, proxyHeaders: { request: headers } },
    subtitles: s.subtitles || [],
    providerId: s.providerId || ''
  };
  if (s.description) { out.description = s.description; out.quality = s.description; }
  if (s.size) out.size = s.size;
  if (s.language) out.language = s.language;
  if (s.note) out.note = s.note;
  return out;
}

// Başlık çözünürlükten kalite etiketi: 2160 -> "2160p" (4K)

var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36';

function hosts(key) {
  var d = domains();
  var entry = d && d[key];
  if (!entry) return [];
  var list = entry.hosts || (entry.host ? [entry.host] : []);
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var h = String(list[i] || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
    if (h) out.push(h);
  }
  return out;
}


function request(url, opts) {
  var o = opts || {};
  var limit = o.timeout || DEFAULT_TIMEOUT;
  if (netIsSlow()) limit = Math.min(limit, 600);   // ağ yavaş: kısa tavan
  var short = String(url).replace(/^https?:\/\//, '').slice(0, 60);
  var t0 = (typeof Date !== 'undefined') ? Date.now() : 0;

  function once(ua) {
    var t = timeoutSignal(limit);
    var init = {
      method: o.method || 'GET',
      headers: Object.assign({ 'User-Agent': ua, 'Accept': o.accept || '*/*' }, o.headers || {})
    };
    if (o.body !== undefined) {
      init.body = typeof o.body === 'string' ? o.body : JSON.stringify(o.body);
    }
    if (t) init.signal = t.signal;

    var call = fetch(url, init).then(function (res) {
      var status = res.status;
      return res.text().then(function (text) {
        return { status: status, ok: !!res.ok, text: text, url: res.url || url, headers: res.headers };
      });
    }).catch(function (err) {
      return { status: 0, ok: false, text: '', url: url, headers: null, error: String(err && err.message || err) };
    });

    // AbortController yoksa da askıda kalma: race ile tavan uygula.
    return withTimeout(call, limit, { status: 0, ok: false, text: '', url: url, headers: null, timeout: true })
      .then(function (r) {
        if (t) t.clear();
        return r;
      });
  }

  dbg('http', 'GET ' + short);

  return once(o.ua || UA).then(function (r) {
    var ms = t0 ? (Date.now() - t0) : 0;
    var cf = looksCfChallenge(r.text);

    // Zaman aşımı: ağı yavaş olarak işaretle (sonraki adımlar kısa tavan kullanır).
    if (r && r.timeout) {
      markNetSlow();
      dbg('http', '  ' + ms + 'ms TIMEOUT ' + short);
      return r;
    }

    // Gerçek CF challenge: tekrar denemek anlamsız (managed challenge). ANINDA dön.
    if (cf) {
      r.ok = false;
      r.blocked = true;
      r.cf = true;
      dbg('http', '  ' + ms + 'ms HTTP ' + r.status + ' [CF] ' + short);
      return r;
    }

    // 403 RETRY KALDIRILDI (kullanıcı isteği): UA değiştirmek CF'yi geçmez,
    // sadece süreyi ikiye katlar. Tek istek, tek karar.
    dbg('http', '  ' + ms + 'ms HTTP ' + r.status + (r.ok ? '' : ' [FAIL]') + ' len=' + (r.text ? r.text.length : 0) + ' ' + short);
    return r;
  });
}


function fold(s) {
  var out = String(s === undefined || s === null ? '' : s)
    .replace(/[ıİşŞğĞüÜöÖçÇ]/g, function (c) { return TR_MAP[c] || c; })
    .toLowerCase();
  try { out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
  return out;
}


function titleScore(candidate, target, candidateYear, targetYear) {
  var a = normTitle(candidate);
  var b = normTitle(target);
  if (!a || !b) return 0;
  var score = 0;
  if (a === b) score = 100;
  else if (a.indexOf(b) !== -1 || b.indexOf(a) !== -1) score = 78;
  else {
    var ta = tokensOf(candidate);
    var tb = tokensOf(target);
    if (!ta.length || !tb.length) score = 0;
    else {
      var hit = 0;
      for (var i = 0; i < ta.length; i++) if (tb.indexOf(ta[i]) !== -1) hit++;
      score = Math.round((hit / Math.max(ta.length, tb.length)) * 90);
    }
  }
  if (candidateYear && targetYear) {
    var diff = Math.abs(Number(candidateYear) - Number(targetYear));
    if (diff === 0) score += 8;
    else if (diff <= 1) score += 4;
    else if (diff >= 5) score -= 25;
  }
  return Math.max(0, Math.min(100, score));
}


var tmdbCache = makeCache(200, 6 * 60 * 60 * 1000);

/* ------------------------------- http ------------------------------- */

// GERÇEK Cloudflare challenge tespiti. Düz 403 ENGEL DEĞİLDİR (eksik Referer
// veya UA yüzünden de 403 gelebilir); ayrı bir fonksiyonla ayırt edilir.

function dbg(tag, msg) {
  if (!DEBUG) return;
  try { console.log('[' + tag + '] ' + msg); } catch (e) {}
}

// Ağ yavaşsa (bir istek zaman aşımına düştüyse) sonraki adımlarda uzun
// timeout beklemek anlamsız: toplam süre üst üste binen timeout'larla 8-9 sn
// oluyordu. İlk timeout'tan sonra kısa tavan uygulanır.

function cleanTmdbId(v) {
  return String(v === undefined || v === null ? '' : v).replace('tmdb:', '').trim();
}


function tmdbGet(path, lang) {
  var sep = path.indexOf('?') === -1 ? '?' : '&';
  var url = TMDB_BASE + path + sep + 'api_key=' + TMDB_KEY + (lang ? '&language=' + lang : '');
  return httpJson(url, { accept: 'application/json', timeout: 3000 });
}


function tmdbShape(d, isMovie) {
  if (!d) return null;
  var titles = [d.name, d.title, d.original_name, d.original_title].filter(Boolean);
  var uniq = [];
  for (var i = 0; i < titles.length; i++) if (uniq.indexOf(titles[i]) === -1) uniq.push(titles[i]);
  if (!uniq.length) return null;
  var date = d.first_air_date || d.release_date || '';
  return {
    id: String(d.id || ''),
    isMovie: !!isMovie,
    titles: uniq,
    primary: uniq[0],
    original: d.original_name || d.original_title || uniq[0],
    year: date ? (Number(String(date).slice(0, 4)) || null) : null,
    imdb: d.imdb_id || '',
    seasons: d.number_of_seasons || null,
    runtime: d.episode_run_time && d.episode_run_time[0] || d.runtime || null,
    originalLanguage: d.original_language ? String(d.original_language).toLowerCase() : null,
    genres: (d.genres || []).map(function (g) { return g && g.id; }).filter(Boolean)
  };
}

// Sağlayıcılar arası paylaşılan TMDB cache. Nuvio aynı içerik için 5-6 sağlayıcıyı
// çağırıyor; her biri TMDB'yi tekrar çekiyordu. globalThis varsa orada tutulur
// (yoksa yerel cache ile devam edilir — yükleme için ZORUNLU değil).

function sharedTmdbStore() {
  try {
    if (typeof globalThis !== 'undefined') {
      if (!globalThis.__NUVI_TMDB__) globalThis.__NUVI_TMDB__ = {};
      return globalThis.__NUVI_TMDB__;
    }
  } catch (e) {}
  return null;
}

// Açılışta TEK istek: alternatif başlık / images YOK.
// lang: 'tr-TR' (Türk siteleri) | 'en-US' (anime/romaji kaynakları)

function hasLatin(s) { return /[a-z]/i.test(fold(s)); }


function domains() { return DOMAINS; }

// domains.json anahtarından host listesi. hosts[0] birincil.

var DEFAULT_TIMEOUT = 1800;

function looksCfChallenge(text) {
  var t = String(text || '');
  if (!t) return false;
  if (t.length > 8192) t = t.slice(0, 8192);
  return /cf-chl|Just a moment|cf-mitigated|Attention Required|_cf_chl_opt|OpenAnime Vanguard/i.test(t);
}


function withTimeout(promise, ms, fallback) {
  var limit = ms || DEFAULT_TIMEOUT;

  // Zamanlayici yoksa (bazi Hermes sandbox'lari) sahte `fallback` DONDURME:
  // aksi halde her HTTP istegi aninda null olur ve saglayici 0 akis doner.
  if (typeof setTimeout !== 'function') {
    return Promise.resolve(promise).then(
      function (v) { return v; },
      function () { return fallback; }
    );
  }

  return new Promise(function (resolve) {
    var settled = false;
    var timer = null;
    function finish(v) {
      if (settled) return;
      settled = true;
      if (timer !== null) { try { clearTimeout(timer); } catch (e) {} }
      resolve(v);
    }
    try {
      timer = setTimeout(function () { finish(fallback); }, limit);
    } catch (e) { return finish(fallback); }

    Promise.resolve(promise).then(
      function (v) { finish(v); },
      function () { finish(fallback); }
    );
  });
}


function timeoutSignal(ms) {
  try {
    if (typeof AbortController === 'undefined') return null;
    var ctl = new AbortController();
    var timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, ms || DEFAULT_TIMEOUT);
    return { signal: ctl.signal, clear: function () { try { clearTimeout(timer); } catch (e) {} } };
  } catch (e) {
    return null;
  }
}


function netIsSlow() {
  if (!NET_SLOW) return false;
  var now = (typeof Date !== 'undefined') ? Date.now() : 0;
  if (now && NET_SLOW_AT && (now - NET_SLOW_AT) > 8000) { NET_SLOW = false; return false; }
  return true;
}


function markNetSlow() {
  NET_SLOW = true;
  NET_SLOW_AT = (typeof Date !== 'undefined') ? Date.now() : 0;
}

// Tek istek. CF challenge -> tekrar YOK. Düz 403 -> UA değiştirip 1 kez dene.

var TR_MAP = { 'ı': 'i', 'İ': 'i', 'ş': 's', 'Ş': 's', 'ğ': 'g', 'Ğ': 'g', 'ü': 'u', 'Ü': 'u', 'ö': 'o', 'Ö': 'o', 'ç': 'c', 'Ç': 'c' };


function normTitle(s) {
  return fold(s).replace(/[^a-z0-9]+/g, '');
}


function tokensOf(s) {
  var stop = /^(the|a|an|and|of|no|to|in|on|wa|ga|wo|ni|de|mo|ka|ile|ve|bir|the)$/;
  return unique(fold(s).replace(/[^a-z0-9]+/g, ' ').split(' ')).filter(function (w) {
    return w.length > 1 && !stop.test(w);
  });
}

// 0..100 başlık benzerliği (token + tam eşleşme + yıl yakınlığı opsiyonel).

function makeCache(max, ttl) {
  var map = new Map();
  return {
    get: function (key) {
      var hit = map.get(key);
      if (!hit) return undefined;
      if (hit.exp && hit.exp < Date.now()) { map.delete(key); return undefined; }
      return hit.v;
    },
    set: function (key, value, customTtl) {
      if (map.size >= (max || 200)) {
        var first = map.keys().next();
        if (!first.done) map.delete(first.value);
      }
      map.set(key, { v: value, exp: Date.now() + (customTtl || ttl || 600000) });
    },
    del: function (key) { map.delete(key); },
    clear: function () { map.clear(); }
  };
}


var DEBUG = (function () {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.__NUVI_DEBUG__ !== undefined) return !!globalThis.__NUVI_DEBUG__;
  } catch (e) {}
  return true;   // cihaz logu icin varsayilan acik
})();

/* ------------------------------- log -------------------------------- */


var TMDB_KEY = (typeof globalThis!=="undefined"&&globalThis.TMDB_API_KEY)||"";

var TMDB_BASE = 'https://api.themoviedb.org/3';


function httpJson(url, opts) {
  return request(url, opts).then(function (r) {
    if (!r.ok) return null;
    try { return JSON.parse(r.text); } catch (e) { return null; }
  });
}


var DOMAINS = {"animecix":{"name":"AnimeCix","dynamic":false,"hosts":["animecix.tv"],"player":["tau-video.xyz"]},"anizium":{"name":"Anizium","dynamic":false,"hosts":["anizium.co","www.anizium.co"],"api":["api.anizium.co","x.anizium.co"]},"dizibox":{"name":"DiziBOX","dynamic":true,"hosts":["www.dizibox.live","dizibox.live","dbx.molystream.org"]},"dizibal":{"name":"DiziBal","dynamic":true,"hosts":["dizibal.org","www.dizibal.org"]},"dizilla":{"name":"Dizilla","dynamic":true,"hosts":["dizilla.la","dizilla.co","dizilla.com","dizilla.net"]},"dizipal":{"name":"DiziPal","dynamic":true,"hosts":["dizipal1604.com","dizipal1605.com","dizipal1606.com","dizipal1603.com","dizipal.com"]},"fullhdfilmizlesene":{"name":"FullHDFilmizlesene","dynamic":true,"hosts":["www.fullhdfilmizlesene.now","fullhdfilmizlesene.now"],"subs":["subs.rapidvid.org"]},"hdfilmcehennemi":{"name":"HDFilmCehennemi","dynamic":false,"hosts":["www.hdfilmcehennemi.nl","hdfilmcehennemi.nl"]},"openanime":{"name":"OpenAnime","dynamic":false,"hosts":["openani.me"],"api":["api.openani.me","canvas.openani.me"],"cdn":"CDN_LINK (sayfa başına değişir)"},"selcukflix":{"name":"SelcukFlix","dynamic":true,"hosts":["selcukflix.app","www.selcukflix.app"]}};

var NET_SLOW = false;

var NET_SLOW_AT = 0;


return {
  base: base,
  httpPost: httpPost,
  unique: unique,
  slugify: slugify,
  httpGet: httpGet,
  bestTitleScore: bestTitleScore,
  tmdbInfo: tmdbInfo,
  qualityFromResolution: qualityFromResolution,
  formatSize: formatSize,
  makeStream: makeStream,
  UA: UA,
  hosts: hosts,
  request: request,
  fold: fold,
  titleScore: titleScore,
  tmdbCache: tmdbCache,
  dbg: dbg,
  cleanTmdbId: cleanTmdbId,
  tmdbGet: tmdbGet,
  tmdbShape: tmdbShape,
  sharedTmdbStore: sharedTmdbStore,
  hasLatin: hasLatin,
  domains: domains,
  DEFAULT_TIMEOUT: DEFAULT_TIMEOUT,
  looksCfChallenge: looksCfChallenge,
  withTimeout: withTimeout,
  timeoutSignal: timeoutSignal,
  netIsSlow: netIsSlow,
  markNetSlow: markNetSlow,
  TR_MAP: TR_MAP,
  normTitle: normTitle,
  tokensOf: tokensOf,
  makeCache: makeCache,
  DEBUG: DEBUG,
  TMDB_KEY: TMDB_KEY,
  TMDB_BASE: TMDB_BASE,
  httpJson: httpJson,
  DOMAINS: DOMAINS,
  NET_SLOW: NET_SLOW,
  NET_SLOW_AT: NET_SLOW_AT
};
})();
/* ==== ENGINE-SHAKE-END ==== */
/* ---- SUREC OLCUMU (cihaz logu) ---- */
(function () {
  var __orig = (typeof getStreams === "function") ? getStreams : null;
  if (!__orig) return;
  function __wrap(a, b, c, d) {
    var t0 = Date.now();
    try { console.log("[OpenAnime] BASLADI id=" + a + " " + b + " S" + c + "E" + d); } catch (e) {}
    return Promise.resolve(__orig(a, b, c, d)).then(function (l) {
      try { console.log("[OpenAnime] BITTI " + (Date.now() - t0) + "ms akis=" + (l ? l.length : 0)); } catch (e) {}
      return l;
    }, function (err) {
      try { console.log("[OpenAnime] HATA " + (Date.now() - t0) + "ms " + (err && err.message)); } catch (e) {}
      return [];
    });
  }
  getStreams = __wrap;
})();
/* ---- /SUREC OLCUMU ---- */


// providers/openanime.js — OpenAnime (openani.me)
// Kaynağa özgü: SvelteKit __data.json (devalue) çözümü + CDN yol kuralı.
'use strict';



var P = 'openanime';
var BASE = E.base(P);

var ANILIST = 'https://graphql.anilist.co';
var ANILIST_Q = 'query ($s: String) { Media(search: $s, type: ANIME) { idMal title { romaji english native } synonyms seasonYear } }';

// SvelteKit devalue: düz dizi + indeks referansları (-1 = undefined)
function resolveValue(data, idx, depth, seen) {
  if (idx === -1 || typeof idx !== 'number' || idx < 0 || idx >= data.length) return idx === -1 ? undefined : idx;
  if (depth > 20) return undefined;
  var v = data[idx];
  if (v === null || typeof v !== 'object') return v;
  if (seen && seen.indexOf(idx) !== -1) return undefined;
  var chain = (seen || []).concat([idx]);
  var i, out;
  if (Array.isArray(v)) {
    out = [];
    for (i = 0; i < v.length; i++) out.push(resolveValue(data, v[i], depth + 1, chain));
    return out;
  }
  out = {};
  var keys = Object.keys(v);
  for (i = 0; i < keys.length; i++) out[keys[i]] = resolveValue(data, v[keys[i]], depth + 1, chain);
  return out;
}

function episodeRoot(text) {
  if (!text) return null;
  var j;
  try { j = JSON.parse(text); } catch (e) { return null; }
  var nodes = (j && j.nodes) || [];
  for (var i = 0; i < nodes.length; i++) {
    if (!nodes[i] || !Array.isArray(nodes[i].data)) continue;
    var root = resolveValue(nodes[i].data, 0, 0, []);
    if (root && root.requestResponse && root.requestResponse.episodeData) return root;
  }
  return null;
}

function anilist(query) {
  if (!query) return Promise.resolve(null);
  return E.httpPost(ANILIST, { query: ANILIST_Q, variables: { s: query } }, { timeout: 5000 })
    .then(function (d) {
      var m = d && d.data && d.data.Media;
      if (!m) return null;
      return {
        malID: m.idMal || null,
        titles: [m.title && m.title.romaji, m.title && m.title.english].filter(Boolean).concat(m.synonyms || []),
        year: m.seasonYear || null
      };
    });
}

// En fazla 2 sorgu: romaji, sonra İngilizce başlık.
function findMedia(tmdb) {
  var queries = E.unique([tmdb.titles[0], tmdb.original]).slice(0, 2);
  var i = 0;
  function step() {
    if (i >= queries.length) return Promise.resolve(null);
    var q = queries[i++];
    return anilist(q).then(function (m) { return m || step(); });
  }
  return step();
}

// En fazla 2 slug: romaji ve İngilizce başlık.
function slugList(tmdb, media) {
  var bases = [];
  var src = media ? media.titles : [];
  for (var i = 0; i < src.length && bases.length < 2; i++) {
    var s = E.slugify(src[i]);
    if (s && bases.indexOf(s) === -1) bases.push(s);
  }
  for (var j = 0; j < tmdb.titles.length && bases.length < 2; j++) {
    var t = E.slugify(tmdb.titles[j]);
    if (t && bases.indexOf(t) === -1) bases.push(t);
  }

  // Yil-suffixed variantlar: site ayni adli icerikleri "hunter-x-hunter-2011" gibi
  // yil ile ayiriyor. Once yalniz slug, sonra slug-year.
  var list = [];
  function add(v) { if (v && list.indexOf(v) === -1) list.push(v); }
  for (var k = 0; k < bases.length; k++) add(bases[k]);
  var yr = tmdb.year || (media && media.year);
  if (yr) {
    for (var m = 0; m < bases.length; m++) add(bases[m] + '-' + yr);
  }
  return list.slice(0, 8);
}

function fetchEpisode(slug, season, episode) {
  return E.httpGet(BASE + '/anime/' + encodeURIComponent(slug) + '/' + season + '/' + episode + '/__data.json', {
    accept: '*/*', referer: BASE + '/'
  }).then(function (r) {
    if (!r.ok) return null;
    return episodeRoot(r.text);
  });
}

function isMatch(root, tmdb, media) {
  var meta = root.requestResponse.animeMeta || {};
  if (media && media.malID && Number(meta.malID) === Number(media.malID)) return true;
  var cand = [meta.romaji, meta.english, meta.slug].filter(Boolean);
  var wanted = tmdb.titles.concat(media ? media.titles : []);
  return E.bestTitleScore(cand.join(' '), wanted) >= 60;
}

function getStreams(tmdbId, mediaType, season, episode) {
  if (String(mediaType) === 'movie') return Promise.resolve([]);
  var s = Number(season) || 1;
  var ep = Number(episode) || 1;

  return E.tmdbInfo(tmdbId, mediaType, 'en-US').then(function (tmdb) {
    if (!tmdb) return null;
    // Yalniz anime: TMDB turunde 16 (Animation) yoksa AniList ve __data.json
    // istekleri hic atilmaz (normal dizilerde bosuna 2-3 istek yapma).
    var g = tmdb.genres || [];
    if (g.length && g.indexOf(16) === -1) return null;
    return findMedia(tmdb).then(function (media) { return { tmdb: tmdb, media: media }; });
  }).then(function (ctx) {
    if (!ctx) return [];
    var slugs = slugList(ctx.tmdb, ctx.media);
    if (!slugs.length) return [];

    function trySlug(i) {
      if (i >= slugs.length) return Promise.resolve(null);
      return fetchEpisode(slugs[i], s, ep).then(function (root) {
        if (root && isMatch(root, ctx.tmdb, ctx.media)) return root;
        return trySlug(i + 1);
      });
    }

    return trySlug(0).then(function (root) {
      if (!root) return [];
      return buildStreams(root, s, ep);
    });
  }).catch(function () { return []; });
}

function buildStreams(root, season, episode) {
  var rr = root.requestResponse;
  var meta = rr.animeMeta || {};
  var epd = rr.episodeData || {};
  var files = epd.files || [];
  if (!files.length) return [];

  var slug = meta.slug || '';
  var cdn = String(root.CDN_LINK || root.DOWNLOAD_LINK || '').replace(/\/+$/, '') + '/';
  if (!slug || !cdn) return [];

  var seasonNo = (epd.season && epd.season.number) || season || 1;
  var epNo = epd.episodeNumber || episode || 1;
  var fansub = epd.fansub || {};
  var title = meta.english || meta.romaji || slug;

  var items = [];
  for (var i = 0; i < files.length; i++) {
    var f = files[i] || {};
    var m = String(f.file || '').match(/-(\d{3,4})p\./i);
    var res = m ? Number(m[1]) : 0;
    if (!f.file || res < 240) continue;
    items.push({ url: cdn + encodeURIComponent(slug) + '/' + seasonNo + '/' + f.file, res: res, size: f.size });
  }
  items.sort(function (a, b) { return b.res - a.res; });

  var out = [];
  for (var k = 0; k < items.length; k++) {
    var it = items[k];
    var q = E.qualityFromResolution(it.res);
    var sizeTxt = E.formatSize(it.size);
    var line1 = 'Ses: 🇯🇵' + (fansub.name ? '  •  Fansub: ' + fansub.name : '') + (fansub.is4K || it.res >= 2160 ? '  •  4K' : '');
    out.push(E.makeStream({
      providerId: P,
      name: 'OpenAnime ' + q,
      title: title + ' S' + seasonNo + 'E' + epNo + ' [' + q + (fansub.name ? ' • ' + fansub.name : '') + ']',
      url: it.url,
      quality: q,
      description: line1 + '\n' + q + (sizeTxt ? ' • ' + sizeTxt : ''),
      format: 'mp4',
      size: it.size,
      language: 'ja',
      headers: { 'User-Agent': E.UA, 'Referer': BASE + '/', 'Origin': BASE },
      subtitles: []
    }));
  }
  return out;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { getStreams: getStreams };
if (typeof globalThis !== 'undefined') globalThis.getStreams = getStreams;
