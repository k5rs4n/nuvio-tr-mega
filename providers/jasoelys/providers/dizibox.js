/* ==== ENGINE-SHAKE-BEGIN ==== */
/* Gomulu engine (tree-shaken): 53 tanim, yalniz bu saglayicinin kullandigi. */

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

function absUrl(href, base) {
  var h = String(href || '').trim();
  if (!h || /^(data|javascript|mailto|tel):/i.test(h)) return '';
  if (/^https?:\/\//i.test(h)) return h;
  if (h.indexOf('//') === 0) return 'https:' + h;

  var b = splitOrigin(base);
  if (!b) {
    // taban geçersizse URL API'sine düşmeyi DENE, olmazsa boş
    try { return new URL(h, base).href; } catch (e) { return ''; }
  }

  if (h.charAt(0) === '?') return b.scheme + '//' + b.host + (b.rest.split('?')[0] || '/') + h;
  if (h.charAt(0) === '#') return b.scheme + '//' + b.host + b.rest + h;

  if (h.charAt(0) === '/') {
    return b.scheme + '//' + b.host + normalizePath(h.split('?')[0].split('#')[0]) +
      (h.indexOf('?') !== -1 ? '?' + h.split('?')[1] : '');
  }

  // göreli: tabanın dizinine ekle
  var basePath = b.rest.split('?')[0].split('#')[0] || '/';
  var dir = basePath.replace(/[^/]*$/, '');
  return b.scheme + '//' + b.host + normalizePath(dir + h.split('?')[0].split('#')[0]) +
    (h.indexOf('?') !== -1 ? '?' + h.split('?')[1] : '');
}


function stripTags(s) { return decodeEntities(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); }

/*
 * URL çözümleme — URL API'si KULLANILMAZ.
 * Hermes/RN'in URL polyfill'i göreli yolları çözemez (new URL('/q/1', base)
 * fırlatır) ve bu, oynatıcı isteklerinde Origin/Referer'ı boş bırakıp 403'e
 * yol açıyordu. Aşağıdaki sürüm saf string işlemi yapar.
 */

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


function mapLimit(items, limit, worker) {
  var list = items || [];
  var out = new Array(list.length);
  var next = 0;
  var max = Math.max(1, limit || 3);

  function run() {
    if (next >= list.length) return Promise.resolve(out);
    var idx = next++;
    return Promise.resolve(worker(list[idx], idx))
      .then(function (v) { out[idx] = v; }, function () { out[idx] = null; })
      .then(run);
  }

  var runners = [];
  for (var i = 0; i < max && i < list.length; i++) runners.push(run());
  return Promise.all(runners).then(function () { return out; });
}

/* ------------------------------- tmdb ------------------------------- */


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

function originOf(u) {
  var p = splitOrigin(u);
  if (p) return p.scheme + '//' + p.host;
  // şema yoksa host'u yine de çıkar
  var h = String(u || '').match(/^\/\/([^/?#]+)/);
  if (h) return 'https://' + h[1];
  return '';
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


function slugify(s) {
  var out = fold(s).replace(/['"’‘`´]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return out.replace(/-{2,}/g, '-');
}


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


function domains() { return DOMAINS; }

// domains.json anahtarından host listesi. hosts[0] birincil.

function splitOrigin(u) {
  var m = String(u || '').match(/^(https?:)\/\/([^/?#]+)([\s\S]*)$/i);
  if (!m) return null;
  return { scheme: m[1].toLowerCase(), host: m[2], rest: m[3] || '' };
}


function normalizePath(path) {
  var out = [];
  var parts = String(path || '').split('/');
  for (var i = 0; i < parts.length; i++) {
    var seg = parts[i];
    if (seg === '.' || seg === '') continue;
    if (seg === '..') { if (out.length) out.pop(); continue; }
    out.push(seg);
  }
  return '/' + out.join('/');
}


function base(key) {
  var h = hosts(key);
  return h.length ? 'https://' + h[0] : '';
}


function decodeEntities(s) {
  return String(s || '').replace(/&(#?\w+);/g, function (m, k) {
    if (ENTITIES[k] !== undefined) return ENTITIES[k];
    if (k.charAt(0) === '#') {
      var code = Number(k.slice(1));
      if (!isNaN(code)) { try { return String.fromCharCode(code); } catch (e) {} }
    }
    return m;
  });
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


var DOMAINS = {"animecix":{"name":"AnimeCix","dynamic":false,"hosts":["animecix.tv"],"player":["tau-video.xyz"]},"anizium":{"name":"Anizium","dynamic":false,"hosts":["anizium.co","www.anizium.co"],"api":["api.anizium.co","x.anizium.co"]},"dizibox":{"name":"DiziBOX","dynamic":true,"hosts":["www.dizibox.live","dizibox.live","dbx.molystream.org"]},"dizibal":{"name":"DiziBal","dynamic":true,"hosts":["dizibal.org","www.dizibal.org"]},"dizilla":{"name":"Dizilla","dynamic":true,"hosts":["dizilla.la","dizilla.co","dizilla.com","dizilla.net"]},"dizipal":{"name":"DiziPal","dynamic":true,"hosts":["dizipal1604.com","dizipal1605.com","dizipal1606.com","dizipal1603.com","dizipal.com"]},"fullhdfilmizlesene":{"name":"FullHDFilmizlesene","dynamic":true,"hosts":["www.fullhdfilmizlesene.now","fullhdfilmizlesene.now"],"subs":["subs.rapidvid.org"]},"hdfilmcehennemi":{"name":"HDFilmCehennemi","dynamic":false,"hosts":["www.hdfilmcehennemi.nl","hdfilmcehennemi.nl"]},"openanime":{"name":"OpenAnime","dynamic":false,"hosts":["openani.me"],"api":["api.openani.me","canvas.openani.me"],"cdn":"CDN_LINK (sayfa başına değişir)"},"selcukflix":{"name":"SelcukFlix","dynamic":true,"hosts":["selcukflix.app","www.selcukflix.app"]}};

var ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#8217': '’', '#8211': '–', '#8212': '—' };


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


var TR_MAP = { 'ı': 'i', 'İ': 'i', 'ş': 's', 'Ş': 's', 'ğ': 'g', 'Ğ': 'g', 'ü': 'u', 'Ü': 'u', 'ö': 'o', 'Ö': 'o', 'ç': 'c', 'Ç': 'c' };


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


var NET_SLOW = false;

var NET_SLOW_AT = 0;


return {
  hosts: hosts,
  UA: UA,
  absUrl: absUrl,
  stripTags: stripTags,
  httpGet: httpGet,
  bestTitleScore: bestTitleScore,
  mapLimit: mapLimit,
  qualityFromResolution: qualityFromResolution,
  originOf: originOf,
  tmdbInfo: tmdbInfo,
  unique: unique,
  slugify: slugify,
  langCodeOf: langCodeOf,
  makeStream: makeStream,
  buildCardDescription: buildCardDescription,
  domains: domains,
  splitOrigin: splitOrigin,
  normalizePath: normalizePath,
  base: base,
  decodeEntities: decodeEntities,
  request: request,
  titleScore: titleScore,
  tmdbCache: tmdbCache,
  dbg: dbg,
  cleanTmdbId: cleanTmdbId,
  tmdbGet: tmdbGet,
  tmdbShape: tmdbShape,
  sharedTmdbStore: sharedTmdbStore,
  fold: fold,
  hasLatin: hasLatin,
  normLang: normLang,
  flagLine: flagLine,
  DOMAINS: DOMAINS,
  ENTITIES: ENTITIES,
  DEFAULT_TIMEOUT: DEFAULT_TIMEOUT,
  looksCfChallenge: looksCfChallenge,
  withTimeout: withTimeout,
  timeoutSignal: timeoutSignal,
  netIsSlow: netIsSlow,
  markNetSlow: markNetSlow,
  normTitle: normTitle,
  tokensOf: tokensOf,
  makeCache: makeCache,
  DEBUG: DEBUG,
  TMDB_KEY: TMDB_KEY,
  TMDB_BASE: TMDB_BASE,
  httpJson: httpJson,
  TR_MAP: TR_MAP,
  LANGS: LANGS,
  FLAGS: FLAGS,
  FLAG_ORDER: FLAG_ORDER,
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
    try { console.log("[DiziBOX] BASLADI id=" + a + " " + b + " S" + c + "E" + d); } catch (e) {}
    return Promise.resolve(__orig(a, b, c, d)).then(function (l) {
      try { console.log("[DiziBOX] BITTI " + (Date.now() - t0) + "ms akis=" + (l ? l.length : 0)); } catch (e) {}
      return l;
    }, function (err) {
      try { console.log("[DiziBOX] HATA " + (Date.now() - t0) + "ms " + (err && err.message)); } catch (e) {}
      return [];
    });
  }
  getStreams = __wrap;
})();
/* ---- /SUREC OLCUMU ---- */


// providers/dizibox.js — DiziBOX (dizibox.live)
// Kaynağa özgü: bölüm URL kalıbı, king.php → molystream (sheila) m3u8.
'use strict';



var P = 'dizibox';
var SITE = 'https://' + (E.hosts(P)[0] || 'www.dizibox.live');
var HOME = SITE + '/';

var H = {
  'User-Agent': E.UA,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
  'Referer': HOME
};

var SKIP_HOSTS = ['youtube.com', 'youtu.be', 'googletagmanager', 'google-analytics', 'cdnimages', 'facebook.com', 'twitter.com'];
var MOLY = 'https://dbx.molystream.org';

function isBlockedText(t) {
  return /cf-error-details|Just a moment\.\.\.|DiziBOX - 500 ERROR|VPN veya Server ip adresi/i.test(String(t || ''));
}

function isSkippable(url) {
  var l = String(url).toLowerCase();
  for (var i = 0; i < SKIP_HOSTS.length; i++) if (l.indexOf(SKIP_HOSTS[i]) !== -1) return true;
  return false;
}

function extractIframes(html, base) {
  var out = [];
  var text = String(html || '');
  var re = /<iframe[^>]+src=["']([^"']+)["']/gi;
  for (var i = 0; i < 40; i++) {
    var m = re.exec(text);
    if (!m) break;
    var src = E.absUrl(m[1], base);
    if (src && !isSkippable(src) && out.indexOf(src) === -1) out.push(src);
  }
  return out;
}

function unescapeHtml(s) {
  return E.stripTags(String(s || '').replace(/&#0*39;|&#x27;|&apos;|&#8217;/g, "'"));
}

/* --------------------------- bölüm sayfası --------------------------- */

// Bölüm URL kalıpları, isabet olasılığına göre sıralı (sahada ölçüldü):
//   /diziler/{slug}-{s}-sezon-{e}-bolum/   ve   /{slug}-{s}-sezon-{e}-bolum-izle/
function candidates(slug, s, e) {
  var mid = '-' + s + '-sezon-' + e + '-bolum';
  return [
    SITE + '/diziler/' + slug + mid + '/',
    SITE + '/' + slug + mid + '-izle/',
    SITE + '/' + slug + mid + '/',
    SITE + '/diziler/' + slug + mid + '-izle/'
  ];
}

// Bölüm sayfası başlığı: "A Body That Works 1.Sezon 1.Bölüm" -> "A Body That Works"
function pageTitle(html) {
  var og = (String(html || '').match(/property="og:title"\s+content="([^"]*)"/i) || [])[1];
  var t = og || (String(html || '').match(/<title>([^<]*)</i) || [])[1] || '';
  return unescapeHtml(t)
    .replace(/\s*\d+\s*\.?\s*Sezon\s*\d+\s*\.?\s*Bölüm.*$/i, '')
    .replace(/\s*izle\s*\|\s*DiziBOX.*$/i, '')
    .trim();
}

function isEpisodePage(text, s, e) {
  if (!text || text.length < 4096 || isBlockedText(text)) return false;
  if (!/<iframe[^>]+src=/i.test(text)) return false;
  if (/Sayfa bulunamadı/i.test(text.slice(0, 4000))) return false;
  var se = new RegExp(s + '\\s*\\.?\\s*Sezon\\s*' + e + '\\s*\\.?\\s*Bölüm', 'i');
  return se.test(text);
}

// Aday URL'ler 2'şerli gruplar hâlinde denenir; bölüm işareti + başlık eşleşmesi aranır.
// İlk grupta tipik kalıplar var, bu yüzden çoğu içerik 2 istekte çözülür.
function probeEpisode(slugs, s, e, titles) {
  var urls = [];
  for (var i = 0; i < slugs.length; i++) {
    var list = candidates(slugs[i], s, e);
    for (var j = 0; j < list.length; j++) if (urls.indexOf(list[j]) === -1) urls.push(list[j]);
  }
  // Sıra: candidates() zaten isabet olasılığına göre sıralı
  urls = urls.slice(0, 4);

  function check(url) {
    return E.httpGet(url, { headers: H, timeout: 5000 }).then(function (r) {
      if (!r.ok || !isEpisodePage(r.text, s, e)) return null;
      if (titles && titles.length && E.bestTitleScore(pageTitle(r.text), titles) < 60) return null;
      return { url: r.url || url, html: r.text };
    });
  }

  function group(i) {
    if (i >= urls.length) return Promise.resolve(null);
    var batch = urls.slice(i, i + 2);
    return E.mapLimit(batch, 2, check).then(function (list) {
      for (var k = 0; k < list.length; k++) if (list[k]) return list[k];
      return group(i + 2);
    });
  }

  return group(0);
}

// Yedek: sitenin dizi dizininde slug ara (tek istek). Slug'lar tireli,
// bu yüzden karşılaştırma tiresiz yapılır.
function searchSlug(query, s, e, titles) {
  var token = String(query || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (token.length < 3) return Promise.resolve(null);
  return E.httpGet(SITE + '/search/' + encodeURIComponent(token) + '/', { headers: H, timeout: 7000 }).then(function (r) {
    if (!r.ok) return null;
    var links = r.text.match(/\/diziler\/[a-z0-9-]+/g) || [];
    var hits = [];
    for (var i = 0; i < links.length; i++) {
      var slug = links[i].replace('/diziler/', '').replace(/-izle(-\d+)?$/i, '').replace(/-\d+$/i, '');
      var flat = slug.replace(/-/g, '');
      if (flat.indexOf(token) !== -1 && hits.indexOf(slug) === -1) hits.push(slug);
    }
    return hits.length ? probeEpisode(hits.slice(0, 2), s, e, titles) : null;
  });
}

/* ----------------------------- oynatıcı ------------------------------ */

function findM3u8(text) {
  var patterns = [
    /"file"\s*:\s*"(https?:[^"]+?\.m3u8[^"]*)"/i,
    /file\s*:\s*["'](https?:[^"']+?\.m3u8[^"']*)["']/i,
    /(https?:[^"'\s<>\\]+?\.m3u8[^"'\s<>\\]*)/i
  ];
  for (var i = 0; i < patterns.length; i++) {
    var m = String(text || '').match(patterns[i]);
    if (m) return m[1].replace(/\\\//g, '/');
  }
  return null;
}

function isM3u8(text) {
  return /^#EXTM3U/i.test(String(text || '').replace(/^\s+/, ''));
}

// master -> en yüksek çözünürlüklü varyant + kalite etiketi
function pickVariant(master, baseUrl) {
  var text = String(master || '');
  var lines = text.split('\n');
  var best = null;
  var quality = null;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (line.indexOf('#EXT-X-STREAM-INF') !== 0) continue;
    var res = line.match(/RESOLUTION=(\d+)x(\d+)/i);
    var bw = line.match(/BANDWIDTH=(\d+)/i);
    var height = res ? Number(res[2]) : 0;
    var score = height * 1e9 + (bw ? Number(bw[1]) : 0);
    var next = '';
    for (var j = i + 1; j < lines.length; j++) {
      var cand = lines[j].trim();
      if (cand && cand.charAt(0) !== '#') { next = cand; break; }
    }
    if (!next) continue;
    if (!best || score > best.score) {
      best = { score: score, url: E.absUrl(next, baseUrl) };
      quality = height ? E.qualityFromResolution(height) : null;
    }
  }
  return best ? { url: best.url, quality: quality } : null;
}

function parseSubtitles(text, baseUrl, headers) {
  var out = [];
  var src = String(text || '');
  var re = /#EXT-X-MEDIA:TYPE=SUBTITLES[^\n]*/gi;
  for (var i = 0; i < 20; i++) {
    var m = re.exec(src);
    if (!m) break;
    var line = m[0];
    var uri = line.match(/URI="([^"]+)"/i);
    if (!uri) continue;
    var lang = (line.match(/LANGUAGE="([^"]+)"/i) || [])[1] || 'tr';
    var name = (line.match(/NAME="([^"]+)"/i) || [])[1] || lang;
    var url = E.absUrl(uri[1], baseUrl);
    if (!url) continue;
    out.push({
      id: 'sub_' + lang,
      label: name,
      lang: lang,
      language: lang,
      title: name,
      name: name,
      url: url,
      headers: headers
    });
  }
  return out;
}

function hintM3u8(url) {
  var u = String(url || '');
  if (!u || /\.m3u8(\?|$)/i.test(u)) return u;
  return u + (u.indexOf('?') === -1 ? '?' : '&') + 'x=.m3u8';
}

// sheila ucu düz m3u8 döndürür (AES gerekmez) -> en hızlı yol
function resolveMoly(embedUrl) {
  var m = String(embedUrl).match(/^(https?:\/\/[^/]+)\/embed\/(?:sheila\/)?([^/?#]+)/i);
  if (!m) return Promise.resolve(null);
  var origin = m[1];
  var id = m[2];
  var headers = { 'User-Agent': E.UA, 'Referer': origin + '/', 'Origin': origin };

  return E.httpGet(origin + '/embed/sheila/' + id, { headers: headers, timeout: 7000 }).then(function (r) {
    if (!r.ok || !isM3u8(r.text)) return null;
    var master = r.text;
    var variant = pickVariant(master, origin + '/embed/sheila/' + id);
    var quality = (variant && variant.quality) || '1080p';
    var target = hintM3u8((variant && variant.url) || origin + '/embed/' + id + '/q/1');

    return {
      url: target,
      quality: quality,
      headers: headers,
      subtitles: parseSubtitles(master, target, headers)
    };
  });
}

// Genel embed: sayfada m3u8 ara, yoksa 1 seviye iç iframe'e in.
function resolveEmbed(url, referer, depth) {
  var origin = E.originOf(url);
  return E.httpGet(url, {
    headers: { 'User-Agent': E.UA, 'Accept': '*/*', 'Referer': referer || HOME, 'Origin': origin },
    timeout: 6000
  }).then(function (r) {
    if (!r.ok) return null;
    var headers = { 'User-Agent': E.UA, 'Referer': url, 'Origin': origin };

    if (isM3u8(r.text)) {
      return { url: url, quality: '1080p', headers: headers, subtitles: parseSubtitles(r.text, url, headers) };
    }

    var found = findM3u8(r.text);
    if (found) {
      var abs = E.absUrl(found, url);
      var o2 = E.originOf(abs);
      return {
        url: hintM3u8(abs),
        quality: '1080p',
        headers: { 'User-Agent': E.UA, 'Referer': url, 'Origin': o2 },
        subtitles: []
      };
    }

    if ((depth || 0) < 1) {
      var inner = extractIframes(r.text, url).filter(function (x) { return x !== url; });
      if (!inner.length) return null;
      return resolvePlayer(inner[0], url);
    }
    return null;
  });
}

function resolvePlayer(iframeUrl, episodeUrl) {
  var low = String(iframeUrl).toLowerCase();

  if (low.indexOf('molystream') !== -1 && low.indexOf('/embed/') !== -1) {
    return resolveMoly(iframeUrl);
  }

  if (low.indexOf('/player/king/') !== -1) {
    return E.httpGet(iframeUrl, {
      headers: { 'User-Agent': E.UA, 'Accept': 'text/html', 'Referer': episodeUrl, 'Origin': SITE },
      timeout: 6000
    }).then(function (r) {
      if (!r.ok) return null;
      var inner = extractIframes(r.text, iframeUrl);
      for (var i = 0; i < inner.length; i++) {
        if (inner[i].toLowerCase().indexOf('molystream') !== -1) return resolveMoly(inner[i]);
      }
      return inner.length ? resolveEmbed(inner[0], episodeUrl, 0) : null;
    });
  }

  if (low.indexOf('ok.ru') !== -1) return resolveEmbed(iframeUrl, 'https://ok.ru/', 0);

  return resolveEmbed(iframeUrl, episodeUrl, 0);
}

/* ------------------------------ akış --------------------------------- */

function pageLangs(html) {
  var t = String(html || '');
  var audio = [];
  var sub = [];
  if (/altyazi\.png|class=['"][^'"]*subtitle-flag/i.test(t) || /Türkçe Altyazılı/i.test(t)) sub.push('tr');
  if (/dublaj\.png|class=['"][^'"]*(?:dubbing|dublaj)-flag/i.test(t) || /Türkçe Dublaj/i.test(t)) audio.push('tr');
  return { audio: audio, sub: sub };
}

function rank(quality) {
  var n = Number(String(quality || '').replace(/[^0-9]/g, ''));
  return isNaN(n) ? 0 : n;
}

function getStreams(tmdbId, mediaType, season, episode) {
  if (String(mediaType).toLowerCase() === 'movie') return Promise.resolve([]);
  var s = Number(season) || 1;
  var e = Number(episode) || 1;

  return E.tmdbInfo(tmdbId, mediaType).then(function (tmdb) {
    if (!tmdb) return null;

    var slugs = E.unique(tmdb.titles.map(E.slugify)).filter(function (x) { return x && x.length >= 3; }).slice(0, 2);

    return probeEpisode(slugs, s, e, tmdb.titles).then(function (page) {
      if (page) return { tmdb: tmdb, page: page };
      return searchSlug(tmdb.primary || tmdb.titles[0], s, e, tmdb.titles).then(function (found) {
        return found ? { tmdb: tmdb, page: found } : null;
      });
    });
  }).then(function (ctx) {
    if (!ctx) return [];

    var iframes = extractIframes(ctx.page.html, ctx.page.url);
    if (!iframes.length) return [];

    var langs = pageLangs(ctx.page.html);

    return E.mapLimit(iframes.slice(0, 3), 2, function (iframe) {
      return resolvePlayer(iframe, ctx.page.url);
    }).then(function (solved) {
      var best = null;
      for (var i = 0; i < solved.length; i++) {
        if (!solved[i] || !solved[i].url) continue;
        if (!best || rank(solved[i].quality) > rank(best.quality)) best = solved[i];
      }
      if (!best) return [];

      var audio = (best.audio || []).slice();
      var sub = (best.subLangs || []).slice();
      langs.audio.forEach(function (c) { if (audio.indexOf(c) === -1) audio.push(c); });
      langs.sub.forEach(function (c) { if (sub.indexOf(c) === -1) sub.push(c); });
      (best.subtitles || []).forEach(function (x) {
        var c = E.langCodeOf(x.lang, x.label);
        if (c && sub.indexOf(c) === -1) sub.push(c);
      });
      if (!audio.length) {
        var tmdbLang = String(ctx.tmdb.original || '').split('-')[0];
        audio.push(tmdbLang.length === 2 ? tmdbLang : 'en');
      }

      var quality = best.quality || '1080p';
      var out = E.makeStream({
        providerId: P,
        name: 'DiziBOX',
        title: quality,
        url: best.url,
        quality: quality,
        description: E.buildCardDescription(audio, sub, quality, null),
        format: 'm3u8',
        headers: best.headers,
        subtitles: best.subtitles || []
      });
      if (ctx.tmdb.imdb) out.imdbId = ctx.tmdb.imdb;
      return [out];
    });
  }).catch(function () { return []; });
}

if (typeof module !== 'undefined' && module.exports) module.exports = { getStreams: getStreams };
if (typeof globalThis !== 'undefined') globalThis.getStreams = getStreams;
