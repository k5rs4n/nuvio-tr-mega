/* ==== ENGINE-SHAKE-BEGIN ==== */
/* Gomulu engine (tree-shaken): 39 tanim, yalniz bu saglayicinin kullandigi. */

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


var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36';

function httpJson(url, opts) {
  return request(url, opts).then(function (r) {
    if (!r.ok) return null;
    try { return JSON.parse(r.text); } catch (e) { return null; }
  });
}


function httpGet(url, opts) { return request(url, opts); }


function langCodeOf(lang, label) {
  var n = normLang(lang, label, false);
  if (n && n.code && n.code !== 'und') return n.code;
  var l = String(lang || '').trim().toLowerCase().split('-')[0];
  return l.length === 2 ? l : '';
}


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

function buildCardDescription(audioLangs, subLangs, quality, bitrate) {
  var line1 = 'Ses: ' + (flagLine(audioLangs, 3) || 'Orijinal');
  var subFlags = flagLine(subLangs, 3);
  if (subFlags) line1 += '  •  Altyazı: ' + subFlags;
  var detail = [quality || 'Auto'];
  if (bitrate) detail.push(bitrate);
  return line1 + '\n' + detail.join(' • ');
}


function bitrateFromSize(sizeBytes, durationSec) {
  var sz = Number(sizeBytes), dur = Number(durationSec);
  if (!sz || !dur || sz <= 0 || dur <= 0) return null;
  var mbps = (sz * 8) / dur / 1e6;
  if (mbps < 0.3 || mbps > 80) return null;
  return mbps >= 10 ? Math.round(mbps) + ' Mbps' : mbps.toFixed(1) + ' Mbps';
}


function cleanTmdbId(v) {
  return String(v === undefined || v === null ? '' : v).replace('tmdb:', '').trim();
}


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


function unique(arr) {
  var out = [];
  for (var i = 0; i < (arr || []).length; i++) {
    var v = arr[i];
    if (v && out.indexOf(v) === -1) out.push(v);
  }
  return out;
}

/* ------------------------------ skorlama ---------------------------- */


function domains() { return DOMAINS; }

// domains.json anahtarından host listesi. hosts[0] birincil.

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


function normLang(lang, label, forced) {
  var l = fold(lang).trim();
  var n = fold(label).trim();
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
      if (nc === LANGS[i][0] || nc.indexOf(LANGS[i][2]) !== -1 || nc.indexOf(fold(LANGS[i][3])) !== -1) { found = LANGS[i]; break; }
    }
  }

  var baseName = found ? found[3] : (String(label || lang || 'Altyazı').replace(/\s*[(\-]\s*(?:forced|zorunlu)\)?/gi, '').trim() || 'Altyazı');
  return {
    code: found ? found[0] : (l.length === 2 ? l : 'und'),
    iso3: found ? found[1] : (l.length === 3 ? l : 'und'),
    language: found ? found[2].charAt(0).toUpperCase() + found[2].slice(1) : baseName,
    name: baseName + (isForced ? ' (Zorunlu)' : ''),
    forced: isForced
  };
}


