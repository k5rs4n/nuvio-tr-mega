/* ==== ENGINE-SHAKE-BEGIN ==== */
/* Gomulu engine (tree-shaken): 44 tanim, yalniz bu saglayicinin kullandigi. */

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


var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36';

function httpJson(url, opts) {
  return request(url, opts).then(function (r) {
    if (!r.ok) return null;
    try { return JSON.parse(r.text); } catch (e) { return null; }
  });
}


function bestTitleScore(candidate, titles, candidateYear, targetYear) {
  var best = 0;
  for (var i = 0; i < (titles || []).length; i++) {
    var s = titleScore(candidate, titles[i], candidateYear, targetYear);
    if (s > best) best = s;
  }
  return best;
}

/* ------------------------------ dil / kart -------------------------- */


function extractYear(v) {
  if (!v) return null;
  if (typeof v === 'number' && v > 1900 && v < 2200) return v;
  var m = String(v).match(/(19|20)\d{2}/);
  return m ? Number(m[0]) : null;
}


function unique(arr) {
  var out = [];
  for (var i = 0; i < (arr || []).length; i++) {
    var v = arr[i];
    if (v && out.indexOf(v) === -1) out.push(v);
  }
  return out;
}

/* ------------------------------ skorlama ---------------------------- */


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
    originalLanguage: d.original_language ? String(d.original_language).toLowerCase() : null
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


var DOMAINS = {"animecix":{"name":"AnimeCix","dynamic":false,"hosts":["animecix.tv"],"player":["tau-video.xyz"]},"anizium":{"name":"Anizium","dynamic":false,"hosts":["anizium.co","www.anizium.co"],"api":["api.anizium.co","x.anizium.co"]},"dizibox":{"name":"DiziBOX","dynamic":true,"hosts":["www.dizibox.live","dizibox.live","dbx.molystream.org"]},"dizibal":{"name":"DiziBal","dynamic":true,"hosts":["dizibal.org","www.dizibal.org"]},"dizilla":{"name":"Dizilla","dynamic":true,"hosts":["dizilla.la","dizilla.co","dizilla.com","dizilla.net"]},"dizipal":{"name":"DiziPal","dynamic":true,"hosts":["dizipal1604.com","dizipal1605.com","dizipal1606.com","dizipal1603.com","dizipal.com"]},"fullhdfilmizlesene":{"name":"FullHDFilmizlesene","dynamic":true,"hosts":["www.fullhdfilmizlesene.now","fullhdfilmizlesene.now"],"subs":["subs.rapidvid.org"]},"hdfilmcehennemi":{"name":"HDFilmCehennemi","dynamic":false,"hosts":["www.hdfilmcehennemi.nl","hdfilmcehennemi.nl"]},"openanime":{"name":"OpenAnime","dynamic":false,"hosts":["openani.me"],"api":["api.openani.me","canvas.openani.me"],"cdn":"CDN_LINK (sayfa başına değişir)"},"selcukflix":{"name":"SelcukFlix","dynamic":true,"hosts":["selcukflix.app","www.selcukflix.app"]}};

var NET_SLOW = false;

var NET_SLOW_AT = 0;


return {
  base: base,
  UA: UA,
  httpJson: httpJson,
  bestTitleScore: bestTitleScore,
  extractYear: extractYear,
  unique: unique,
  httpGet: httpGet,
  langCodeOf: langCodeOf,
  makeStream: makeStream,
  buildCardDescription: buildCardDescription,
  tmdbInfo: tmdbInfo,
  hosts: hosts,
  request: request,
  titleScore: titleScore,
  normLang: normLang,
  flagLine: flagLine,
  tmdbCache: tmdbCache,
  dbg: dbg,
  cleanTmdbId: cleanTmdbId,
  tmdbGet: tmdbGet,
  tmdbShape: tmdbShape,
  sharedTmdbStore: sharedTmdbStore,
  fold: fold,
  hasLatin: hasLatin,
  domains: domains,
  DEFAULT_TIMEOUT: DEFAULT_TIMEOUT,
  looksCfChallenge: looksCfChallenge,
  withTimeout: withTimeout,
  timeoutSignal: timeoutSignal,
  netIsSlow: netIsSlow,
  markNetSlow: markNetSlow,
  normTitle: normTitle,
  tokensOf: tokensOf,
  LANGS: LANGS,
  FLAGS: FLAGS,
  FLAG_ORDER: FLAG_ORDER,
  makeCache: makeCache,
  DEBUG: DEBUG,
  TMDB_KEY: TMDB_KEY,
  TMDB_BASE: TMDB_BASE,
  TR_MAP: TR_MAP,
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
    try { console.log("[DiziBal] BASLADI id=" + a + " " + b + " S" + c + "E" + d); } catch (e) {}
    return Promise.resolve(__orig(a, b, c, d)).then(function (l) {
      try { console.log("[DiziBal] BITTI " + (Date.now() - t0) + "ms akis=" + (l ? l.length : 0)); } catch (e) {}
      return l;
    }, function (err) {
      try { console.log("[DiziBal] HATA " + (Date.now() - t0) + "ms " + (err && err.message)); } catch (e) {}
      return [];
    });
  }
  getStreams = __wrap;
})();
/* ---- /SUREC OLCUMU ---- */


