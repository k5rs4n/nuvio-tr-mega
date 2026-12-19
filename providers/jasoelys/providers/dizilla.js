/* ==== ENGINE-SHAKE-BEGIN ==== */
/* Gomulu engine (tree-shaken): 57 tanim, yalniz bu saglayicinin kullandigi. */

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

function bestTitleScore(candidate, titles, candidateYear, targetYear) {
  var best = 0;
  for (var i = 0; i < (titles || []).length; i++) {
    var s = titleScore(candidate, titles[i], candidateYear, targetYear);
    if (s > best) best = s;
  }
  return best;
}

/* ------------------------------ dil / kart -------------------------- */


function httpGet(url, opts) { return request(url, opts); }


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


function gateNonce(html, gate) {
  if (!gate || !gate.n) return '';
  var spec = parseGateSpec(html);
  if (!spec) return '';
  return solveGate(spec, gate.n, gate.b);
}

// NP_CONFIG nesnesini HTML'den çıkarır (süslü parantez eşleştirmeli).

function originOf(u) {
  var p = splitOrigin(u);
  if (p) return p.scheme + '//' + p.host;
  // şema yoksa host'u yine de çıkar
  var h = String(u || '').match(/^\/\/([^/?#]+)/);
  if (h) return 'https://' + h[1];
  return '';
}


function parseNpConfig(html) {
  var text = String(html || '');
  var i = text.indexOf('NP_CONFIG');
  if (i === -1) return null;
  var brace = text.indexOf('{', i);
  if (brace === -1) return null;
  var depth = 0, inStr = false, esc = false;
  var limit = Math.min(text.length, brace + 400000);
  for (var k = brace; k < limit; k++) {
    var c = text.charAt(k);
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
    } else {
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(text.slice(brace, k + 1)); } catch (e) { return null; }
        }
      }
    }
  }
  return null;
}

/* ------------------------------ stream ------------------------------ */

// Nuvio akış nesnesi. headers aynı zamanda proxyHeaders'a yazılır.