function flagLine(langs, maxFlags) {
  var uniq = unique((langs || []).map(function (c) { return String(c || '').split('-')[0].toLowerCase(); }))
    .filter(function (k) { return k && k !== 'und' && k !== 'unknown'; });

  uniq.sort(function (a, b) {
    var x = FLAG_ORDER.indexOf(a), y = FLAG_ORDER.indexOf(b);
    if (x !== -1 && y !== -1) return x - y;
    if (x !== -1) return -1;
    if (y !== -1) return 1;
    return a < b ? -1 : a > b ? 1 : 0;
  });

  var shown = [];
  for (var i = 0; i < uniq.length && shown.length < (maxFlags || 3); i++) {
    if (FLAGS[uniq[i]]) shown.push(FLAGS[uniq[i]]);
  }
  if (!shown.length) return '';
  var rest = uniq.length - shown.length;
  return shown.join(' / ') + (rest > 0 ? ' +' + rest : '');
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

function fold(s) {
  var out = String(s === undefined || s === null ? '' : s)
    .replace(/[ıİşŞğĞüÜöÖçÇ]/g, function (c) { return TR_MAP[c] || c; })
    .toLowerCase();
  try { out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
  return out;
}


function hasLatin(s) { return /[a-z]/i.test(fold(s)); }


var DOMAINS = {"animecix":{"name":"AnimeCix","dynamic":false,"hosts":["animecix.tv"],"player":["tau-video.xyz"]},"anizium":{"name":"Anizium","dynamic":false,"hosts":["anizium.co","www.anizium.co"],"api":["api.anizium.co","x.anizium.co"]},"dizibox":{"name":"DiziBOX","dynamic":true,"hosts":["www.dizibox.live","dizibox.live","dbx.molystream.org"]},"dizibal":{"name":"DiziBal","dynamic":true,"hosts":["dizibal.org","www.dizibal.org"]},"dizilla":{"name":"Dizilla","dynamic":true,"hosts":["dizilla.la","dizilla.co","dizilla.com","dizilla.net"]},"dizipal":{"name":"DiziPal","dynamic":true,"hosts":["dizipal1604.com","dizipal1605.com","dizipal1606.com","dizipal1603.com","dizipal.com"]},"fullhdfilmizlesene":{"name":"FullHDFilmizlesene","dynamic":true,"hosts":["www.fullhdfilmizlesene.now","fullhdfilmizlesene.now"],"subs":["subs.rapidvid.org"]},"hdfilmcehennemi":{"name":"HDFilmCehennemi","dynamic":false,"hosts":["www.hdfilmcehennemi.nl","hdfilmcehennemi.nl"]},"openanime":{"name":"OpenAnime","dynamic":false,"hosts":["openani.me"],"api":["api.openani.me","canvas.openani.me"],"cdn":"CDN_LINK (sayfa başına değişir)"},"selcukflix":{"name":"SelcukFlix","dynamic":true,"hosts":["selcukflix.app","www.selcukflix.app"]}};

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

var LANGS = [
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


var FLAGS = {
  tr: '🇹🇷', en: '🇬🇧', ja: '🇯🇵', ko: '🇰🇷', de: '🇩🇪', fr: '🇫🇷', es: '🇪🇸', it: '🇮🇹', ru: '🇷🇺', pt: '🇵🇹',
  ar: '🇸🇦', az: '🇦🇿', hi: '🇮🇳', zh: '🇨🇳', nl: '🇳🇱', pl: '🇵🇱', uk: '🇺🇦', el: '🇬🇷', sv: '🇸🇪', no: '🇳🇴',
  da: '🇩🇰', fi: '🇫🇮', cs: '🇨🇿', hu: '🇭🇺', ro: '🇷🇴', bg: '🇧🇬', hr: '🇭🇷', sr: '🇷🇸', th: '🇹🇭', vi: '🇻🇳',
  id: '🇮🇩', ms: '🇲🇾', fa: '🇮🇷', he: '🇮🇱'
};


var FLAG_ORDER = ['tr', 'en', 'ja', 'ko', 'de', 'fr', 'es', 'it', 'ru', 'pt', 'ar', 'az', 'hi', 'nl', 'pl', 'uk', 'el', 'zh'];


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


var TR_MAP = { 'ı': 'i', 'İ': 'i', 'ş': 's', 'Ş': 's', 'ğ': 'g', 'Ğ': 'g', 'ü': 'u', 'Ü': 'u', 'ö': 'o', 'Ö': 'o', 'ç': 'c', 'Ç': 'c' };


var NET_SLOW = false;

var NET_SLOW_AT = 0;


return {
  hosts: hosts,
  UA: UA,
  httpJson: httpJson,
  httpGet: httpGet,
  langCodeOf: langCodeOf,
  makeStream: makeStream,
  buildCardDescription: buildCardDescription,
  bitrateFromSize: bitrateFromSize,
  cleanTmdbId: cleanTmdbId,
  tmdbInfo: tmdbInfo,
  unique: unique,
  domains: domains,
  request: request,
  normLang: normLang,
  flagLine: flagLine,
  tmdbCache: tmdbCache,
  dbg: dbg,
  tmdbGet: tmdbGet,
  tmdbShape: tmdbShape,
  sharedTmdbStore: sharedTmdbStore,
  fold: fold,
  hasLatin: hasLatin,
  DOMAINS: DOMAINS,
  DEFAULT_TIMEOUT: DEFAULT_TIMEOUT,
  looksCfChallenge: looksCfChallenge,
  withTimeout: withTimeout,
  timeoutSignal: timeoutSignal,
  netIsSlow: netIsSlow,
  markNetSlow: markNetSlow,
  LANGS: LANGS,
  FLAGS: FLAGS,
  FLAG_ORDER: FLAG_ORDER,
  makeCache: makeCache,
  DEBUG: DEBUG,
  TMDB_KEY: TMDB_KEY,
  TMDB_BASE: TMDB_BASE,
  TR_MAP: TR_MAP,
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
    try { console.log("[AnimeCix] BASLADI id=" + a + " " + b + " S" + c + "E" + d); } catch (e) {}
    return Promise.resolve(__orig(a, b, c, d)).then(function (l) {
      try { console.log("[AnimeCix] BITTI " + (Date.now() - t0) + "ms akis=" + (l ? l.length : 0)); } catch (e) {}
      return l;
    }, function (err) {
      try { console.log("[AnimeCix] HATA " + (Date.now() - t0) + "ms " + (err && err.message)); } catch (e) {}
      return [];
    });
  }
  getStreams = __wrap;
})();
/* ---- /SUREC OLCUMU ---- */


// providers/animecix.js — AnimeCix (animecix.tv → tau-video.xyz)
// Kaynağa özgü: secure/search, best-video redirect, tau-video API.
'use strict';



var P = 'animecix';
var host = E.hosts(P)[0] || 'animecix.tv';
var BASE = 'https://' + host;
var TAU = 'https://tau-video.xyz';

var H = {
  'User-Agent': E.UA,
  'Accept': 'application/json',
  'Referer': BASE + '/'
};

// 1) Arama: sonuçlar tmdb_id taşır -> TMDB id ile birebir eşleşir.
function search(query) {
  return E.httpJson(BASE + '/secure/search/' + encodeURIComponent(query) + '?type=undefined&limit=8&provider=null', { headers: H, timeout: 5000 })
    .then(function (d) { return d && d.results ? d.results : []; });
}

function pick(results, tmdbId, imdbId) {
  var tmdb = String(tmdbId == null ? '' : tmdbId).replace(/^tmdb:/i, '').trim();
  var imdb = String(imdbId == null ? '' : imdbId).trim().toLowerCase();
  for (var i = 0; i < results.length; i++) {
    var row = results[i];
    if (!row) continue;
    if (/^\d+$/.test(tmdb) && String(row.tmdb_id) === tmdb) return row;
    var rowImdb = String(row.imdb_id || row.imdb || '').trim().toLowerCase();
    if (/^tt\d+$/.test(imdb) && rowImdb === imdb) return row;
  }
  return null;
}

// 2) best-video oynatıcıya yönlendirir: /embed/{tauId}?vid={id}
function bestVideo(animeId, season, episode) {
  return E.httpGet(BASE + '/secure/best-video?titleId=' + animeId + '&episode=' + episode + '&season=' + season, {
    headers: Object.assign({}, H, { 'Accept': 'text/html,application/json,*/*' }),
    timeout: 5000
  }).then(function (r) {
    if (!r.ok) return null;
    var m = String(r.url || '').match(/\/embed\/([a-f0-9]+)/i);
    if (!m) return null;
    var v = String(r.url).match(/[?&]vid=(\d+)/);
    return { tauId: m[1], vid: v ? v[1] : null, url: r.url };
  });
}

function firstVideo(animeId) {
  return E.httpJson(BASE + '/secure/first-video?titleId=' + animeId, { headers: H, timeout: 5000 });
}

// 3) tau-video: kalite listesi + altyazı izleri
function tauStream(tauId, vid) {
  return E.httpJson(TAU + '/api/video/' + tauId + '?vid=' + vid, {
    headers: { 'User-Agent': E.UA, 'Accept': '*/*', 'Referer': TAU + '/', 'Origin': TAU },
    timeout: 5000
  });
}

function streamsFrom(anime, tau, season, episode) {
  if (!tau || !Array.isArray(tau.urls) || !tau.urls.length) return [];
  var s = Number(tau.season_number) || season;
  var e = Number(tau.episode_number) || episode;

  var subLangs = [];
  (Array.isArray(tau.subs) ? tau.subs : []).forEach(function (x) {
    if (!x) return;
    var c = E.langCodeOf(x.lang || x.language, x.label || x.name);
    if (c) subLangs.push(c);
  });

  var out = [];
  for (var i = 0; i < tau.urls.length; i++) {
    var u = tau.urls[i];
    if (!u || !u.url) continue;
    var isDub = /(?:^|[._-])dub|trdub|dublaj/i.test(String(u.url) + ' ' + String(u.label));
    var audio = isDub ? ['tr'] : ['ja'];
    var quality = u.label || 'Auto';
    out.push(E.makeStream({
      providerId: P,
      name: 'AnimeCix ' + quality,
      title: (anime.name_english || anime.name) + ' S' + s + 'E' + e + ' [' + quality + ']',
      url: u.url,
      quality: quality,
      description: E.buildCardDescription(audio, subLangs, quality, E.bitrateFromSize(u.size, tau.duration)),
      size: u.size,
      format: 'mp4',
      language: isDub ? 'tr' : 'ja',
      headers: { 'User-Agent': E.UA, 'Referer': TAU + '/' }
    }));
  }
  // Kaliteye gore AZALAN siralama: en yuksek (1080p) once.
  out.sort(function (a, b) {
    var qa = parseInt(String(a.quality || '0').replace(/[^0-9]/g, ''), 10) || 0;
    var qb = parseInt(String(b.quality || '0').replace(/[^0-9]/g, ''), 10) || 0;
    return qb - qa;
  });
  return out;
}


/* ==================================================================== */
/* SITEMAP YEDEK COZUMLEYICI                                            */
/* ==================================================================== */
/*
 * Site aramasi bazi populer basliklari bulamiyor (HxH, Naruto...).
 * /sitemap.xml -> sitemaps/titles-1.xml : 4800+ /titles/{id}/{slug} URL'si.
 * Arama sonuc vermezse slug eslesmesiyle titleId bulunur, sonra ayni
 * best-video/first-video -> tau-video akisi kullanilir.
 */
var TITLE_INDEX = null;
var TITLE_INDEX_P = null;

function stripHtml(s2) {
  return String(s2 || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function loadTitleIndex() {
  if (TITLE_INDEX) return Promise.resolve(TITLE_INDEX);
  if (TITLE_INDEX_P) return TITLE_INDEX_P;
  var hdr = { "User-Agent": E.UA, "Accept": "application/xml,*/*", "Referer": BASE + "/" };
  TITLE_INDEX_P = E.httpGet(BASE + "/sitemap.xml", { headers: hdr, timeout: 3000 }).then(function (r) {
    var m = String(r.text || "").match(/https?:\/\/[^"<]*\/sitemaps\/titles-\d+\.xml/g);
    if (!m || !m.length) return [];
    return E.httpGet(m[0], { headers: hdr, timeout: 5000 }).then(function (x) {
      var list = [];
      var re = /<loc>https?:\/\/[^<]*\/titles\/(\d+)\/([^<\s]+)<\/loc>/g;
      for (var i = 0; i < 20000; i++) {
        var mm = re.exec(String(x.text || ""));
        if (!mm) break;
        var slug = "";
        try { slug = decodeURIComponent(mm[2]); } catch (e) { slug = mm[2]; }
        list.push({ id: mm[1], slug: String(slug).toLowerCase() });
      }
      TITLE_INDEX = list;
      return list;
    });
  }).catch(function () { return []; });
  return TITLE_INDEX_P;
}

function normSlug(s2) {
  return String(s2 || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function findSitemapCandidates(tmdb, index) {
  var targets = [];
  (tmdb.titles || []).forEach(function (t) {
    var n = normSlug(t);
    if (n.length > 2 && targets.indexOf(n) === -1) targets.push(n);
  });
  if (!targets.length || !index || !index.length) return [];

  var out = [];
  var seen = {};
  function add(c) { if (c && !seen[c.id]) { seen[c.id] = 1; out.push(c); } }

  // 1) tam eslesme (normalize edilmis slug == baslik)
  for (var a = 0; a < index.length; a++) {
    var na = normSlug(index[a].slug);
    if (targets.indexOf(na) !== -1) add({ id: index[a].id, slug: index[a].slug, rank: 0 });
  }
  // 2) yil sonlu eslesme: "hunter-x-hunter-(2011)" -> hunterxhunter2011
  if (tmdb.year) {
    var yr = String(tmdb.year);
    for (var b = 0; b < index.length; b++) {
      var nb = normSlug(index[b].slug);
      var hit = false;
      for (var k = 0; k < targets.length; k++) {
        if (nb === targets[k] + yr) { hit = true; break; }
      }
      if (hit) add({ id: index[b].id, slug: index[b].slug, rank: 1 });
    }
  }
  // 3) uzun basliklarda onek eslesmesi (baslik >= 8 karakter)
  for (var c = 0; c < index.length; c++) {
    var nc = normSlug(index[c].slug);
    for (var t = 0; t < targets.length; t++) {
      if (targets[t].length >= 8 && nc.indexOf(targets[t]) === 0) {
        add({ id: index[c].id, slug: index[c].slug, rank: 2 });
        break;
      }
    }
  }

  out.sort(function (x, y) {
    if (x.rank !== y.rank) return x.rank - y.rank;
    return Number(x.id) - Number(y.id);
  });
  return out.slice(0, 5);
}

function firstVideoHit(animeId, s, e) {
  return bestVideo(animeId, s, e).then(function (found) {
    if (found && found.vid) return { tauId: found.tauId, vid: found.vid };
    if (s !== 1 || e !== 1) return null;
    return firstVideo(animeId).then(function (fv) {
      if (!fv || !fv.url || !fv.id) return null;
      var m = String(fv.url).match(/\/embed\/([a-f0-9]+)/);
      return m ? { tauId: m[1], vid: fv.id } : null;
    });
  });
}

function trySitemap(tmdb, s, e) {
  return loadTitleIndex().then(function (index) {
    var cands = findSitemapCandidates(tmdb, index);
    if (!cands.length) return null;
    var i = 0;
    function step() {
      if (i >= cands.length) return Promise.resolve(null);
      var c = cands[i++];
      return firstVideoHit(c.id, s, e).then(function (hit) {
        if (!hit) return step();
        return {
          anime: { id: c.id, name: tmdb.primary, name_english: tmdb.primary },
          tauId: hit.tauId, vid: hit.vid
        };
      }).catch(function () { return step(); });
    }
    return step();
  });
}

function getStreams(tmdbId, mediaType, season, episode) {
  if (String(mediaType) === 'movie') return Promise.resolve([]);
  var s = Number(season) || 1;
  var e = Number(episode) || 1;
  var id = E.cleanTmdbId(tmdbId);

  return E.tmdbInfo(tmdbId, mediaType, 'en-US').then(function (tmdb) {
    if (!tmdb) return null;

    // Yalniz anime: TMDB turunde 16 (Animation) yoksa arama/sitemap istekleri
    // hic atilmaz (normal dizilerde 0 ek istek).
    var genres = tmdb.genres || [];
    if (genres.length && genres.indexOf(16) === -1) return null;

    // 1) Site aramasi: sonuclar tmdb_id tasir -> TMDB id ile birebir eslesir.
    var queries = E.unique([tmdb.primary, tmdb.original]).slice(0, 2);
    var i = 0;
    function step() {
      if (i >= queries.length) return Promise.resolve(null);
      return search(queries[i++]).then(function (res) {
        var numeric = tmdb && /^\d+$/.test(String(tmdb.id || '')) ? String(tmdb.id) : (/^\d+$/.test(id) ? id : '');
        var imdb = (tmdb && tmdb.imdb) || (/^tt\d+$/i.test(id) ? id : '');
        var hit = pick(res, numeric, imdb);
        return hit || step();
      });
    }

    return step().then(function (anime) {
      // 2) Arama bulduysa oynaticiya git.
      var viaSearch = anime
        ? bestVideo(anime.id, s, e).then(function (found) {
            if (found && found.vid) return { tauId: found.tauId, vid: found.vid, anime: anime };
            if (s === 1 && e === 1) {
              return firstVideo(anime.id).then(function (fv) {
                if (!fv || !fv.url || !fv.id) return null;
                var m = String(fv.url).match(/\/embed\/([a-f0-9]+)/);
                return m ? { tauId: m[1], vid: fv.id, anime: anime } : null;
              });
            }
            return null;
          })
        : Promise.resolve(null);

      return viaSearch.then(function (hit) {
        if (hit) return hit;
        // 3) Sitemap yedegi YALNIZ animelerde: TMDB turu 16 (Animation) yoksa
        //    600 KB'lik titles sitemap'i indirme (film/dizi icin bos don).
        var g = tmdb.genres || [];
        if (g.length && g.indexOf(16) === -1) return null;
        return trySitemap(tmdb, s, e);
      });
    });
  }).then(function (hit) {
    if (!hit) return [];
    return tauStream(hit.tauId, hit.vid).then(function (tau) {
      return streamsFrom(hit.anime, tau, s, e);
    });
  }).catch(function () { return []; });
}

if (typeof module !== 'undefined' && module.exports) module.exports = { getStreams: getStreams };
if (typeof globalThis !== 'undefined') globalThis.getStreams = getStreams;