// providers/dizibal.js — DiziBal (dizibal.org)
// Kaynağa özgü: /ara/oneri araması + pilavyer (data-pv → s.php → __PLAYER__).
'use strict';



var P = 'dizibal';
var BASE = E.base(P);
var PLAYER_FALLBACK = ['https://play2.pilavyerplay.top', 'https://pilavyerplay.top'];

var H = {
  'User-Agent': E.UA,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
  'Referer': BASE + '/'
};

function suggest(query) {
  if (!query) return Promise.resolve([]);
  return E.httpJson(BASE + '/ara/oneri?q=' + encodeURIComponent(query), {
    headers: Object.assign({}, H, { 'Accept': 'application/json' }),
    timeout: 5000
  }).then(function (j) {
    if (!j) return [];
    return [].concat(j.movies || [], j.series || [], j.anime || []).filter(function (x) { return x && x.url; });
  });
}

// Sonuçları başlık + yıl + tür ile puanla; en iyisi 55 puanın altındaysa eleme.
function pick(list, tmdb) {
  var best = null;
  var bestScore = 0;
  for (var i = 0; i < list.length; i++) {
    var it = list[i];
    var isMovieItem = String(it.type) === 'movie';
    if (isMovieItem !== tmdb.isMovie) continue;
    var s = E.bestTitleScore(it.title || '', tmdb.titles, E.extractYear(it.year), tmdb.year);
    if (s > bestScore) { bestScore = s; best = it; }
  }
  return bestScore >= 55 ? best : null;
}

function findContent(tmdb) {
  var queries = E.unique([tmdb.primary, tmdb.original]).slice(0, 2);
  var i = 0;
  function step() {
    if (i >= queries.length) return Promise.resolve(null);
    return suggest(queries[i++]).then(function (list) {
      return pick(list, tmdb) || step();
    });
  }
  return step();
}

function contentUrl(item, isMovie, season, episode) {
  var base = String(item.url).replace(/\/+$/, '');
  if (isMovie) return base;
  return base + '/season/' + season + '/episode/' + episode;
}

