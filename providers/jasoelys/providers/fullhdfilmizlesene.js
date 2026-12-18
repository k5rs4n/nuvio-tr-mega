/* ==== ENGINE-SHAKE-BEGIN ==== */
/* Gomulu engine (tree-shaken): 54 tanim, yalniz bu saglayicinin kullandigi. */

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

var UA_EXO = 'ExoPlayer/2.19.1';


function stripTags(s) { return decodeEntities(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); }

/*
 * URL çözümleme — URL API'si KULLANILMAZ.
 * Hermes/RN'in URL polyfill'i göreli yolları çözemez (new URL('/q/1', base)
 * fırlatır) ve bu, oynatıcı isteklerinde Origin/Referer'ı boş bırakıp 403'e
 * yol açıyordu. Aşağıdaki sürüm saf string işlemi yapar.
 */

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


function audioLangsFromUrl(url) {
  var u = String(url || '');
  if (/dublaj|dub|turkish|_tr\b|\btr\b/i.test(u)) return ['tr'];
  return ['ja'];
}


function langCodeOf(lang, label) {
  var n = normLang(lang, label, false);
  if (n && n.code && n.code !== 'und') return n.code;
  var l = String(lang || '').trim().toLowerCase().split('-')[0];
  return l.length === 2 ? l : '';
}


function qualityFromDims(w, h) {
  var width = Number(w) || 0;
  var height = Number(h) || 0;
  if (width >= 3400 || height >= 1900) return '2160p';
  if (width >= 2300 || height >= 1300) return '1440p';
  if (width >= 1800 || height >= 1000) return '1080p';
  if (width >= 1200 || height >= 700) return '720p';
  if (width >= 800 || height >= 460) return '480p';
  if (height) return height + 'p';
  if (width) return width + 'p';
  return 'Auto';
}

/* ------------------------------ domain ------------------------------ */

// domains.json icerigi gomulu (dosya bagimliligi yok, Hermes uyumlu).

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

function httpGet(url, opts) { return request(url, opts); }