function langCodeOf(lang, label) {
  var n = normLang(lang, label, false);
  if (n && n.code && n.code !== 'und') return n.code;
  var l = String(lang || '').trim().toLowerCase().split('-')[0];
  return l.length === 2 ? l : '';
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


function domains() { return DOMAINS; }

// domains.json anahtarından host listesi. hosts[0] birincil.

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


function request(url, opts) {
  var o = opts || {};
  var limit = o.timeout || DEFAULT_TIMEOUT;
  // NOT: netIsSlow 600ms kelepcesi KALDIRILDI. Tek bir yavas istek sonrasi
  // tum istekler 600ms'ye dusup saglayiciyi 0 akisa goturuyordu.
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


var ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#8217': '’', '#8211': '–', '#8212': '—' };


function parseGateSpec(html) {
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
  var salt = codesToStr(saltM[2]);
  if (!salt) return null;

  var nonceM = seg.match(/([A-Za-z_$][\w$]*)\s*=\s*[A-Za-z_$][\w$]*\.toString\(\s*(\d+)\s*\)/);
  if (!nonceM) return null;
  var nonceVar = nonceM[1];
  var radix = parseInt(nonceM[2], 10);
  if (!radix || radix < 2 || radix > 36) radix = 36;

  // <fn>(<ifade>)[idx] & <mask>   veya   <fn>(<ifade>)[idx] >>> <shift>
  var condAnd = seg.match(/\(\s*[A-Za-z_$][\w$]*\s*\(\s*([^()]+?)\s*\)\s*\[\s*(\d+)\s*\]\s*&\s*(\d+)\s*\)/);
  var condShift = seg.match(/\(\s*[A-Za-z_$][\w$]*\s*\(\s*([^()]+?)\s*\)\s*\[\s*(\d+)\s*\]\s*>>>\s*(\d+)\s*\)/);

  var expr, idx, op, mask = 0, shift = 0;
  if (condAnd) {
    expr = condAnd[1];
    idx = parseInt(condAnd[2], 10);
    op = 'and';
    mask = parseInt(condAnd[3], 10);
  } else if (condShift) {
    expr = condShift[1];
    idx = parseInt(condShift[2], 10);
    op = 'shift';
    shift = parseInt(condShift[3], 10);
  } else {
    return null;
  }
  if (isNaN(idx) || idx < 0 || idx > 7) return null;
  if (op === 'and' && (isNaN(mask) || mask <= 0)) return null;
  if (op === 'shift' && (isNaN(shift) || shift < 0 || shift > 31)) return null;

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
    salt: salt,
    idx: idx,
    op: op,
    mask: mask,
    shift: shift,
    radix: radix,
    tokens: tokens,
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

// PoW nonce'unu çözer. Ortalama 2^b deneme (b=12 -> ~4096).

function solveGate(spec, gateN, bits) {
  var n = String(gateN || '');
  if (!spec || !n) return '';
  var radix = spec.radix || 36;
  var op = spec.op || 'and';
  var mask = spec.mask;
  var shift = spec.shift;
  if (op === 'and' && !mask) mask = (1 << (parseInt(bits, 10) || 12)) - 1;

  for (var i = 0; i < 4000000; i++) {
    var cand = i.toString(radix);
    var H = SHA256.digestWords(utf8Bytes(spec.build(cand, n)));
    var word = H[spec.idx];
    var ok = op === 'shift' ? ((word >>> shift) === 0) : ((word & mask) === 0);
    if (ok) return cand;
  }
  return '';
}


function splitOrigin(u) {
  var m = String(u || '').match(/^(https?:)\/\/([^/?#]+)([\s\S]*)$/i);
  if (!m) return null;
  return { scheme: m[1].toLowerCase(), host: m[2], rest: m[3] || '' };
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


var DOMAINS = {"animecix":{"name":"AnimeCix","dynamic":false,"hosts":["animecix.tv"],"player":["tau-video.xyz"]},"anizium":{"name":"Anizium","dynamic":false,"hosts":["anizium.co","www.anizium.co"],"api":["api.anizium.co","x.anizium.co"]},"dizibox":{"name":"DiziBOX","dynamic":true,"hosts":["www.dizibox.live","dizibox.live","dbx.molystream.org"]},"dizibal":{"name":"DiziBal","dynamic":true,"hosts":["dizibal.org","www.dizibal.org"]},"dizilla":{"name":"Dizilla","dynamic":true,"hosts":["dizilla.la","dizilla.co","dizilla.com","dizilla.net"]},"dizipal":{"name":"DiziPal","dynamic":true,"hosts":["dizipal1604.com","dizipal1605.com","dizipal1606.com","dizipal1603.com","dizipal.com"]},"fullhdfilmizlesene":{"name":"FullHDFilmizlesene","dynamic":true,"hosts":["www.fullhdfilmizlesene.now","fullhdfilmizlesene.now"],"subs":["subs.rapidvid.org"]},"hdfilmcehennemi":{"name":"HDFilmCehennemi","dynamic":false,"hosts":["www.hdfilmcehennemi.nl","hdfilmcehennemi.nl"]},"openanime":{"name":"OpenAnime","dynamic":false,"hosts":["openani.me"],"api":["api.openani.me","canvas.openani.me"],"cdn":"CDN_LINK (sayfa başına değişir)"},"selcukflix":{"name":"SelcukFlix","dynamic":true,"hosts":["selcukflix.app","www.selcukflix.app"]}};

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

function codesToStr(csv) {
  var parts = String(csv || '').split(',');
  var s = '';
  for (var i = 0; i < parts.length; i++) {
    var n = parseInt(parts[i].trim(), 10);
    if (!isNaN(n)) s += String.fromCharCode(n);
  }
  return s;
}

// window.NP_GATE kaynağından çözüm şablonunu çıkarır.
// NP_GATE her sayfada rastgeleleştirilir. Görülen iki kalıp:
//   A) (_nak(CAND+'|'+SALT+'|'+N)[4] & 4095) === 0
//   B) (_nak(SALT+N+'.'+CAND)[4] >>> 20) === 0
// Ortak yapı: <hash>(<şablon>)[idx] <op> <değer>

var SHA256 = (function () {
  var K = new Int32Array([
    0x428a2f98 | 0, 0x71374491 | 0, 0xb5c0fbcf | 0, 0xe9b5dba5 | 0,
    0x3956c25b | 0, 0x59f111f1 | 0, 0x923f82a4 | 0, 0xab1c5ed5 | 0,
    0xd807aa98 | 0, 0x12835b01 | 0, 0x243185be | 0, 0x550c7dc3 | 0,
    0x72be5d74 | 0, 0x80deb1fe | 0, 0x9bdc06a7 | 0, 0xc19bf174 | 0,
    0xe49b69c1 | 0, 0xefbe4786 | 0, 0x0fc19dc6 | 0, 0x240ca1cc | 0,
    0x2de92c6f | 0, 0x4a7484aa | 0, 0x5cb0a9dc | 0, 0x76f988da | 0,
    0x983e5152 | 0, 0xa831c66d | 0, 0xb00327c8 | 0, 0xbf597fc7 | 0,
    0xc6e00bf3 | 0, 0xd5a79147 | 0, 0x06ca6351 | 0, 0x14292967 | 0,
    0x27b70a85 | 0, 0x2e1b2138 | 0, 0x4d2c6dfc | 0, 0x53380d13 | 0,
    0x650a7354 | 0, 0x766a0abb | 0, 0x81c2c92e | 0, 0x92722c85 | 0,
    0xa2bfe8a1 | 0, 0xa81a664b | 0, 0xc24b8b70 | 0, 0xc76c51a3 | 0,
    0xd192e819 | 0, 0xd6990624 | 0, 0xf40e3585 | 0, 0x106aa070 | 0,
    0x19a4c116 | 0, 0x1e376c08 | 0, 0x2748774c | 0, 0x34b0bcb5 | 0,
    0x391c0cb3 | 0, 0x4ed8aa4a | 0, 0x5b9cca4f | 0, 0x682e6ff3 | 0,
    0x748f82ee | 0, 0x78a5636f | 0, 0x84c87814 | 0, 0x8cc70208 | 0,
    0x90befffa | 0, 0xa4506ceb | 0, 0xbef9a3f7 | 0, 0xc67178f2 | 0
  ]);
  var IV = new Int32Array([
    0x6a09e667 | 0, 0xbb67ae85 | 0, 0x3c6ef372 | 0, 0xa54ff53a | 0,
    0x510e527f | 0, 0x9b05688c | 0, 0x1f83d9ab | 0, 0x5be0cd19 | 0
  ]);

  function compress(H, W) {
    var i, t, a, b, c, d, e, f, g, h, S0, S1, ch, mj, t1, t2, x, y;
    for (i = 16; i < 64; i++) {
      x = W[i - 15];
      S0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      y = W[i - 2];
      S1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      W[i] = (W[i - 16] + S0 + W[i - 7] + S1) | 0;
    }
    a = H[0]; b = H[1]; c = H[2]; d = H[3];
    e = H[4]; f = H[5]; g = H[6]; h = H[7];
    for (t = 0; t < 64; t++) {
      S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      ch = (e & f) ^ (~e & g);
      t1 = (h + S1 + ch + K[t] + W[t]) | 0;
      S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      mj = (a & b) ^ (a & c) ^ (b & c);
      t2 = (S0 + mj) | 0;
      h = g; g = f; f = e;
      e = (d + t1) | 0;
      d = c; c = b; b = a;
      a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0;
    H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0;
    H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }

  function digestWords(bytes) {
    var H = new Int32Array(IV);
    var W = new Int32Array(64);
    var total = bytes.length;
    var padLen = ((total + 9 + 63) >> 6) << 6;
    var buf = new Uint8Array(padLen);
    buf.set(bytes);
    buf[total] = 0x80;
    var bitsHi = Math.floor((total * 8) / 4294967296);
    var bitsLo = (total * 8) >>> 0;
    buf[padLen - 8] = (bitsHi >>> 24) & 255;
    buf[padLen - 7] = (bitsHi >>> 16) & 255;
    buf[padLen - 6] = (bitsHi >>> 8) & 255;
    buf[padLen - 5] = bitsHi & 255;
    buf[padLen - 4] = (bitsLo >>> 24) & 255;
    buf[padLen - 3] = (bitsLo >>> 16) & 255;
    buf[padLen - 2] = (bitsLo >>> 8) & 255;
    buf[padLen - 1] = bitsLo & 255;
    for (var off = 0; off < padLen; off += 64) {
      for (var j = 0; j < 16; j++) {
        var p = off + j * 4;
        W[j] = (buf[p] << 24) | (buf[p + 1] << 16) | (buf[p + 2] << 8) | buf[p + 3];
      }
      compress(H, W);
    }
    return H;
  }

  return { digestWords: digestWords };
})();


function utf8Bytes(str) {
  var s = String(str || '');
  var out = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      var c2 = s.charCodeAt(++i);
      var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
  }
  return Uint8Array.from(out);
}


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
  bestTitleScore: bestTitleScore,
  httpGet: httpGet,
  decodeEntities: decodeEntities,
  gateNonce: gateNonce,
  originOf: originOf,
  parseNpConfig: parseNpConfig,
  langCodeOf: langCodeOf,
  absUrl: absUrl,
  qualityFromDims: qualityFromDims,
  makeStream: makeStream,
  buildCardDescription: buildCardDescription,
  tmdbInfo: tmdbInfo,
  domains: domains,
  titleScore: titleScore,
  request: request,
  ENTITIES: ENTITIES,
  parseGateSpec: parseGateSpec,
  solveGate: solveGate,
  splitOrigin: splitOrigin,
  normLang: normLang,
  normalizePath: normalizePath,
  base: base,
  flagLine: flagLine,
  tmdbCache: tmdbCache,
  dbg: dbg,
  cleanTmdbId: cleanTmdbId,
  tmdbGet: tmdbGet,
  tmdbShape: tmdbShape,
  sharedTmdbStore: sharedTmdbStore,
  fold: fold,
  hasLatin: hasLatin,
  DOMAINS: DOMAINS,
  normTitle: normTitle,
  tokensOf: tokensOf,
  DEFAULT_TIMEOUT: DEFAULT_TIMEOUT,
  looksCfChallenge: looksCfChallenge,
  withTimeout: withTimeout,
  timeoutSignal: timeoutSignal,
  netIsSlow: netIsSlow,
  markNetSlow: markNetSlow,
  codesToStr: codesToStr,
  SHA256: SHA256,
  utf8Bytes: utf8Bytes,
  LANGS: LANGS,
  unique: unique,
  FLAGS: FLAGS,
  FLAG_ORDER: FLAG_ORDER,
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
    try { console.log("[Dizilla] BASLADI id=" + a + " " + b + " S" + c + "E" + d); } catch (e) {}
    return Promise.resolve(__orig(a, b, c, d)).then(function (l) {
      try { console.log("[Dizilla] BITTI " + (Date.now() - t0) + "ms akis=" + (l ? l.length : 0)); } catch (e) {}
      return l;
    }, function (err) {
      try { console.log("[Dizilla] HATA " + (Date.now() - t0) + "ms " + (err && err.message)); } catch (e) {}
      return [];
    });
  }
  getStreams = __wrap;
})();
/* ---- /SUREC OLCUMU ---- */


// providers/dizilla.js — Dizilla (dizilla.la)
// Kaynağa özgü: /ara?q= araması, bölüm sayfasındaki gömülü "sources" JSON'u,
// pichive/np.js oynatıcısı (NP_CONFIG + PoW).
'use strict';



var P = 'dizilla';
var HOSTS = E.hosts(P);
var BASE = HOSTS.length ? 'https://' + HOSTS[0] : 'https://dizilla.la';

var PAGE_H = {
  'User-Agent': E.UA,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
  'Referer': BASE + '/'
};

var PLAYER_UA = 'okhttp/4.9.2';

// Zaman asimlari (cihazda site 3+ sn yanit verebiliyor)
var DZL_TIMEOUT = 4500;          // arama + bolum sayfasi
var DZL_BACKUP_TIMEOUT = 2500;   // yedek domain (yalniz ana host yanitsizsa)
var DZL_PLAYER_TIMEOUT = 4000;   // oynatici iframe + master
var DZL_TOTAL_BUDGET = 12000;    // sayfa denemeleri icin toplam sure tavani

function dzlog(msg) {
  try { console.log('[Dizilla] ' + msg); } catch (e) {}
}

function withRef(host) {
  return Object.assign({}, PAGE_H, { 'Referer': host + '/' });
}

function isBlockPage(text) {
  var t = String(text || '');
  if (!t || t.length < 2000) return true;
  return /erisime_engellenmis|erişime engellenmiştir|Milli Piyango|BTK|5651/i.test(t);
}

/* ------------------------------ arama ------------------------------- */

// /ara?q= sonucundaki kartlar: <a href="/dizi/{slug}" aria-label="Ad, Yıl, IMDb x">
// Puanlı liste döner (en iyi önce); aynı ada sahip farklı kayıtlar olabiliyor.
function parseSearch(text, tmdb) {
  var src = String(text || '');
  var re = /<a\b([^>]*href="(\/(?:dizi|film)\/[^"?#]+)"[^>]*)>/gi;
  var hits = [];
  var seen = [];

  for (var guard = 0; guard < 120; guard++) {
    var m = re.exec(src);
    if (!m) break;
    var aria = (m[1].match(/aria-label="([^"]+)"/i) || [])[1] || '';
    if (!aria) continue;
    if (seen.indexOf(m[2]) !== -1) continue;

    var parts = aria.split(',');
    var title = '';
    var year = null;
    for (var p = 0; p < parts.length; p++) {
      var seg = parts[p].trim();
      if (!seg) continue;
      if (/^\d{4}$/.test(seg)) { year = Number(seg); continue; }
      if (/^imdb\b/i.test(seg)) continue;
      if (!title) title = seg;
    }
    if (!title) continue;
    if (tmdb.year && year && Math.abs(year - tmdb.year) > 1) continue;

    var score = E.bestTitleScore(title, tmdb.titles, year, tmdb.year);
    // Yıl birebir tutuyorsa kısmi başlık yeterli (ör. "Mira" vs "Mira: Life After Divorce").
    if (tmdb.year && year && Math.abs(year - tmdb.year) === 0 && score >= 30) {
      score = Math.max(score, 80);
    }
    if (score < 60) continue;

    seen.push(m[2]);
    hits.push({ url: m[2], score: score });
  }

  hits.sort(function (a, b) { return b.score - a.score; });
  return hits;
}

// Site çok kelimeli sorgularda 523 dönebiliyor -> tek anlamlı kelime kullanılır.
// "The Mentalist" -> "the" gibi stop-word'ler ATLANIR, "mentalist" seçilir.
var DZL_STOP = { the: 1, a: 1, an: 1, and: 1, or: 1, of: 1, in: 1, on: 1, at: 1, to: 1, for: 1, with: 1, from: 1, by: 1, is: 1, it: 1, this: 1, that: 1, its: 1, as: 1, ve: 1, ile: 1, bir: 1, bu: 1, o: 1, da: 1, de: 1, ki: 1 };

function searchTokens(tmdb) {
  var out = [];
  var titles = [tmdb.primary].concat(tmdb.titles || []).concat([tmdb.original]);
  for (var t = 0; t < titles.length && out.length < 3; t++) {
    var words = String(titles[t] || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ');
    var picked = 0;
    for (var i = 0; i < words.length && picked < 2 && out.length < 2; i++) {
      var w = words[i];
      if (w.length < 3 || DZL_STOP[w]) continue;
      picked++;
      if (out.indexOf(w) === -1) out.push(w);
    }
  }
  return out.slice(0, 2);
}

// Doner: { hits:[], ok:boolean, timeout:boolean }  (ok=false -> host yanit vermedi)
function findBestArama(tmdb, base, token, timeoutMs) {
  var tk = token || (searchTokens(tmdb)[0] || '');
  if (!tk) return Promise.resolve({ hits: [], ok: false, token: '' });
  var host = String(base).replace(/^https?:\/\//, '');
  var t0 = Date.now();
  dzlog('adim=2 arama q="' + tk + '" host=' + host);

  return E.httpGet(base + '/ara?q=' + encodeURIComponent(tk), {
    headers: withRef(base),
    timeout: timeoutMs || DZL_TIMEOUT
  }).then(function (r) {
    var ms = Date.now() - t0;
    if (!r || r.timeout || r.status === 0) {
      dzlog('   arama TIMEOUT/ag hatasi ' + ms + 'ms host=' + host);
      return { hits: [], ok: false, timeout: true, token: tk };
    }
    if (!r.ok) {
      dzlog('   arama HTTP ' + r.status + ' ' + ms + 'ms host=' + host);
      return { hits: [], ok: false, token: tk };
    }
    var hits = parseSearch(r.text, tmdb);
    dzlog('   arama ' + r.status + ' ' + ms + 'ms -> ' + hits.length + ' aday' + (hits.length ? ' (' + hits[0].url + ')' : ''));
    if (hits.length) return { hits: hits, ok: true, token: tk };
    return searchApi(tmdb, base).then(function (apiHits) {
      dzlog('   api/mj -> ' + apiHits.length + ' aday' + (apiHits.length ? ' (' + apiHits[0].url + ')' : ''));
      return { hits: apiHits, ok: true, token: tk };
    });
  });
}

function parseApiItems(payload, tmdb) {
  var data = payload;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch (e) { return []; }
  }
  if (!data || typeof data !== 'object') return [];
  var items = data.items;
  if (!Array.isArray(items) && data.result) items = data.result.items || data.result;
  if (!Array.isArray(items) && Array.isArray(data.data)) items = data.data;
  if (!Array.isArray(items)) return [];
  var hits = [];
  var seen = [];
  for (var i = 0; i < items.length && i < 40; i++) {
    var it = items[i];
    if (!it || typeof it !== 'object') continue;
    if (it.title_type && it.title_type !== 'series' && it.title_type !== 'movie') continue;
    var title = it.title || it.name || '';
    var original = it.original_title || it.original_name || '';
    var year = Number(it.year || it.release_year) || null;
    var imdb = String(it.imdb || it.imdb_id || it.imdbId || '');
    var path = it.url || it.path || '';
    if (!path && it.slug) path = '/dizi/' + String(it.slug).replace(/^\/+/, '');
    if (path && path.charAt(0) !== '/' && path.indexOf('http') !== 0) path = '/' + path;
    if (!path || seen.indexOf(path) !== -1) continue;
    var score = 0;
    if (tmdb.imdb && imdb && imdb.toLowerCase() === String(tmdb.imdb).toLowerCase()) score = 100;
    else if (title) score = E.bestTitleScore(title, tmdb.titles, year, tmdb.year);
    if (score < 60 && original) score = Math.max(score, E.bestTitleScore(original, tmdb.titles, year, tmdb.year));
    if (score < 60) continue;
    seen.push(path);
    hits.push({ url: path, score: score });
  }
  hits.sort(function (a, b) { return b.score - a.score; });
  return hits;
}

function searchApi(tmdb, base) {
  var token = (searchTokens(tmdb)[0] || tmdb.primary || '');
  if (!token) return Promise.resolve([]);
  return E.httpGet(base + '/api/mj', {
    method: 'POST',
    headers: Object.assign({}, withRef(base), {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'Origin': base
    }),
    body: JSON.stringify({
      action: 'getBrowseTitles',
      params: [token, 'dizi', null, null, null, null, null, 'rec', 1, 24]
    }),
    timeout: DZL_TIMEOUT,
    accept: 'application/json'
  }).then(function (r) {
    if (!r || !r.ok || !r.text) return [];
    try { return parseApiItems(JSON.parse(r.text).result || JSON.parse(r.text), tmdb); }
    catch (e) { return []; }
  }).catch(function () { return []; });
}

function episodeLinks(html, season, episode) {
  var re = /href="(\/[^"#?]*-(\d+)-sezon-(\d+)-bolum(?:-[a-z0-9]+)?)"/gi;
  var out = [];
  for (var guard = 0; guard < 300; guard++) {
    var m = re.exec(String(html || ''));
    if (!m) break;
    if (Number(m[2]) === Number(season) && Number(m[3]) === Number(episode) && out.indexOf(m[1]) === -1) out.push(m[1]);
  }
  return out;
}

// Ana host: token'lari sirayla dene. Host yanit vermezse (timeout/ag hatasi)
// yedek domainler (.co/.com/.net) kisik timeout ile denenir.
function searchAcrossHosts(tmdb) {
  var tokens = searchTokens(tmdb);
  if (!tokens.length) return Promise.resolve({ hits: [], base: BASE });

  var ti = 0;
  function stepToken() {
    if (ti >= tokens.length) return Promise.resolve({ hits: [], ok: true });
    return findBestArama(tmdb, BASE, tokens[ti++], DZL_TIMEOUT).then(function (res) {
      if (res.hits.length) return { hits: res.hits, ok: true };
      if (!res.ok && res.timeout) return { hits: [], ok: false, timeout: true };
      // 523/5xx gibi gecici hata veya sonuc yok -> diger token (ana host icin)
      if (!res.ok) return stepToken();
      return stepToken();
    });
  }

  return stepToken().then(function (main) {
    if (main.ok) return { hits: main.hits, base: BASE };

    // Ana host yanit vermedi -> yedek domainler
    var alt = 1;
    function stepHost() {
      if (alt >= HOSTS.length || alt > 3) return { hits: [], base: BASE };
      var h = 'https://' + HOSTS[alt++];
      dzlog('adim=2 yedek domain deneniyor: ' + HOSTS[alt - 1]);
      return findBestArama(tmdb, h, tokens[0], DZL_BACKUP_TIMEOUT).then(function (r2) {
        if (r2.ok) return { hits: r2.hits, base: h };
        return stepHost();
      });
    }
    return stepHost();
  });
}

/* --------------------------- bölüm sayfası -------------------------- */

/*
 * Bölüm sayfasında oynatıcı kaynakları RSC içinde gömülü JSON olarak gelir:
 *   "sources":[{"key":"sub-1","lang":"sub","langLabel":"Türkçe Altyazı",
 *               "quality":"1080P","src":"https://four.pichive.online/iframe.php?v=.."}]
 * Kaçışlı (\"..\") ve düz (\"..\") iki biçim de görülebiliyor.
 */
function parseSources(html) {
  var src = String(html || '');
  var idx = src.indexOf('"sources":');
  if (idx === -1) idx = src.indexOf('\\"sources\\":');
  if (idx === -1) return [];

  // 60 KB'lık pencereyi normalize et: \" -> "  ve  \\ -> \
  var slice = src.slice(idx, idx + 60000);
  if (slice.indexOf('\\"') !== -1) slice = slice.replace(/\\(["\\/])/g, '$1');

  var open = slice.indexOf('[');
  if (open === -1) return [];

  var depth = 0, inStr = false, esc = false, end = -1;
  for (var k = open; k < slice.length; k++) {
    var c = slice.charAt(k);
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
    } else {
      if (c === '"') inStr = true;
      else if (c === '[') depth++;
      else if (c === ']') { depth--; if (depth === 0) { end = k; break; } }
    }
  }
  if (end === -1) return [];

  var list;
  try { list = JSON.parse(slice.slice(open, end + 1)); } catch (e) { return []; }
  if (!Array.isArray(list)) return [];

  var out = [];
  var seen = [];
  for (var i = 0; i < list.length; i++) {
    var it = list[i];
    if (!it || !it.src || it.trailer) continue;
    var url = String(it.src);
    if (seen.indexOf(url) !== -1) continue;
    seen.push(url);
    out.push({
      url: url,
      lang: it.lang || '',
      langLabel: it.langLabel || '',
      quality: it.quality || ''
    });
  }
  return out;
}

function pageTitle(html) {
  var src = String(html || '');
  var og = (src.match(/property="og:title"\s+content="([^"]*)"/i) || [])[1];
  if (!og) return '';
  return E.decodeEntities(og)
    .replace(/\s*\d+\s*\.?\s*Sezon\s*\d+\s*\.?\s*Bölüm.*$/i, '')
    .replace(/\s*(izle|türkçe|dublaj|altyazılı).*$/i, '')
    .trim();
}

function dizillaSlug(t) {
  return String(t || '').toLowerCase()
    .replace(/[\u00e7]/g, 'c').replace(/[\u011f]/g, 'g').replace(/[\u0131]/g, 'i')
    .replace(/[\u00f6]/g, 'o').replace(/[\u015f]/g, 's').replace(/[\u00fc]/g, 'u')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function contentUrl(foundUrl, s, e, isMovie) {
  var url = String(foundUrl);
  if (isMovie) return url;                       // /film/{slug} doğrudan oynatıcı sayfası
  var om = url.match(/^(https?:\/\/[^/]+)/i);
  var b = om ? om[1] : BASE;
  var m = url.match(/\/(?:dizi|film)\/([^/?#]+)/i);
  if (!m) return null;
  return b + '/' + m[1] + '-' + s + '-sezon-' + e + '-bolum';
}

// Aday slug'lar tek tek değil, tek istekte doğrudan denenir; başlık eşleşmesi şart.
function fetchPage(url, referer) {
  return E.httpGet(url, { headers: Object.assign({}, PAGE_H, { 'Referer': referer || (BASE + '/') }), timeout: DZL_TIMEOUT })
    .then(function (r) {
      // Zaman asimi / ag hatasi: cagiran taraf siradaki adayi dener.
      if (!r || r.timeout || r.status === 0) return { timeout: true };
      if (!r.ok || isBlockPage(r.text)) return null;
      return { url: r.url || url, html: r.text };
    });
}

/* ------------------------------ oynatıcı ---------------------------- */

// NP_CONFIG.gate varsa PoW nonce'u üretip master URL'ine &p=<nonce> ekler.
function resolveMaster(iframeUrl, iframeHtml, config) {
  var sources = config.sources || [];
  if (!sources.length) return Promise.resolve(null);

  var nonce = '';
  if (config.gate && config.gate.n) nonce = E.gateNonce(iframeHtml, config.gate);
  var suffix = nonce ? ('&p=' + nonce) : '';

  var headers = {
    'User-Agent': PLAYER_UA,
    'Accept': '*/*',
    'Referer': iframeUrl,
    'Origin': E.originOf(iframeUrl)
  };

  var i = 0;
  function step() {
    if (i >= sources.length) return Promise.resolve(null);
    var src = sources[i++];
    if (!src || !src.master) return step();
    var url = String(src.master) + suffix;
    return E.httpGet(url, { headers: headers, timeout: DZL_PLAYER_TIMEOUT }).then(function (r) {
      if (r.ok && /^#EXTM3U/i.test(String(r.text).replace(/^\s+/, ''))) {
        return { text: r.text, url: url, headers: headers };
      }
      return step();
    });
  }
  return step();
}

/*
 * Bölüm sayfasındaki benzersiz oynatıcı iframe'lerini sırayla dener.
 * pichive/hotlinger domainleri içeriğe göre değişiyor; bazıları Cloudflare
 * 403 döndürüyor. 403'te AYNI adres tekrar denenmez; en fazla 2 kaynak denenir
 * (tüm pichive aynaları aynı CF kalkanını paylaşıyor).
 */
function resolveAnyPlayer(sources, base) {
  var i = 0;
  var seen = [];
  var tries = 0;

  function step() {
    if (i >= sources.length || tries >= 2) return Promise.resolve(null);
    var src = sources[i++];
    if (!src || !src.url || seen.indexOf(src.url) !== -1) return step();
    seen.push(src.url);
    tries++;

    var p0 = Date.now();
    return E.httpGet(src.url, {
      headers: {
        'User-Agent': PLAYER_UA,
        'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
        'Referer': base + '/'
      },
      timeout: DZL_PLAYER_TIMEOUT
    }).then(function (r) {
      var pms = Date.now() - p0;
      if (!r.ok) {
        dzlog('adim=4 oynatici ' + (E.originOf(src.url) || '').replace(/^https?:\/\//, '') + ' -> HTTP ' + r.status + (r.cf ? ' [CF]' : '') + ' ' + pms + 'ms');
        return step();          // CF 403/404 -> sıradaki kaynak
      }
      var config = E.parseNpConfig(r.text);
      if (!config) {
        dzlog('adim=4 oynatici ' + (E.originOf(src.url) || '').replace(/^https?:\/\//, '') + ' -> NP_CONFIG yok ' + pms + 'ms');
        return step();
      }
      dzlog('adim=4 oynatici ' + (E.originOf(src.url) || '').replace(/^https?:\/\//, '') + ' -> NP_CONFIG OK ' + pms + 'ms');
      return resolveMaster(r.url || src.url, r.text, config).then(function (master) {
        if (!master) dzlog('adim=4 master alinamadi (403/404)');
        return master || step();
      });
    });
  }

  return step();
}

// master m3u8 -> en yüksek varyant + ses/altyazı dilleri
function inspectMaster(text) {
  var lines = String(text || '').split(/\r?\n/);
  var best = null;
  var audioLangs = [];
  var subLangs = [];
  var audioCount = 0;

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();

    if (line.indexOf('#EXT-X-MEDIA:') === 0) {
      var type = (line.match(/TYPE=([A-Z]+)/i) || [])[1] || '';
      var lang = (line.match(/LANGUAGE=["']([^"']*)["']/i) || [])[1] || '';
      var name = (line.match(/NAME=["']([^"']*)["']/i) || [])[1] || '';
      var code = E.langCodeOf(lang, name);
      if (/^AUDIO$/i.test(type)) {
        audioCount++;
        if (code && audioLangs.indexOf(code) === -1) audioLangs.push(code);
      } else if (/^SUBTITLES$/i.test(type)) {
        if (code && subLangs.indexOf(code) === -1) subLangs.push(code);
      }
      continue;
    }

    if (line.indexOf('#EXT-X-STREAM-INF') === 0) {
      var res = line.match(/RESOLUTION=(\d+)x(\d+)/i);
      var bw = line.match(/BANDWIDTH=(\d+)/i);
      var w = res ? Number(res[1]) : 0;
      var h = res ? Number(res[2]) : 0;
      var score = h * 1e9 + (bw ? Number(bw[1]) : 0);
      var next = '';
      for (var j = i + 1; j < lines.length; j++) {
        var cand = lines[j].trim();
        if (cand && cand.charAt(0) !== '#') { next = cand; break; }
      }
      if (!next) continue;
      if (!best || score > best.score) {
        best = { score: score, url: E.absUrl(next, 'https://x/'), w: w, h: h };
      }
    }
  }

  return { variant: best, audioLangs: audioLangs, subLangs: subLangs, audioCount: audioCount };
}

function buildStreams(master, sources, tmdb, s, e, isMovie) {
  var info = inspectMaster(master.text);

  // Ses ayrı rendition ise master korunur (yoksa ses kaybolur).
  var useUrl = (info.audioCount > 0 || !info.variant) ? master.url : info.variant.url;
  var quality = info.variant ? E.qualityFromDims(info.variant.w, info.variant.h) : '1080p';

  var audio = info.audioLangs.slice();
  var sub = info.subLangs.slice();

  // Bölüm sayfasındaki dil etiketleri
  for (var i = 0; i < sources.length; i++) {
    if (sources[i].lang === 'dub' && audio.indexOf('tr') === -1) audio.push('tr');
    if (sources[i].lang === 'sub' && sub.indexOf('tr') === -1) sub.push('tr');
  }
  if (!audio.length && tmdb) {
    var orig = String(tmdb.original || '').split('-')[0];
    if (orig.length === 2) audio.push(orig);
  }

  var title = (tmdb && tmdb.primary) || 'Dizilla';
  return [E.makeStream({
    providerId: P,
    name: 'Dizilla',
    title: title + (isMovie ? '' : ' S' + s + 'E' + e) + ' • ' + quality,
    url: useUrl,
    quality: quality,
    description: E.buildCardDescription(audio, sub, quality, null),
    format: 'm3u8',
    headers: master.headers,
    subtitles: []
  })];
}

/* ------------------------------ ana akış ---------------------------- */

function getStreams(tmdbId, mediaType, season, episode) {
  var s = Number(season) || 1;
  var e = Number(episode) || 1;
  var isMovie = String(mediaType).toLowerCase() === 'movie';
  var tStart = Date.now();

  return E.tmdbInfo(tmdbId, mediaType).then(function (tmdb) {
    if (!tmdb) { dzlog('adim=1 tmdb verisi alinamadi'); return null; }
    dzlog('adim=1 tmdb tamam: "' + (tmdb.primary || '') + '" yil=' + (tmdb.year || '?'));

    return searchAcrossHosts(tmdb).then(function (res) {
      if (!res.hits.length) { dzlog('adim=2 arama: aday yok'); return null; }
      var base = res.base;
      dzlog('adim=2 arama: ' + res.hits.length + ' aday, host=' + String(base).replace(/^https?:\/\//, ''));

      // En iyi 2 aday denenir (aynı adlı farklı kayıtlar olabiliyor).
      var i = 0;
      var urlList = res.hits.slice(0, 2).map(function (h) { return contentUrl(h.url, s, e, isMovie); }).filter(Boolean);
      // Arama bazen yanlis varyanti veriyor (Breaking Bad -> breaking-bad-2, 404).
      // Bu yuzden TMDB basligindan uretilen slug da 1 aday olarak eklenir.
      if (!isMovie && tmdb.titles && tmdb.titles.length) {
        for (var t = 0; t < tmdb.titles.length && t < 2; t++) {
          var sl = dizillaSlug(tmdb.titles[t]);
          if (sl && sl.length >= 3) {
            var altUrl = base + '/' + sl + '-' + s + '-sezon-' + e + '-bolum';
            if (urlList.indexOf(altUrl) === -1) urlList.push(altUrl);
          }
        }
      }
      urlList = urlList.slice(0, 3);

      function pushUnique(list, value) {
        if (value && list.indexOf(value) === -1) list.push(value);
      }
      var seriesPages = res.hits.slice(0, 2).map(function (h) {
        var path = String(h.url || '');
        if (isMovie || /-\d+-sezon-\d+-bolum/i.test(path)) return null;
        return path.indexOf('http') === 0 ? path : (base + (path.charAt(0) === '/' ? path : '/' + path));
      }).filter(Boolean);

      function loadSeriesEpisodes(index, list) {
        if (index >= seriesPages.length) return Promise.resolve(list);
        return E.httpGet(seriesPages[index], { headers: withRef(base), timeout: DZL_TIMEOUT }).then(function (page) {
          if (page && page.ok) {
            episodeLinks(page.text, s, e).forEach(function (path) {
              pushUnique(list, path.indexOf('http') === 0 ? path : base + path);
            });
          }
          return loadSeriesEpisodes(index + 1, list);
        }).catch(function () { return loadSeriesEpisodes(index + 1, list); });
      }

      return loadSeriesEpisodes(0, []).then(function (fromSeries) {
        var merged = fromSeries.concat(urlList).slice(0, 4);
        urlList = merged;
      function step() {
        if (i >= urlList.length) { dzlog('adim=3 sayfa: tum adaylar denendi, sonuc yok'); return Promise.resolve(null); }
        if (Date.now() - tStart > DZL_TOTAL_BUDGET) { dzlog('adim=3 sayfa: sure butcesi doldu'); return Promise.resolve(null); }
        var url = urlList[i++];
        var ts = Date.now();
        dzlog('adim=3 sayfa dene (' + i + '/' + urlList.length + ') ' + String(url).replace(/^https?:\/\/[^/]+/, ''));
        return fetchPage(url, base + '/').then(function (page) {
          if (page && page.timeout) {
            dzlog('   -> TIMEOUT ' + (Date.now() - ts) + 'ms, siradaki aday');
            return step();                         // timeout -> siradaki aday
          }
          if (!page) {
            dzlog('   -> yok/404 (' + (Date.now() - ts) + 'ms), siradaki aday');
            return step();
          }
          dzlog('   -> OK ' + (Date.now() - ts) + 'ms len=' + page.html.length + ' sources=' + parseSources(page.html).length);
          return { tmdb: tmdb, page: page, base: base };
        });
      }
      return step();
      });
    });
  }).then(function (ctx) {
    if (!ctx) return [];

    var sources = parseSources(ctx.page.html);
    if (!sources.length) { dzlog('adim=4 sources yok -> bos'); return []; }

    return resolveAnyPlayer(sources, ctx.base).then(function (master) {
      if (!master) { dzlog('adim=4 master yok -> bos'); return []; }
      var out = buildStreams(master, sources, ctx.tmdb, s, e, isMovie);
      dzlog('adim=5 BITTI akis=' + out.length);
      return out;
    });
  }).catch(function () { return []; });
}

if (typeof module !== 'undefined' && module.exports) module.exports = { getStreams: getStreams };
if (typeof globalThis !== 'undefined') globalThis.getStreams = getStreams;
