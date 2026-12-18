/* ---- SUREC OLCUMU (cihaz logu) ---- */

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
})();(function () {
  var __orig = (typeof getStreams === "function") ? getStreams : null;
  if (!__orig) return;
  function __wrap(a, b, c, d) {
    var t0 = Date.now();
    try { console.log("[SelcukFlix] BASLADI id=" + a + " " + b + " S" + c + "E" + d); } catch (e) {}
    return Promise.resolve(__orig(a, b, c, d)).then(function (l) {
      try { console.log("[SelcukFlix] BITTI " + (Date.now() - t0) + "ms akis=" + (l ? l.length : 0)); } catch (e) {}
      return l;
    }, function (err) {
      try { console.log("[SelcukFlix] HATA " + (Date.now() - t0) + "ms " + (err && err.message)); } catch (e) {}
      return [];
    });
  }
  getStreams = __wrap;
})();
/* ---- /SUREC OLCUMU ---- */

// providers/selcukflix.js
// Nuvio provider for selcukflix.app (pichive / NP_CONFIG player).
// Hermes uyumludur: async/await yoktur, sadece Promise zincirleri kullanilir.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36';
const TMDB_API_KEY = (typeof globalThis!=="undefined"&&globalThis.TMDB_API_KEY)||"";

const SELCUKFLIX_BASE = 'https://selcukflix.app';

/**
 * KESIN ZAMAN ASIMI: her ag istegi en fazla 3000 ms.
 * enel.js de ayni kurali kullaniyor (Q(2500)/Q(3000)/Q(4000)).
 * Cagiranlar 5000-9000 ms gecse bile burada 3000'e kirpilir.
 */
const NET_TIMEOUT = 1800;

/** Toplam is butcesi: takilsa bile 12 sn'den fazla surmez. */
const TOTAL_BUDGET_MS = 4000;

function clampTimeout(ms) {
  var v = Number(ms);
  if (!v || isNaN(v) || v <= 0) return NET_TIMEOUT;
  return v > NET_TIMEOUT ? NET_TIMEOUT : v;
}

const SELCUKFLIX_HEADERS = {
  'User-Agent': UA,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
  'Referer': SELCUKFLIX_BASE + '/'
};

// Eski data-pv akisi icin yedek oynaticilar
const PLAYER_BASES = ['https://play2.pilavyerplay.top', 'https://pilavyerplay.top'];

// Android / TV notu (Method C)
const PLAYBACK_NOTE = 'Android TV/telefonda takilma olursa Nuvio > Ayarlar > Oynatici: harici (mpv/VLC) secin.';

// Pichive playlist/altyazi uclari Cloudflare WAF arkasinda.
//
// Olculen kural: "masaustu tarayici" gorunumlu UA'lar (Chrome/Safari/Firefox)
// WAF tarafindan 403 ile reddediliyor; gercek Android/TV istemci UA'lari
// (Dalvik/okhttp/ExoPlayer/stagefright/VLC) 200 aliyor. Bu yuzden donusumlu
// denenecek UA listesi asagida; sira = deneme sirasi (dizibox.js deseni).
const UAS = [
  'Dalvik/2.1.0 (Linux; U; Android 11; BRAVIA 4K GB Build/PTT1.190515.001.S52)',
  'okhttp/4.9.2',
  'ExoPlayerLib/2.19.1',
  'stagefright/1.2 (Linux;Android 9)',
  'VLC/3.0.20 LibVLC/3.0.20'
];

// dizibox.js'teki tarayici UA'lari. Bu CDN'de daima 403 -> sadece referans
// amacli tutuluyor, rotasyonun sonunda denenir.
const UAS_BROWSER = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
];

// Rotasyon listesi: once calisan Android/TV UA'lari, sonra tarayici UA'lari.
const UA_ROTATION = UAS.concat(UAS_BROWSER);

// Geriye donuk uyumluluk: ilk (dogrulanmis) Android UA.
const STREAM_UA = UAS[0];

// NOT: Stream header'larinda artik Host / Connection / Accept-Encoding GONDERILMEZ.
// Bunlar tarayicida "yasakli header"dir (PC Nuvio yok sayar) ama Android/TV'deki
// native oynatici (ExoPlayer) aynen uygular -> segment host'u farkliysa sonsuz buffering.

function log(msg, extra) {
  try { console.log('[SelcukFlix] ' + msg, extra === undefined ? '' : extra); } catch (e) {}
}

// ---------- HTTP ----------
// fetch bazi pichive hostlarinda Cloudflare 403 alabilir. Node ortaminda
// (test.js) sirali header'li https istegi ile tekrar denenir.
function withTimeout(p, ms, fallback) {
  return new Promise(function (resolve) {
    var done = false;
    var t = null;
    var finish = function (v) {
      if (done) return;
      done = true;
      if (t !== null && typeof clearTimeout === 'function') { try { clearTimeout(t); } catch (e) {} }
      resolve(v);
    };
    if (typeof setTimeout === 'function') t = setTimeout(function () { finish(fallback); }, ms);
    Promise.resolve(p).then(finish, function () { finish(fallback); });
  });
}

/**
 * items'in TAMAMINI en fazla `limit` es zamanli isler.
 * poolFirst'ten farki: ilk sonucta DURMAZ, hepsini toplar.
 * Coklu oynatici karsilastirmasi icin bu sart (en iyi kalite sonda olabilir).
 */
function poolAll(items, limit, worker) {
  var list = (items || []).slice();
  var results = new Array(list.length);
  var next = 0;
  var active = 0;

  return new Promise(function (resolve) {
    if (!list.length) return resolve([]);

    function launch() {
      // Sabit limitli for: yalnizca bos slot kadar is baslatilir.
      var toStart = limit - active;
      for (var k = 0; k < toStart; k++) {
        if (next >= list.length) break;
        (function (idx) {
          active++;
          Promise.resolve()
            .then(function () { return worker(list[idx], idx); })
            .catch(function () { return null; })
            .then(function (v) {
              results[idx] = v;
              active--;
              if (next >= list.length && active === 0) return resolve(results);
              launch();
            });
        })(next);
        next++;
      }
      if (next >= list.length && active === 0) resolve(results);
    }

    launch();
  });
}

function delay(ms) {
  return new Promise(function (resolve) {
    if (typeof setTimeout === 'function' && ms > 0) setTimeout(resolve, ms);
    else resolve();
  });
}

// Verilen promise'lerden ilk "truthy" sonucu doner; hepsi bos donerse null.
function firstMatch(promises) {
  return new Promise(function (resolve) {
    var pending = promises.length;
    var done = false;
    if (!pending) return resolve(null);
    promises.forEach(function (p) {
      Promise.resolve(p).then(function (v) {
        if (!done && v) { done = true; resolve(v); }
      }).catch(function () {}).then(function () {
        pending--;
        if (!done && pending === 0) { done = true; resolve(null); }
      });
    });
  });
}

// items'i en fazla `limit` eszamanli olarak isler; ilk truthy sonuc kazanir.
function poolFirst(items, limit, worker) {
  return new Promise(function (resolve) {
    var idx = 0, active = 0, done = false;
    if (!items.length) return resolve(null);
    function next() {
      if (done) return;
      if (idx >= items.length) {
        if (active === 0) { done = true; resolve(null); }
        return;
      }
      var item = items[idx++];
      active++;
      Promise.resolve().then(function () { return worker(item); })
        .catch(function () { return null; })
        .then(function (v) {
          active--;
          if (done) return;
          if (v) { done = true; resolve(v); return; }
          next();
        });
    }
    for (var i = 0; i < limit && i < items.length; i++) next();
  });
}

function fetchText(url, headers, timeoutMs) {
  // Yalniz fetch: Node http/https katmani kaldirildi (Hermes uyumlu).
  var h = headers || SELCUKFLIX_HEADERS;
  var ms = clampTimeout(timeoutMs);
  if (typeof fetch !== 'function') return Promise.resolve(null);
  var ctl = null;
  try { if (typeof AbortController !== 'undefined') ctl = new AbortController(); } catch (e) { ctl = null; }
  var timer = null;
  if (ctl) timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, ms);
  var init = { headers: h };
  if (ctl) init.signal = ctl.signal;
  return fetch(url, init).then(function (r) {
    if (timer) { try { clearTimeout(timer); } catch (e) {} }
    if (!r || !r.ok) return null;
    return r.text();
  }).catch(function () {
    if (timer) { try { clearTimeout(timer); } catch (e) {} }
    return null;
  });
}
function postEmpty(url, headers, timeoutMs) {
  var ms = clampTimeout(timeoutMs);
  var h = headers || SELCUKFLIX_HEADERS;

  var viaFetch = function () {
    if (typeof fetch !== 'function') return Promise.resolve(null);
    var opts = { method: 'POST', headers: h };
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      try { opts.signal = AbortSignal.timeout(ms); } catch (e) {}
    }
    return fetch(url, opts).then(function (r) {
      if (!r || !r.ok) return null;
      return r.text();
    }).catch(function () { return null; });
  };

  return withTimeout(viaFetch(), ms + 400, null);
}

function fetchJson(url, headers, body, timeoutMs) {
  var ms = clampTimeout(timeoutMs);
  var h = Object.assign({}, headers || SELCUKFLIX_HEADERS, { 'Accept': 'application/json, text/plain, */*' });
  var opts = { headers: h };
  if (body) {
    opts.method = 'POST';
    opts.body = body;
  }
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    try { opts.signal = AbortSignal.timeout(ms); } catch (e) {}
  }
  var viaFetch = function () {
    if (typeof fetch !== 'function') return Promise.resolve(null);
    return fetch(url, opts).then(function (r) {
      if (!r || !r.ok) return null;
      return r.text().then(function (t) {
        try { return JSON.parse(t); } catch (e) { return null; }
      });
    }).catch(function () { return null; });
  };

  return withTimeout(viaFetch(), ms + 400, null);
}

// ---------- Baslik yardimcilari (dizibal.js ile ayni mantik) ----------
const TR_MAP = { 'ı': 'i', 'İ': 'i', 'ş': 's', 'Ş': 's', 'ğ': 'g', 'Ğ': 'g', 'ü': 'u', 'Ü': 'u', 'ö': 'o', 'Ö': 'o', 'ç': 'c', 'Ç': 'c' };