function originOf(u) {
  var p = splitOrigin(u);
  if (p) return p.scheme + '//' + p.host;
  // şema yoksa host'u yine de çıkar
  var h = String(u || '').match(/^\/\/([^/?#]+)/);
  if (h) return 'https://' + h[1];
  return '';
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


function domains() { return DOMAINS; }

// domains.json anahtarından host listesi. hosts[0] birincil.

var ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#8217': '’', '#8211': '–', '#8212': '—' };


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


var DOMAINS = {"animecix":{"name":"AnimeCix","dynamic":false,"hosts":["animecix.tv"],"player":["tau-video.xyz"]},"anizium":{"name":"Anizium","dynamic":false,"hosts":["anizium.co","www.anizium.co"],"api":["api.anizium.co","x.anizium.co"]},"dizibox":{"name":"DiziBOX","dynamic":true,"hosts":["www.dizibox.live","dizibox.live","dbx.molystream.org"]},"dizibal":{"name":"DiziBal","dynamic":true,"hosts":["dizibal.org","www.dizibal.org"]},"dizilla":{"name":"Dizilla","dynamic":true,"hosts":["dizilla.la","dizilla.co","dizilla.com","dizilla.net"]},"dizipal":{"name":"DiziPal","dynamic":true,"hosts":["dizipal1604.com","dizipal1605.com","dizipal1606.com","dizipal1603.com","dizipal.com"]},"fullhdfilmizlesene":{"name":"FullHDFilmizlesene","dynamic":true,"hosts":["www.fullhdfilmizlesene.now","fullhdfilmizlesene.now"],"subs":["subs.rapidvid.org"]},"hdfilmcehennemi":{"name":"HDFilmCehennemi","dynamic":false,"hosts":["www.hdfilmcehennemi.nl","hdfilmcehennemi.nl"]},"openanime":{"name":"OpenAnime","dynamic":false,"hosts":["openani.me"],"api":["api.openani.me","canvas.openani.me"],"cdn":"CDN_LINK (sayfa başına değişir)"},"selcukflix":{"name":"SelcukFlix","dynamic":true,"hosts":["selcukflix.app","www.selcukflix.app"]}};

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

function unique(arr) {
  var out = [];
  for (var i = 0; i < (arr || []).length; i++) {
    var v = arr[i];
    if (v && out.indexOf(v) === -1) out.push(v);
  }
  return out;
}

/* ------------------------------ skorlama ---------------------------- */


var FLAGS = {
  tr: '🇹🇷', en: '🇬🇧', ja: '🇯🇵', ko: '🇰🇷', de: '🇩🇪', fr: '🇫🇷', es: '🇪🇸', it: '🇮🇹', ru: '🇷🇺', pt: '🇵🇹',
  ar: '🇸🇦', az: '🇦🇿', hi: '🇮🇳', zh: '🇨🇳', nl: '🇳🇱', pl: '🇵🇱', uk: '🇺🇦', el: '🇬🇷', sv: '🇸🇪', no: '🇳🇴',
  da: '🇩🇰', fi: '🇫🇮', cs: '🇨🇿', hu: '🇭🇺', ro: '🇷🇴', bg: '🇧🇬', hr: '🇭🇷', sr: '🇷🇸', th: '🇹🇭', vi: '🇻🇳',
  id: '🇮🇩', ms: '🇲🇾', fa: '🇮🇷', he: '🇮🇱'
};


var FLAG_ORDER = ['tr', 'en', 'ja', 'ko', 'de', 'fr', 'es', 'it', 'ru', 'pt', 'ar', 'az', 'hi', 'nl', 'pl', 'uk', 'el', 'zh'];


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


var NET_SLOW = false;

var NET_SLOW_AT = 0;


return {
  hosts: hosts,
  UA: UA,
  UA_EXO: UA_EXO,
  stripTags: stripTags,
  decodeEntities: decodeEntities,
  absUrl: absUrl,
  audioLangsFromUrl: audioLangsFromUrl,
  langCodeOf: langCodeOf,
  qualityFromDims: qualityFromDims,
  qualityFromResolution: qualityFromResolution,
  httpGet: httpGet,
  originOf: originOf,
  makeStream: makeStream,
  buildCardDescription: buildCardDescription,
  bestTitleScore: bestTitleScore,
  tmdbInfo: tmdbInfo,
  domains: domains,
  ENTITIES: ENTITIES,
  splitOrigin: splitOrigin,
  normalizePath: normalizePath,
  base: base,
  normLang: normLang,
  request: request,
  flagLine: flagLine,
  titleScore: titleScore,
  tmdbCache: tmdbCache,
  dbg: dbg,
  cleanTmdbId: cleanTmdbId,
  tmdbGet: tmdbGet,
  tmdbShape: tmdbShape,
  sharedTmdbStore: sharedTmdbStore,
  fold: fold,
  hasLatin: hasLatin,
  DOMAINS: DOMAINS,
  LANGS: LANGS,
  DEFAULT_TIMEOUT: DEFAULT_TIMEOUT,
  looksCfChallenge: looksCfChallenge,
  withTimeout: withTimeout,
  timeoutSignal: timeoutSignal,
  netIsSlow: netIsSlow,
  markNetSlow: markNetSlow,
  unique: unique,
  FLAGS: FLAGS,
  FLAG_ORDER: FLAG_ORDER,
  normTitle: normTitle,
  tokensOf: tokensOf,
  makeCache: makeCache,
  DEBUG: DEBUG,
  TMDB_KEY: TMDB_KEY,
  TMDB_BASE: TMDB_BASE,
  httpJson: httpJson,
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
    try { console.log("[FullHD] BASLADI id=" + a + " " + b + " S" + c + "E" + d); } catch (e) {}
    return Promise.resolve(__orig(a, b, c, d)).then(function (l) {
      try { console.log("[FullHD] BITTI " + (Date.now() - t0) + "ms akis=" + (l ? l.length : 0)); } catch (e) {}
      return l;
    }, function (err) {
      try { console.log("[FullHD] HATA " + (Date.now() - t0) + "ms " + (err && err.message)); } catch (e) {}
      return [];
    });
  }
  getStreams = __wrap;
})();
/* ---- /SUREC OLCUMU ---- */


// providers/fullhdfilmizlesene.js — FullHDFilmizlesene (fullhdfilmizlesene.now)
// Kaynağa özgü: IMDb autocomplete araması, scx/ye/m0 ve _p8/av kod çözücüleri,
// master varyant seçimi (H.264 + ayrı ses grubu kuralları).
'use strict';



var P = 'fullhdfilmizlesene';
var MAIN_URL = 'https://' + (E.hosts(P)[0] || 'www.fullhdfilmizlesene.now');

var UA_PAGE = E.UA;
var UA_EXO = E.UA_EXO;

var NOTE = 'Android TV/telefonda takılma olursa Nuvio > Ayarlar > Oynatıcı: harici (VLC) seçin.';

function pageHeaders(ref) {
  return {
    'User-Agent': UA_PAGE,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
    'Referer': ref || (MAIN_URL + '/')
  };
}

/* --------------------------- kod çözücüler -------------------------- */

// ROT13
function ye(text) {
  return String(text || '').replace(/[a-zA-Z]/g, function (ch) {
    var base = ch <= 'Z' ? 0x41 : 0x61;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function b64Decode(input) {
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  var str = String(input || '').replace(/[\r\n\t =]+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  var out = '';
  for (var i = 0; i < str.length; i += 4) {
    var e1 = chars.indexOf(str.charAt(i));
    var e2 = chars.indexOf(str.charAt(i + 1));
    var e3 = chars.indexOf(str.charAt(i + 2));
    var e4 = chars.indexOf(str.charAt(i + 3));
    if (e1 < 0 || e2 < 0) break;
    out += String.fromCharCode((e1 << 2) | (e2 >> 4));
    if (e3 >= 0) {
      out += String.fromCharCode(((e2 & 15) << 4) | (e3 >> 2));
      if (e4 >= 0) out += String.fromCharCode(((e3 & 3) << 6) | e4);
    }
  }
  return out;
}

// window._p8: ters çevir -> base64 -> "K9L" kaydırması -> base64 -> JSON
function av(enc) {
  var reversed = String(enc || '').split('').reverse().join('');
  var t = b64Decode(reversed);
  var o = '';
  for (var i = 0; i < t.length; i++) {
    var r = 'K9L'[i % 3];
    o += String.fromCharCode(t.charCodeAt(i) - (r.charCodeAt(0) % 5 + 1));
  }
  return b64Decode(o);
}

/* ----------------------------- sayfa -------------------------------- */

// Film sayfasındaki `scx = {...}` bloğu -> rapidvid adresi
function extractRapidUrl(html) {
  var text = String(html || '');
  var m = text.match(/scx\s*=\s*({[\s\S]*?})\s*;/);
  if (!m) return null;

  var scx;
  try { scx = JSON.parse(m[1]); } catch (e) { return null; }

  var encrypted = null;
  var keys = Object.keys(scx);
  for (var i = 0; i < keys.length; i++) {
    var v = scx[keys[i]];
    if (!v || !v.sx || !v.sx.t) continue;
    var t = v.sx.t;
    if (Array.isArray(t) && t.length) { encrypted = t[0]; break; }
    if (typeof t === 'string' && t) { encrypted = t; break; }
    if (t && typeof t === 'object') {
      var tk = Object.keys(t);
      if (tk.length) { encrypted = t[tk[0]]; break; }
    }
  }
  if (!encrypted) return null;

  var url = b64Decode(ye(encrypted));
  return /^https?:\/\//i.test(url) ? url : null;
}

function pageTitle(html) {
  var text = String(html || '');
  var h1 = text.match(/<h1[^>]*>([\s\S]{0,300}?)<\/h1>/i);
  if (h1) return E.stripTags(h1[1]);
  var og = text.match(/property="og:title"\s+content="([^"]*)"/i);
  return og ? E.decodeEntities(og[1]) : '';
}

function pageYear(html) {
  var t = String(html || '').match(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i);
  var m = t && t[1].match(/\((\d{4})\)/);
  return m ? Number(m[1]) : null;
}

/* ---------------------------- oynatıcı ------------------------------ */

// rapidvid HTML -> { masterUrl, subtitles[] }
function extractSource(html) {
  var text = String(html || '');
  var out = { masterUrl: null, subtitles: [] };
  var seen = [];

  function addSub(file, label) {
    if (!file) return;
    var url = E.absUrl(String(file).replace(/\\\//g, '/'), 'https://subs.rapidvid.org/');
    if (!url || seen.indexOf(url) !== -1) return;
    seen.push(url);
    out.subtitles.push({ url: url, label: String(label || 'Altyazı').trim() || 'Altyazı' });
  }

  var p8 = text.match(/_p8\s*=\s*['"]([^'"]+)['"]/);
  if (p8) {
    var cfg = null;
    try { cfg = JSON.parse(av(p8[1])); } catch (e) { cfg = null; }
    if (cfg) {
      out.masterUrl = cfg.cm || cfg.tm || null;
      var ct = Array.isArray(cfg.ct) ? cfg.ct : [];
      for (var i = 0; i < ct.length && i < 12; i++) {
        if (ct[i]) addSub(ct[i].file || ct[i].url || ct[i].src, ct[i].label || ct[i].name);
      }
    }
  }

  if (!out.masterUrl) {
    var avFile = text.match(/["']?file["']?\s*:\s*av\s*\(\s*['"]([^'"]+)['"]\s*\)/);
    if (avFile) {
      var decoded = av(avFile[1]);
      if (/^https?:\/\//i.test(decoded)) out.masterUrl = decoded;
    }
  }

  if (!out.masterUrl) {
    var tele = text.match(/atomCodecTelemetry\s*=\s*(\{[\s\S]*?\})\s*[;<]/);
    if (tele) {
      try {
        var t = JSON.parse(tele[1]);
        out.masterUrl = t.h264 || t.av1 || null;
      } catch (e) {}
    }
  }

  if (!out.masterUrl) {
    var direct = text.match(/(https?:[^"'\s<>\\]+?\.m3u8[^"'\s<>\\]*)/i);
    if (direct) out.masterUrl = direct[1].replace(/\\\//g, '/');
  }

  return out;
}

/*
 * Master m3u8 -> en yüksek kalite + varyant listesi.
 * - I-FRAME satırları atlanır.
 * - Ayrı ses grubu (AUDIO=) olan varyant doğrudan oynatılamaz (sessiz kalır).
 * - HEVC/AV1/VP9 ExoPlayer'da çökebildiği için H.264 tercih edilir.
 */
function parseVariants(masterText, baseUrl) {
  var lines = String(masterText || '').split(/\r?\n/);
  var variants = [];
  var hasAudio = false;
  var audioLangs = [];
  var subLangs = [];
  var bestBw = 0;

  E.audioLangsFromUrl(baseUrl).forEach(function (c) {
    if (audioLangs.indexOf(c) === -1) audioLangs.push(c);
  });

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();

    if (line.indexOf('#EXT-X-MEDIA:') === 0) {
      var type = (line.match(/TYPE=([A-Z]+)/i) || [])[1] || '';
      var lang = (line.match(/LANGUAGE=["']([^"']*)["']/i) || [])[1] || '';
      var name = (line.match(/NAME=["']([^"']*)["']/i) || [])[1] || '';
      var group = (line.match(/GROUP-ID=["']([^"']*)["']/i) || [])[1] || '';
      var code = E.langCodeOf(lang, name + ' ' + group);
      if (/^AUDIO$/i.test(type)) {
        hasAudio = true;
        if (code && audioLangs.indexOf(code) === -1) audioLangs.push(code);
      } else if (/^SUBTITLES$/i.test(type)) {
        if (code && subLangs.indexOf(code) === -1) subLangs.push(code);
      }
      continue;
    }

    if (line.indexOf('#EXT-X-I-FRAME-STREAM-INF') === 0) continue;
    if (line.indexOf('#EXT-X-STREAM-INF') !== 0) continue;

    var res = line.match(/RESOLUTION=(\d+)x(\d+)/i);
    var w = res ? parseInt(res[1], 10) : 0;
    var h = res ? parseInt(res[2], 10) : 0;
    var audioM = line.match(/AUDIO="([^"]*)"/i);
    var codecM = line.match(/CODECS="([^"]*)"/i);
    var bwM = line.match(/AVERAGE-BANDWIDTH=(\d+)/i) || line.match(/(?:^|[,:\s])BANDWIDTH=(\d+)/i);
    var bandwidth = bwM ? parseInt(bwM[1], 10) : 0;
    if (bandwidth > bestBw) bestBw = bandwidth;

    var uri = null;
    for (var j = i + 1; j < lines.length && j < i + 6; j++) {
      var t = lines[j].trim();
      if (!t || t.charAt(0) === '#') continue;
      uri = t;
      break;
    }

    var px = w * h;
    if (!px && bandwidth) px = bandwidth / 1000;

    variants.push({
      w: w,
      h: h,
      px: px,
      bandwidth: bandwidth,
      absUri: uri ? E.absUrl(uri, baseUrl) : null,
      audioGroup: audioM ? audioM[1] : '',
      codecs: codecM ? codecM[1] : ''
    });
  }

  variants.sort(function (a, b) {
    if (b.px !== a.px) return b.px - a.px;
    return b.bandwidth - a.bandwidth;
  });

  var top = variants[0];
  var quality = top && (top.w || top.h)
    ? E.qualityFromDims(top.w, top.h)
    : (bestBw ? E.qualityFromResolution(Math.round(bestBw / 8000)) : '1080p');

  return {
    quality: quality || '1080p',
    variants: variants,
    hasAudio: hasAudio,
    hasAudioGroup: variants.some(function (v) { return !!v.audioGroup; }),
    audioLangs: audioLangs,
    subLangs: subLangs
  };
}

// Doğrudan oynatılabilir en yüksek varyant (H.264, ayrı ses grubu yok).
function pickDirectVariant(variants) {
  for (var i = 0; i < variants.length; i++) {
    var v = variants[i];
    if (!v.absUri) continue;
    if (v.audioGroup) continue;
    if (v.codecs && /hvc1|hev1|av01|vp09|dvh1/i.test(v.codecs) && !/avc1/i.test(v.codecs)) continue;
    return v;
  }
  return null;
}

/* ------------------------------ akış -------------------------------- */

function streamHeaders(pageUrl) {
  return {
    'User-Agent': UA_EXO,
    'Referer': pageUrl || (MAIN_URL + '/'),
    'Origin': MAIN_URL
  };
}

// Film sayfası -> rapidvid -> master -> stream
function resolveFromPage(page) {
  var rapidUrl = extractRapidUrl(page.html);
  if (!rapidUrl) return Promise.resolve(null);
  if (/youtube\.com|youtu\.be|dailymotion/i.test(rapidUrl)) return Promise.resolve(null);

  return E.httpGet(rapidUrl, { headers: pageHeaders(page.url), timeout: 5000 }).then(function (r) {
    if (!r.ok) return null;

    var src = extractSource(r.text);
    if (!src.masterUrl) return null;

    var masterUrl = E.absUrl(String(src.masterUrl).replace(/\\\//g, '/'), rapidUrl) || String(src.masterUrl);
    var headers = streamHeaders(page.url);

    return E.httpGet(masterUrl, {
      headers: { 'User-Agent': UA_EXO, 'Accept': '*/*', 'Referer': page.url, 'Origin': MAIN_URL },
      timeout: 5000
    }).then(function (m) {
      if (!m.ok || !/^\s*#EXTM3U/i.test(m.text)) return null;

      var info = parseVariants(m.text, masterUrl);
      var direct = pickDirectVariant(info.variants);

      // Ayrı ses grubu varsa master korunmalı (yoksa ses kaybolur).
      var useUrl = (info.hasAudioGroup || !direct) ? masterUrl : direct.absUri;
      var quality = direct ? E.qualityFromDims(direct.w, direct.h) : info.quality;

      var subList = [];
      var subLangs = info.subLangs.slice();
      for (var i = 0; i < src.subtitles.length && i < 6; i++) {
        var sb = src.subtitles[i];
        var code = E.langCodeOf('', sb.label);
        if (!code || code === 'und') {
          code = /ingilizce|english/i.test(sb.label) ? 'en' : (/turkce|türkçe|turkish/i.test(sb.label) ? 'tr' : 'und');
        }
        if (code !== 'und' && subLangs.indexOf(code) === -1) subLangs.push(code);
        subList.push({
          id: 'sub_' + code + '_' + i,
          label: sb.label,
          name: sb.label,
          lang: code,
          language: code,
          url: sb.url,
          headers: { 'User-Agent': UA_EXO, 'Referer': rapidUrl, 'Origin': E.originOf(rapidUrl) }
        });
      }

      var audio = info.audioLangs.slice();
      if (!audio.length) {
        var orig = String(page.originalLanguage || '').split('-')[0];
        if (orig.length === 2) audio.push(orig);
      }

      var title = page.title || 'FullHDFilmizlesene';
      return [E.makeStream({
        providerId: P,
        name: 'FullHDFilmizlesene',
        title: title + ' • ' + quality,
        url: useUrl,
        quality: quality,
        description: E.buildCardDescription(audio, subLangs, quality, null),
        format: 'm3u8',
        headers: headers,
        subtitles: subList,
        note: NOTE
      })];
    });
  }).catch(function () { return null; });
}

/* ----------------------------- arama -------------------------------- */

// Site autocomplete: IMDb kimliği ile doğrudan film sayfası
function parseAutocomplete(text) {
  var raw = String(text || '').trim();
  var m = raw.match(/^[a-zA-Z0-9_$]+\(([\s\S]*)\)\s*;?$/);
  if (m) raw = m[1];
  var arr;
  try { arr = JSON.parse(raw); } catch (e) { return null; }
  if (!Array.isArray(arr) || !arr.length) return null;
  var it = arr[0];
  if (!it || !it.dizilink) return null;
  return MAIN_URL + '/' + (it.prefix || 'film') + '/' + it.dizilink + '/';
}

function imdbLookup(imdbId) {
  return E.httpGet(MAIN_URL + '/autocomplete/q.php?q=' + encodeURIComponent(imdbId), {
    headers: Object.assign(pageHeaders(), { 'Accept': '*/*', 'X-Requested-With': 'XMLHttpRequest' }),
    timeout: 5000
  }).then(function (r) {
    return (r.ok && r.text) ? parseAutocomplete(r.text) : null;
  });
}

function pageIsMovie(html, tmdb) {
  if (!html) return false;
  var years = pageYear(html);
  if (tmdb.year && years && Math.abs(years - tmdb.year) > 1) return false;
  return E.bestTitleScore(pageTitle(html), tmdb.titles, years, tmdb.year) >= 35;
}

/* --------------------------- ana akış ------------------------------- */

function getStreams(tmdbId, mediaType, season, episode) {
  var isMovie = String(mediaType).toLowerCase() !== 'tv' && String(mediaType).toLowerCase() !== 'series';
  if (!isMovie) return Promise.resolve([]);   // site yalnız film barındırıyor

  return E.tmdbInfo(tmdbId, 'movie').then(function (tmdb) {
    if (!tmdb) return null;

    var imdb = tmdb.imdb || (/^tt\d+$/i.test(String(tmdbId)) ? String(tmdbId) : '');
    if (!imdb) return null;

    // 1) IMDb autocomplete -> film sayfası (tek istek)
    return imdbLookup(imdb).then(function (url) {
      if (!url) return null;
      return E.httpGet(url, { headers: pageHeaders(), timeout: 5000 }).then(function (r) {
        if (!r.ok || !pageIsMovie(r.text, tmdb)) return null;
        return { url: r.url || url, html: r.text, title: tmdb.primary, originalLanguage: tmdb.originalLanguage };
      });
    });
  }).then(function (page) {
    if (!page) return [];
    return resolveFromPage(page).then(function (list) {
      return list || [];
    });
  }).catch(function () { return []; });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    getStreams: getStreams,
    // teşhis
    extractRapidUrl: extractRapidUrl,
    extractSource: extractSource,
    parseVariants: parseVariants,
    resolveFromPage: resolveFromPage,
  };
}
if (typeof globalThis !== 'undefined') globalThis.getStreams = getStreams;