function playerBases(html, pageUrl) {
  var list = [];
  var core = String(html || '').match(/src=["'](https?:\/\/[^"']*pilavyer[^"']*?)\/assets\/js\/core\.js[^"']*["']/i);
  if (core && core[1]) list.push(core[1]);
  for (var i = 0; i < PLAYER_FALLBACK.length; i++) {
    if (list.indexOf(PLAYER_FALLBACK[i]) === -1) list.push(PLAYER_FALLBACK[i]);
  }
  return list;
}

function parsePlayer(text) {
  var m = String(text || '').match(/window\.__PLAYER__\s*=\s*(\{[\s\S]*?\});\s*(?:<\/script>|$|window\.|var |let |const |function )/i);
  if (m && m[1]) {
    try { return JSON.parse(m[1]); } catch (e) {}
  }
  var legacy = String(text || '').match(/(https?:\/\/[^"'\s]*api\/stream\.php\?[^"'\s]+)/i) ||
    String(text || '').match(/["'](\/api\/stream\.php\?[^"']+)["']/i);
  if (legacy && legacy[1]) {
    var u = legacy[1].replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
    return { stream: u, subs: [], audios: [] };
  }
  return null;
}

// data-pv -> oynatıcı tabanlarını sırayla dene (her taban 1 deneme).
function resolvePlayer(html, pageUrl) {
  var pv = String(html || '').match(/data-pv=["']([^"']+)["']/i);
  if (!pv || !pv[1]) return Promise.resolve(null);

  var bases = playerBases(html, pageUrl);
  var i = 0;
  function step() {
    if (i >= bases.length) return Promise.resolve(null);
    var base = bases[i++];
    return E.httpGet(base + '/assets/js/s.php?s=' + encodeURIComponent(pv[1]), {
      headers: { 'User-Agent': E.UA, 'Accept': '*/*', 'Referer': pageUrl },
      timeout: 6000
    }).then(function (r) {
      if (!r.ok) return step();
      var player = parsePlayer(r.text);
      if (player && player.stream) {
        return { player: player, origin: base };
      }
      return step();
    });
  }
  return step();
}

function buildStreams(resolved, isMovie, season, episode) {
  var player = resolved.player;
  var origin = resolved.origin;
  var headers = { 'User-Agent': E.UA, 'Referer': origin + '/', 'Origin': origin };

  var subtitles = [];
  var subLangs = [];
  var subs = Array.isArray(player.subs) ? player.subs : [];
  for (var i = 0; i < subs.length; i++) {
    var sub = subs[i];
    if (!sub || !sub.src) continue;
    var lang = String(sub.lang || 'tr').toLowerCase();
    var label = sub.label || (lang.indexOf('tr') === 0 ? 'Türkçe' : 'Altyazı');
    if (lang === 'st' || lang === 'sot' || String(label).toLowerCase().indexOf('sotho') !== -1) {
      lang = 'tr'; label = 'Türkçe';
    }
    var code = E.langCodeOf(lang, label) || 'tr';
    if (subLangs.indexOf(code) === -1) subLangs.push(code);
    subtitles.push({
      id: sub.sid || 'sub_' + lang,
      label: label,
      lang: lang,
      language: lang,
      title: label,
      name: label,
      url: String(sub.src).replace(/&amp;/g, '&'),
      headers: headers
    });
  }

  var audios = Array.isArray(player.audios) ? player.audios : [];
  var audioLangs = [];
  var hasDub = false;
  for (var a = 0; a < audios.length; a++) {
    var au = audios[a];
    if (!au) continue;
    var c = E.langCodeOf(au.lang, au.label);
    if (c && audioLangs.indexOf(c) === -1) audioLangs.push(c);
    if (au.lang === 'tr' || String(au.label || '').toLowerCase().indexOf('dublaj') !== -1) hasDub = true;
  }
  if (hasDub && audioLangs.indexOf('tr') === -1) audioLangs.unshift('tr');

  var languageTitle = hasDub && subtitles.length ? 'Dublaj / Altyazılı' : (hasDub ? 'Türkçe Dublaj' : 'Altyazılı');
  var quality = '1080p';

  return [E.makeStream({
    providerId: P,
    name: 'DiziBal',
    title: 'DiziBal' + (isMovie ? '' : ' S' + season + 'E' + episode) + ' • ' + languageTitle,
    url: String(player.stream).replace(/&amp;/g, '&').replace(/\\u0026/g, '&'),
    quality: quality,
    description: E.buildCardDescription(audioLangs, subLangs, quality, null),
    format: 'm3u8',
    language: hasDub ? 'tr' : 'ja',
    headers: headers,
    subtitles: subtitles
  })];
}

function getStreams(tmdbId, mediaType, season, episode) {
  var s = Number(season) || 1;
  var e = Number(episode) || 1;

  return E.tmdbInfo(tmdbId, mediaType).then(function (tmdb) {
    if (!tmdb) return null;
    return findContent(tmdb).then(function (item) { return item ? { tmdb: tmdb, item: item } : null; });
  }).then(function (ctx) {
    if (!ctx) return [];
    var url = contentUrl(ctx.item, ctx.tmdb.isMovie, s, e);
    return E.httpGet(url, { headers: H, timeout: 6000 }).then(function (r) {
      if (!r.ok) return null;
      return resolvePlayer(r.text, r.url || url);
    }).then(function (resolved) {
      if (!resolved) return [];
      return buildStreams(resolved, ctx.tmdb.isMovie, s, e);
    });
  }).catch(function () { return []; });
}

if (typeof module !== 'undefined' && module.exports) module.exports = { getStreams: getStreams };
if (typeof globalThis !== 'undefined') globalThis.getStreams = getStreams;