function foldTurkish(s) {
  let out = String(s || '').replace(/[ıİşŞğĞüÜöÖçÇ]/g, function (c) { return TR_MAP[c] || c; }).toLowerCase();
  try { out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
  return out;
}

function normalizeTitle(s) {
  return foldTurkish(s).replace(/[^a-z0-9]+/g, '');
}

// "Oak Caddesinin Sonu" -> "oak-caddesinin-sonu"
function slugify(s) {
  return foldTurkish(s)
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function hasLatin(s) {
  return /[a-zA-Z]/.test(foldTurkish(s));
}

function extractYear(v) {
  const m = String(v || '').match(/(19|20)\d{2}/);
  return m ? m[0] : null;
}

/* ==================================================================== */
/* ESLESTIRME KATMANI (fullhdfilmizlesene.js mantigi uyarlamasi)         */
/* ==================================================================== */
/* Eski kod yalnizca poster hash'ine veya "sayfada yil geciyor mu" gibi  */
/* cok zayif bir sinyale bakiyordu. Sayfadaki herhangi bir "2026"        */
/* (menu, oneri kartlari) alakasiz bir sayfayi kabul ettiriyordu.        */
/* Yeni katman: sayfadan KIMLIK (ad + yil + IMDb) cikarir, TMDB verisiyle*/
/* puanlar ve uyusmazsa adayi REDDEDER.                                  */

// Baslik metnindeki gurultu: "CIA 2. Sezon 5. Bölüm", "- Türkçe Dublaj",
// "izle", "(2026)" gibi ekler atilir; geriye temiz ad kalir.
// NOT: JavaScript'te \b siniri Turkce harfleri (ı, ş, ğ...) harf saymadigi icin
// "Altyazılı" gibi kelimeler duzgun silinmiyordu. Bu yuzden Turkce harfleri de
// kapsayan kendi sinir sinifimizi kullaniyoruz.
const TR_CHARS = '0-9A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû';

function noiseWordRe(words) {
  return new RegExp('(^|[^' + TR_CHARS + '])(?:' + words + ')(?![' + TR_CHARS + '])', 'gi');
}

const TITLE_NOISE_RE = [
  // "2. Sezon 5. Bölüm" / "Season 2 Episode 5"
  new RegExp('(^|[^' + TR_CHARS + '])\\d{1,3}\\s*\\.?\\s*(?:sezon|b[oö]l[üu]m|season|episode)(?![' + TR_CHARS + '])', 'gi'),
  new RegExp('(^|[^' + TR_CHARS + '])(?:sezon|b[oö]l[üu]m|season|episode)\\s*\\d{1,3}(?![' + TR_CHARS + '])', 'gi'),
  // yil (parantezli veya duz)
  /\(\s*(19|20)\d{2}\s*\)/g,
  noiseWordRe('t[üu]rk[çc]e|turkish|dublajl[ıi]|dublaj|dubbed'),
  noiseWordRe('altyaz[ıi]l[ıi]|altyaz[ıi]|subtitled|subbed'),
  noiseWordRe('full\\s*hd|fullhd|hd|4k|1080p|720p'),
  noiseWordRe('izlemek|[iİ]zle|hemen|t[ıi]kla|ka[çc][ıi]rma|ka[çc][ıi]r'),
  noiseWordRe('film|filmi|dizi|dizisi|movie|series'),
  noiseWordRe('ve|veya|[şŞ]imdi|[sS]imdi')
];

const NOISE_WORDS = {
  izle: 1, izlemek: 1, hd: 1, fullhd: 1, full: 1, turkce: 1, dublaj: 1, dublajli: 1,
  altyazi: 1, altyazili: 1, sezon: 1, bolum: 1, season: 1, episode: 1, film: 1,
  filmi: 1, dizi: 1, dizisi: 1, movie: 1, series: 1, '1080p': 1, '720p': 1, '4k': 1,
  selcukflix: 1, final: 1, hemen: 1, tikla: 1, ve: 1, veya: 1, simdi: 1
};

const STOP_WORDS = { the: 1, a: 1, an: 1, of: 1, and: 1, in: 1, on: 1, to: 1, for: 1, with: 1, ile: 1, ve: 1, bir: 1 };

function stripTags(s) {
  return decodeHtmlEntities(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function decodeHtmlEntities(t) {
  return String(t || '')
    .replace(/&#0*39;|&#x27;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&#038;|&amp;/g, '&')
    .replace(/&#8211;|&#8212;/g, '-')
    .replace(/&nbsp;/g, ' ');
}

function cleanTitleText(s) {
  let out = decodeHtmlEntities(stripTags(s));
  for (let i = 0; i < TITLE_NOISE_RE.length; i++) out = out.replace(TITLE_NOISE_RE[i], ' ');
  // Kenarlarda kalan noktalama/artik parcalari temizle
  const edge = '[^0-9A-Za-zÇĞİÖŞÜçğıöşü]+';
  return out
    .replace(/\(\s*\)/g, ' ')
    .replace(/[|–—]/g, ' ')
    .replace(new RegExp('^' + edge), '')
    .replace(new RegExp(edge + '$'), '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Anlamli kelime listesi (yil ve gurultu atilir). */
function tokensOf(s) {
  const parts = foldTurkish(cleanTitleText(s)).split(/[^a-z0-9]+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < parts.length && out.length < 24; i++) {
    const w = parts[i];
    if (w.length < 2) continue;
    if (/^\d+$/.test(w)) continue;
    if (NOISE_WORDS[w] || STOP_WORDS[w]) continue;
    if (out.indexOf(w) === -1) out.push(w);
  }
  return out;
}

/** 100 = birebir, 90 = ayni kelimeler, 45/35 = tek kelime farki, 0 = alakasiz. */
function titleScore(candidate, target) {
  const a = normalizeTitle(cleanTitleText(candidate));
  const b = normalizeTitle(cleanTitleText(target));
  if (!a || !b) return 0;
  if (a === b) return 100;

  const ac = tokensOf(candidate);
  const bc = tokensOf(target);
  if (!bc.length) return 0;

  let missing = 0, extra = 0, i;
  for (i = 0; i < bc.length; i++) if (ac.indexOf(bc[i]) === -1) missing++;
  for (i = 0; i < ac.length; i++) if (bc.indexOf(ac[i]) === -1) extra++;

  if (missing === 0 && extra === 0) return 90;
  if (missing === 0 && extra === 1) return 45;
  if (missing === 1 && extra === 0) return 35;
  if (missing === 0 && extra >= 2) return 20;

  let hits = 0;
  for (i = 0; i < bc.length; i++) if (ac.indexOf(bc[i]) !== -1) hits++;
  if (bc.length && hits / bc.length >= 0.75 && extra <= 1) return 30;
  return 0;
}

/** Yil farki: 0 ayni, 1 = ±1, 9 = uyusmaz, -1 = bilinmiyor. */
function yearDiff(a, b) {
  if (!a || !b) return -1;
  return Math.abs(Number(a) - Number(b));
}

/**
 * URL slug'indan kimlik cikarir.
 *   "/film/hope-2026-42/izle" -> { base:"hope", year:"2026", num:42, slug:"hope-2026-42" }
 *   "/film/the-invite/izle"   -> { base:"the-invite", year:null, num:null }
 * Sitenin kalici sayfa adi bu; yil parcasi site tarafindan ATANDIGI icin
 * basliktan okunan yildan daha guvenilirdir.
 */
function parseSlugMeta(url) {
  const out = { base: '', year: null, num: null, slug: '' };
  const m = String(url || '').match(/\/(?:film|movie|dizi|series)\/([a-z0-9][a-z0-9-]*)/i);
  if (!m) return out;

  let slug = m[1];
  out.slug = slug;

  // sonda "-YYYY-NN" var mi?
  const ym = slug.match(/^(.*?)-(20\d{2}|19\d{2})-(\d{1,6})$/);
  if (ym) {
    out.base = ym[1];
    out.year = ym[2];
    out.num = parseInt(ym[3], 10);
    return out;
  }
  // sadece "-YYYY" ile bitiyorsa
  const ym2 = slug.match(/^(.*?)-(20\d{2}|19\d{2})$/);
  if (ym2) {
    out.base = ym2[1];
    out.year = ym2[2];
    return out;
  }

  out.base = slug;
  return out;
}

/**
 * Eslestirmede kullanilacak KANONIK basliklar.
 * Sitenin slug'i INGILIZCE adla uretiliyor ("hope-2026-42", "the-invite").
 * TMDB'nin yerel (tr-TR) adi ise tamamen baska filmlerle cakisebiliyor
 * (orn. Hope 2026 icin tr-TR adi "Umut" -> sitede alakasiz bir Turk filmi).
 * Bu yuzden once en-US adi, sonra orijinal ad, en son yerel ad kullanilir.
 */
function canonicalTitles(tmdb) {
  const out = [];
  const push = function (v) {
    const t = String(v || '').trim();
    if (!t || !hasLatin(t)) return;
    if (out.some(function (x) { return normalizeTitle(x) === normalizeTitle(t); })) return;
    out.push(t);
  };
  push(tmdb && tmdb.enTitle);
  push(tmdb && tmdb.originalTitle);
  return out;
}

/** Tum basliklar (yerel dahil) - yalnizca kanonik ad YOKSA kullanilir. */
function allTitles(tmdb) {
  const out = [];
  const push = function (v) {
    const t = String(v || '').trim();
    if (!t) return;
    if (out.some(function (x) { return normalizeTitle(x) === normalizeTitle(t); })) return;
    out.push(t);
  };
  push(tmdb && tmdb.trTitle);
  push(tmdb && tmdb.enTitle);
  push(tmdb && tmdb.originalTitle);
  (tmdb && tmdb.titles || []).forEach(push);
  return out;
}

/** Bir baslik kumesine karsi en iyi skor. */
function scoreAgainst(candidate, list) {
  let best = 0;
  for (let i = 0; i < (list || []).length; i++) best = Math.max(best, titleScore(candidate, list[i]));
  return best;
}

function metaTitles(tmdb) {
  if (!tmdb) return [];
  const list = [];
  const push = function (v) {
    const t = String(v || '').trim();
    if (!t) return;
    if (!list.some(function (x) { return normalizeTitle(x) === normalizeTitle(t); })) list.push(t);
  };
  push(tmdb.trTitle);
  push(tmdb.originalTitle);
  push(tmdb.enTitle);
  (tmdb.titles || []).forEach(push);
  return list;
}

function bestTitleScore(candidate, tmdb) {
  let best = 0;
  const list = metaTitles(tmdb);
  for (let i = 0; i < list.length; i++) best = Math.max(best, titleScore(candidate, list[i]));
  return best;
}

/**
 * Sayfadan kimlik cikarir.
 * Oncelik: JSON-LD (Movie/TVSeries/TVEpisode) -> meta description -> <title> -> <h1>.
 * IMDb kimligi YALNIZCA sayfa ust gorselinden alinir; sayfadaki diger tt'ler
 * oneri kartlarina aittir ve YANLIS eslesmeye yol acar.
 */
function extractPageIdentity(html) {
  const text = String(html || '');
  const id = {
    names: [], year: null, yearSource: null, ldYear: null, imdbId: null, ldType: null,
    isEpisode: false, selcukId: null, contentUrl: null,
    slug: '', slugBase: '', urlYear: null, urlNum: null
  };

  const addName = function (v) {
    const c = cleanTitleText(v);
    if (!c || c.length < 2) return;

    const push = function (x) {
      const t = cleanTitleText(x);
      if (!t || t.length < 2) return;
      if (id.names.some(function (y) { return normalizeTitle(y) === normalizeTitle(t); })) return;
      id.names.push(t);
    };

    // "The Invite(Davet)" -> "The Invite" + "Davet"
    // (kenar temizligi kapanis parantezini atabildigi icin ')' opsiyonel)
    const paren = c.match(/^([^(]+)\(\s*([^)]+?)\s*\)?$/);
    if (paren) { push(paren[1]); push(paren[2]); return; }

    // "The Invite - Davet" -> iki parca (yalnizca 2 parcaysa)
    const parts = c.split(/\s+[-–—]\s+/);
    if (parts.length === 2) { push(parts[0]); push(parts[1]); return; }

    push(c);
  };

  // 1) JSON-LD: en yapisal kaynak
  const blocks = text.match(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (let i = 0; i < blocks.length && i < 8; i++) {
    const inner = blocks[i].replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '');
    let j = null;
    try { j = JSON.parse(inner); } catch (e) { continue; }
    const type = String((j && j['@type']) || '');
    if (!/Movie|TVSeries|TVShow|TVEpisode|CreativeWork/i.test(type)) continue;

    id.ldType = type;
    // Bolum sayfalarinda datePublished = BOLUMUN yayin tarihi (dizinin baslangic
    // yili degil). Bu yuzden bolumlerde yil, dizi yili sanilip yanlis ret
    // verilmesin: isEpisode bayragi ile yil kontrolu gevsetilir.
    if (/TVEpisode/i.test(type)) id.isEpisode = true;
    addName(j.name);
    addName(j.alternateName);
    const date = j.datePublished || j.dateCreated || '';
    const y = extractYear(date);
    // NOT: Bu tarih cogu zaman SITEYE EKLENME tarihidir (Dark Knight: 2024, film 2008).
    // Bu yuzden yalnizca SON CARE olarak kullanilir; diger kaynaklar bunu ezer.
    if (y && !id.ldYear) id.ldYear = y;
  }

  // 2) meta description: "CIA 2026 (Suç, Dram) ..." / "The Dark Knight 2008 yapımı ..."
  //    "YYYY yapımı/yapimi" EN GUVENILIR yil kaynagidir: sitenin kendi beyanidir.
  //    (JSON-LD datePublished ise sayfanin SITEYE EKLENME tarihidir; Dark Knight
  //     icin 2024 donuyor ama film 2008. Bu yuzden ld tarihi son care.)
  const md = text.match(/name="description"\s+content="([^"]*)"/i);
  if (md) {
    const body = decodeHtmlEntities(md[1]);
    const madeIn = body.match(/(19|20)\d{2}\s*yap[ıi]m[ıi]/i);
    if (madeIn) {
      id.year = extractYear(madeIn[0]);
      id.yearSource = 'meta-yapimi';
    } else {
      const y = extractYear(body);
      if (y && !id.year) { id.year = y; id.yearSource = 'meta'; }
    }
    // yil oncesindeki ad kismi genelde basliktir
    const head = body.split(/\b(19|20)\d{2}\b/)[0];
    if (head && head.length >= 2 && head.length <= 90) addName(head.replace(/\bizle\b\.?\s*$/i, ''));
  }

  // 2b) Site RSC slot verisi: "mjYear":"2010" (film/dizi yili; JSON-LD tarihi site-ekleme tarihidir)
  if (!id.year) {
    const mj = text.match(/mjYear[^0-9]{0,16}((?:19|20)\d{2})/);
    if (mj) { id.year = Number(mj[1]); id.yearSource = 'mjYear'; }
  }

  // 3) <title>
  const t = text.match(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i);
  if (t) {
    addName(t[1]);
    if (!id.year) {
      const y = extractYear(t[1]);
      if (y) { id.year = y; id.yearSource = 'title'; }
    }
  }

  // 4) og:title
  const og = text.match(/property=["']og:title["'][^>]*content=["']([^"']{0,200})["']/i);
  if (og) addName(og[1]);

  // 5) <h1> (varsa)
  const h1 = text.match(/<h1[^>]*>([\s\S]{0,250}?)<\/h1>/i);
  if (h1) addName(h1[1]);

  // 6) IMDb: YALNIZCA sayfa ust gorselinden (oneriler degil)
  const imgM = text.match(/src="(https:\/\/file\.macellan\.online[^"]*tt\d{6,9}[^"]*)"/i) ||
               text.match(/src="([^"]*tt\d{6,9}[^"]*)"[^>]*aspect-video/i);
  if (imgM) {
    const tt = imgM[1].match(/tt\d{6,9}/);
    if (tt) id.imdbId = tt[0];
  }

  // 7) __NEXT_DATA__: site ici id + kanonik icerik yolu (yalnizca bilgi amacli)
  const nd = text.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (nd) {
    try {
      const d = JSON.parse(nd[1]);
      const pp = d && d.props && d.props.pageProps;
      if (pp) {
        if (pp.id) id.selcukId = String(pp.id);
        if (pp.contentUrl) id.contentUrl = String(pp.contentUrl);
      }
    } catch (e) {}
  }

  // 8) URL SLUG KIMLIGI: "/film/hope-2026-42/izle" -> year 2026, num 42
  //    Sitenin kalici yili bu; basliktaki yildan daha guvenilir.
  const canonicalUrl = (text.match(/property=["']og:url["'][^>]*content=["']([^"']+)["']/i) || [])[1] ||
    (id.contentUrl ? '/' + id.contentUrl : '');
  const slugMeta = parseSlugMeta(canonicalUrl);
  if (slugMeta.slug) {
    id.slug = slugMeta.slug;
    id.slugBase = slugMeta.base;
    id.urlYear = slugMeta.year;
    id.urlNum = slugMeta.num;
    // URL yili, basliktan okunan yili EZER (site bu yili slug'a yazmis).
    if (id.urlYear) { id.year = id.urlYear; id.yearSource = 'url'; }
    // Slug'in taban adi da bir kimlik kaynagidir ("hope").
    addName(slugMeta.base.replace(/-/g, ' '));
  }

  // 9) SON CARE: JSON-LD tarihi (siteye eklenme tarihi olabilir).
  if (!id.year && id.ldYear) { id.year = id.ldYear; id.yearSource = 'ld+json'; }

  return id;
}

/**
 * Kimlik sayfasi TMDB hedefiyle uyusuyor mu? (DENGELI)
 *
 * Iki ugru birlikte korur:
 *  - The Dark Knight gibi dogru filmler KACMAZ (yil artik "YYYY yapımı"dan
 *    okunuyor; JSON-LD'nin siteye eklenme tarihi kullanilmiyor).
 *  - "Hope 2026" yerine 2024 Hope'u veya alakasiz "Umut"u GETIRMEZ.
 *
 * Kural:
 *  1) IMDb birebir -> KABUL.
 *  2) Isim skoru KANONIK adlardan (en-US / orijinal) hesaplanir; yerel ad tek
 *     basina yetmez (tr "Umut" -> sitede baska bir Turk filmi).
 *  3) Yil kapisi: iki taraf da biliniyorsa |fark| > 1 -> RED.
 *  4) Esikler: 90+ her zaman; 45+ yil uyusurken; 30+ yil birebirken.
 *  5) URL slug'i kanonik adla BIREBIR ise guclu sinyal (100).
 */
function pageMatchesMeta(identity, tmdb) {
  if (!identity) return false;

  // 1) IMDb birebir
  if (identity.imdbId && tmdb && tmdb.imdbId && identity.imdbId === tmdb.imdbId) return true;

  const canon = canonicalTitles(tmdb);
  const every = allTitles(tmdb);

  const probes = (identity.names || []).slice();
  if (identity.slugBase) probes.push(identity.slugBase.replace(/-/g, ' '));
  if (!probes.length) return false;

  // Slug birebir eslesmesi (site slug'i orijinal addan uretilir)
  const slugNorm = normalizeTitle(identity.slugBase || '');
  let slugExact = false;
  if (slugNorm) {
    const refList = canon.length ? canon : every;
    for (let k = 0; k < refList.length; k++) {
      if (normalizeTitle(refList[k]) === slugNorm) { slugExact = true; break; }
    }
  }

  // Isim skoru: kanonik adlar once
  let bestCanon = 0, bestAny = 0;
  for (let i = 0; i < probes.length; i++) {
    if (canon.length) bestCanon = Math.max(bestCanon, scoreAgainst(probes[i], canon));
    bestAny = Math.max(bestAny, scoreAgainst(probes[i], every));
  }

  const score = canon.length ? Math.max(bestCanon, slugExact ? 100 : 0)
    : Math.max(bestAny, slugExact ? 100 : 0);

  if (score <= 0) return false;

  const yd = yearDiff(identity.year, tmdb && tmdb.year);

  // Bolum sayfasi: yil bolumun yayin yili -> ad yeterli
  if (identity.isEpisode) return score >= 60;

  // 3) YIL KAPISI: iki taraf da biliniyorsa 1'den fazla fark -> RED
  if (yd > 1) return false;

  // 4) Esikler
  if (score >= 90) return true;
  if (score >= 45) return true;
  if (yd === 0 && score >= 30) return true;

  return false;
}

/** Kimlikten log icin kisa ozet. */
function identityLabel(identity) {
  if (!identity) return '?';
  return (identity.names && identity.names[0] ? identity.names[0] : '?') +
    ' (' + (identity.year || '?') + ')' + (identity.imdbId ? ' ' + identity.imdbId : '');
}

/** Sayfayi kimlik dogrulamasindan gecirir. */
function verifyPage(url, html, tmdb) {
  if (!html) return null;
  const identity = extractPageIdentity(html);
  const shortUrl = String(url).replace(SELCUKFLIX_BASE, '');

  if (!pageMatchesMeta(identity, tmdb)) {
    log('KIMLIK UYUSMUYOR, atlandi: ' + shortUrl + ' | sayfa: ' + identityLabel(identity));
    return null;
  }

  log('kimlik dogrulandi: ' + shortUrl + ' | ' + identityLabel(identity));
  return { url: url, html: html, identity: identity };
}

function stripHash(p) {
  return String(p || '').replace(/^\//, '').replace(/\.[a-zA-Z0-9]+$/, '');
}

function absUrl(href, base) {
  var raw = String(href || '').trim();
  if (!raw) return null;
  if (raw.indexOf('//') === 0) return 'https:' + raw;
  if (/^https?:\/\//i.test(raw)) return raw;
  var b = String(base || SELCUKFLIX_BASE).replace(/\/+$/, '');
  return b + (raw.charAt(0) === '/' ? '' : '/') + raw;
}

function originOf(u) {
  var m = String(u || '').match(/^(https?:\/\/[^/]+)/i);
  return m ? m[1] : SELCUKFLIX_BASE;
}

function cleanUrl(u) {
  return String(u || '')
    .replace(/\\u0026/g, '&')
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&')
    .trim();
}

// ---------- Argumanlar ----------
function parseArgs(a, b, c, d) {
  let tmdbId = a, mediaType = b, season = c, episode = d;

  if (a && typeof a === 'object' && !Array.isArray(a)) {
    tmdbId = a.id || a.tmdbId || a.rawTmdbId || a.imdbId || '';
    mediaType = a.type || a.mediaType || a.rawMediaType;
    season = a.season !== undefined ? a.season : (a.seasonNum !== undefined ? a.seasonNum : a.rawSeasonNum);
    episode = a.episode !== undefined ? a.episode : (a.episodeNum !== undefined ? a.episodeNum : a.rawEpisodeNum);
  } else if (b === 'movie' || b === 'series' || b === 'tv') {
    // (tmdbId, mediaType, season, episode)
  } else if (a === 'movie' || a === 'series' || a === 'tv') {
    tmdbId = b; mediaType = a;
  }

  let id = String(tmdbId || '').trim();
  if (id.toLowerCase().indexOf('tmdb:') === 0) id = id.slice(5);
  const parts = id.split(':');
  if (['series', 'tv', 'show', 'dizi'].indexOf(parts[0]) !== -1) { parts.shift(); mediaType = 'tv'; }
  else if (['movie', 'film'].indexOf(parts[0]) !== -1) { parts.shift(); mediaType = 'movie'; }
  if (parts.length >= 3) {
    const ps = parseInt(parts[1], 10), pe = parseInt(parts[2], 10);
    if (!isNaN(ps)) season = ps;
    if (!isNaN(pe)) episode = pe;
  }

  const mt = String(mediaType || '').toLowerCase();
  const isMovie = mt === 'movie' || mt === 'film';
  const s = parseInt(season, 10);
  const e = parseInt(episode, 10);

  return { tmdbId: parts[0].trim(), isMovie: isMovie, season: isNaN(s) ? 1 : s, episode: isNaN(e) ? 1 : e };
}

// ---------- ORTAK TMDB CACHE (globalThis — saglayicilar arasi paylasimli) ----------
/*
 * Sorun: her saglayici kendi icinde TMDB'ye istek atiyordu (her aramada 0.5-1 sn ek).
 * Cozum: TMDB yanitlari globalThis.__TMDB_CACHE__ uzerinde tutulur. Ayni film/dizi
 * ikinci kez arandiginda TMDB'ye HIC istek atilmaz; veri dogrudan hafizadan gelir.
 *
 * Neden globalThis: Nuvio saglayici modulunu her cagride yeniden yukleyebiliyor;
 * modul seviyesindeki bir nesne o durumda sifirlanir. globalThis ayni surecte yasar,
 * boylece bir saglayicinin cektigi veriyi digerleri de kullanir.
 *
 * Anahtar bicimi: movie:{id} / tv:{id}   (id = TMDB sayisal kimligi veya tt-kimlik)
 * TTL: 6 saat — TMDB basliklari nadiren degisir.
 * Bos sonuc (null) YAZILMAZ: gecici TMDB hatasi kalici hale gelmesin.
 */
const TMDB_CACHE_TTL = 6 * 60 * 60 * 1000;
const TMDB_CACHE_MAX = 300;

function getTmdbCache() {
  var g = (typeof globalThis !== 'undefined' && globalThis) ||
          (typeof globalThis !== 'undefined' && globalThis) ||
          (typeof window !== 'undefined' && window) || {};
  if (!g.__TMDB_CACHE__ || typeof g.__TMDB_CACHE__ !== 'object') {
    g.__TMDB_CACHE__ = {};
  }
  return g.__TMDB_CACHE__;
}

/** Ayni anda gelen istekleri tekillestirir (iki saglayici paralel sorarsa 1 istek). */
function getTmdbPending() {
  var g = (typeof globalThis !== 'undefined' && globalThis) ||
          (typeof globalThis !== 'undefined' && globalThis) ||
          (typeof window !== 'undefined' && window) || {};
  if (!g.__TMDB_CACHE_PENDING__ || typeof g.__TMDB_CACHE_PENDING__ !== 'object') {
    g.__TMDB_CACHE_PENDING__ = {};
  }
  return g.__TMDB_CACHE_PENDING__;
}

function tmdbCacheKey(tmdbId, isMovie) {
  var id = String(tmdbId || '').replace(/^tmdb:/i, '').trim().toLowerCase();
  return (isMovie ? 'movie' : 'tv') + ':' + id;
}

function tmdbCacheGet(key) {
  var store = getTmdbCache();
  var hit = store[key];
  if (!hit) return null;
  if (!hit.t || (Date.now() - hit.t) > TMDB_CACHE_TTL) {
    try { delete store[key]; } catch (e) {}
    return null;
  }
  return hit.v || null;
}

function tmdbCacheSet(key, value) {
  if (!value) return value;          // bos sonuc yazilmaz
  var store = getTmdbCache();
  try {
    var keys = Object.keys(store);
    if (keys.length >= TMDB_CACHE_MAX) {
      // En eski kaydi at (sabit is, kucuk liste).
      var oldest = keys[0];
      for (var i = 1; i < keys.length; i++) {
        if ((store[keys[i]].t || 0) < (store[oldest].t || 0)) oldest = keys[i];
      }
      delete store[oldest];
    }
    store[key] = { t: Date.now(), v: value };
  } catch (e) {}
  return value;
}

/**
 * IMDb kimligiyle (tt...) gelen istekte, ayni icerik daha once SAYISAL kimlikle
 * cachelenmis olabilir. Ag istegi yapmadan bu kaydi bulur (≤300 kayit, sabit is).
 */
function tmdbCacheFindByImdb(imdbId, isMovie) {
  var want = String(imdbId || '').trim().toLowerCase();
  if (!want) return null;
  var prefix = (isMovie ? 'movie:' : 'tv:');
  var store = getTmdbCache();
  var keys = Object.keys(store);
  var now = Date.now();
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (k.indexOf(prefix) !== 0) continue;
    var e = store[k];
    if (!e || !e.v) continue;
    if (!e.t || (now - e.t) > TMDB_CACHE_TTL) continue;
    if (String(e.v.imdbId || '').trim().toLowerCase() === want) return e.v;
  }
  return null;
}

/** Cache'ten donen nesne paylasilmasin: diziler kopyalanir (cagiran degistirebilir). */
function cloneTmdbData(v) {
  if (!v || typeof v !== 'object') return v;
  return {
    titles: (v.titles || []).slice(),
    hashes: (v.hashes || []).slice(),
    year: v.year,
    tmdbId: v.tmdbId,
    imdbId: v.imdbId,
    trTitle: v.trTitle,
    originalTitle: v.originalTitle,
    enTitle: v.enTitle
  };
}

// ---------- TMDB ----------
function tmdbGet(path) {
  const sep = path.indexOf('?') === -1 ? '?' : '&';
  const opts = {};
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    try { opts.signal = AbortSignal.timeout(3000); } catch (e) {}
  }
  return fetch('https://api.themoviedb.org/3/' + path + sep + 'api_key=' + TMDB_API_KEY, opts)
    .then(function (r) { return r.ok ? r.json() : null; })
    .catch(function () { return null; });
}

/**
 * HIZLI YOL: yalnizca IMDb kimligi (tek, kucuk istek: /external_ids).
 * Eskiden her aramada once agir tr-TR istegi (images + alternative_titles),
 * SONRA en-US istegi (seri) bekleniyordu. IMDb ile arama icin basliklar,
 * poster hash'leri vs. gerekmez. Sonuc 6 saat cache'lenir (ayni dizinin
 * diger bolumlerinde TMDB'ye hic gidilmez).
 */
function fastImdbId(tmdbId, isMovie) {
  var cleanId = String(tmdbId || '').replace(/^tmdb:/i, '').trim();
  if (/^tt\d+$/i.test(cleanId)) return Promise.resolve(cleanId);

  var type = isMovie ? 'movie' : 'tv';
  var ckey = 'tmdb2imdb:' + type + ':' + cleanId;
  var hit = cacheGet(STORES.match, ckey);
  if (hit) return Promise.resolve(hit);

  var full = tmdbCacheGet(tmdbCacheKey(cleanId, isMovie));
  if (full && full.imdbId) {
    cacheSet(STORES.match, ckey, full.imdbId);
    return Promise.resolve(full.imdbId);
  }

  return tmdbGet(type + '/' + cleanId + '/external_ids').then(function (d) {
    var id = d && d.imdb_id ? String(d.imdb_id) : null;
    if (id && /^tt\d+$/i.test(id)) { cacheSet(STORES.match, ckey, id); return id; }
    return null;
  });
}

function getTMDBData(tmdbId, isMovie) {
  const cleanId = String(tmdbId).replace('tmdb:', '').trim();
  const type = isMovie ? 'movie' : 'tv';
  const cacheKey = tmdbCacheKey(cleanId, isMovie);

  // 1) ORTAK CACHE — varsa TMDB'ye HIC istek atilmaz.
  var hit = tmdbCacheGet(cacheKey);
  if (hit) {
    log('[TMDB_CACHE] Okundu: HIT ' + cacheKey);
    return Promise.resolve(cloneTmdbData(hit));
  }

  // 2) Bu anahtar icin istek zaten ucta ise ayni Promise'i paylas.
  var pending = getTmdbPending();
  if (pending[cacheKey]) {
    log('[TMDB_CACHE] Okundu: HIT (bekleyen istek) ' + cacheKey);
    return pending[cacheKey].then(cloneTmdbData, function () { return null; });
  }

  // 3) tt-kimlikle gelindi: ayni icerik sayisal kimlikle cachelenmis olabilir.
  //    Ag istegi YAPMADAN mevcut kaydi bul (Nuvio bazen imdbId veriyor).
  if (cleanId.indexOf('tt') === 0) {
    var byImdb = tmdbCacheFindByImdb(cleanId, isMovie);
    if (byImdb) {
      log('[TMDB_CACHE] Okundu: HIT (imdb eslesmesi) ' + cacheKey);
      tmdbCacheSet(cacheKey, byImdb);
      return Promise.resolve(cloneTmdbData(byImdb));
    }
  }

  log('[TMDB_CACHE] Yazildi: MISS ' + cacheKey);

  const idPromise = cleanId.indexOf('tt') === 0
    ? tmdbGet('find/' + cleanId + '?external_source=imdb_id').then(function (d) {
        const item = d && (isMovie ? (d.movie_results && d.movie_results[0]) : (d.tv_results && d.tv_results[0]));
        return item ? item.id : null;
      })
    : Promise.resolve(cleanId);

  const task = idPromise.then(function (realId) {
    if (!realId) return null;
    // en-US istegi tr-TR sonucuna BAGLI DEGIL: ayni anda baslatilir (seri -> paralel).
    const enReq = tmdbGet(type + '/' + realId + '?language=en-US&append_to_response=external_ids');
    return tmdbGet(type + '/' + realId +
      '?language=tr-TR&append_to_response=images,alternative_titles,external_ids&include_image_language=en,tr,ja,null')
      .then(function (d) {
        if (!d) return null;

        const titles = [];
        const add = function (v) {
          if (v && typeof v === 'string' && titles.indexOf(v.trim()) === -1) titles.push(v.trim());
        };
        add(d.name); add(d.title); add(d.original_name); add(d.original_title);
        const alts = (d.alternative_titles && (d.alternative_titles.results || d.alternative_titles.titles)) || [];
        for (let i = 0; i < alts.length && titles.length < 12; i++) add(alts[i].title);

        const hashes = [];
        const addHash = function (p) { const h = stripHash(p); if (h && hashes.indexOf(h) === -1) hashes.push(h); };
        addHash(d.poster_path); addHash(d.backdrop_path);
        if (d.images) {
          (d.images.posters || []).slice(0, 25).forEach(function (x) { addHash(x.file_path); });
          (d.images.backdrops || []).slice(0, 25).forEach(function (x) { addHash(x.file_path); });
        }

        const trTitle = d.title || d.name || null;
        const originalTitle = d.original_title || d.original_name || null;

        // EN AD AYRI ISTEKLE ALINIR.
        // Neden: umut/hope vakasi. TMDB'de tr-TR adi "Umut" olabiliyor ve site
        // "umut" slug'inda TAMAMEN BASKA bir Turk filmi barindirabiliyor.
        // Sitenin kanonik slug'i ise INGILIZCE ad ("hope-2026-42").
        // Bu yuzden en-US basligi olmadan eslestirme yapilmaz.
        return enReq
          .then(function (en) {
            const enTitle = (en && (en.title || en.name)) || null;
            const imdbId = (d.external_ids && d.external_ids.imdb_id) ||
              (en && en.external_ids && en.external_ids.imdb_id) ||
              d.imdb_id || (cleanId.indexOf('tt') === 0 ? cleanId : null) || null;

            if (enTitle) add(enTitle);

            return {
              titles: titles,
              hashes: hashes,
              year: extractYear(d.first_air_date || d.release_date),
              tmdbId: realId,
              imdbId: imdbId,
              trTitle: trTitle,
              originalTitle: originalTitle,
              enTitle: enTitle
            };
          }, function () {
            return {
              titles: titles,
              hashes: hashes,
              year: extractYear(d.first_air_date || d.release_date),
              tmdbId: realId,
              imdbId: (d.external_ids && d.external_ids.imdb_id) || d.imdb_id ||
                (cleanId.indexOf('tt') === 0 ? cleanId : null) || null,
              trTitle: trTitle,
              originalTitle: originalTitle,
              enTitle: null
            };
          });
      });
  });

  // 4) Sonucu yaz: ham anahtar + (tt ile gelindiyse) sayisal TMDB kimligi.
  //    Boylece bir saglayici tt-kimlik, digeri sayisal kimlik kullansa da tek istek olur.
  //    pending[cacheKey] burada set edilir: ayni anda gelen istekler tek Promise paylasir.
  const finalTask = task.then(function (data) {
    delete pending[cacheKey];
    if (!data) return null;

    tmdbCacheSet(cacheKey, data);
    if (data.tmdbId && String(data.tmdbId) !== cleanId) {
      tmdbCacheSet(tmdbCacheKey(data.tmdbId, isMovie), data);
    }
    return cloneTmdbData(data);
  }, function (err) {
    delete pending[cacheKey];
    return null;
  });

  pending[cacheKey] = finalTask;
  return finalTask;
}

// ---------- JSON / HTML ayiklama ----------
function extractJsonObject(text, start) {
  var depth = 0, inStr = false, esc = false;
  var limit = Math.min(text.length, start + 300000);
  for (var i = start; i < limit; i++) {
    var ch = text.charAt(i);
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
    } else {
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return text.slice(start, i + 1);
      }
    }
  }
  return null;
}

/* ============ SHA-512 / HMAC-SHA512 / PBKDF2 (saf JS, Hermes uyumlu) ============
 * selcukflix oynaticisi: PBKDF2-SHA512(password="k", salt, 999, 32) -> AES-256-CBC.
 * Node crypto ile 11/11 dogrulandi; PBKDF2(999 iter, 256B salt) ~9 ms.
 */
var SL_K = [
  0x428a2f98,0xd728ae22,0x71374491,0x23ef65cd,0xb5c0fbcf,0xec4d3b2f,0xe9b5dba5,0x8189dbbc,
  0x3956c25b,0xf348b538,0x59f111f1,0xb605d019,0x923f82a4,0xaf194f9b,0xab1c5ed5,0xda6d8118,
  0xd807aa98,0xa3030242,0x12835b01,0x45706fbe,0x243185be,0x4ee4b28c,0x550c7dc3,0xd5ffb4e2,
  0x72be5d74,0xf27b896f,0x80deb1fe,0x3b1696b1,0x9bdc06a7,0x25c71235,0xc19bf174,0xcf692694,
  0xe49b69c1,0x9ef14ad2,0xefbe4786,0x384f25e3,0x0fc19dc6,0x8b8cd5b5,0x240ca1cc,0x77ac9c65,
  0x2de92c6f,0x592b0275,0x4a7484aa,0x6ea6e483,0x5cb0a9dc,0xbd41fbd4,0x76f988da,0x831153b5,
  0x983e5152,0xee66dfab,0xa831c66d,0x2db43210,0xb00327c8,0x98fb213f,0xbf597fc7,0xbeef0ee4,
  0xc6e00bf3,0x3da88fc2,0xd5a79147,0x930aa725,0x06ca6351,0xe003826f,0x14292967,0x0a0e6e70,
  0x27b70a85,0x46d22ffc,0x2e1b2138,0x5c26c926,0x4d2c6dfc,0x5ac42aed,0x53380d13,0x9d95b3df,
  0x650a7354,0x8baf63de,0x766a0abb,0x3c77b2a8,0x81c2c92e,0x47edaee6,0x92722c85,0x1482353b,
  0xa2bfe8a1,0x4cf10364,0xa81a664b,0xbc423001,0xc24b8b70,0xd0f89791,0xc76c51a3,0x0654be30,
  0xd192e819,0xd6ef5218,0xd6990624,0x5565a910,0xf40e3585,0x5771202a,0x106aa070,0x32bbd1b8,
  0x19a4c116,0xb8d2d0c8,0x1e376c08,0x5141ab53,0x2748774c,0xdf8eeb99,0x34b0bcb5,0xe19b48a8,
  0x391c0cb3,0xc5c95a63,0x4ed8aa4a,0xe3418acb,0x5b9cca4f,0x7763e373,0x682e6ff3,0xd6b2b8a3,
  0x748f82ee,0x5defb2fc,0x78a5636f,0x43172f60,0x84c87814,0xa1f0ab72,0x8cc70208,0x1a6439ec,
  0x90befffa,0x23631e28,0xa4506ceb,0xde82bde9,0xbef9a3f7,0xb2c67915,0xc67178f2,0xe372532b,
  0xca273ece,0xea26619c,0xd186b8c7,0x21c0c207,0xeada7dd6,0xcde0eb1e,0xf57d4f7f,0xee6ed178,
  0x06f067aa,0x72176fba,0x0a637dc5,0xa2c898a6,0x113f9804,0xbef90dae,0x1b710b35,0x131c471b,
  0x28db77f5,0x23047d84,0x32caab7b,0x40c72493,0x3c9ebe0a,0x15c9bebc,0x431d67c4,0x9c100d4c,
  0x4cc5d4be,0xcb3e42b6,0x597f299c,0xfc657e2a,0x5fcb6fab,0x3ad6faec,0x6c44198c,0x4a475817
];

function slSha512(bytes) {
  var H = new Int32Array([
    0x6a09e667,0xf3bcc908,0xbb67ae85,0x84caa73b,0x3c6ef372,0xfe94f82b,0xa54ff53a,0x5f1d36f1,
    0x510e527f,0xade682d1,0x9b05688c,0x2b3e6c1f,0x1f83d9ab,0xfb41bd6b,0x5be0cd19,0x137e2179
  ]);
  var len = bytes.length;
  var padLen = (len + 17) % 128 === 0 ? len + 17 : len + 17 + (128 - ((len + 17) % 128));
  var buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[len] = 0x80;
  var bitsHi = Math.floor(len / 536870912);
  var bitsLo = (len * 8) >>> 0;
  buf[padLen-8] = (bitsHi>>>24)&255; buf[padLen-7] = (bitsHi>>>16)&255;
  buf[padLen-6] = (bitsHi>>>8)&255;  buf[padLen-5] = bitsHi&255;
  buf[padLen-4] = (bitsLo>>>24)&255; buf[padLen-3] = (bitsLo>>>16)&255;
  buf[padLen-2] = (bitsLo>>>8)&255;  buf[padLen-1] = bitsLo&255;

  var W = new Int32Array(160);
  for (var off = 0; off < padLen; off += 128) {
    var j, p2;
    for (j = 0; j < 32; j++) {
      p2 = off + j * 4;
      W[j] = (buf[p2]<<24)|(buf[p2+1]<<16)|(buf[p2+2]<<8)|buf[p2+3];
    }
    var aH=H[0],aL=H[1],bH=H[2],bL=H[3],cH=H[4],cL=H[5],dH=H[6],dL=H[7];
    var eH=H[8],eL=H[9],fH=H[10],fL=H[11],gH=H[12],gL=H[13],hH=H[14],hL=H[15];

    for (j = 0; j < 80; j++) {
      if (j >= 16) {
        var w15h=W[(j-15)*2], w15l=W[(j-15)*2+1];
        var s0h=((w15h>>>1)|(w15l<<31))^((w15h>>>8)|(w15l<<24))^(w15h>>>7);
        var s0l=((w15l>>>1)|(w15h<<31))^((w15l>>>8)|(w15h<<24))^((w15l>>>7)|(w15h<<25));
        var w2h=W[(j-2)*2], w2l=W[(j-2)*2+1];
        var s1h=((w2h>>>19)|(w2l<<13))^((w2l>>>29)|(w2h<<3))^(w2h>>>6);
        var s1l=((w2l>>>19)|(w2h<<13))^((w2h>>>29)|(w2l<<3))^((w2l>>>6)|(w2h<<26));
        var lo=(W[(j-16)*2+1]>>>0)+(s0l>>>0)+(W[(j-7)*2+1]>>>0)+(s1l>>>0);
        W[j*2]=(W[(j-16)*2]+s0h+W[(j-7)*2]+s1h+(lo/4294967296|0))|0;
        W[j*2+1]=lo|0;
      }
      var eh=eH, el=eL;
      var S1h=((eh>>>14)|(el<<18))^((eh>>>18)|(el<<14))^((el>>>9)|(eh<<23));
      var S1l=((el>>>14)|(eh<<18))^((el>>>18)|(eh<<14))^((eh>>>9)|(el<<23));
      var chh=(eh&fH)^(~eh&gH), chl=(el&fL)^(~el&gL);
      var t1lo=(hL>>>0)+(S1l>>>0)+(chl>>>0)+(SL_K[j*2+1]>>>0)+(W[j*2+1]>>>0);
      var t1h=(hH+S1h+chh+SL_K[j*2]+W[j*2]+((t1lo/4294967296)|0))|0;
      var t1l=t1lo|0;
      var S0h=((aH>>>28)|(aL<<4))^((aL>>>2)|(aH<<30))^((aL>>>7)|(aH<<25));
      var S0l=((aL>>>28)|(aH<<4))^((aH>>>2)|(aL<<30))^((aH>>>7)|(aL<<25));
      var majh=(aH&bH)^(aH&cH)^(bH&cH), majl=(aL&bL)^(aL&cL)^(bL&cL);
      var t2lo=(S0l>>>0)+(majl>>>0);
      var t2h=(S0h+majh+((t2lo/4294967296)|0))|0;
      var t2l=t2lo|0;
      hH=gH;hL=gL;gH=fH;gL=fL;fH=eH;fL=eL;
      var elo=(dL>>>0)+(t1l>>>0);
      eH=(dH+t1h+((elo/4294967296)|0))|0; eL=elo|0;
      dH=cH;dL=cL;cH=bH;cL=bL;bH=aH;bL=aL;
      var alo=(t1l>>>0)+(t2l>>>0);
      aH=(t1h+t2h+((alo/4294967296)|0))|0; aL=alo|0;
    }
    var addlo;
    addlo=(H[1]>>>0)+(aL>>>0); H[0]=(H[0]+aH+((addlo/4294967296)|0))|0; H[1]=addlo|0;
    addlo=(H[3]>>>0)+(bL>>>0); H[2]=(H[2]+bH+((addlo/4294967296)|0))|0; H[3]=addlo|0;
    addlo=(H[5]>>>0)+(cL>>>0); H[4]=(H[4]+cH+((addlo/4294967296)|0))|0; H[5]=addlo|0;
    addlo=(H[7]>>>0)+(dL>>>0); H[6]=(H[6]+dH+((addlo/4294967296)|0))|0; H[7]=addlo|0;
    addlo=(H[9]>>>0)+(eL>>>0); H[8]=(H[8]+eH+((addlo/4294967296)|0))|0; H[9]=addlo|0;
    addlo=(H[11]>>>0)+(fL>>>0); H[10]=(H[10]+fH+((addlo/4294967296)|0))|0; H[11]=addlo|0;
    addlo=(H[13]>>>0)+(gL>>>0); H[12]=(H[12]+gH+((addlo/4294967296)|0))|0; H[13]=addlo|0;
    addlo=(H[15]>>>0)+(hL>>>0); H[14]=(H[14]+hH+((addlo/4294967296)|0))|0; H[15]=addlo|0;
  }
  var out = new Uint8Array(64);
  for (var q = 0; q < 16; q++) {
    out[q*4]=(H[q]>>>24)&255; out[q*4+1]=(H[q]>>>16)&255;
    out[q*4+2]=(H[q]>>>8)&255; out[q*4+3]=H[q]&255;
  }
  return out;
}

function slHmacSha512(key, msg) {
  var BLOCK = 128;
  var k = key.length > BLOCK ? slSha512(key) : key;
  var kp = new Uint8Array(BLOCK);
  kp.set(k);
  var ipad = new Uint8Array(BLOCK + msg.length);
  var opad = new Uint8Array(BLOCK + 64);
  for (var i = 0; i < BLOCK; i++) { ipad[i] = kp[i] ^ 0x36; opad[i] = kp[i] ^ 0x5c; }
  ipad.set(msg, BLOCK);
  var inner = slSha512(ipad);
  opad.set(inner, BLOCK);
  return slSha512(opad);
}

function slPbkdf2Sha512(password, salt, iterations, dkLen) {
  var out = new Uint8Array(dkLen);
  var block = 1, done = 0;
  while (done < dkLen) {
    var msg = new Uint8Array(salt.length + 4);
    msg.set(salt);
    msg[salt.length] = (block >>> 24) & 255;
    msg[salt.length+1] = (block >>> 16) & 255;
    msg[salt.length+2] = (block >>> 8) & 255;
    msg[salt.length+3] = block & 255;
    var U = slHmacSha512(password, msg);
    var T = new Uint8Array(U);
    for (var it = 1; it < iterations; it++) {
      U = slHmacSha512(password, U);
      for (var j = 0; j < 64; j++) T[j] ^= U[j];
    }
    var take = Math.min(64, dkLen - done);
    out.set(T.subarray(0, take), done);
    done += take; block++;
  }
  return out;
}

function slHexToBytes(h) {
  var s = String(h || '').replace(/[^0-9a-fA-F]/g, '');
  var out = new Uint8Array(s.length >> 1);
  for (var i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
  return out;
}

/**
 * Sayfadaki sifreli oynatici blobunu cozer:
 *   "enc":{"ciphertext":"..","iv":"<hex>","salt":"<hex>"},"k":"<parola>"
 * RSC kacisli (\"enc\") ve duz ("enc") iki bicim de desteklenir.
 * Doner: cozulen metin (genelde "//host/iframe.php?v=TOKEN") veya null.
 */
function decryptPlayerEnc(html) {
  var raw = String(html || '');
  var SENT = String.fromCharCode(1);
  var plain = raw.split(String.fromCharCode(92, 92)).join(SENT)
    .split(String.fromCharCode(92, 34)).join(String.fromCharCode(34))
    .split(SENT).join(String.fromCharCode(92));

  var m = plain.match(/"ciphertext"\s*:\s*"([^"]+)"\s*,\s*"iv"\s*:\s*"([0-9a-fA-F]{16,64})"\s*,\s*"salt"\s*:\s*"([0-9a-fA-F]{16,})"/);
  if (!m) return null;

  var from = plain.indexOf(m[0]) + m[0].length;
  var km = plain.slice(from, from + 800).match(/"k"\s*:\s*"([^"]{4,})"/);
  if (!km) return null;

  try {
    var ct = base64Decode(m[1]);
    var iv = slHexToBytes(m[2]);
    var salt = slHexToBytes(m[3]);
    var key = slPbkdf2Sha512(utf8Encode(km[1]), salt, 999, 32);
    var out = aesCbcDecrypt(key, iv, ct);
    var text = utf8Decode(out).trim();
    return text || null;
  } catch (e) {
    log('enc cozme hatasi', e && e.message);
    return null;
  }
}



/* ===================== pichive PoW gate (NP_GATE) =====================
 * NP_CONFIG.gate = {n, b} varsa master URL'ine "&p=<nonce>" eklenir; yoksa
 * nm.php 404/403 doner. NP_GATE her sayfada rastgelelesir; iki kalip:
 *   A) fn(CAND+'|'+SALT+'|'+N)[idx] & mask === 0
 *   B) fn(SALT+N+'.'+CAND)[idx] >>> shift === 0
 */
function slCodesToStr(csv) {
  var parts = String(csv || '').split(',');
  var out = '';
  for (var i = 0; i < parts.length; i++) {
    var n = parseInt(parts[i].trim(), 10);
    if (!isNaN(n)) out += String.fromCharCode(n);
  }
  return out;
}

function slParseGateSpec(html) {
  var text = String(html || '');
  var i = text.indexOf('NP_GATE');
  if (i === -1) return null;
  var seg = text.slice(i, i + 1600);

  var sig = seg.match(/function\s*\(([^)]*)\)/);
  var params = [];
  if (sig) {
    var raw = sig[1].split(',');
    for (var p = 0; p < raw.length; p++) params.push(raw[p].trim());
  }
  var nVar = params[0] || null;

  var saltM = seg.match(/([A-Za-z_$][\w$]*)\s*=\s*String\.fromCharCode\(([\d,\s]+)\)/);
  if (!saltM) return null;
  var saltVar = saltM[1];
  var salt = slCodesToStr(saltM[2]);
  if (!salt) return null;

  var nonceM = seg.match(/([A-Za-z_$][\w$]*)\s*=\s*[A-Za-z_$][\w$]*\.toString\(\s*(\d+)\s*\)/);
  if (!nonceM) return null;
  var nonceVar = nonceM[1];
  var radix = parseInt(nonceM[2], 10);
  if (!radix || radix < 2 || radix > 36) radix = 36;

  var condAnd = seg.match(/\(\s*[A-Za-z_$][\w$]*\s*\(\s*([^()]+?)\s*\)\s*\[\s*(\d+)\s*\]\s*&\s*(\d+)\s*\)/);
  var condShift = seg.match(/\(\s*[A-Za-z_$][\w$]*\s*\(\s*([^()]+?)\s*\)\s*\[\s*(\d+)\s*\]\s*>>>\s*(\d+)\s*\)/);

  var expr, idx, op, mask = 0, shift = 0;
  if (condAnd) {
    expr = condAnd[1]; idx = parseInt(condAnd[2], 10); op = 'and'; mask = parseInt(condAnd[3], 10);
  } else if (condShift) {
    expr = condShift[1]; idx = parseInt(condShift[2], 10); op = 'shift'; shift = parseInt(condShift[3], 10);
  } else return null;
  if (isNaN(idx) || idx < 0 || idx > 7) return null;

  var parts = expr.split('+');
  var tokens = [];
  for (var t = 0; t < parts.length; t++) {
    var tok = parts[t].trim();
    if (tok === nVar) tokens.push('N');
    else if (tok === saltVar) tokens.push('S');
    else if (tok === nonceVar) tokens.push('C');
    else {
      var lit = tok.match(/^["'](.*)["']$/);
      if (!lit) return null;
      tokens.push(lit[1]);
    }
  }

  return {
    idx: idx, op: op, mask: mask, shift: shift, radix: radix, salt: salt,
    build: function (cand, n) {
      var out = '';
      for (var k = 0; k < tokens.length; k++) {
        var tk = tokens[k];
        out += tk === 'N' ? n : (tk === 'S' ? salt : (tk === 'C' ? cand : tk));
      }
      return out;
    }
  };
}

function slGateNonce(html, gate) {
  if (!gate || !gate.n) return '';
  var spec = slParseGateSpec(html);
  if (!spec) return '';
  var n = String(gate.n);
  var radix = spec.radix || 36;
  var mask = spec.mask || ((1 << (parseInt(gate.b, 10) || 12)) - 1);
  for (var i = 0; i < 4000000; i++) {
    var cand = i.toString(radix);
    var H = sha256Bytes(utf8Encode(spec.build(cand, n)));
    var w = ((H[spec.idx * 4] << 24) | (H[spec.idx * 4 + 1] << 16) | (H[spec.idx * 4 + 2] << 8) | H[spec.idx * 4 + 3]) | 0;
    var ok = spec.op === 'shift' ? ((w >>> spec.shift) === 0) : ((w & mask) === 0);
    if (ok) return cand;
  }
  return '';
}

function parseNpConfig(html) {
  var text = String(html || '');
  var idx = text.indexOf('window.NP_CONFIG');
  if (idx === -1) return null;
  var brace = text.indexOf('{', idx);
  if (brace === -1) return null;
  var json = extractJsonObject(text, brace);
  if (!json) return null;
  try { return JSON.parse(json); } catch (e) { return null; }
}

// Oynatici oldugu dusunulen host'lar. Site bazi filmleri VidMoly, bazi filmleri
// Okru/Sibnet/Mac/Rapidvid gibi farkli oynaticilarda barindirabiliyor; bu yuzden
// tek bir kalibi degil, bilinen TUM oynatici ailelerini ariyoruz.
const PLAYER_HOST_RE = /pichive|dplayer|iframe\.php|np\.php|nm\.php|vidmoly|ok\.ru|okru|sibnet|rapidvid|my\.mail\.ru|mail\.ru|dailymotion|player|embed|\/vx\/|\/vod\//i;

/** Sayfadaki TUM iframe src'lerini toplar (player olup olmadigina bakmadan). */
function extractAllIframes(html, base) {
  var out = [];
  var text = String(html || '');
  var re = /<iframe[^>]+src=["']([^"']+)["']/gi;
  for (var i = 0; i < 40; i++) {
    var m = re.exec(text);
    if (!m) break;
    var u = absUrl(cleanUrl(m[1]), base);
    if (u && out.indexOf(u) === -1) out.push(u);
  }
  return out;
}

/** Metin icindeki oynatici URL'lerini toplar (iframe etiketi olmasa da). */
function extractPlayerUrlsFromText(text, base) {
  var out = [];
  var src = cleanUrl(String(text || ''));
  var re = /((?:https?:)?\/\/[^"'\s<>\\]+)/gi;

  for (var i = 0; i < 400; i++) {
    var m = re.exec(src);
    if (!m) break;
    var raw = m[1];
    if (!PLAYER_HOST_RE.test(raw)) continue;

    // Gecersiz/artik adaylari ele: gercek bir host (nokta iceren) olmali,
    // asiri uzun "token"lar ve bosluk icerenler aday degildir.
    var host = (raw.match(/^(?:https?:)?\/\/([^\/?#]+)/i) || [])[1] || '';
    if (!host || host.length > 120 || host.indexOf('.') === -1) continue;
    if (!/^[a-z0-9.-]+$/i.test(host)) continue;

    var u = absUrl(raw, base);
    if (!u || out.indexOf(u) !== -1) continue;
    out.push(u);
    if (out.length >= 24) break;
  }
  return out;
}

/**
 * Oynatici aday listesi (SIRALI, tekilleştirilmis).
 * 1) Sayfadaki gercek iframe'ler
 * 2) Sayfa metnindeki oynatici URL'leri
 * 3) Cozulen secureData icindeki oynatici URL'leri
 */
function collectPlayerCandidates(html, base, decrypted) {
  var out = [];
  function push(u) {
    if (!u || out.indexOf(u) !== -1) return;
    out.push(u);
  }

  extractAllIframes(html, base).forEach(push);
  extractPlayerUrlsFromText(html, base).forEach(push);
  if (decrypted) {
    extractPlayerUrlsFromText(JSON.stringify(decrypted), base).forEach(push);
    findPlayerUrlsInObject(decrypted).forEach(push);
  }

  // Kendi sayfamizin kendisi aday olmasin
  return out.filter(function (u) {
    if (/\.(png|jpe?g|webp|avif|gif|svg|css|js|ico|woff2?)(\?|$)/i.test(u)) return false;
    if (u.indexOf('/film/') !== -1 || u.indexOf('/dizi/') !== -1) return false;
    if (u.indexOf(SELCUKFLIX_BASE) === 0) return false;
    return true;
  })
    // Fragman/Video paylasim siteleri oynatici degil: en sona atilir.
    // (Bazi sayfalarda ilk iframe YouTube fragmani oluyor ve bosuna istek atiliyor.)
    .sort(function (a, b) { return rankPlayer(a) - rankPlayer(b); })
    .slice(0, 10);
}

/** Oynatici onceligi: kucuk sayi = once denenir. */
function rankPlayer(u) {
  var l = String(u || '').toLowerCase();
  if (/pichive|iframe\.php|np\.php|nm\.php/.test(l)) return 0;
  if (/vidmoly|rapidvid|\/vx\/|\/vod\//.test(l)) return 1;
  if (/ok\.ru|okru|sibnet|my\.mail\.ru/.test(l)) return 2;
  if (/dailymotion/.test(l)) return 8;
  if (/youtube|youtu\.be/.test(l)) return 9;   // fragman, en son
  return 3;
}

function findIframeUrl(html, base) {
  var list = collectPlayerCandidates(html, base, null);
  return list.length ? list[0] : null;
}

function findPlayerUrlsInObject(obj) {
  var urls = [];
  function push(u) {
    u = absUrl(cleanUrl(u), SELCUKFLIX_BASE);
    if (!u || urls.length >= 6) return;
    if (urls.indexOf(u) === -1) urls.push(u);
  }
  function walk(o, depth) {
    if (!o || depth > 7 || urls.length >= 6) return;
    if (typeof o === 'string') {
      if (o.indexOf('iframe.php') !== -1 || o.indexOf('pichive') !== -1 || o.indexOf('dplayer') !== -1) {
        var src = o.match(/src=["']([^"']+)["']/i);
        if (src) push(src[1]);
        var any = o.match(/((?:https?:)?\/\/[^"'\s<>]+)/i);
        if (any && /pichive|dplayer|iframe\.php/i.test(any[1])) push(any[1]);
      }
      return;
    }
    if (typeof o !== 'object') return;
    if (Array.isArray(o)) {
      for (var i = 0; i < o.length && i < 30; i++) walk(o[i], depth + 1);
      return;
    }
    for (var k in o) {
      if (Object.prototype.hasOwnProperty.call(o, k)) walk(o[k], depth + 1);
    }
  }
  walk(obj, 0);
  return urls;
}

function parseNextData(html) {
  var m = String(html || '').match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (e) { return null; }
}

// ---------- Saf JS AES-256-CBC (selcukflix secureData yedegi) ----------
const SBOX = [
0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16];

const INV_SBOX = new Array(256);
for (let i = 0; i < 256; i++) INV_SBOX[SBOX[i]] = i;

function xtime(a) { return ((a << 1) ^ ((a & 0x80) ? 0x1b : 0)) & 0xff; }
function gmul(a, b) {
  let r = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) r ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1b;
    b >>= 1;
  }
  return r;
}

function expandKey(key) {
  const nk = 8, nr = 14, nb = 4;
  const w = new Array(nb * (nr + 1));
  for (let i = 0; i < nk; i++) w[i] = [key[4 * i], key[4 * i + 1], key[4 * i + 2], key[4 * i + 3]];
  const rcon = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];
  for (let i = nk; i < nb * (nr + 1); i++) {
    let temp = w[i - 1].slice();
    if (i % nk === 0) {
      temp = [temp[1], temp[2], temp[3], temp[0]];
      for (let j = 0; j < 4; j++) temp[j] = SBOX[temp[j]];
      temp[0] ^= rcon[(i / nk) - 1];
    } else if (nk > 6 && i % nk === 4) {
      for (let j = 0; j < 4; j++) temp[j] = SBOX[temp[j]];
    }
    w[i] = [w[i - nk][0] ^ temp[0], w[i - nk][1] ^ temp[1], w[i - nk][2] ^ temp[2], w[i - nk][3] ^ temp[3]];
  }
  return w;
}

function invMixColumn(c) {
  const a0 = c[0], a1 = c[1], a2 = c[2], a3 = c[3];
  c[0] = gmul(a0, 14) ^ gmul(a1, 11) ^ gmul(a2, 13) ^ gmul(a3, 9);
  c[1] = gmul(a0, 9) ^ gmul(a1, 14) ^ gmul(a2, 11) ^ gmul(a3, 13);
  c[2] = gmul(a0, 13) ^ gmul(a1, 9) ^ gmul(a2, 14) ^ gmul(a3, 11);
  c[3] = gmul(a0, 11) ^ gmul(a1, 13) ^ gmul(a2, 9) ^ gmul(a3, 14);
}

function decryptBlock(w, block) {
  let s = block.slice();
  const nr = 14;
  for (let r = nr; r >= 0; r--) {
    if (r !== nr) {
      const t = s.slice();
      s[0] = t[0]; s[1] = t[13]; s[2] = t[10]; s[3] = t[7];
      s[4] = t[4]; s[5] = t[1]; s[6] = t[14]; s[7] = t[11];
      s[8] = t[8]; s[9] = t[5]; s[10] = t[2]; s[11] = t[15];
      s[12] = t[12]; s[13] = t[9]; s[14] = t[6]; s[15] = t[3];
      for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]];
    }
    for (let c = 0; c < 4; c++) {
      for (let rr = 0; rr < 4; rr++) s[c * 4 + rr] ^= w[r * 4 + c][rr];
    }
    if (r !== 0 && r !== nr) {
      for (let c = 0; c < 4; c++) {
        const col = [s[c * 4], s[c * 4 + 1], s[c * 4 + 2], s[c * 4 + 3]];
        invMixColumn(col);
        s[c * 4] = col[0]; s[c * 4 + 1] = col[1]; s[c * 4 + 2] = col[2]; s[c * 4 + 3] = col[3];
      }
    }
  }
  return s;
}

function aesCbcDecrypt(key, iv, data) {
  const w = expandKey(key);
  const out = new Uint8Array(data.length);
  let prev = iv;
  for (let off = 0; off < data.length; off += 16) {
    const block = Array.from(data.slice(off, off + 16));
    if (block.length < 16) break;
    const dec = decryptBlock(w, block);
    for (let i = 0; i < 16; i++) out[off + i] = dec[i] ^ prev[i];
    prev = block;
  }
  let pad = out[out.length - 1];
  if (pad < 1 || pad > 16) pad = 0;
  return out.slice(0, out.length - pad);
}

function utf8Encode(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(++i);
      const cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

function utf8Decode(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i++];
    if (b < 0x80) s += String.fromCharCode(b);
    else if (b < 0xe0) s += String.fromCharCode(((b & 31) << 6) | (bytes[i++] & 63));
    else if (b < 0xf0) s += String.fromCharCode(((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63));
    else {
      const cp = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
      const x = cp - 0x10000;
      s += String.fromCharCode(0xd800 + (x >> 10), 0xdc00 + (x & 1023));
    }
  }
  return s;
}

function base64Decode(str) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = String(str || '').replace(/[^A-Za-z0-9+/]/g, '');
  const out = [];
  for (let i = 0; i < clean.length; i += 4) {
    const a = chars.indexOf(clean[i]), b = chars.indexOf(clean[i + 1] || 'A');
    const c = chars.indexOf(clean[i + 2] || 'A'), d = chars.indexOf(clean[i + 3] || 'A');
    out.push((a << 2) | (b >> 4));
    if (clean[i + 2] !== undefined) out.push(((b & 15) << 4) | (c >> 2));
    if (clean[i + 3] !== undefined) out.push(((c & 3) << 6) | d);
  }
  return Uint8Array.from(out);
}

function base64Encode(bytes) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    s += chars[a >> 2] + chars[((a & 3) << 4) | ((b || 0) >> 4)];
    s += b === undefined ? '=' : chars[((b & 15) << 2) | ((c || 0) >> 6)];
    s += c === undefined ? '=' : chars[c & 63];
  }
  return s;
}

function sha256Bytes(bytes) {
  const K = [
0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const l = bytes.length;
  const withOne = new Uint8Array(((l + 9 + 63) >> 6) << 6);
  withOne.set(bytes);
  withOne[l] = 0x80;
  const bitLen = l * 8;
  withOne[withOne.length - 4] = (bitLen >>> 24) & 255;
  withOne[withOne.length - 3] = (bitLen >>> 16) & 255;
  withOne[withOne.length - 2] = (bitLen >>> 8) & 255;
  withOne[withOne.length - 1] = bitLen & 255;
  const rotr = function (x, n) { return (x >>> n) | (x << (32 - n)); };
  for (let off = 0; off < withOne.length; off += 64) {
    const w = new Array(64);
    for (let i = 0; i < 16; i++) w[i] = (withOne[off + i * 4] << 24) | (withOne[off + i * 4 + 1] << 16) | (withOne[off + i * 4 + 2] << 8) | withOne[off + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    out[i * 4] = (H[i] >>> 24) & 255; out[i * 4 + 1] = (H[i] >>> 16) & 255;
    out[i * 4 + 2] = (H[i] >>> 8) & 255; out[i * 4 + 3] = H[i] & 255;
  }
  return out;
}

function secureDataDecrypt(enc) {
  const keyStr = base64Encode(sha256Bytes(utf8Encode('!!22xx!!90!!'))).substr(0, 32);
  const key = utf8Encode(keyStr);
  const iv = new Uint8Array(16);
  const plain = aesCbcDecrypt(key, iv, base64Decode(enc));
  return utf8Decode(plain);
}

function getSecureData(html) {
  // 1) YENI oynatici bicimi: "enc":{ciphertext,iv,salt},"k":"<parola>"
  //    PBKDF2-SHA512(999) -> AES-256-CBC -> "//host/iframe.php?v=TOKEN"
  var dec = decryptPlayerEnc(html);
  if (dec) { log('enc cozuldu', dec.slice(0, 70)); return dec; }

  // 2) ESKI bicim: __NEXT_DATA__.pageProps.secureData (base64 AES)
  const data = parseNextData(html);
  const enc = data && data.props && data.props.pageProps && data.props.pageProps.secureData;
  if (!enc) return null;
  try {
    const text = secureDataDecrypt(enc);
    try { return JSON.parse(text); } catch (e) { return text; }
  } catch (e) { return null; }
}

// ---------- Icerik sayfasini bulma ----------
// Strateji: API aramasi + slug tahmini + HTML arama sayfasi ESZAMANLI calisir,
// dogrulanmis ilk sonuc kazanir (eskiden hepsi sirayla denenip dakikalar sürüyordu).
function slugPaths(isMovie, slug, season, episode) {
  if (isMovie) {
    return [
      '/film/' + slug + '/izle',
      '/film/' + slug,
      '/movie/' + slug,
      '/movie/' + slug + '/izle',
      '/series/' + slug
    ];
  }
  return [
    '/dizi/' + slug + '/sezon-' + season + '/bolum-' + episode,
    '/dizi/' + slug,
    '/series/' + slug + '/season/' + season + '/episode/' + episode,
    '/series/' + slug,
    '/anime/' + slug
  ];
}

function loadPage(url) {
  if (!url) return Promise.resolve(null);
  return fetchText(url, SELCUKFLIX_HEADERS, 7000).then(function (html) {
    return html ? { url: url, html: html } : null;
  });
}

function findViaSlug(tmdb, isMovie, season, episode) {
  const slugs = [];

  // Slug uretimi: KANONIK adlar once (en-US, orijinal), yerel ad EN SON.
  // (Hope 2026: tr "Umut" -> alakasiz film; en "Hope" -> dogru slug.)
  const canon = canonicalTitles(tmdb);
  const every = allTitles(tmdb);
  const ordered = canon.concat(every);

  ordered.filter(hasLatin).forEach(function (t) {
    const s = slugify(t);
    if (s && s.length >= 3 && slugs.indexOf(s) === -1) slugs.push(s);
  });

  const primary = [], secondary = [];
  slugs.slice(0, 3).forEach(function (slug) {
    slugPaths(isMovie, slug, season, episode).forEach(function (p, i) {
      const u = SELCUKFLIX_BASE + p;
      const list = i < 2 ? primary : secondary;
      if (primary.indexOf(u) === -1 && secondary.indexOf(u) === -1) list.push(u);
    });

    // YIL SON EKLI VARYANTLAR: site cakisan slug'larda "-YYYY-NN" kullaniyor.
    // "-YYYY" hali (umut-2026) ve temel yollar burada denenir.
    if (tmdb.year) {
      const yv = isMovie ? '/film/' : '/dizi/';
      [SELCUKFLIX_BASE + yv + slug + '-' + tmdb.year + '/izle',
       SELCUKFLIX_BASE + yv + slug + '-' + tmdb.year].forEach(function (u) {
        if (primary.indexOf(u) === -1 && secondary.indexOf(u) === -1) secondary.unshift(u);
      });
    }
  });

  const candidates = primary.concat(secondary).slice(0, 6);

  return poolFirst(candidates, 3, function (url) {
    return fetchText(url, SELCUKFLIX_HEADERS, 6000).then(function (html) {
      if (!html) return null;
      return verifyPage(url, html, tmdb);
    });
  });
}

/**
 * SON CARE: "-YYYY-NN" sayisal sonek sondalamasi.
 * Site cakisan slug'larda sayfa adini "/film/hope-2026-42" yapiyor; 42 sayisi
 * site tarafindan atanan bir sayac, tahmin edilemez. Bu yuzden kucuk bir aralik
 * (1..N) denenir. Her aday KIMLIK DOGRULAMASINDAN gecer; yanlis film gelmez.
 * Sabit limit + kisa zaman asimi + 8 es zamanli istek.
 */
function probeNumericSlugs(tmdb, isMovie) {
  // 48 adaylik sayisal sondalama KALDIRILDI: CF rate-limit + gecikme.
  return Promise.resolve(null);
}

/** Arama/listeleme HTML'indeki icerik kartlarini {url,title,year} olarak cikarir. */
function parseContentAnchors(html, isMovie) {
  const out = [];
  const pathPattern = isMovie ? '(?:film|movie)' : '(?:dizi|series|anime)';
  // NOT: kart blogu 1000+ karakter olabiliyor (gorsel + baslik + meta).
  // Kucuk pencere (400) hicbir karti yakalamiyordu. Lazy eslesme sayesinde
  // buyuk pencere yine ILK </a> etiketinde durur, komsu kartlara tasmaz.
  const anchorRegex = new RegExp(
    '<a[^>]+href="((?:https?:\\/\\/[^"]*|\\/)' + pathPattern + '\\/[^"]+)"[^>]*>([\\s\\S]{0,2500}?)<\\/a>', 'gi');

  for (let i = 0; i < 300; i++) {
    const m = anchorRegex.exec(html);
    if (!m) break;

    const url = absUrl(m[1], SELCUKFLIX_BASE);
    if (!url) continue;

    const inner = m[2];
    const heading = inner.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);
    const altAttr = inner.match(/alt="([^"]{2,120})"/i);
    const title = cleanTitleText(heading ? heading[1] : (altAttr ? altAttr[1] : inner));
    const year = extractYear(decodeHtmlEntities(inner));

    if (!title) continue;
    if (out.some(function (x) { return x.url === url; })) continue;
    out.push({ url: url, title: title, year: year });
    if (out.length >= 150) break;
  }
  return out;
}

/** Kart adayi puanlama (ad + yil). */
function scoreCard(card, tmdb) {
  if (!card || !card.url) return 0;
  const yd = yearDiff(card.year, tmdb.year);
  if (yd > 1) return 0;

  let score = bestTitleScore(card.title, tmdb);
  if (!score) return 0;
  if (yd === 0) score += 30;
  else if (yd === 1) score += 5;
  return score;
}

function findContentUrlInHtml(searchHtml, titles, hashes, isMovie, tmdb) {
  if (!searchHtml) return null;
  const cards = parseContentAnchors(searchHtml, isMovie);

  // 1) Poster hash'i kart icinde geciyorsa guclu sinyal (kimlik yine dogrulanir).
  if (hashes && hashes.length) {
    for (let i = 0; i < cards.length; i++) {
      if (hashes.some(function (h) { return searchHtml.indexOf(h) !== -1; })) break;
    }
  }

  // 2) Ad + yil puanina gore sirala
  let best = null, bestScore = 0;
  for (let i = 0; i < cards.length; i++) {
    const sc = scoreCard(cards[i], tmdb || { titles: titles, year: null });
    if (sc > bestScore) { bestScore = sc; best = cards[i]; }
  }
  if (best && bestScore >= 60) return best.url;

  // 3) Son care: birebir normalized ad
  const targets = (titles || []).map(normalizeTitle).filter(Boolean);
  for (let i = 0; i < cards.length; i++) {
    const nt = normalizeTitle(cards[i].title);
    if (nt && targets.indexOf(nt) !== -1) return cards[i].url;
  }
  return null;
}

// Arama API'si cevabinin bicimi bilinmedigi icin icindeki her nesne taranir:
// icerik yolu (/dizi/.., /film/..) tasiyan nesnede baslik VEYA poster hash'i aranir.
// Kimlik dogrulamasi loadPage sonrasi verifyPage ile yapilir.
function contentPathOf(v, isMovie) {
  const re = isMovie
    ? /^(?:https?:\/\/[^\/]+)?\/(?:film|movie)\/[^\/?#"\s]+/i
    : /^(?:https?:\/\/[^\/]+)?\/(?:dizi|series|anime)\/[^\/?#"\s]+/i;
  const m = String(v || '').match(re);
  return m ? absUrl(m[0], SELCUKFLIX_BASE) : null;
}

function findInApiJson(res, titles, hashes, isMovie) {
  const targets = (titles || []).map(normalizeTitle).filter(Boolean);
  let found = null;

  function walk(o, depth) {
    if (found || !o || typeof o !== 'object' || depth > 6) return;
    if (Array.isArray(o)) {
      for (let i = 0; i < o.length && i < 40; i++) walk(o[i], depth + 1);
      return;
    }
    const vals = [];
    for (const k in o) {
      if (Object.prototype.hasOwnProperty.call(o, k) && typeof o[k] === 'string') vals.push(o[k]);
    }
    let link = null;
    for (let i = 0; i < vals.length && !link; i++) link = contentPathOf(vals[i], isMovie);
    if (link) {
      let blob = '';
      try { blob = JSON.stringify(o); } catch (e) {}
      const hashHit = hashes && hashes.some(function (h) { return blob.indexOf(h) !== -1; });
      const titleHit = vals.some(function (v) {
        const n = normalizeTitle(cleanTitleText(v));
        return n && targets.indexOf(n) !== -1;
      });
      if (hashHit || titleHit) { found = link; return; }
    }
    for (const k in o) {
      if (Object.prototype.hasOwnProperty.call(o, k) && o[k] && typeof o[k] === 'object') walk(o[k], depth + 1);
    }
  }
  walk(res, 0);
  return found;
}

// Strateji 0 (enel.js portu): sitenin GERCEK arama ucu.
//   POST /api/bg/searchContent?searchterm={IMDb ID}
//   -> { response: "<sifreli base64>" }
//   -> secureDataDecrypt -> { result: [{ object_related_imdb_id, used_slug, ... }] }
// Eslesme, baslik tahmini yerine object_related_imdb_id === imdbId ile KESIN yapilir.
//
// Neden: slug tahmini "The Dark Knight" -> /film/the-dark-knight/ tutturusa da
// "Resident Evil" -> /film/resident-evil/ (2002 surumu) yanlis sayfaya gidiyordu.
// Bu uc ayni filmi tek istekte veriyor:
//   tt0468569 -> film/the-dark-knight/izle
function decryptPayload(enc) {
  if (!enc || typeof enc !== 'string') return null;
  var t = enc.trim();
  if (!t) return null;

  if (t.charAt(0) === '{' || t.charAt(0) === '[') {
    try { return JSON.parse(t); } catch (e) {}
  }

  // 1) AES-256-CBC (site sifrelemesi)
  try {
    var d = secureDataDecrypt(t);
    if (d && typeof d === 'string') {
      var s = d.trim();
      if (s.charAt(0) === '{' || s.charAt(0) === '[') {
        try { return JSON.parse(s); } catch (e) {}
      }
      // Bazen JSON string'i JSON olarak sarilmis geliyor.
      try {
        var again = JSON.parse(s);
        if (typeof again === 'string') return JSON.parse(again);
        return again;
      } catch (e) {}
    }
  } catch (e) {}

  // 2) Saf base64 JSON
  try {
    var raw = base64Decode(t);
    var txt = utf8Decode(raw);
    if (txt && (txt.charAt(0) === '{' || txt.charAt(0) === '[')) {
      try { return JSON.parse(txt); } catch (e) {}
    }
  } catch (e) {}

  return null;
}

function searchByImdb(tmdb, isMovie) {
  var imdb = tmdb && tmdb.imdbId;
  if (!imdb || String(imdb).indexOf('tt') !== 0) return Promise.resolve(null);

  var key = 'imdb:' + imdb + ':' + (isMovie ? 'm' : 't');
  var hit = cacheGet(STORES.match, key);
  if (hit) return Promise.resolve(hit);

  var url = SELCUKFLIX_BASE + '/api/bg/searchContent?searchterm=' + encodeURIComponent(imdb);

  return postEmpty(url, {
    'User-Agent': UA,
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
    'Referer': SELCUKFLIX_BASE + '/',
    'Origin': SELCUKFLIX_BASE,
    'Content-Type': 'application/json'
  }, NET_TIMEOUT).then(function (raw) {
    if (!raw) return null;

    var payload = raw;
    try {
      var j = JSON.parse(raw);
      if (j && typeof j.response === 'string') payload = j.response;
      else if (j && typeof j.data === 'string') payload = j.data;
    } catch (e) {}

    var obj = decryptPayload(payload);
    if (!obj) return null;

    var rows = Array.isArray(obj) ? obj : (Array.isArray(obj.result) ? obj.result : []);
    var pick = null;

    for (var i = 0; i < rows.length && i < 40; i++) {
      var r = rows[i];
      if (!r) continue;

      var rid = r.object_related_imdb_id || r.imdb_id || r.imdbId || r.imdb;
      if (String(rid) !== String(imdb)) continue;

      var slug = String(r.used_slug || r.slug || '').replace(/^\/+/, '');
      if (!slug) continue;

      var isTvRow = /series|dizi/i.test(String(r.used_type || '')) || slug.indexOf('dizi/') === 0;
      if (isMovie && isTvRow) continue;
      if (!isMovie && !isTvRow) continue;

      pick = {
        slug: slug,
        title: r.object_name || r.object_alternative_name || '',
        year: r.object_release_year || null
      };
      break;
    }

    if (!pick) return null;
    cacheSet(STORES.match, key, pick);
    log('IMDb eslesmesi: ' + imdb + ' -> /' + pick.slug + ' (' + pick.title + ')');
    return pick;
  }).catch(function () { return null; });
}

// Strateji 1: site ici arama API'si (tek istek, en hizli yol).
// NOT: API bazi gunlerde her sorguya ayni (decoy) yaniti donuyor; bu yuzden
// sonuc kimlik dogrulamasindan gecmeden KABUL EDILMEZ.
function findViaApi(tmdb, isMovie) {
  const apiHeaders = {
    'User-Agent': UA,
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
    'Referer': SELCUKFLIX_BASE + '/',
    'Origin': SELCUKFLIX_BASE,
    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    'X-Requested-With': 'XMLHttpRequest'
  };
  const tasks = metaTitles(tmdb).filter(hasLatin).slice(0, 3).map(function (title) {
    return fetchJson(SELCUKFLIX_BASE + '/api/bg/searchContent', apiHeaders,
      'searchterm=' + encodeURIComponent(title), 6000).then(function (res) {
      const url = res ? findInApiJson(res, tmdb.titles, tmdb.hashes, isMovie) : null;
      if (!url) return null;
      return fetchText(url, SELCUKFLIX_HEADERS, 6000).then(function (html) {
        return verifyPage(url, html, tmdb);
      });
    });
  });
  return firstMatch(tasks);
}

// Strateji 3: HTML arama sayfasi (site bunu kaldirdiysa sessizce bos doner).
function findViaSearchPage(tmdb, isMovie) {
  const tasks = metaTitles(tmdb).filter(hasLatin).slice(0, 2).map(function (title) {
    return fetchText(SELCUKFLIX_BASE + '/ara?q=' + encodeURIComponent(title), SELCUKFLIX_HEADERS, 6000)
      .then(function (html) {
        const u = findContentUrlInHtml(html, tmdb.titles, tmdb.hashes, isMovie, tmdb);
        if (!u) return null;
        return fetchText(u, SELCUKFLIX_HEADERS, 6000).then(function (page) {
          return verifyPage(u, page, tmdb);
        });
      });
  });
  return firstMatch(tasks);
}

// Strateji 4: LISTELEME INDEKSI (/film-izle veya /dizi-izle).
// Site aramasi kapali oldugunda en guvenilir yol; kart adi + yil ile siralanir.
// Cache globalThis uzerinde: modul yeniden yuklense de indeks korunur.
function loadListingIndex(isMovie) {
  const key = 'listing:' + (isMovie ? 'movie' : 'tv');
  const cached = cacheGet(STORES.listing, key);
  if (cached) return Promise.resolve(cached);

  const pages = isMovie
    ? ['/film-izle', '/kesfet']
    : ['/dizi-izle', '/kesfet'];

  const tasks = pages.map(function (p) {
    return fetchText(SELCUKFLIX_BASE + p, SELCUKFLIX_HEADERS, NET_TIMEOUT);
  });

  return Promise.all(tasks).then(function (htmls) {
    const links = [];
    for (let i = 0; i < htmls.length; i++) {
      if (!htmls[i]) continue;
      const cards = parseContentAnchors(htmls[i], isMovie);
      for (let k = 0; k < cards.length; k++) {
        if (!links.some(function (x) { return x.url === cards[k].url; })) links.push(cards[k]);
      }
    }
    if (links.length) cacheSet(STORES.listing, key, links);
    log('indeks (' + key + '): ' + links.length + ' kart');
    return links;
  }).catch(function () { return []; });
}

function findViaListing(tmdb, isMovie, season, episode) {
  return loadListingIndex(isMovie).then(function (cards) {
    if (!cards || !cards.length) return null;

    const scored = [];
    for (let i = 0; i < cards.length; i++) {
      const sc = scoreCard(cards[i], tmdb);
      if (sc > 0) scored.push({ url: cards[i].url, score: sc });
    }
    scored.sort(function (a, b) { return b.score - a.score; });

    const top = scored.slice(0, 4);
    if (!top.length) { log('indekste eslesme yok'); return null; }

    // Dizi ise bolum sayfasina, film ise /izle yoluna gec; kimlik dogrula.
    const urls = [];
    for (let i = 0; i < top.length; i++) {
      const u = top[i].url;
      if (isMovie) {
        urls.push(/\/izle\/?$/i.test(u) ? u : u.replace(/\/+$/, '') + '/izle');
        urls.push(u);
      } else {
        const base = u.replace(/\/(sezon-\d+\/bolum-\d+)\/?$/i, '').replace(/\/+$/, '');
        urls.push(base + '/sezon-' + season + '/bolum-' + episode);
        urls.push(base);
      }
    }

    const unique = urls.filter(function (v, i, a) { return v && a.indexOf(v) === i; }).slice(0, 8);
    return poolFirst(unique, 4, function (url) {
      return fetchText(url, SELCUKFLIX_HEADERS, 7000).then(function (html) {
        return verifyPage(url, html, tmdb);
      });
    });
  });
}

// Sonuc: { url, html, identity } (sayfa zaten indirilmis olur, tekrar cekilmez).
// Yil-eslesmesi gibi ZAYIF yedek KALDIRILDI: yanlis film getirmektense bos donulur.
function findContent(tmdb, isMovie, season, episode) {
  // 0) KESIN YOL — IMDb ID ile site API'si (enel.js: it()/mn()).
  return searchByImdb(tmdb, isMovie).then(function (hit) {
    if (!hit || !hit.slug) return null;

    var url = SELCUKFLIX_BASE + '/' + String(hit.slug).replace(/^\/+/, '').replace(/\/+$/, '');
    if (isMovie) {
      // API "film/x/izle" verir; "film/x" de denenir.
      if (url.indexOf('/izle') === -1) url += '/izle';
    }

    return fetchText(url, SELCUKFLIX_HEADERS, NET_TIMEOUT).then(function (html) {
      if (!html) return null;
      var verified = verifyPage(url, html, tmdb);
      if (verified) return verified;

      // API IMDb ile KESIN eslesme verdi; sayfa kimligi okunamadiysa yine kabul et.
      log('IMDb eslesmesi sayfa basligiyla dogrulanamadi, API sonucu kullaniliyor');
      return { url: url, html: html, identity: extractPageIdentity(html) };
    });
  }).then(function (hit) {
    if (hit) { log('icerik bulundu (IMDb ID ile)', hit.url); return hit; }
    log('IMDb aramasi sonuc vermedi, yedek yollar deneniyor');
    return legacyFindContent(tmdb, isMovie, season, episode);
  });
}

function legacyFindContent(tmdb, isMovie, season, episode) {
  return firstMatch([
    findViaApi(tmdb, isMovie),
    findViaSlug(tmdb, isMovie, season, episode),
    findViaListing(tmdb, isMovie, season, episode),
    findViaSearchPage(tmdb, isMovie)
  ]).then(function (hit) {
    if (hit) { log('icerik bulundu', hit.url); return hit; }

    log('dogrulanmis icerik bulunamadi (bos donuluyor)');
    return null;
  });
}

function findEpisodeUrl(seriesHtml, season, episode) {
  if (!seriesHtml) return null;
  const re = new RegExp('href="([^"]*\\/sezon-' + season + '\\/bolum-' + episode + '(?![0-9])[^"]*)"');
  const m = seriesHtml.match(re);
  return m ? absUrl(m[1], SELCUKFLIX_BASE) : null;
}

function getPlayerPage(found, isMovie, season, episode) {
  const contentUrl = found.url;
  const html = found.html;
  if (!html) return Promise.resolve({ html: null, url: contentUrl });
  if (isMovie || /\/sezon-\d+\/bolum-\d+/i.test(contentUrl)) {
    return Promise.resolve({ html: html, url: contentUrl });
  }
  let epUrl = findEpisodeUrl(html, season, episode);
  // Bolum linkleri HTML'de yoksa (JS ile yukleniyorsa) bilinen kalibi dene.
  if (!epUrl && /\/dizi\/[^\/?#]+\/?$/i.test(contentUrl)) {
    epUrl = contentUrl.replace(/\/+$/, '') + '/sezon-' + season + '/bolum-' + episode;
  }
  if (!epUrl) return Promise.resolve({ html: html, url: contentUrl });
  return fetchText(epUrl, SELCUKFLIX_HEADERS, 7000).then(function (epHtml) {
    if (!epHtml) return { html: html, url: contentUrl };

    // DIZI BOLUMU KIMLIK DOGRULAMASI: bolum sayfasinin adi/yili diziyle uyusmali.
    // (Bolum sayfasinda <h1> yok; baslik "CIA 2. Sezon 5. Bölüm" biciminde.)
    if (found.identity) {
      const epIdentity = extractPageIdentity(epHtml);
      const sameYear = yearDiff(epIdentity.year, found.identity.year) <= 1;
      let nameOk = pageMatchesMeta(epIdentity, {
        titles: found.identity.names,
        year: found.identity.year
      });
      if (!nameOk && sameYear) nameOk = true; // ayni yil + dizi sayfasi zaten dogrulanmisti

      if (!nameOk) {
        log('bolum kimligi uyusmuyor, dizi sayfasi kullanilacak: ' + String(epUrl).replace(SELCUKFLIX_BASE, ''));
        return { html: html, url: contentUrl };
      }
      const seOk = new RegExp(season + '\\s*\\.?\\s*Sezon', 'i').test(epHtml) ||
                   new RegExp('bolum-' + episode, 'i').test(String(epUrl));
      if (seOk) log('bolum kimligi dogrulandi: S' + season + 'E' + episode);
    }

    return { html: epHtml, url: epUrl };
  });
}

/* ============================ Dil / altyazi yardimcilari ============================ */

// [iso2, iso3, ingilizce ad, turkce ad]
const LANGS = [
  ['tr', 'tur', 'turkish', 'Türkçe'], ['en', 'eng', 'english', 'İngilizce'], ['de', 'deu', 'german', 'Almanca'],
  ['fr', 'fra', 'french', 'Fransızca'], ['es', 'spa', 'spanish', 'İspanyolca'], ['pt', 'por', 'portuguese', 'Portekizce'],
  ['it', 'ita', 'italian', 'İtalyanca'], ['ru', 'rus', 'russian', 'Rusça'], ['ar', 'ara', 'arabic', 'Arapça'],
  ['ja', 'jpn', 'japanese', 'Japonca'], ['ko', 'kor', 'korean', 'Korece'], ['zh', 'chi', 'chinese', 'Çince'],
  ['az', 'aze', 'azerbaijani', 'Azerbaycanca'], ['pl', 'pol', 'polish', 'Lehçe'], ['nl', 'nld', 'dutch', 'Felemenkçe'],
  ['el', 'ell', 'greek', 'Yunanca'], ['hu', 'hun', 'hungarian', 'Macarca'], ['ro', 'ron', 'romanian', 'Romence'],
  ['sv', 'swe', 'swedish', 'İsveççe'], ['no', 'nor', 'norwegian', 'Norveççe'], ['da', 'dan', 'danish', 'Danca'],
  ['fi', 'fin', 'finnish', 'Fince'], ['cs', 'ces', 'czech', 'Çekçe'], ['uk', 'ukr', 'ukrainian', 'Ukraynaca'],
  ['bg', 'bul', 'bulgarian', 'Bulgarca'], ['hr', 'hrv', 'croatian', 'Hırvatça'], ['sr', 'srp', 'serbian', 'Sırpça'],
  ['th', 'tha', 'thai', 'Tayca'], ['vi', 'vie', 'vietnamese', 'Vietnamca'], ['id', 'ind', 'indonesian', 'Endonezce'],
  ['ms', 'msa', 'malay', 'Malayca'], ['fa', 'fas', 'persian', 'Farsça'], ['he', 'heb', 'hebrew', 'İbranice'],
  ['hi', 'hin', 'hindi', 'Hintçe']
];

const FLAGS = {
  tr: '🇹🇷', en: '🇬🇧', ja: '🇯🇵', ko: '🇰🇷', de: '🇩🇪', fr: '🇫🇷', es: '🇪🇸', it: '🇮🇹', ru: '🇷🇺', pt: '🇵🇹',
  ar: '🇸🇦', az: '🇦🇿', hi: '🇮🇳', zh: '🇨🇳', nl: '🇳🇱', pl: '🇵🇱', uk: '🇺🇦', el: '🇬🇷', sv: '🇸🇪', no: '🇳🇴',
  da: '🇩🇰', fi: '🇫🇮', cs: '🇨🇿', hu: '🇭🇺', ro: '🇷🇴', bg: '🇧🇬', hr: '🇭🇷', sr: '🇷🇸', th: '🇹🇭', vi: '🇻🇳',
  id: '🇮🇩', ms: '🇲🇾', fa: '🇮🇷', he: '🇮🇱'
};
const FLAG_ORDER = ['tr', 'en', 'ja', 'ko', 'de', 'fr', 'es', 'it', 'ru', 'pt', 'ar', 'az', 'hi', 'nl', 'pl', 'uk', 'el', 'zh'];

/** Dil kodu / etiketinden dil bulur. Pichive Turkce altyaziyi "st / Sotho" diye etiketliyor -> Turkce sayilir. */
function normLang(lang, label, forced) {
  var l = foldTurkish(lang).trim();
  var n = foldTurkish(label).trim();
  var isForced = !!forced || /forced|zorunlu/.test(l + ' ' + n);
  var found = null;
  var i;

  if (l === 'st' || l === 'sot' || /sotho/.test(l) || /sotho/.test(n)) found = LANGS[0];
  if (!found) {
    var lc = l.split('-')[0];
    for (i = 0; i < LANGS.length; i++) {
      if (lc === LANGS[i][0] || lc === LANGS[i][1] || l === LANGS[i][2]) { found = LANGS[i]; break; }
    }
  }
  if (!found && n) {
    var nc = n.replace(/\b(forced|zorunlu|narrative|captions|cc|sdh)\b/g, ' ').replace(/[-_()\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    for (i = 0; i < LANGS.length; i++) {
      if (nc === LANGS[i][0] || nc.indexOf(LANGS[i][2]) !== -1 || nc.indexOf(foldTurkish(LANGS[i][3])) !== -1) { found = LANGS[i]; break; }
    }
  }

  var baseName = found ? found[3] : (String(label || lang || 'Altyazı').replace(/\s*[\(\-]\s*(?:forced|zorunlu)\)?/gi, '').trim() || 'Altyazı');
  var code = found ? found[0] : (l.length === 2 ? l : 'und');
  return {
    code: code,
    iso3: found ? found[1] : (l.length === 3 ? l : 'und'),
    language: found ? found[2].charAt(0).toUpperCase() + found[2].slice(1) : baseName,
    name: baseName + (isForced ? ' (Zorunlu)' : ''),
    forced: isForced
  };
}

/** Bayrak satiri: en cok 3 bayrak + kalan sayisi. */
function flagLine(langs, maxFlags) {
  var uniq = [];
  (langs || []).forEach(function (c) {
    var k = String(c || '').split('-')[0].toLowerCase();
    if (k && k !== 'und' && k !== 'unknown' && uniq.indexOf(k) === -1) uniq.push(k);
  });
  uniq.sort(function (a, b) {
    var x = FLAG_ORDER.indexOf(a), y = FLAG_ORDER.indexOf(b);
    if (x !== -1 && y !== -1) return x - y;
    if (x !== -1) return -1;
    if (y !== -1) return 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });
  var shown = [];
  uniq.forEach(function (k) { if (shown.length < (maxFlags || 3) && FLAGS[k]) shown.push(FLAGS[k]); });
  if (!shown.length) return '';
  var rest = uniq.length - shown.length;
  return shown.join(' / ') + (rest > 0 ? ' +' + rest : '');
}

/**
 * LANGUAGE / NAME etiketinden 2 harfli dil kodu (bayrak icin).
 * Kucuk yardimci: normLang() zaten var ama o tam nesne donduruyor;
 * burada yalnizca kod lazim.
 */
function langCodeOf(lang, label) {
  var n = normLang(lang, label, false);
  if (n && n.code && n.code !== 'und') return n.code;
  var l = String(lang || '').trim().toLowerCase().split('-')[0];
  return l.length === 2 ? l : '';
}

/** [{url, lang, label, forced}] -> sirali, tekrarsiz, Nuvio altyazi nesneleri (Turkce once, zorunlu sona). */
function finalizeSubtitles(list) {
  var seen = {};
  var out = [];
  (list || []).forEach(function (s) {
    if (!s || !s.url || seen[s.url]) return;
    seen[s.url] = 1;
    var n = normLang(s.lang, s.label, s.forced);
    out.push({ url: s.url, n: n });
  });
  function rank(x) { return (x.n.code === 'tr' ? 0 : x.n.code === 'en' ? 2 : 4) + (x.n.forced ? 1 : 0); }
  out.sort(function (a, b) {
    var d = rank(a) - rank(b);
    if (d) return d;
    return a.n.name < b.n.name ? -1 : a.n.name > b.n.name ? 1 : 0;
  });
  return out.slice(0, LIMITS.subtitles).map(function (x, i) {
    return {
      id: String(i),
      url: x.url,
      label: x.n.name,
      name: x.n.name,
      title: x.n.name,
      language: x.n.language,
      lang: x.n.code,
      langCode: x.n.iso3,
      headers: mediaHeaders(x.url)
    };
  });
}


// ---------- Oynatici cozumleme ----------
// URL'den host ve normalize edilmis origin uretir.
function hostOf(u) {
  var s = String(u || '');
  var m = s.match(/^(?:https?:)?\/\/([^\/?#]+)/i);
  if (!m) return '';
  var host = m[1].toLowerCase();
  return host.replace(/:(80|443)$/, '');
}

function normalizeOrigin(o) {
  var s = String(o || '').trim();
  if (!s) return '';
  if (s.indexOf('//') === 0) s = 'https:' + s;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  return s.replace(/\/+$/, '');
}

// m3u8/altyazi istekleri icin header seti.
//
// ANDROID/TV BUFFERING KOK NEDENI: Eskiden Host + Connection + Accept-Encoding da
// gonderiliyordu. Bunlar tarayicida yasakli header'dir; PC Nuvio yok sayiyor, ama
// Android/TV'deki ExoPlayer aynen uygular. Host sabit master host'una kilitlenince,
// segmentler baska host'taysa (CDN) hepsi hata veriyor -> sonsuz buffering.
// dizibal.js ve dizibox.js yalnizca UA + Referer + Origin gonderir ve calisir.
function buildStreamHeaders(masterUrl, playerUrl, ua) {
  var masterOrigin = normalizeOrigin(originOf(masterUrl || ''));
  var playerOrigin = normalizeOrigin(originOf(playerUrl || ''));
  if (playerOrigin === SELCUKFLIX_BASE) playerOrigin = '';
  var refOrigin = playerOrigin || masterOrigin || SELCUKFLIX_BASE;

  return {
    'User-Agent': ua || STREAM_UA,
    'Referer': refOrigin + '/',
    'Origin': refOrigin
  };
}

// Nuvio stream objesi (tek stream).
// dizibox.js'ten birebir: uzantisiz uclara ".m3u8" ipucu ekler.
function withM3u8Hint(url) {
  if (!url) return url;
  if (/\.m3u8(\?|$)/i.test(url)) return url;
  return url + (url.includes('?') ? '&' : '?') + 'x=.m3u8';
}

function buildStream(opts) {
  var o = opts || {};
  var url = withM3u8Hint(String(o.url || ''));
  var headers = buildStreamHeaders(url, o.playerUrl, o.ua);
  var out = {
    name: 'SelcukFlix',
    title: o.title || 'SelcukFlix',
    languageTitle: o.languageTitle || 'Altyazılı',
    url: url,
    quality: o.quality || '1080p',
    format: 'm3u8',
    headers: headers,
    // dizibox.js deseni: Nuvio'nun proxy'si varsa header'lari o tasisin.
    behaviorHints: {
      notWebReady: true,
      proxyHeaders: { request: headers }
    },
    // Ses parcalari master'daki EXT-X-MEDIA'dan oynatici tarafindan okunur (ayri "audios" gerekmez).
    subtitles: o.subtitles || [],
    note: PLAYBACK_NOTE
  };

  // dizipal.js buildCard() ile BIREBIR: Nuvio kartta "quality" alanini
  // gosteriyor; bu yuzden bayrakli metin HEM description HEM quality olur.
  // (quality: description -> "Ses: ..." + "\n" + "1080p • 2.5 Mbps")
  if (o.description) {
    out.description = o.description;
    out.quality = o.description;
  }

  return out;
}

// ---------- Method B: yonlendirme cozumu ----------
function canNativeHttp() {
  return false;
}

function probeUrl(url, headers, method, timeout) {
  var ms = clampTimeout(timeout);
  if (typeof fetch !== 'function') return Promise.resolve(null);

  var opts = { method: method || 'GET', headers: headers };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    try { opts.signal = AbortSignal.timeout(ms); } catch (e) {}
  }

  return withTimeout(fetch(url, opts).then(function (r) {
    return r.text().then(function (t) {
      return {
        status: r.status,
        location: r.headers && r.headers.get ? r.headers.get('location') : null,
        contentType: r.headers && r.headers.get ? (r.headers.get('content-type') || '') : '',
        body: t,
        finalUrl: r.url || url
      };
    });
  }).catch(function () { return null; }), ms + 300, null);
}

function followRedirect(url, headers, remaining) {
  return probeUrl(url, headers, 'GET', NET_TIMEOUT).then(function (res) {
    if (!res) return { url: url, status: 0 };
    if (res.location && remaining > 0) {
      return followRedirect(absUrl(res.location, url), headers, remaining - 1);
    }
    return { url: url, status: res.status, body: res.body, location: res.location || null };
  });
}

// Master playlistten en yuksek kaliteli varyanti cikar.
/**
 * Master icindeki TUM #EXT-X-STREAM-INF satirlarini okur.
 * Piksel alanina (genislik * yukseklik) gore BUYUKTEN KUCUGE siralar.
 * "Ilk buldugunu al" YOK; I-FRAME satirlari atlanir.
 *
 * Doner: { quality, width, height, variants: [{w,h,px,bandwidth,uri}], isMaster }
 */
function parseVariants(masterBody, masterUrl) {
  var lines = String(masterBody || '').split(/\r?\n/);
  var variants = [];
  var hasAudioGroup = false;

  // enel.js wa() portu: kalite sinifi min/max boyuttan, RESOLUTION yoksa NAME'den.
  var bestPx = 0, bestW = 0, bestH = 0, bestBw = 0;
  var codec = null, bitDepth = null, hdr = null, audio = null, fps = null;

  // Bayrak katmani icin: master'daki #EXT-X-MEDIA ses ve altyazi dilleri.
  var audioLangs = [];
  var subLangs = [];

  for (var i = 0; i < lines.length && i < 400; i++) {
    var line = lines[i].trim();

    if (line.indexOf('#EXT-X-MEDIA:') === 0) {
      var mType = (line.match(/TYPE=([A-Z]+)/i) || [])[1] || '';

      if (/^AUDIO$/i.test(mType)) {
        hasAudioGroup = true;
        var ch = line.match(/CHANNELS="([^"]+)"/i);
        if (ch) {
          var cv = String(ch[1]).toLowerCase();
          if (cv.indexOf('joc') !== -1 || cv.indexOf('atmos') !== -1 || cv === '8' || cv === '7.1') audio = 'Dolby Atmos';
          else if (!audio && (cv === '6' || cv === '5.1' || cv.indexOf('6/') === 0)) audio = 'Dolby 5.1';
        }

        // Ses dili: LANGUAGE oncelikli, yoksa NAME (Türkçe / İngilizce) uzerinden.
        var aLang = (line.match(/LANGUAGE="([^"]*)"/i) || [])[1] || '';
        var aName = (line.match(/NAME="([^"]*)"/i) || [])[1] || '';
        var aCode = langCodeOf(aLang, aName);
        if (aCode && audioLangs.indexOf(aCode) === -1) audioLangs.push(aCode);
      } else if (/^SUBTITLES$/i.test(mType)) {
        // Gomulu altyazi izi: URI olmasa da dil bilgisi bayrak icin yeterli.
        var sLang = (line.match(/LANGUAGE="([^"]*)"/i) || [])[1] || '';
        var sName = (line.match(/NAME="([^"]*)"/i) || [])[1] || '';
        var sCode = langCodeOf(sLang, sName);
        if (sCode && subLangs.indexOf(sCode) === -1) subLangs.push(sCode);
      }
      continue;
    }
    if (line.indexOf('#EXT-X-I-FRAME-STREAM-INF') === 0) continue;
    if (line.indexOf('#EXT-X-STREAM-INF') !== 0) continue;

    var res = line.match(/RESOLUTION=(\d+)x(\d+)/i);
    var w = 0, h = 0, cls = 0;

    if (res) {
      w = parseInt(res[1], 10) || 0;
      h = parseInt(res[2], 10) || 0;
      // enel.js: min/max esikleri -> 1920x800 gibi sinema oranlari 1080p sayilir.
      var minD = Math.min(w, h);
      var maxD = Math.max(w, h);
      cls = (minD >= 2100 || maxD >= 3800) ? 2160
        : (minD >= 1400 || maxD >= 2500) ? 1440
          : (minD >= 1000 || maxD >= 1900) ? 1080
            : (minD >= 700 || maxD >= 1200) ? 720
              : (minD >= 450 || maxD >= 800) ? 480
                : minD;
    } else {
      // RESOLUTION yok: NAME="1080p" / "4K" yedegi (enel.js).
      var nm = line.match(/NAME=["']?([^"',\s]+)["']?/i);
      if (nm) {
        var l = String(nm[1]).toLowerCase();
        if (/2160|4k/.test(l)) cls = 2160;
        else if (/1440|2k/.test(l)) cls = 1440;
        else if (/1080/.test(l)) cls = 1080;
        else if (/720/.test(l)) cls = 720;
        else if (/480/.test(l)) cls = 480;
      }
    }

    var bwM = line.match(/AVERAGE-BANDWIDTH=(\d+)/i) || line.match(/(?:^|[,:\s])BANDWIDTH=(\d+)/i);
    var bandwidth = bwM ? parseInt(bwM[1], 10) : 0;
    if (bandwidth > bestBw) bestBw = bandwidth;

    if (cls > bestPx) { bestPx = cls; bestW = w; bestH = h; }

    // CODECS: HEVC/AV1/VP9/H.264 + bit derinligi + ses
    var cc = line.match(/CODECS=["']([^"']+)["']/i);
    if (cc && cc[1]) {
      var c = cc[1].toLowerCase();
      if (/\b(?:dvh1|dvhe)\b/.test(c)) { codec = 'HEVC'; bitDepth = '10bit'; hdr = 'Dolby Vision'; }
      else if (/\b(?:hev1|hvc1|hevc)\b/.test(c)) {
        codec = 'HEVC';
        if (/\b(?:hev1|hvc1)\.2\b/.test(c)) bitDepth = '10bit';
      } else if (/\bav01\b/.test(c) && !codec) codec = 'AV1';
      else if (/\b(?:vp09|vp9)\b/.test(c) && !codec) codec = 'VP9';
      else if (/\bavc1\b/.test(c) && !codec) codec = 'H.264';

      if (/\b(?:ec-3|eac3)\b/.test(c)) {
        audio = c.indexOf('joc') !== -1 ? 'DD+ 5.1 • Dolby Atmos' : (audio || 'DD+ 5.1');
      } else if (/\b(?:ac-3|ac3)\b/.test(c) && !audio) audio = 'DD 5.1';
      else if (/\bflac\b/.test(c) && !audio) audio = 'FLAC';
    }

    // VIDEO-RANGE: HDR10 / HLG
    var range = line.match(/VIDEO-RANGE=([A-Z0-9-]+)/i);
    if (range) {
      var r = String(range[1]).toUpperCase();
      if (r === 'HLG') { hdr = 'HLG'; bitDepth = '10bit'; }
      else if (r === 'PQ') {
        bitDepth = '10bit';
        hdr = hdr ? (hdr.indexOf('Dolby Vision') !== -1 ? 'Dolby Vision • HDR10' : hdr) : 'HDR10';
      }
    }

    var fr = line.match(/FRAME-RATE=([\d.]+)/i);
    if (fr) {
      var f = parseFloat(fr[1]);
      if (f >= 55) fps = '60 FPS';
      else if (f >= 48 && !fps) fps = '50 FPS';
    }

    var uri = null;
    for (var j = i + 1; j < lines.length && j < i + 8; j++) {
      var t = lines[j].trim();
      if (!t || t.charAt(0) === '#') continue;
      uri = t;
      break;
    }
    if (!uri) continue;

    // Piksel alani: RESOLUTION yoksa bant genisligi (yaklasik).
    var px = w * h;
    if (!px && bandwidth) px = bandwidth / 1000;

    variants.push({ w: w, h: h, px: px, bandwidth: bandwidth, uri: uri, cls: cls });
  }

  // BUYUKTEN KUCUGE (piksel alani, esitse bant genisligi)
  variants.sort(function (a, b) {
    if (b.px !== a.px) return b.px - a.px;
    return b.bandwidth - a.bandwidth;
  });

  var top = variants[0] || null;

  var quality = '1080p';
  if (bestPx >= 2160) quality = '4K';
  else if (bestPx >= 1440) quality = '2K';
  else if (bestPx >= 1080) quality = '1080p';
  else if (bestPx >= 720) quality = '720p';
  else if (bestPx >= 480) quality = '480p';
  else if (top) {
    // Hicbiri esigi gecmediyse bant genisliginden tahmin (eski davranis korunur).
    var mbps = (top.bandwidth || 0) / 1e6;
    quality = mbps >= 6 ? '4K' : (mbps >= 3 ? '1080p' : (mbps >= 1.5 ? '720p' : '480p'));
  }

  var bitrate = null;
  if (bestBw > 0) {
    var mb = bestBw / 1e6;
    if (mb >= 0.3 && mb <= 80) bitrate = mb >= 10 ? Math.round(mb) + ' Mbps' : mb.toFixed(1) + ' Mbps';
  }

  return {
    quality: quality,
    width: bestW || (top ? top.w : 0),
    height: bestH || (top ? top.h : 0),
    variants: variants,
    hasAudioGroup: hasAudioGroup,
    isMaster: variants.length > 0,
    codec: codec,
    bitDepth: bitDepth,
    hdr: hdr,
    audio: audio,
    bitrate: bitrate,
    fps: fps,
    px: bestPx,
    audioLangs: audioLangs,
    subLangs: subLangs
  };
}

/** En yuksek cozunurluklu varyant URL'si (yalnizca master korunamazsa kullanilir). */
function pickBestVariant(masterBody, masterUrl) {
  var parsed = parseVariants(masterBody, masterUrl);
  if (!parsed.variants.length) return null;
  var top = parsed.variants[0];

  // Goreceli URI'yi master'in DIZININE gore coz (absUrl dosya adini korumaz).
  var base = String(masterUrl || '');
  var clean = base.split('#')[0].split('?')[0];
  var slash = clean.lastIndexOf('/');
  var dir = slash > 8 ? clean.slice(0, slash + 1) : base;
  var uri = cleanUrl(top.uri);
  var url = /^https?:\/\//i.test(uri) ? uri : (dir + uri.replace(/^\.?\//, ''));

  return { url: url, height: top.h, width: top.w, quality: parsed.quality };
}

// Master'daki #EXT-X-MEDIA:TYPE=AUDIO satirlarini ayri ses parcalari olarak cikar.
function parseAudioTracks(masterBody, masterUrl, playerUrl) {
  var out = [];
  var lines = String(masterBody || '').split(/\r?\n/);

  for (var i = 0; i < lines.length && out.length < 8; i++) {
    var line = lines[i].trim();
    if (line.indexOf('#EXT-X-MEDIA:TYPE=AUDIO') !== 0) continue;

    var uri = line.match(/URI="([^"]+)"/i);
    if (!uri) continue;
    var url = absUrl(cleanUrl(uri[1]), masterUrl);
    if (!url) continue;

    var name = (line.match(/NAME="([^"]+)"/i) || [])[1] || 'Ses';
    var lang = String((line.match(/LANGUAGE="([^"]*)"/i) || [])[1] || 'und').toLowerCase();
    var isDefault = /DEFAULT=YES/i.test(line);

    out.push({
      id: 'audio_' + lang + '_' + out.length,
      label: name,
      title: name,
      name: name,
      lang: lang,
      language: lang,
      default: isDefault,
      url: url,
      headers: buildStreamHeaders(url, playerUrl)
    });
  }
  return out;
}

// Kalite etiketi: master'daki en yuksek RESOLUTION'dan, GENISLIK + YUKSEKLIK birlikte.
// Neden: sinema orani (2:1, 2.39:1) olan iceriklerde 1920 genislik = Full HD (1080p sinifi)
// olsa da yukseklik 960/800 gibi cikar. Yalniz yukseklige bakinca "960p" gorunuyordu.
function qualityLabel(w, h) {
  if (w >= 3500 || h >= 2000) return '2160p';
  if (w >= 2300 || h >= 1300) return '1440p';
  if (w >= 1800 || h >= 1000) return '1080p';
  if (w >= 1200 || h >= 700) return '720p';
  if (w >= 800 || h >= 460) return '480p';
  return h + 'p';
}

function detectQuality(masterBody) {
  var parsed = parseVariants(masterBody, SELCUKFLIX_BASE);
  if (parsed.width) log('master cozunurluk ' + parsed.width + 'x' + parsed.height +
    ' -> ' + parsed.quality + ' (' + parsed.variants.length + ' varyant)');
  else log('master varyant yok -> ' + parsed.quality);
  return parsed.quality;
}

// UA'lari ARTAN GECIKMEYLE paralel dener (0s, 0.7s, 1.4s); ilk 200 + #EXTM3U kazanir.
// Eskiden 8 UA x 12 sn sirayla bekleniyordu; simdi en kotu durumda birkac sn.
function isM3u8Body(b) { return /^#EXTM3U/.test(String(b || '').trim()); }

function httpGetRetry(url, opts) {
  var o = opts || {};
  var count = Math.min(o.attempts || 3, UA_ROTATION.length);
  var playerUrl = o.playerUrl;
  var timeout = clampTimeout(o.timeout);
  var finished = false;
  var tasks = [];

  for (var i = 0; i < count; i++) {
    (function (idx) {
      var ua = UA_ROTATION[idx];
      tasks.push(delay(idx * 700).then(function () {
        if (finished) return null;
        var headers = buildStreamHeaders(url, playerUrl, ua);
        return probeUrl(url, headers, 'GET', timeout).then(function (res) {
          if (!res) return null;
          if (res.location) {
            return followRedirect(absUrl(res.location, url), headers, 2).then(function (hop) {
              if (!hop || hop.status !== 200 || !isM3u8Body(hop.body)) return null;
              return { headers: headers, body: hop.body, ua: ua, status: 200, url: hop.url };
            });
          }
          if (res.status !== 200 || !isM3u8Body(res.body)) return null;
          return { headers: headers, body: res.body, ua: ua, status: 200, url: url };
        }).catch(function () { return null; });
      }));
    })(i);
  }

  return withTimeout(firstMatch(tasks), timeout + (count - 1) * 700 + 500, null).then(function (found) {
    finished = true;
    if (!found) log('UA dogrulamasi basarisiz (yine de stream donuluyor)');
    return found;
  });
}

// Master'i dogrular (UA secimi + kalite etiketi). En fazla birkac saniye bekler.
function verifyMaster(url, playerUrl) {
  // Master da ayni WAF'ta: basarili sonuc onbelleğe alinir, tekrar denenmez.
  const hit = cacheGet(masterCache, url);
  if (hit) { log('master onbellekten', String(url).slice(0, 40)); return Promise.resolve(hit); }

  return httpGetRetry(url, { playerUrl: playerUrl, attempts: 2, timeout: NET_TIMEOUT })
    .then(function (res) {
      if (res && res.body && /^#EXTM3U/.test(String(res.body).trim())) {
        cacheSet(masterCache, url, res);
      }
      return res;
    });
}

// Stream listesini TEK stream'e indirger. Master (nm.php) korunur: ses parcalari
// master'daki #EXT-X-MEDIA satirlarindan oynatici tarafindan okunur.
function finalizeStreams(streams, playerUrl) {
  if (!Array.isArray(streams) || !streams.length) return Promise.resolve([]);

  var main = streams[0];

  function pack(quality, ua) {
    var s = buildStream({
      title: main.title,
      languageTitle: main.languageTitle,
      url: main.url,
      playerUrl: playerUrl,
      quality: quality || main.quality,
      subtitles: main.subtitles || [],
      ua: ua
    });
    (s.subtitles || []).forEach(function (sub) {
      sub.headers = buildStreamHeaders(sub.url, playerUrl, ua);
    });
    return [s];
  }

  return verifyMaster(main.url, playerUrl).then(function (verified) {
    // WAF bu oturumda gecilemedi: yine de tek stream don (ciplak halde de calisabilir).
    if (!verified) return pack(main.quality, null);
    log('aktif UA', verified.ua);
    return pack(detectQuality(verified.body), verified.ua);
  }).catch(function (err) {
    log('finalize hatasi', err && err.message);
    return pack(main.quality, null);
  });
}

function streamsFromConfig(cfg, playerUrl, isMovie, season, episode, playerHtml) {
  if (!cfg) return [];
  const out = [];

  // pichive PoW gate: nonce bir kez cozulur, hem master hem altyazi URL'lerine eklenir.
  // np.js: sources[].master += "&p=<nonce>"  ve  subtitles[].url += "&p=<nonce>"
  // Altyazide nonce yoksa nsub.php 403/404 doner -> "bos altyazi" gorunur.
  var gateSuffix = '';
  if (cfg.gate && cfg.gate.n && playerHtml) {
    var __nonce = slGateNonce(playerHtml, cfg.gate);
    if (__nonce) {
      gateSuffix = '&p=' + __nonce;
      log('gate nonce uygulandi', String(__nonce).slice(0, 16));
    } else {
      log('gate nonce cozulemedi');
    }
  }

  function withGate(u) {
    if (!u || !gateSuffix || /[?&]p=/.test(u)) return u;
    return u + (u.indexOf('?') === -1 ? '?' : '&') + 'p=' + gateSuffix.slice(3);
  }

  const subtitles = [];
  (Array.isArray(cfg.subtitles) ? cfg.subtitles : []).slice(0, 12).forEach(function (sub) {
    if (!sub) return;
    const raw = sub.url || sub.src || '';
    let subUrl = absUrl(cleanUrl(raw), playerUrl);
    if (!subUrl) return;
    subUrl = withGate(subUrl);
    let lang = String(sub.lang || 'tr').toLowerCase();
    if (lang === 'unknown' || !lang) lang = 'tr';
    let label = sub.label || (lang.indexOf('tr') === 0 ? 'Türkçe' : 'Altyazı');
    if (/bilinmeyen/i.test(String(label))) label = 'Türkçe';
    subtitles.push({
      id: 'sub_' + lang + '_' + subtitles.length,
      label: label,
      lang: lang,
      language: lang,
      title: label,
      name: label,
      url: subUrl,
      headers: buildStreamHeaders(subUrl, playerUrl)
    });
  });

  const sources = (Array.isArray(cfg.sources) ? cfg.sources : []).slice(0, 5);
  sources.forEach(function (src) {
    if (!src) return;
    let master = src.master || src.file || src.url || '';
    if (!master) return;
    master = cleanUrl(absUrl(master, playerUrl));
    if (!master) return;
    master = withGate(master);
    if (out.some(function (x) { return x.url === master; })) return;

    const kind = String(src.kind || src.type || '').toLowerCase();
    const isDub = kind === 'dub' || /dublaj|dubbed/i.test(String(src.title || ''));
    const languageTitle = isDub ? 'Türkçe Dublaj' : 'Altyazılı';
    const srcTitle = src.title ? String(src.title) : languageTitle;

    out.push(buildStream({
      title: 'SelcukFlix' + (isMovie ? '' : ' S' + season + 'E' + episode) + ' • ' + srcTitle,
      languageTitle: languageTitle,
      url: master,
      playerUrl: playerUrl,
      quality: '1080p',
      subtitles: subtitles
    }));
  });
  return out;
}

function fetchPlayerConfig(url, referer) {
  // pichive WAF'i KISA SURELI hiz limiti uyguluyor: art arda ~2 istekten sonra
  // 5-8 saniye 403 donuyor (olculdu). Bu yuzden:
  //   - yalnizca bilinen 2 calisan UA denenir (Dalvik, okhttp)
  //   - basarisizsa hizli donulur; bekleme/yeniden deneme CAGRANA birakilir
  //   - basarili sonuc onbelleğe alinir (tekrar istek atilmaz)
  const cached = getCachedPlayerConfig(url, referer);
  if (cached) return Promise.resolve(cached);

  const uaList = [UAS[0], UAS[1]];

  function attempt(idx) {
    if (idx >= uaList.length) return Promise.resolve(null);

    const h = {
      'User-Agent': uaList[idx],
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
      'Referer': referer || SELCUKFLIX_BASE + '/'
    };

    return fetchText(url, h, 2500).then(function (html) {
      if (!html) return attempt(idx + 1);

      const cfg = parseNpConfig(html);
      if (cfg) {
        const res = { cfg: cfg, url: url, html: html, ua: uaList[idx] };
        cachePlayerConfig(url, referer, res);
        return res;
      }

      // NP_CONFIG yoksa ic ice iframe olabilir.
      const nested = findIframeUrl(html, url);
      if (nested && nested !== url) {
        return fetchPlayerConfig(nested, url).then(function (res) {
          return res || attempt(idx + 1);
        });
      }
      return attempt(idx + 1);
    });
  }

  // UA'lar sirayla: ayni host'a es zamanli 2 istek WAF'i tetikliyor.
  // (Olculdu: paralel UA denemesi 403 oranini artirdi.)
  return attempt(0);
}

/* ==================================================================== */
/* GLOBAL CACHE (globalThis) — modul yeniden yuklenince SILINMEZ        */
/* ==================================================================== */
/*
 * Nuvio her getStreams cagrisinda saglayici modulunu yeniden yukleyebiliyor.
 * Modul seviyesindeki bir cache o durumda sifirlanir. Cozum: cache
 * globalThis.__SF_CACHE__ uzerinde tutulur; tum cagrilar ayni nesneyi gorur.
 * Anahtarlar standart: film_{tmdbId} / dizi_{tmdbId}
 */
const CACHE_VERSION = 1;

function makeStore(max, ttl) {
  return { map: {}, keys: [], max: max || 50, ttl: ttl || 5 * 60 * 1000 };
}

function getGlobalCache() {
  var g = (typeof globalThis !== 'undefined' && globalThis) ||
          (typeof globalThis !== 'undefined' && globalThis) ||
          (typeof window !== 'undefined' && window) || {};

  if (!g.__SF_CACHE__ || g.__SF_CACHE__.v !== CACHE_VERSION) {
    g.__SF_CACHE__ = {
      v: CACHE_VERSION,
      stores: {
        result: makeStore(30, 30 * 60 * 1000),      // nihai sonuc
        match: makeStore(200, 6 * 60 * 60 * 1000),  // IMDb -> slug
        page: makeStore(60, 20 * 60 * 1000),        // icerik sayfasi
        player: makeStore(30, 20 * 60 * 1000),      // oynatici NP_CONFIG
        master: makeStore(60, 10 * 60 * 1000),      // master m3u8
        listing: makeStore(4, 10 * 60 * 1000)       // listeleme indeksi
      },
      stats: { hit: 0, miss: 0, write: 0 }
    };
  }
  return g.__SF_CACHE__;
}

var GCACHE = getGlobalCache();
var STORES = GCACHE.stores;

/* --- Kisa omurlu onbellekler (WAF kotasini korur) --- */
var playerConfigCache = STORES.player;
var masterCache = STORES.master;

function contentKey(tmdbId, isMovie) {
  return (isMovie ? 'film_' : 'dizi_') + String(tmdbId || '').trim();
}

function cacheKey(a, b) { return String(a) + '|' + String(b || ''); }

function cacheGet(store, key) {
  var hit = store.map[key];
  if (!hit) {
    GCACHE.stats.miss++;
    log('[CACHE] MISS ' + key);
    return null;
  }
  if (Date.now() - hit.time > store.ttl) {
    delete store.map[key];
    GCACHE.stats.miss++;
    log('[CACHE] MISS (suresi doldu) ' + key);
    return null;
  }
  GCACHE.stats.hit++;
  log('[CACHE] Okundu: HIT ' + key);
  return hit.value;
}

function cacheSet(store, key, value, ttl) {
  try {
    if (!store.map[key]) {
      store.keys.push(key);
      if (store.keys.length > store.max) {
        var old = store.keys.shift();
        delete store.map[old];
      }
    }
    store.map[key] = { value: value, time: Date.now() };
  } catch (e) {}
  GCACHE.stats.write++;
  log('[CACHE] Yazildi: ' + key + ' (TTL ' + Math.round(store.ttl / 1000) + 's)');
}

function getCachedPlayerConfig(url, referer) {
  return cacheGet(playerConfigCache, cacheKey(url, referer));
}

function cachePlayerConfig(url, referer, res) {
  cacheSet(playerConfigCache, cacheKey(url, referer), res);
}

/**
 * enel.js Ha() portu: oynatici domain'i degistiginde (ornegin
 * sn.dplayer74.site kapanip dplayer82.site acildiginda) AYNI token ile
 * ayna host'lar denenir. Hepsi PARALEL yarisir, ilk NP_CONFIG veren kazanir.
 *
 * Neden gerekli: dizi bolumlerinde kaynak iframe'i olu bir domain'e isaret
 * edebiliyor; token gecerli oldugu icin ayni token ayna host'ta calisiyor.
 */
function mirrorPlayerHosts(iframeUrl) {
  var m = String(iframeUrl).match(/[?&]v=([A-Za-z0-9_-]+)/);
  if (!m) return [];
  var token = m[1];

  var sub = 'four';
  var hostMatch = String(iframeUrl).match(/^(?:https?:)?\/\/([^\/?#:]+)/i);
  if (hostMatch && hostMatch[1]) {
    var parts = hostMatch[1].split('.');
    if (parts.length >= 3) sub = parts[0];
  }

  var bases = [
    'https://four.pichive.online/iframe.php?v=',
    'https://four.dplayer82.site/iframe.php?v=',
    'https://sn.dplayer82.site/iframe.php?v=',
    'https://' + sub + '.dplayer82.site/iframe.php?v=',
    'https://' + sub + '.pichive.online/iframe.php?v='
  ];

  var out = [];
  for (var i = 0; i < bases.length; i++) {
    var u = bases[i] + token;
    // Kendi URL'si ve "//pichive.online" (subdomain'siz) aday olmasin.
    if (u === iframeUrl || u.indexOf('//pichive.online') !== -1) continue;
    if (out.indexOf(u) === -1) out.push(u);
  }
  return out.slice(0, 4);
}

/** Ayna host'lardan ilk NP_CONFIG veren oynaticiyi dondurur (paralel). */
function resolveViaMirrors(iframeUrl, referer) {
  var list = mirrorPlayerHosts(iframeUrl);
  if (!list.length) return Promise.resolve(null);

  var tasks = list.map(function (u) {
    return fetchPlayerConfig(u, referer).then(function (res) {
      if (!res || !res.cfg) return null;
      log('ayna oynatici calisti: ' + hostOf(u));
      return res;
    }).catch(function () { return null; });
  });

  return firstMatch(tasks);
}

function sourceApiFallback(iframeUrl, referer) {
  const token = (String(iframeUrl).match(/[?&]v=([A-Za-z0-9_-]+)/) || [])[1];
  if (!token) return Promise.resolve(null);
  const origin = originOf(iframeUrl);
  const endpoints = ['/source2.php?v=', '/s.php?s='];
  const origins = [origin, 'https://four.pichive.online', 'https://pichive.online'];
  let chain = Promise.resolve(null);

  origins.slice(0, 3).forEach(function (o) {
    endpoints.slice(0, 2).forEach(function (ep) {
      chain = chain.then(function (found) {
        if (found) return found;
        const apiUrl = o + ep + encodeURIComponent(token);
        return fetchText(apiUrl, {
          'User-Agent': UA,
          'Accept': 'application/json, text/plain, */*',
          'Referer': referer || iframeUrl,
          'Origin': o,
          'X-Requested-With': 'XMLHttpRequest'
        }).then(function (text) {
          if (!text || text.length < 10) return null;
          const m = text.match(/"file"\s*:\s*"((?:[^"\\]|\\.)*)"/) ||
                    text.match(/"master"\s*:\s*"((?:[^"\\]|\\.)*)"/) ||
                    text.match(/"stream"\s*:\s*"((?:[^"\\]|\\.)*)"/) ||
                    text.match(/(https?:[^"'\s]+\.m3u8[^"'\s]*)/i);
          if (!m) return null;
          const media = cleanUrl(m[1]);
          if (!media) return null;
          return [buildStream({
            title: 'SelcukFlix',
            url: media,
            playerUrl: iframeUrl,
            quality: '1080p',
            subtitles: []
          })];
        });
      });
    });
  });
  return chain;
}

function tryPlayerUrls(candidates, page, isMovie, season, episode) {
  let chain = Promise.resolve(null);
  const list = candidates.filter(function (u, i) { return u && candidates.indexOf(u) === i; }).slice(0, 6);

  list.forEach(function (url) {
    chain = chain.then(function (found) {
      if (found && found.length) return found;
      return fetchPlayerConfig(url, page.url).then(function (res) {
        if (res && res.cfg) {
          const streams = streamsFromConfig(res.cfg, res.url || url, isMovie, season, episode, res.html);
          if (streams.length) return streams;
        }
        return sourceApiFallback(url, page.url);
      });
    });
  });
  return chain;
}

/* ==================================================================== */
/* COKLU OYNATICI + EN YUKSEK KALITE                                   */
/* ==================================================================== */
/* Eski akis: ilk NP_CONFIG veren oynaticida DURUYORDU. O oynatici      */
/* 720p verirse, 1080p/4K veren diger oynatici hic denenmiyordu.        */
/* Yeni akis:                                                          */
/*   1) TUM adaylar gezilir (paralel, sabit limit)                     */
/*   2) Her stream'in master'i indirilir, tum RESOLUTION'lar okunur    */
/*   3) Piksel alanina (w*h) gore EN BUYUK olan secilir                */
/*   4) Hicbiri dogrulanamazsa mevcut en iyisi (ciplak) donulur        */
/* ==================================================================== */

/** Stream listesini URL bazinda tekilleştirir. */
function dedupeStreams(streams) {
  var out = [];
  var seen = {};
  for (var i = 0; i < (streams || []).length; i++) {
    var s = streams[i];
    if (!s || !s.url) continue;
    var key = String(s.url).split('?')[0] + '|' + String(s.url).length;
    if (seen[key]) continue;
    seen[key] = 1;
    out.push(s);
  }
  return out;
}

/** Stream'e ait oynatici sayfasini gorunmez sekilde isaretler (cikti formati bozulmaz). */
function tagPlayerUrl(stream, playerUrl) {
  if (!stream || !playerUrl) return stream;
  try {
    Object.defineProperty(stream, '_playerUrl', { value: playerUrl, enumerable: false, configurable: true });
  } catch (e) {}
  return stream;
}

/**
 * Oynatici adaylarindan stream toplar.
 *
 * HIZ KURALI: adaylar sirayla DEGIL, es zamanli denenir; ILK gecerli
 * sonuc kazanir (hdfilmcehennemi'ndeki parallel player mantigi).
 * Kalite her oynaticinin KENDI master'indan okunur; bu yuzden "tum
 * oynaticilari gezip en iyisini secmek" ek kalite getirmiyor, sadece
 * basarisiz (olu/403) adaylar icin 3-6 sn kaybettiriyordu.
 */
function collectPlayerStreams(candidates, page, isMovie, season, episode) {
  // Fragman/paylasim siteleri (YouTube, Dailymotion) video kaynagi VERMEZ.
  // Ayni HOST'un tekrarli iframe'leri (ayni film, farkli token) tek adaya iner.
  var seenHost = {};
  const list = (candidates || []).filter(function (u, i, a) {
    if (!u || a.indexOf(u) !== i) return false;
    if (rankPlayer(u) >= 8) return false;
    var host = hostOf(u);
    if (seenHost[host]) return false;
    seenHost[host] = 1;
    return true;
  }).slice(0, 3);

  if (!list.length) return Promise.resolve([]);

  return poolFirst(list, Math.min(2, list.length), function (url) {
    return fetchPlayerConfig(url, page.url).then(function (res) {
      if (!res || !res.cfg) {
        // Oynatici domain'i kapanmis olabilir: ayni token ile ayna host'lar.
        return resolveViaMirrors(url, page.url).then(function (mirror) {
          if (!mirror || !mirror.cfg) return null;

          var mPlayerUrl = mirror.url || url;
          var mStreams = streamsFromConfig(mirror.cfg, mPlayerUrl, isMovie, season, episode, mirror.html);
          for (var m = 0; m < mStreams.length; m++) tagPlayerUrl(mStreams[m], mPlayerUrl);
          return mStreams.length ? mStreams : null;
        });
      }

      var playerUrl = res.url || url;
      var streams = streamsFromConfig(res.cfg, playerUrl, isMovie, season, episode, res.html);
      for (var k = 0; k < streams.length; k++) tagPlayerUrl(streams[k], playerUrl);
      return streams.length ? streams : null;
    }).catch(function () { return null; });
  }).then(function (found) {
    var uniq = dedupeStreams(found || []);
    log('toplanan stream: ' + uniq.length);

    // Hicbiri sonuc vermediyse TEK seferlik yedek tur (gecici WAF + API yedegi).
    if (uniq.length) return uniq;
    return retryOnce(list, page, isMovie, season, episode);
  });
}

/**
 * Gecici WAF hatasi / NP_CONFIG eksikligi icin TEK seferlik yedek tur.
 * sourceApiFallback (6 istek/aday) yalnizca burada cagrilir; sicak yolda degil.
 */
/** Yedek tur KALDIRILDI: delay + tekrar istek 8-9 sn yapiyordu. */
function retryOnce(list, page, isMovie, season, episode) {
  log('oynatici sonuc vermedi (retry KAPALI)');
  return Promise.resolve([]);
}

function measureStreams(streams, pageUrl) {
  const list = (streams || []).slice(0, 10);
  if (!list.length) return Promise.resolve([]);

  return poolAll(list, 4, function (st) {
    // Master'i OY NATICININ kendi referer'i ile dogrula (bazi CDN'ler bunu istiyor).
    var referer = st._playerUrl || pageUrl;

    // Sert sinir: dogrulama 2.2 sn'yi gecerse "dogrulanmadi" sayilir.
    // (WAF yavaslarsa tum akis 10 sn beklemesin; stream yine donulur.)
    return withTimeout(verifyMaster(st.url, referer), 2200, null).then(function (v) {
      if (!v) {
        return { stream: st, px: 0, quality: st.quality || '720p', w: 0, h: 0, ua: null, variants: 0, hasAudio: false, verified: false };
      }
      var pv = parseVariants(v.body, st.url);
      var pxArea = (pv.width && pv.height) ? (pv.width * pv.height)
        : (pv.variants[0] ? pv.variants[0].px : 0);
      return {
        stream: st,
        px: pxArea,
        quality: pv.quality,
        w: pv.width,
        h: pv.height,
        ua: v.ua,
        variants: pv.variants.length,
        hasAudio: pv.hasAudioGroup,
        codec: pv.codec,
        hdr: pv.hdr,
        bitrate: pv.bitrate,
        audio: pv.audio,
        fps: pv.fps,
        audioLangs: pv.audioLangs || [],
        subLangs: pv.subLangs || [],
        verified: true
      };
    }).catch(function () {
      return { stream: st, px: 0, quality: st.quality || '720p', w: 0, h: 0, ua: null, variants: 0, hasAudio: false, verified: false };
    });
  });
}

/**
 * Olcumleri kaliteye gore siralar: piksel alani BUYUKTEN KUCUGE.
 * Esitse: dogrulanmis olan, sonra altyazi sayisi fazla olan kazanir.
 */
function rankByQuality(measured) {
  var list = (measured || []).slice();
  list.sort(function (a, b) {
    if (b.px !== a.px) return b.px - a.px;
    if (a.verified !== b.verified) return a.verified ? -1 : 1;
    var as = (a.stream && a.stream.subtitles || []).length;
    var bs = (b.stream && b.stream.subtitles || []).length;
    return bs - as;
  });
  return list;
}

/**
 * SADECE GORSEL KATMAN: kart aciklamasi (bayrakli).
 * "Ses: 🇹🇷 / 🇬🇧  •  Altyazı: 🇹🇷" + alt satirda teknik detaylar.
 * Oynatma/altyazi/URL mantigina dokunmaz.
 */
function buildCardDescription(best, stream) {
  var audio = (best.audioLangs || []).slice();
  var subs = (best.subLangs || []).slice();

  // Altyazi listesindeki diller (harici altyazilar) de eklenir.
  (stream && stream.subtitles || []).forEach(function (s) {
    var c = String(s && (s.lang || s.language) || '').split('-')[0].toLowerCase();
    if (c && c !== 'und' && subs.indexOf(c) === -1) subs.push(c);
  });

  // Dublaj kaynagi ise Turkce ses kesin vardir.
  if (/dublaj|dubbed|dub/i.test(String((stream && stream.languageTitle) || ''))) {
    if (audio.indexOf('tr') === -1) audio.unshift('tr');
  }

  var line1 = 'Ses: ' + (flagLine(audio, 3) || 'Orijinal');
  var subFlags = flagLine(subs, 3);
  if (subFlags) line1 += '  •  Altyazı: ' + subFlags;

  var detail = [];
  detail.push(best.quality || 'Auto');
  if (best.bitrate) detail.push(best.bitrate);

  return line1 + '\n' + detail.join(' • ');
}

/**
 * EN YUKSEK KALITELI stream'i tek nesne olarak dondurur.
 * Aday yoksa bos dizi.
 */
function pickBestStream(streams, pageUrl) {
  if (!Array.isArray(streams) || !streams.length) return Promise.resolve([]);

  return measureStreams(streams, pageUrl).then(function (measured) {
    var ranked = rankByQuality(measured);

    // Karsilastirma logu (hangi oynatici ne verdi)
    var summary = ranked.slice(0, 6).map(function (m) {
      return (m.verified ? (m.w + 'x' + m.h) : 'dogrulanamadi') + '=' + m.quality;
    });
    log('kalite karsilastirmasi: ' + summary.join(' | '));

    var best = ranked[0];
    if (!best || !best.stream) return [];

    if (ranked.length > 1 && ranked[1].px > 0) {
      log('EN YUKSEK secildi: ' + best.quality + ' (' + best.w + 'x' + best.h + ')');
    }

    // Master korunur (ses gruplari #EXT-X-MEDIA'da), kalite etiketi en yuksek varyanttan.
    var finalStream = buildStream({
      title: best.stream.title,
      languageTitle: best.stream.languageTitle,
      url: best.stream.url,
      playerUrl: pageUrl,
      quality: best.quality,
      subtitles: best.stream.subtitles || [],
      ua: best.ua,
      description: buildCardDescription(best, best.stream)
    });

    (finalStream.subtitles || []).forEach(function (sub) {
      sub.headers = buildStreamHeaders(sub.url, pageUrl, best.ua);
    });

    return [finalStream];
  }).catch(function (err) {
    log('pickBestStream hatasi: ' + (err && err.message));
    return finalizeStreams(streams, pageUrl);
  });
}

function legacyDataPv(token, referer) {
  if (!token) return Promise.resolve(null);
  let chain = Promise.resolve(null);
  PLAYER_BASES.forEach(function (base) {
    chain = chain.then(function (found) {
      if (found) return found;
      const url = base + '/assets/js/s.php?s=' + encodeURIComponent(token);
      return fetchText(url, { 'User-Agent': UA, 'Accept': '*/*', 'Referer': referer }).then(function (text) {
        if (!text) return null;
        const m = text.match(/"stream"\s*:\s*"((?:[^"\\]|\\.)*)"/) ||
                  text.match(/"file"\s*:\s*"((?:[^"\\]|\\.)*)"/) ||
                  text.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/i);
        if (!m) return null;
        const url2 = cleanUrl(m[1]);
        return [buildStream({
          title: 'SelcukFlix',
          url: url2,
          playerUrl: base,
          quality: '1080p',
          subtitles: []
        })];
      });
    });
  });
  return chain;
}

function resolvePlayer(page, isMovie, season, episode) {
  if (!page || !page.html) return Promise.resolve([]);

  // 1) Sayfa dogrudan oynatici ise (NP_CONFIG) — yine de tek aday olarak olculur
  const inline = parseNpConfig(page.html);
  if (inline) {
    const inlineStreams = streamsFromConfig(inline, page.url, isMovie, season, episode, page.html);
    if (inlineStreams.length) {
      log('sayfada NP_CONFIG var, tek aday olarak olculuyor');
      return pickBestStream(inlineStreams, page.url);
    }
  }

  // 2) TUM oynatici adaylari (iframe'ler + metindeki player URL'leri + secureData)
  const decrypted = getSecureData(page.html);
  const candidates = collectPlayerCandidates(page.html, page.url, decrypted);
  if (candidates.length) {
    log(candidates.length + ' oynatici adayi: ' + candidates.slice(0, 4).map(hostOf).join(', '));
  }

  // 3) data-pv fallback + sayfada dogrudan m3u8
  const pv = page.html.match(/data-pv=["']([^"']+)["']/i);
  const directM3u8 = page.html.match(/(https?:\/\/[^"'\s<>\\]+\.m3u8[^"'\s<>\\]*)/i);

  // 4) TUM oynaticilardan stream topla, sonra EN YUKSEK kaliteyi sec
  return collectPlayerStreams(candidates, page, isMovie, season, episode).then(function (all) {
    if (all.length) {
      log(all.length + ' akis olculuyor (en yuksek kalite araniyor)');
      return pickBestStream(all, page.url);
    }

    // Hicbir oynaticidan stream gelmedi: sirayla yedeklere bak
    if (pv && pv[1]) {
      return legacyDataPv(pv[1], page.url).then(function (list) {
        if (list && list.length) return pickBestStream(list, page.url);
        return directM3u8Fallback(directM3u8, page.url);
      });
    }
    return directM3u8Fallback(directM3u8, page.url);
  });
}

/** Sayfada dogrudan m3u8 varsa son care olarak dene. */
function directM3u8Fallback(matchArr, pageUrl) {
  if (!matchArr || !matchArr[1]) return Promise.resolve([]);
  const url = cleanUrl(matchArr[1]);
  if (!url) return Promise.resolve([]);

  log('sayfada dogrudan m3u8 bulundu');
  return pickBestStream([buildStream({
    title: 'SelcukFlix',
    url: url,
    playerUrl: pageUrl,
    quality: '1080p',
    subtitles: []
  })], pageUrl);
}

// ---------- HIZLI AKIS (IMDb ID -> site API -> sayfa -> oynatici) ----------
/**
 * Tum seri adimlar kaldirildi:
 *   - TMDB: yalnizca /external_ids (kucuk, tek istek) — tam meta arkada PARALEL yuklenir
 *   - Site aramasi: IMDb ile kesin eslesme (searchByImdb, zaten cache'li)
 *   - Dizi: dizi sayfasi + bolum sayfasi (2 istek) yerine bolum sayfasi DOGRUDAN (1 istek)
 *   - Kimlik dogrulamasi: IMDb zaten kesin eslesme verdigi icin basliklarla tekrar dogrulanmaz
 * Dönüş: sayfa nesnesi {url, html} (bulunduysa) veya null (klasik akisa dus).
 */
function fastFindPage(imdb, isMovie, season, episode) {
  return searchByImdb({ imdbId: imdb }, isMovie).then(function (hit) {
    if (!hit || !hit.slug) return null;

    var base = SELCUKFLIX_BASE + '/' + String(hit.slug).replace(/^\/+/, '').replace(/\/+$/, '');
    var target;
    if (isMovie) {
      target = base.indexOf('/izle') === -1 ? base + '/izle' : base;
    } else {
      base = base.replace(/\/sezon-\d+\/bolum-\d+\/?$/i, '').replace(/\/+$/, '');
      target = base + '/sezon-' + season + '/bolum-' + episode;
    }

    return fetchText(target, SELCUKFLIX_HEADERS, NET_TIMEOUT).then(function (html) {
      if (!html) return null;

      // Film sayfasinda baska bir IMDb ID gorunuyorsa (nadir) klasik akisa dus.
      // Dizi bolum sayfasinda bolumun kendi IMDb ID'si olabilir -> orada kontrol YOK.
      if (isMovie) {
        var ident = extractPageIdentity(html);
        if (ident.imdbId && ident.imdbId.toLowerCase() !== String(imdb).toLowerCase()) {
          log('hizli yol: sayfa IMDb ID uyusmuyor (' + ident.imdbId + ' != ' + imdb + ')');
          return null;
        }
      }
      return { url: target, html: html };
    });
  });
}

function fastFlow(args, isMovie, season, episode, tick) {
  return fastImdbId(args.tmdbId, isMovie).then(function (imdb) {
    tick('imdb-id ' + (imdb || 'yok'));
    if (!imdb) return null;
    return fastFindPage(imdb, isMovie, season, episode);
  }).then(function (page) {
    tick(page ? 'sayfa alindi' : 'sayfa yok (klasik akis)');
    if (!page) return null;          // null = klasik akisa dus
    return resolvePlayer(page, isMovie, season, episode).then(function (streams) {
      tick('oynatici cozuldu (' + ((streams && streams.length) || 0) + ')');
      return streams || [];          // [] = sayfa bulundu ama stream yok (klasik de ayni sonucu verir)
    });
  }).catch(function (err) {
    log('hizli yol hatasi', err && err.message);
    return null;
  });
}

function classicFlow(tmdbPromise, isMovie, season, episode, tick) {
  return tmdbPromise
    .then(function (tmdb) {
      tick('tmdb tam meta');
      if (!tmdb || !tmdb.titles.length) { log('TMDB verisi alinamadi'); return null; }
      return findContent(tmdb, isMovie, season, episode);
    })
    .then(function (found) {
      tick('klasik icerik arama');
      if (!found) { log('icerik bulunamadi'); return null; }
      return getPlayerPage(found, isMovie, season, episode);
    })
    .then(function (page) {
      if (!page || !page.html) { log('oynatici sayfasi yuklenemedi'); return []; }
      return resolvePlayer(page, isMovie, season, episode);
    });
}



/* TMDB hafif: TEK istek (images/alternative_titles YOK). directFlow bunu kullanir. */
function tmdbFast(tmdbId, isMovie) {
  var clean = String(tmdbId || '').replace('tmdb:', '').trim();
  if (!clean) return Promise.resolve(null);
  var type = isMovie ? 'movie' : 'tv';
  var ck = 'fast:' + type + ':' + clean;

  try {
    if (typeof globalThis !== 'undefined' && globalThis.__NUVI_TMDB__ && globalThis.__NUVI_TMDB__[ck]) {
      return Promise.resolve(globalThis.__NUVI_TMDB__[ck]);
    }
  } catch (e) {}
  var hit = tmdbCacheGet(ck);
  if (hit) return Promise.resolve(hit);

  var idP = clean.indexOf('tt') === 0
    ? tmdbGet('find/' + clean + '?external_source=imdb_id').then(function (d) {
        var it = d && (isMovie ? (d.movie_results || [])[0] : (d.tv_results || [])[0]);
        return it ? it.id : null;
      })
    : Promise.resolve(clean);

  return idP.then(function (id) {
    if (!id) return null;
    return tmdbGet(type + '/' + id + '?language=tr-TR&append_to_response=external_ids')
      .then(function (d) {
        if (!d) return null;
        var titles = [];
        [d.name, d.title, d.original_name, d.original_title].forEach(function (t) {
          if (t && titles.indexOf(t) === -1) titles.push(t);
        });
        if (!titles.length) return null;
        var m = {
          tmdbId: String(d.id || id),
          imdbId: (d.external_ids && d.external_ids.imdb_id) || null,
          trTitle: d.title || d.name || null,
          originalTitle: d.original_title || d.original_name || null,
          enTitle: null,
          year: extractYear(d.first_air_date || d.release_date),
          titles: titles
        };
        tmdbCacheSet(ck, m);
        try {
          if (typeof globalThis !== 'undefined') {
            if (!globalThis.__NUVI_TMDB__) globalThis.__NUVI_TMDB__ = {};
            globalThis.__NUVI_TMDB__[ck] = m;
          }
        } catch (e) {}
        return m;
      });
  }).catch(function () { return null; });
}

function directCandidates(meta, isMovie, season, episode) {
  // Slug sirasi: ORIJINAL ad once (site slug'lari genelde orijinal/Ingilizce addan:
  // "Inception" -> /film/inception/izle; tr "Başlangıç" 404).
  var ordered = [meta.originalTitle, meta.enTitle, meta.trTitle].concat(meta.titles || []);
  var slugs = [];
  ordered.forEach(function (t) {
    var s = slugify(t);
    if (s && s.length >= 2 && slugs.indexOf(s) === -1) slugs.push(s);
  });
  var out = [];
  if (isMovie) {
    // Site film URL kalibi: /film/{slug}/izle  (izle olmadan 404).
    slugs.slice(0, 2).forEach(function (s) { out.push(SELCUKFLIX_BASE + '/film/' + s + '/izle'); });
    // Yil son ekli varyant: /film/{slug}-{yil}/izle (yalnizca 2 aday daha)
    if (meta.year) slugs.slice(0, 2).forEach(function (s) { out.push(SELCUKFLIX_BASE + '/film/' + s + '-' + meta.year + '/izle'); });
    return out.slice(0, 4);
  }
  slugs.slice(0, 2).forEach(function (s) {
    out.push(SELCUKFLIX_BASE + '/dizi/' + s + '/sezon-' + season + '/bolum-' + episode);
    if (meta.year) out.push(SELCUKFLIX_BASE + '/dizi/' + s + '-' + meta.year + '/sezon-' + season + '/bolum-' + episode);
  });
  return out.slice(0, 4);
}


function tryDirect(meta, isMovie, season, episode, tick) {
  var cands = directCandidates(meta, isMovie, season, episode);
  if (!cands.length) return Promise.resolve(null);

  var i = 0;
  function step() {
    if (i >= cands.length) return Promise.resolve(null);
    var url = cands[i++];
    return fetchText(url, SELCUKFLIX_HEADERS, NET_TIMEOUT).then(function (html) {
      if (!html) return step();
      if (/Sayfa bulunamad/i.test(html.slice(0, 800))) return step();

      var id = extractPageIdentity(html);
      if (!pageMatchesMeta(id, meta)) {
        log('dogrudan aday uyusmadi', url.replace(SELCUKFLIX_BASE, '') + ' (' + (id.trTitle || '?') + ')');
        return step();
      }
      log('dogrudan bulundu', url.replace(SELCUKFLIX_BASE, '') + ' (' + (id.trTitle || '?') + ')');
      if (tick) tick('sayfa hazir');
      return resolvePlayer({ url: url, html: html }, isMovie, season, episode);
    }).catch(function () { return step(); });
  }
  return step();
}

function directFlow(args, isMovie, season, episode, tick) {
  return tmdbFast(args.tmdbId, isMovie).then(function (meta) {
    if (!meta || !meta.titles || !meta.titles.length) return null;
    if (tick) tick('tmdb hazir');
    return tryDirect(meta, isMovie, season, episode, tick);
  });
}

function getStreams(a, b, c, d) {
  const t0 = Date.now();
  const args = parseArgs(a, b, c, d);
  const isMovie = args.isMovie;
  const season = args.season;
  const episode = args.episode;
  const tick = function (label) { log('[ZAMAN] ' + label + ' @' + (Date.now() - t0) + 'ms'); };

  if (!args.tmdbId) {
    log('TMDB kimligi yok');
    return Promise.resolve([]);
  }

  // Standart anahtar: film_{tmdbId} / dizi_{tmdbId}:S1E1
  var key = contentKey(args.tmdbId, isMovie);
  if (!isMovie) key += ':S' + season + 'E' + episode;

  // 1) NIHAI SONUC CACHE'I — ikinci acilis 0 ms olmali
  var cachedResult = cacheGet(STORES.result, key);
  if (cachedResult) {
    log('sonuc cache\'ten (' + (Date.now() - t0) + ' ms)');
    return Promise.resolve(cachedResult);
  }

  var task = directFlow(args, isMovie, season, episode, tick)
    .then(function (streams) {
      // null = sayfa bulunamadi -> yedek yollar.
      // []   = sayfa bulundu (dogrulandi) ama akis yok (orn. telif nedeniyle kaldirilmis)
      //        -> yedek yollara DUSME (bosuna istek atma).
      if (streams !== null) { log('dogrudan yol sonuc', streams.length); return streams; }
      var tmdbPromise = getTMDBData(args.tmdbId, isMovie);
      return fastFlow(args, isMovie, season, episode, tick)
        .then(function (s2) {
          if (s2 !== null) return s2;
          return classicFlow(tmdbPromise, isMovie, season, episode, tick);
        });
    })
    .then(function (streams) {
      if (!streams || !streams.length) { log('video akisi cozumlenemedi'); return []; }
      log(streams.length + ' stream bulundu (' + (Date.now() - t0) + ' ms)');
      return streams;
    })
    .catch(function (err) {
      log('hata', err && err.message);
      return [];
    });

  return withTimeout(task, TOTAL_BUDGET_MS, []).then(function (streams) {
    var list = Array.isArray(streams) ? streams : [];

    // Basarili sonucu cache'e yaz (bos sonuc YAZILMAZ: gecici hata kalici olmasin)
    if (list.length) cacheSet(STORES.result, key, list);

    log('bitti ' + ((Date.now() - t0) / 1000).toFixed(2) + 's');
    return list;
  });
}

if (typeof globalThis !== 'undefined') globalThis.getStreams = getStreams;

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    getStreams,
    getTMDBData,
    slugify,
    findContent,
    // Eslestirme katmani (test/teshis icin disa acildi)
    extractPageIdentity,
    pageMatchesMeta,
    verifyPage,
    titleScore,
    tokensOf,
    cleanTitleText,
    yearDiff,
    scoreCard,
    parseContentAnchors,
    loadListingIndex,
    findViaListing,
    // Oynatici cozumleme (teshis + coklu iframe destegi icin disa acildi)
    findIframeUrl,
    parseNpConfig,
    findPlayerUrlsInObject,
    fetchPlayerConfig,
    streamsFromConfig,
    verifyMaster,
    resolvePlayer,
    resolveViaMirrors,
    mirrorPlayerHosts,
    getPlayerPage,
    findEpisodeUrl,
    pickBestVariant,
    parseVariants,
    rankPlayer,
    collectPlayerCandidates,
    extractAllIframes,
    // Coklu oynatici + en yuksek kalite
    poolAll,
    collectPlayerStreams,
    measureStreams,
    rankByQuality,
    pickBestStream,
    dedupeStreams,
    parseSlugMeta,
    canonicalTitles,
    allTitles,
    probeNumericSlugs,
    // Sifreli API/sayfa verisi cozucu (teshis icin disa acildi)
    getSecureData,
    secureDataDecrypt,
    decryptPayload,
    searchByImdb,
    contentKey,
    STORES,
    cacheGet,
    cacheSet,
    parseNextData,
    buildStreamHeaders,
    withM3u8Hint,
    httpGetRetry,
    fetchText,
    fetchJson,
    postEmpty,
    findInApiJson,
    detectQuality,
    firstMatch,
    poolFirst,
    UAS,
    UAS_BROWSER,
    UA_ROTATION,
    PLAYBACK_NOTE
  };
}