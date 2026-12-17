/**
 * tungtube - TungTube provider for Nuvio (media.tung.download)
 * Flow: TMDB -> /api/streams (indexer + cache list) -> /api/play -> direct MP4/MKV
 *       on v.tung.download, plus /api/title (IMDb id) -> /api/subs/search -> VTT.
 *
 * Site behaviour: /api/play serves an item directly when it is in the server's
 * prepared set, otherwise it races the prepared files of that title and can answer
 * with a lower quality than the one requested. A raced answer carries `raced`
 * (the winning torrent's info_hash), so the actual item/quality is resolved from
 * that hash first, the file name second. The returned file is verified against
 * the requested title/year (from /api/title) and SxxExx; a known mismatch is
 * retried on the same candidate (stale answers converge), then discarded.
 * Quality buckets (4K / 1440p / 1080p) are resolved separately so every
 * resolution >=1080p gets its own link when the server actually serves
 * distinct files; raced answers are filed under their real quality, identical
 * files are deduped, and a single lower-quality fallback is kept otherwise.
 *
 * Hermes-safe: Promise chains only, no async/await, no generators, no deps.
 */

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
  "use strict";

  var BASE = "https://media.tung.download";
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36";
  var TIMEOUT = 12000;
  var STREAMS_TIMEOUT = 12000;
  var PLAY_TIMEOUT = 20000;      // /api/play can hold the request ~20 s while starting playback
  var PLAY_DEADLINE = 34000;     // stop trying candidates this long after start
  var CANDIDATE_WAIT = 25000;    // max time spent on one candidate (leaves room to try another)
  var POLL_DELAY = 1800;
  var MAX_ATTEMPTS = 6;          // cached items to try when a play answer is bad/lower quality
  var MAX_MISMATCH = 3;          // extra /api/play calls when it answers another episode/title
  var MAX_SUBS = 14;
  var HARD_BUDGET = 55000;       // Nuvio kills a scraper at 60 s; keep it below
  var SUB_TIMEOUT = 7000;
  var VERIFY_TIMEOUT = 6000;
  var BUCKET_ATTEMPTS = 2;       // candidates tried per quality bucket (>=1080p)
  var BUCKET_SWITCH_MS = 20000;  // do not start another bucket after this elapsed time
  var FALLBACK_ATTEMPTS = 4;     // candidates tried for the single <1080p fallback
  var PROBE_TIMEOUT = 5000;      // Range probe of the final file URL

  function fetchTimeout(url, options, timeout) {
    timeout = timeout || TIMEOUT;
    var timer = null;
    var p = new Promise(function (_, reject) {
      timer = setTimeout(function () { reject(new Error("Timeout")); }, timeout);
    });
    return Promise.race([fetch(url, options || {}), p]).then(function (res) {
      if (timer) clearTimeout(timer);
      return res;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function getJson(url, timeout) {
    return fetchTimeout(url, {
      headers: { "User-Agent": UA, Accept: "application/json", Referer: BASE + "/" },
      cache: "no-store"
    }, timeout).then(function (r) {
      return r.ok ? r.json() : null;
    }, function () { return null; }).catch(function () { return null; });
  }

  function postJson(url, body, timeout) {
    return fetchTimeout(url, {
      method: "POST",
      headers: {
        "User-Agent": UA,
        "Content-Type": "application/json",
        Accept: "application/json",
        Referer: BASE + "/",
        Origin: BASE
      },
      body: JSON.stringify(body)
    }, timeout).then(function (r) {
      var parsed = r.json().then(function (j) { return j; }, function () { return null; });
      return parsed.then(function (j) {
        if (!j || typeof j !== "object") return null;
        if (!r.ok && j.detail) {
          var msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail);
          return { state: "error", message: msg };
        }
        return j;
      });
    }, function () { return null; }).catch(function () { return null; });
  }

  function qFromText(value) {
    var s = String(value || "").toLowerCase();
    if (!s) return "";
    if (/2160|\b4k\b|uhd/.test(s)) return "4K";
    if (/1440|\b2k\b/.test(s)) return "1440p";
    if (/1080|fullhd|fhd/.test(s)) return "1080p";
    if (/720|\bhd\b/.test(s)) return "720p";
    if (/480|\bsd\b/.test(s)) return "480p";
    return "";
  }

  function qRank(q) {
    q = String(q || "").toLowerCase();
    if (/2160|4k|uhd/.test(q)) return 5;
    if (/1440/.test(q)) return 4;
    if (/1080/.test(q)) return 3;
    if (/720/.test(q)) return 2;
    if (/480/.test(q)) return 1;
    return 0;
  }

  function fmtSize(b) {
    b = Number(b) || 0;
    if (b >= 1073741824) return (b / 1073741824).toFixed(2) + " GB";
    if (b >= 1048576) return (b / 1048576).toFixed(1) + " MB";
    if (b > 0) return Math.round(b / 1024) + " KB";
    return "";
  }

  function isTvType(mediaType) {
    return String(mediaType || "").toLowerCase() === "tv" ||
      String(mediaType || "").toLowerCase() === "series" ||
      String(mediaType || "").toLowerCase() === "show";
  }

  function pad2(n) { n = Number(n) || 1; return n < 10 ? "0" + n : String(n); }

  function displayName(info, ctx) {
    var out = (info && info.title) || ("TMDB " + ctx.tmdbId);
    if (info && info.year) out += " (" + info.year + ")";
    if (ctx.isTv) out += " S" + pad2(ctx.season) + "E" + pad2(ctx.episode);
    return out;
  }

  /* Diacritic folding without String.normalize (unreliable on Hermes):
     Turkish/Latin letters map to ASCII so "Başlangıç" and "Baslangic" meet. */
  var FOLD = {
    "ş": "s", "Ş": "s", "ğ": "g", "Ğ": "g", "ı": "i", "İ": "i", "ç": "c", "Ç": "c",
    "ö": "o", "Ö": "o", "ü": "u", "Ü": "u", "â": "a", "Â": "a", "î": "i", "Î": "i",
    "û": "u", "Û": "u", "é": "e", "É": "e", "è": "e", "È": "e", "ê": "e", "Ê": "e",
    "á": "a", "Á": "a", "à": "a", "À": "a", "ä": "a", "Ä": "a", "å": "a", "Å": "a",
    "æ": "ae", "Æ": "ae", "ß": "ss", "ñ": "n", "Ñ": "n", "ø": "o", "Ø": "o",
    "ý": "y", "Ý": "y", "ÿ": "y", "ł": "l", "Ł": "l", "đ": "d", "Đ": "d",
    "ţ": "t", "Ţ": "t", "ș": "s", "Ș": "s", "ț": "t", "Ț": "t"
  };
  function foldText(value) {
    return String(value || "").replace(/[^\x00-\x7F]+/g, function (ch) {
      var out = "", i;
      for (i = 0; i < ch.length; i++) out += (FOLD[ch.charAt(i)] != null ? FOLD[ch.charAt(i)] : " ");
      return out;
    });
  }
  var NUMWORDS = {
    two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7",
    eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12",
    ii: "2", iii: "3", iv: "4", vi: "6", vii: "7", viii: "8", ix: "9", xi: "11", xii: "12"
  };
  function normalizeForMatch(value) {
    var folded = foldText(String(value || "").toLowerCase())
      .replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
    if (!folded) return folded;
    /* "Part Two" (title side) meets "Part.2" (file side) - bigbull __numNorm */
    return folded.split(" ").map(function (t) {
      return NUMWORDS[t] || t;
    }).join(" ");
  }
  function parseYear(text) {
    var m = String(text || "").match(/(?:19|20)\d{2}/g) || [], i, y;
    for (i = 0; i < m.length; i++) { y = Number(m[i]); if (y >= 1900 && y <= 2035) return y; }
    return 0;
  }
  var ARTICLES = { the: 1, a: 1, an: 1 };
  function titleTokens(normTitle) {
    var toks = String(normTitle || "").split(" ").filter(function (t) { return !!t; }), out = [], i;
    for (i = 0; i < toks.length; i++) if (!ARTICLES[toks[i]]) out.push(toks[i]);
    return out.length ? out : toks;
  }
  function candidateTitles(info) {
    var out = [], seen = {}, raw = [], i, t, n;
    if (!info) return out;
    if (info.title) raw.push(info.title);
    if (info.original_title && info.original_title !== info.title) raw.push(info.original_title);
    if (Array.isArray(info.alt_titles)) {
      for (i = 0; i < info.alt_titles.length; i++) {
        t = info.alt_titles[i];
        if (t && typeof t === "object") t = t.title || t.name || t.text || "";
        if (typeof t === "string" && normalizeForMatch(t).length >= 4) raw.push(t);
      }
    }
    for (i = 0; i < raw.length; i++) {
      n = normalizeForMatch(raw[i]);
      if (n && !seen[n]) { seen[n] = 1; out.push(n); }
    }
    return out;
  }
  /* Does the served file name belong to the requested title at all?
     true = title tokens contained (or >=80% token recall / concatenated form),
            with a year-after-title check when the file carries one;
     false = known mismatch (different title, or year off by more than 1);
     null = unknown (no title info / no usable name) - caller decides.
     Remakes share a title token set, so the year check is what separates them. */
  function titleMatch(file, info, ctx) {
    if (!info) return null;
    var fn = normalizeForMatch(file);
    if (!fn) return null;
    var titles = candidateTitles(info);
    if (!titles.length) return null;
    var padded = " " + fn + " ", compact = fn.replace(/ /g, "");
    var infoYear = parseYear(info.year) || parseYear(info.release_date) || 0;
    var i, t, toks, pos, joined, matched = false;
    for (i = 0; i < titles.length; i++) {
      t = titles[i];
      pos = padded.indexOf(" " + t + " ");
      if (pos >= 0) { matched = true; break; }
      joined = t.replace(/ /g, "");
      if (joined.length >= 4 && compact.indexOf(joined) !== -1) { matched = true; break; }
      toks = titleTokens(t);
      var hit = 0, j;
      for (j = 0; j < toks.length; j++) {
        if (padded.indexOf(" " + toks[j] + " ") >= 0 || compact.indexOf(toks[j]) >= 0) hit++;
      }
      if (toks.length && hit / toks.length >= 0.8) { matched = true; break; }
    }
    if (!matched) return false;
    if (!infoYear) return true;
    if (ctx && ctx.isTv) {
      /* TV: episode files legitimately carry the episode air year, so only a
         parenthesised show year (bigbull __yearConflict TV branch) can
         conflict; "(2008-2013)" style ranges must contain the show year. */
      var tre = /\(\s*((?:19|20)\d{2})\s*(?:[-\u2013]\s*((?:19|20)\d{2}))?\s*\)/g, pm;
      while ((pm = tre.exec(String(file || ""))) !== null) {
        var y1 = Number(pm[1]), y2 = pm[2] ? Number(pm[2]) : y1;
        if (y1 < 1915 || y1 > 2035) continue;
        if (infoYear >= y1 && infoYear <= y2) continue;
        if (Math.abs(y1 - infoYear) > 1) return false;
      }
      return true;
    }
    /* Movie: any stray year in the name (other than year-like title tokens,
     * e.g. "1917") that is off by more than 1 marks a different production -
     * this is what separates remakes sharing a title. */
    var titleYears = {};
    titles.forEach(function (tt) {
      titleTokens(tt).forEach(function (tok) {
        var ty = Number(tok);
        if (ty >= 1900 && ty <= 2035 && String(ty) === tok) titleYears[tok] = 1;
      });
    });
    var years = fn.match(/(?:19|20)\d{2}/g) || [];
    for (i = 0; i < years.length; i++) {
      if (titleYears[years[i]]) continue;
      var y = Number(years[i]);
      if (y >= 1900 && y <= 2035 && Math.abs(y - infoYear) > 1) return false;
    }
    return true;
  }

  /* Season-pack-shaped candidate titles (no episode token): the server can
     still serve the right episode file from them, but they race to a stale
     episode far more often than single-episode torrents, so rank them last
     inside their quality bucket. */
  function isPackTitle(title, ctx) {
    if (!ctx || !ctx.isTv) return false;
    var s = String(title || "");
    if (/\bcomplete\b|full[\s._-]*season|season[\s._-]*pack/i.test(s)) return true;
    var hasSeason = /\bs\d{1,2}\b|season[\s._-]*\d{1,2}/i.test(s);
    var hasEpisode = /s\d{1,2}[\s._-]*e\d{1,3}|\bepisode[\s._-]*\d{1,3}|\be\d{1,3}\b/i.test(s);
    return hasSeason && !hasEpisode;
  }
  function sourceRank(text) {
    var s = sourceFromText(text);
    if (s === "Remux") return 6;
    if (s === "BluRay") return 5;
    if (s === "BDRip") return 4;
    if (s === "BRRip") return 3;
    if (s === "WEB-DL") return 2;
    if (s === "WEBRip") return 1;
    return 0;
  }

  /* Cached/owned items only: they are the ones /api/play can answer in seconds.
     Order: quality, server exact-match flag, single-episode over season pack,
     prepared/browser, source tier, score, seeders. /api/play may race and hand
     back a lower quality than the item asked for, so per-quality buckets hold
     more than one candidate (see resolveBuckets). */
  function pickCandidates(items, ctx) {
    var list = (items || []).filter(function (x) {
      return x && x.info_hash && x.magnet && (x.cached === true || x.owned === true);
    });
    function rankOf(x) { return qRank(qFromText(x.quality) || qFromText(x.title)); }
    list.sort(function (a, b) {
      var d = rankOf(b) - rankOf(a);
      if (d) return d;
      d = (b.exact === true ? 1 : 0) - (a.exact === true ? 1 : 0);
      if (d) return d;
      d = (isPackTitle(a.title, ctx) ? 1 : 0) - (isPackTitle(b.title, ctx) ? 1 : 0);
      if (d) return d;
      d = (b.owned ? 1 : 0) - (a.owned ? 1 : 0);
      if (d) return d;
      d = (b.browser ? 1 : 0) - (a.browser ? 1 : 0);
      if (d) return d;
      d = sourceRank(b.source || b.title) - sourceRank(a.source || a.title);
      if (d) return d;
      d = (Number(b.score) || 0) - (Number(a.score) || 0);
      if (d) return d;
      return (Number(b.seeders) || 0) - (Number(a.seeders) || 0);
    });
    return list;
  }
  function groupBuckets(cands) {
    var out = {}, i, r;
    (cands || []).forEach(function (x) {
      r = qRank(qFromText(x.quality) || qFromText(x.title));
      (out[r] = out[r] || []).push(x);
    });
    return out;
  }

  /* Episode check, three-valued: true = file name carries the requested
     SxxExx (1x02 / ranges / E## forms included), false = carries a different
     episode or season, null = naming carries no usable episode marker
     (season packs, bare names). Callers keep null only as a fallback.
     Season 0 (specials) is a real season here: S00E01 matches only S00. */
  function matchesEpisode(file, ctx) {
    if (!ctx || !ctx.isTv) return true;
    var s = String(file || ""), m, pairs = [], i;
    var pairRe = /\bs(\d{1,2})[\s._-]*e(\d{1,3})\b/gi;
    while ((m = pairRe.exec(s)) !== null) pairs.push([Number(m[1]), Number(m[2])]);
    var range = s.match(/\bs(\d{1,2})[\s._-]*e(\d{1,3})[\s._-]*(?:-|e|to)[\s._-]*e?(\d{1,3})\b/i);
    if (range && Number(range[1]) === ctx.season &&
        ctx.episode >= Number(range[2]) && ctx.episode <= Number(range[3])) return true;
    /* concatenated multi-episode: S01E01E02 or S01E01-02 (range above needs -|to) */
    var concat = s.match(/\bs(\d{1,2})[\s._-]*e(\d{1,3})e(\d{1,3})\b/i);
    if (concat && Number(concat[1]) === ctx.season &&
        (ctx.episode === Number(concat[2]) || ctx.episode === Number(concat[3]))) return true;
    if (pairs.length) {
      for (i = 0; i < pairs.length; i++) {
        if (pairs[i][0] === ctx.season && pairs[i][1] === ctx.episode) return true;
      }
      return false;
    }
    m = s.match(/\b(\d{1,2})x(\d{2,3})\b/i);
    if (m) return Number(m[1]) === ctx.season && Number(m[2]) === ctx.episode;
    /* Turkish release naming: "1.Sezon 2.Bölüm", "sezon-2-bolum-5" */
    m = s.match(/\bsezon[\s._-]*(\d{1,2})[\s._-]*b[öo]l[üu]m[\s._-]*(\d{1,3})\b/i);
    if (m) return Number(m[1]) === ctx.season && Number(m[2]) === ctx.episode;
    m = s.match(/\b(\d{1,2})[\s._-]*sezon[\s._-]*(\d{1,3})[\s._-]*b[öo]l[üu]m\b/i);
    if (m) return Number(m[1]) === ctx.season && Number(m[2]) === ctx.episode;
    var seasonWord = s.match(/\bseason[\s._-]*(\d{1,2})\b/i);
    if (seasonWord && Number(seasonWord[1]) !== ctx.season) return false;
    m = s.match(/(?:^|[\s._-])e(?:p|pisode)?[\s._-]*(\d{1,3})\b/i);
    if (m) return Number(m[1]) === ctx.episode;
    m = s.match(/\bs(\d{1,2})\b/i);
    if (m) return Number(m[1]) === ctx.season ? null : false;
    if (seasonWord) return null; /* right season, episode unknown */
    return null;
  }

  function isRaced(res) {
    return !!(res && typeof res.raced !== "undefined" && res.raced !== null && res.raced !== false && res.raced !== "");
  }
  function racedWinner(res, ctx) {
    if (!isRaced(res) || !ctx || !ctx.byHash) return null;
    return ctx.byHash[res.raced] || null;
  }
  /* Distinct quality ranks present in a text, highest first. More than one
     distinct rank (e.g. "4K 1080p" in one file name) is ambiguous naming. */
  function qTokenRanks(text) {
    var s = String(text || "").toLowerCase(), out = [], seen = {};
    function add(r) { if (r && !seen[r]) { seen[r] = 1; out.push(r); } }
    if (/2160|\b4k\b|\buhd\b/.test(s)) add(5);
    if (/1440|\b2k\b/.test(s)) add(4);
    if (/1080|fullhd|\bfhd\b/.test(s)) add(3);
    if (/720p|\bhd\b/.test(s)) add(2);
    if (/480p|\bsd\b/.test(s)) add(1);
    out.sort(function (a, b) { return b - a; });
    return out;
  }
  function qualityLabel(rank) {
    if (rank >= 5) return "4K";
    if (rank === 4) return "1440p";
    if (rank === 3) return "1080p";
    if (rank === 2) return "720p";
    if (rank === 1) return "480p";
    return "Auto";
  }
  /* Real quality of the file the server serves. Precedence: an unambiguous
     token in the file name wins; on a raced answer the winning torrent's
     structured quality (looked up by the `raced` hash) resolves tokenless or
     ambiguous names; a direct (non-raced) answer is the asked item itself, so
     its quality is trusted when the file name carries no token. */
  function effectiveRank(item, res, ctx) {
    var ranks = qTokenRanks(res && res.file);
    var winner = racedWinner(res, ctx);
    if (ranks.length === 1) return { rank: ranks[0], ambiguous: false, via: "file", winner: winner };
    if (winner) {
      var wr = qRank(qFromText(winner.quality) || qFromText(winner.title));
      if (wr) return { rank: wr, ambiguous: ranks.length > 1, via: "winner", winner: winner };
    }
    if (ranks.length > 1) return { rank: ranks[0], ambiguous: true, via: "ambiguous", winner: winner };
    if (isRaced(res)) return { rank: 0, ambiguous: false, via: "unknown", winner: winner };
    return {
      rank: qRank(qFromText(item && item.quality) || qFromText(item && item.title)),
      ambiguous: false, via: "item", winner: winner
    };
  }
  /* The file the server actually serves is what counts: a raced answer can be a
     different (lower) quality than the candidate that was asked for.
     "ok" needs an unambiguous real rank >= wanted; tokenless raced answers and
     multi-token names are "unknown" (fallback only), never silently "ok". */
  function qualityVerdict(item, res, ctx) {
    var want = qRank(qFromText(item && item.quality) || qFromText(item && item.title));
    if (!want) return "ok";
    var eff = effectiveRank(item, res, ctx);
    if (eff.ambiguous) return "unknown";
    if (!eff.rank) return "unknown";
    return eff.rank >= want ? "ok" : "low";
  }
  function fileDedupeKey(res) {
    if (!res) return "";
    return String(res.torrent_id || "") + "|" + String(res.file || "") + "|" + String(res.size || res.file_id || "");
  }
  /* Level 2 = title and episode both positively verified and quality matches
     the request; 1 = nothing known-wrong and quality matches; 0 = usable only
     as a fallback (quality low/unknown/ambiguous, or episode/title unknown).
     A known title/episode mismatch never reaches here (playOnce filters it). */
  function classifyHit(item, res, ctx) {
    var eff = effectiveRank(item, res, ctx);
    var verdict = qualityVerdict(item, res, ctx);
    var ep = typeof res._epMatch !== "undefined" ? res._epMatch : matchesEpisode(res.file, ctx);
    var tm = typeof res._titleMatch !== "undefined" ? res._titleMatch : titleMatch(res.file, ctx.info, ctx);
    if (ep === false || tm === false) return null;
    var level = 0;
    if (verdict === "ok") level = (tm === true && ep === true) ? 2 : 1;
    return {
      res: res, item: item, winner: eff.winner || null,
      rank: eff.rank, ambiguous: eff.ambiguous, level: level,
      key: fileDedupeKey(res)
    };
  }

  /* /api/play: ready -> verify title/episode, then link; preparing -> poll;
     other in-progress states poll as well; one retry on a transient failure. */
  function playOnce(item, ctx, deadline, tries) {
    tries = tries || 0;
    var body = {
      info_hash: item.info_hash,
      magnet: item.magnet,
      label: item.title || "",
      direct: true,
      tmdb: ctx.tmdbId,
      media: ctx.isTv ? "tv" : "movie",
      hevc: 1
    };
    if (ctx.isTv) { body.season = ctx.season; body.episode = ctx.episode; }
    var left = deadline - Date.now();
    var timeout = Math.max(1500, Math.min(PLAY_TIMEOUT, left));
    return postJson(BASE + "/api/play", body, timeout).then(function (r) {
      if (!r) {
        if (Date.now() < deadline && tries < 1) {
          console.log(ctx.tag + " play request failed, one retry");
          return wait(800).then(function () { return playOnce(item, ctx, deadline, tries + 1); });
        }
        return null;
      }
      if (r.state === "ready" && r.url) {
        /* Season-pack torrents can answer with a stale file of another episode
           (same torrent_id, previous jump), and a race can land on another
           title of a remake. One more call converges in the stale case. */
        var ep = matchesEpisode(r.file, ctx);
        var tm = titleMatch(r.file, ctx.info, ctx);
        if (ep === false || tm === false) {
          console.log(ctx.tag + (ep === false ? " Wrong episode file (" : " Wrong title file (") + r.file + "), retrying");
          if (Date.now() < deadline && tries < MAX_MISMATCH) {
            return wait(POLL_DELAY).then(function () { return playOnce(item, ctx, deadline, tries + 1); });
          }
          return null;
        }
        r._epMatch = ep; r._titleMatch = tm;
        return r;
      }
      if (r.state && /prepar|queue|pending|processing|starting/i.test(String(r.state)) && Date.now() < deadline) {
        console.log(ctx.tag + " " + r.state + " " + (r.progress || 0) + "%" +
          (r.status ? " (" + r.status + ")" : ""));
        return wait(POLL_DELAY).then(function () { return playOnce(item, ctx, deadline, tries); });
      }
      if (r.state === "error") console.log(ctx.tag + " play error: " + (r.message || "unknown"));
      return null;
    });
  }

  function resolve(item, ctx, deadline) {
    return playOnce(item, ctx, deadline).then(function (res) {
      return res;
    }, function () { return null; });
  }

  /* Resolve one link per quality bucket >=1080p (4K, 1440p, 1080p), filing
     raced answers under their REAL quality, plus the best single fallback.
     Sequential on purpose: parallel /api/play calls for the same title feed
     the same race and increase stale-episode answers. A bucket is skipped
     once a verified hit for it exists; later buckets are not started once
     the elapsed-time switch point passes (device-side plugin, host budget). */
  function resolveBuckets(cands, ctx, deadline, started) {
    var byAsked = groupBuckets(cands);
    var tried = {}, byKey = {};
    var bestByRank = {}, fallback = null;
    function consider(hit) {
      if (!hit) return;
      var existing = byKey[hit.key];
      if (existing && existing.level >= hit.level && existing.rank >= hit.rank) return;
      byKey[hit.key] = hit;
      if (hit.rank >= 3 && hit.level >= 1) {
        var cur = bestByRank[hit.rank];
        if (!cur || hit.level > cur.level) bestByRank[hit.rank] = hit;
      }
      if (!fallback || fallback.key === hit.key || hit.level > fallback.level ||
          (hit.level === fallback.level && hit.rank > fallback.rank)) {
        fallback = hit;
      }
    }
    function tryList(list, attempts, done) {
      var idx = 0, n = Math.min(list.length, attempts);
      function step() {
        if (idx >= n || Date.now() > deadline) return done();
        var item = list[idx++];
        if (tried[item.info_hash]) return step();
        tried[item.info_hash] = 1;
        var candDeadline = Math.min(deadline, Date.now() + CANDIDATE_WAIT);
        return resolve(item, ctx, candDeadline).then(function (res) {
          if (!res) return step();
          var hit = classifyHit(item, res, ctx);
          if (!hit) return step();
          var already = !!byKey[hit.key];
          consider(hit);
          if (hit.level >= 2) return done();
          if (already) return done(); /* same raced file again: next candidate would race identically */
          return step();
        });
      }
      return step();
    }
    function bucketStep(i) {
      var ranks = [5, 4, 3];
      if (i >= ranks.length) return Promise.resolve();
      var rank = ranks[i];
      var have = bestByRank[rank];
      if (have && have.level >= 1) return bucketStep(i + 1);
      if (i > 0 && Date.now() - started > BUCKET_SWITCH_MS) return Promise.resolve();
      var list = byAsked[rank] || [];
      if (!list.length) return bucketStep(i + 1);
      return tryList(list, BUCKET_ATTEMPTS, function () { return bucketStep(i + 1); });
    }
    function collectHits() {
      var hits = [];
      [5, 4, 3].forEach(function (x) { if (bestByRank[x]) hits.push(bestByRank[x]); });
      hits.sort(function (a, b) { return b.rank - a.rank; });
      return hits;
    }
    function fallbackStep() {
      var hits = collectHits();
      if (hits.length) return Promise.resolve({ hits: hits, fallback: fallback });
      if (fallback && fallback.level >= 1) {
        return Promise.resolve({ hits: [fallback], fallback: fallback });
      }
      var rest = (cands || []).filter(function (x) { return !tried[x.info_hash]; });
      if (!rest.length || Date.now() > deadline) {
        return Promise.resolve({ hits: fallback ? [fallback] : [], fallback: fallback });
      }
      return tryList(rest, FALLBACK_ATTEMPTS, function () {
        var hits2 = collectHits();
        if (hits2.length) return { hits: hits2, fallback: fallback };
        /* tryList's done is synchronous here: hand the result via a resolved
           value is not possible, so resolve through the promise chain below */
        return null;
      }).then(function (chunkResult) {
        if (chunkResult && chunkResult.hits && chunkResult.hits.length) return chunkResult;
        var hits3 = collectHits();
        if (hits3.length) return { hits: hits3, fallback: fallback };
        return { hits: fallback ? [fallback] : [], fallback: fallback };
      });
    }
    return bucketStep(0).then(fallbackStep);
  }

  /* Range-probe a final file URL (eclipsya tyvrel/qorva pattern): 200/206 is
     alive, 404/410 is dead, anything else (401/403/429/timeout) is unknown and
     kept. The body is never read for direct files. */
  function probeStreamUrl(url) {
    return fetchTimeout(url, {
      headers: { "User-Agent": UA, Range: "bytes=0-2047" },
      cache: "no-store"
    }, PROBE_TIMEOUT).then(function (r) {
      if (r.body && r.body.cancel) { try { r.body.cancel(); } catch (e) { /* ignore */ } }
      if (r.status === 404 || r.status === 410) return "dead";
      if (r.status !== 200 && r.status !== 206) return "unknown";
      var ct = "";
      try { ct = String(r.headers && r.headers.get ? (r.headers.get("content-type") || "") : ""); } catch (e) { ct = ""; }
      if (/text\/html|application\/json/i.test(ct)) return "dead";
      var total = 0;
      try {
        var cr = String(r.headers && r.headers.get ? (r.headers.get("content-range") || "") : "");
        var cm = cr.match(/\/(\d+)\s*$/);
        if (cm) total = Number(cm[1]) || 0;
        if (!total) total = Number(r.headers.get("content-length") || 0) || 0;
      } catch (e2) { total = 0; }
      if (total > 0 && total < 1048576) return "dead"; /* under 1 MB is no episode/movie file */
      return "ok";
    }, function () { return "unknown"; });
  }

  var LANG_BY_NAME = {
    english: "English", turkish: "Turkish", spanish: "Spanish", french: "French",
    german: "German", italian: "Italian", portuguese: "Portuguese", russian: "Russian",
    arabic: "Arabic", hindi: "Hindi", japanese: "Japanese", korean: "Korean",
    chinese: "Chinese", dutch: "Dutch", polish: "Polish", swedish: "Swedish",
    danish: "Danish", finnish: "Finnish", norwegian: "Norwegian", czech: "Czech",
    greek: "Greek", hebrew: "Hebrew", indonesian: "Indonesian", thai: "Thai",
    vietnamese: "Vietnamese", romanian: "Romanian", hungarian: "Hungarian",
    ukrainian: "Ukrainian", persian: "Persian", farsi: "Persian"
  };

  function langFromName(name) {
    var s = String(name || "").toLowerCase();
    var keys = Object.keys(LANG_BY_NAME), i;
    for (i = 0; i < keys.length; i++) {
      if (s.indexOf(keys[i]) !== -1) return LANG_BY_NAME[keys[i]];
    }
    if (/(^|[^a-z])(tr|tur)([^a-z]|$)/.test(s)) return "Turkish";
    if (/(^|[^a-z])(en|eng)([^a-z]|$)/.test(s)) return "English";
    return "Unknown";
  }

  function isSeasonPackSub(name, isTv) {
    if (!isTv) return false;
    var s = String(name || "");
    return /season\s*\d|\bcomplete\b|\bs\d{1,2}\s*complete\b|\bfull\s*season\b/i.test(s);
  }

  function buildSubs(torrentSubs, torrentId, searchSubs, opts) {
    opts = opts || {};
    var out = [], seen = {}, seenName = {}, perLang = {};
    function push(url, lang, name, dedupeName) {
      if (!url || seen[url]) return;
      var key = dedupeName
        ? String(name || "").toLowerCase().replace(/\.(srt|vtt|ass|ssa|sub|idx|txt)$/, "").replace(/[^a-z0-9]+/g, "")
        : "";
      if (key && seenName[key]) return;
      if (key) seenName[key] = true;
      seen[url] = true;
      out.push({ url: url, language: lang || "Unknown", name: name || "" });
    }
    (torrentSubs || []).forEach(function (s) {
      if (!s || s.id == null || !torrentId) return;
      push(BASE + "/api/subtitle/" + encodeURIComponent(torrentId) + "/" + encodeURIComponent(s.id),
        langFromName(s.name), s.name);
    });
    (searchSubs || []).forEach(function (s) {
      if (!s || !s.id) return;
      // season-pack subtitle files fail on the site's proxy for single episodes
      if (isSeasonPackSub(s.name, opts.isTv)) return;
      var lang = s.lang || "Unknown";
      var cap = lang === "English" ? 3 : 2;
      if ((perLang[lang] || 0) >= cap) return;
      perLang[lang] = (perLang[lang] || 0) + 1;
      push(BASE + "/api/subs/get/" + encodeURIComponent(s.id), lang, s.name, true);
    });
    out.sort(function (a, b) {
      var ae = a.language === "English" ? 0 : 1;
      var be = b.language === "English" ? 0 : 1;
      return ae - be;
    });
    return out.slice(0, MAX_SUBS);
  }

  function searchSubs(imdbId, ctx, fileName, timeout) {
    if (!imdbId) return Promise.resolve([]);
    var q = "imdb=" + encodeURIComponent(imdbId);
    if (ctx.isTv) q += "&season=" + ctx.season + "&episode=" + ctx.episode;
    if (fileName) q += "&release=" + encodeURIComponent(fileName);
    return getJson(BASE + "/api/subs/search?" + q, timeout || SUB_TIMEOUT).then(function (j) {
      return Array.isArray(j) ? j : [];
    });
  }

  /* The site's subtitle proxy answers 502 for some files (multi-episode or
     rar-only entries). The frontend only fetches the chosen track, so a dead
     link stays invisible there - here every option is checked once so the
     player never shows a subtitle that can't load. */
  function probeSub(sub, timeout) {
    return fetchTimeout(sub.url, {
      headers: { "User-Agent": UA, Accept: "text/vtt,text/plain,*/*" },
      cache: "no-store"
    }, timeout).then(function (r) {
      if (!r.ok) return null;
      return r.text().then(function (t) {
        return t && t.indexOf("WEBVTT") !== -1 ? sub : null;
      }, function () { return null; });
    }, function () { return null; }).catch(function () { return null; });
  }

  function verifySubs(subs, probe, concurrency, deadline) {
    subs = subs || [];
    probe = probe || probeSub;
    concurrency = concurrency || 5;
    return new Promise(function (resolve) {
      if (!subs.length) return resolve([]);
      var results = new Array(subs.length);
      var next = 0, active = 0, done = 0, finished = false, timer = null;
      function finish() {
        if (finished) return;
        finished = true;
        if (timer) clearTimeout(timer);
        resolve(results.filter(function (x) { return !!x; }));
      }
      if (deadline) {
        timer = setTimeout(finish, Math.max(500, deadline - Date.now()));
      }
      function launch() {
        while (!finished && active < concurrency && next < subs.length) {
          (function (idx) {
            active++;
            probe(subs[idx], 6000).then(function (ok) {
              results[idx] = ok || null;
            }, function () {
              results[idx] = null;
            }).then(function () {
              active--;
              done++;
              if (done === subs.length) finish();
              else launch();
            });
          })(next++);
        }
      }
      launch();
    });
  }

  /* Streams carry quality/codec/source/audio/size, but no bitrate and no
     structured HDR/DV/Atmos flag - those only appear in the torrent name.
     /api/play can hand back a file from a different torrent than the candidate,
     so codec/source/audio are read from the actual file name first.
     Bitrate is the average of the real file: size from /api/play / runtime from
     /api/title (movie) or /api/season (episode). */
  function codecFromText(text) {
    var s = String(text || "");
    if (/\b(x265|hevc|h\.?265)\b/i.test(s)) return "H.265";
    if (/\b(x264|avc|h\.?264)\b/i.test(s)) return "H.264";
    if (/\bvp9\b/i.test(s)) return "VP9";
    if (/\bav1\b/i.test(s)) return "AV1";
    return "";
  }

  function pickCodec(item, file) {
    var fromFile = codecFromText(file);
    if (fromFile) return fromFile;
    var c = String((item && item.codec) || "").trim();
    if (c) return c;
    return codecFromText(item && item.title);
  }

  function detectHdr(text) {
    var s = String(text || "");
    if (/dolby[\s._-]*vision|\bdovi\b|\bdv\b/i.test(s)) return "DV";
    if (/hdr10(?:plus|\+)|\bhdr10p\b/i.test(s)) return "HDR10+";
    if (/\bhdr10\b/i.test(s)) return "HDR10";
    if (/\bhdr\b/i.test(s)) return "HDR";
    return "";
  }

  function channelsOf(text) {
    var m = String(text || "").match(/(?:^|[^0-9])([257])\.1(?:[^0-9]|$)/);
    return m ? m[1] + ".1" : "";
  }

  function audioTokens(text) {
    var s = String(text || "");
    var out = [];
    if (/atmos/i.test(s)) out.push("Atmos");
    if (/truehd/i.test(s)) out.push("TrueHD");
    if (/dts[\s._-]?hd/i.test(s)) out.push("DTS-HD");
    else if (/\bdts(?![a-z])/i.test(s)) out.push("DTS");
    if (/\b(ddp|eac3|dd\+|dolby[\s._-]*digital[\s._-]*plus)(?![a-z])/i.test(s)) out.push("DDP");
    else if (/\b(ac3|dd5|dolby[\s._-]*digital)(?![a-z])/i.test(s)) out.push("AC3");
    if (/\baac(?![a-z])/i.test(s)) out.push("AAC");
    if (/\bflac(?![a-z])/i.test(s)) out.push("FLAC");
    if (/\bopus(?![a-z])/i.test(s)) out.push("Opus");
    return out;
  }

  function audioLabel(item, file) {
    var fromFile = audioTokens(file);
    var toks = fromFile.length ? fromFile : audioTokens(item && item.title);
    var a = String((item && item.audio) || "").trim();
    if (!fromFile.length) {
      audioTokens(a).forEach(function (t) {
        if (toks.indexOf(t) === -1) toks.push(t);
      });
    }
    if (!toks.length) return a;
    var ch = (fromFile.length ? channelsOf(file) : "") || channelsOf(a) ||
      channelsOf(file) || channelsOf(item && item.title);
    var joined = toks.join(" ");
    if (ch && joined.indexOf(ch) === -1) joined += " " + ch;
    if (/\b10[\s._-]?bit\b/i.test(String(file || "") + " " + String((item && item.title) || "")) &&
        joined.indexOf("10bit") === -1) {
      joined = joined ? joined + " 10bit" : "10bit";
    }
    return joined;
  }

  /* /api/play returns the file the server prepared, which can belong to another
     torrent than the chosen candidate. So source comes from the file name only;
     seeders/indexer are not shown because they describe a torrent the user is
     not streaming from (playback is a direct HTTP file). */
  function pickSource(text) {
    return sourceFromText(text);
  }

  function sourceFromText(text) {
    var s = String(text || "");
    var m = s.match(/\b(bluray|brrip|bdrip|web[\s._-]?dl|webrip|hdtv|dvdrip|remux)\b/i);
    if (!m) return "";
    var v = m[1].toLowerCase().replace(/[\s._-]/g, "");
    if (v === "bluray") return "BluRay";
    if (v === "brrip") return "BRRip";
    if (v === "bdrip") return "BDRip";
    if (v === "webdl") return "WEB-DL";
    if (v === "webrip") return "WEBRip";
    if (v === "hdtv") return "HDTV";
    if (v === "dvdrip") return "DVDRip";
    return "Remux";
  }

  function bitrateMbps(bytes, runtimeMin) {
    var b = Number(bytes) || 0, m = Number(runtimeMin) || 0;
    if (!b || !m) return "";
    var mbps = (b * 8) / (m * 60) / 1e6;
    if (!isFinite(mbps) || mbps <= 0) return "";
    return (mbps >= 100 ? Math.round(mbps) : mbps.toFixed(1)) + " Mbps";
  }

  function seasonRuntime(seasonJson, episode) {
    var list = (seasonJson && seasonJson.episodes) || [];
    for (var i = 0; i < list.length; i++) {
      if (Number(list[i].number) === Number(episode)) return Number(list[i].runtime) || 0;
    }
    return 0;
  }

  /* Subtitle probes are cached across quality streams of the same title:
     the search-based tracks are identical, only torrent subs differ. */
  function probeSubCached(ctx, sub, timeout) {
    ctx._subCache = ctx._subCache || {};
    if (ctx._subCache[sub.url]) return ctx._subCache[sub.url];
    var p = probeSub(sub, timeout);
    ctx._subCache[sub.url] = p;
    return p;
  }

  /* Build one stream object from a resolved hit. Returns [stream], or []
     when the Range probe proves the file URL dead. Metadata (codec/audio/
     source/size) comes from the ACTUAL served torrent (the raced winner)
     first, never from the candidate that was merely asked for. */
  function finalize(res, item, ctx, info, actualItem) {
    var url = res.url;
    var file = res.file || String(url).split("/").pop() || "video";
    var effItem = actualItem || item;
    var eff = effectiveRank(item, res, ctx);
    var quality = eff.rank ? qualityLabel(eff.rank) :
      (qFromText(file) || qFromText(effItem.quality) || qFromText(effItem.title) || "Auto");
    var sizeH = fmtSize(res.size) || effItem.size_human || item.size_human || "";
    var isMp4 = /\.mp4(?:$|[?#])/i.test(file) || /mp4/i.test(res.mime || "");
    var display = displayName(info, ctx);
    var runtime = Number(ctx.runtime) || Number(info && info.runtime) || 0;

    var meta = [];
    if (quality && quality !== "Auto") meta.push(quality);
    if (sizeH) meta.push(sizeH);
    var mbps = bitrateMbps(res.size || effItem.size || item.size, runtime);
    if (mbps) meta.push(mbps);
    var codec = pickCodec(effItem, file);
    if (codec) meta.push(codec);
    var audio = audioLabel(effItem, file);
    if (audio) meta.push(audio);
    var hdr = detectHdr(file + " " + (effItem.title || ""));
    if (hdr) meta.push(hdr);
    var source = pickSource(file) || pickSource(effItem.source || effItem.title);
    if (source) meta.push(source);

    var stream = {
      name: "TungTube " + quality,
      title: display + "\n" + file + (meta.length ? "\n" + meta.join(" | ") : ""),
      url: url,
      quality: quality,
      size: sizeH,
      provider: "tungtube",
      type: isMp4 ? "mp4" : "mkv",
      subtitles: []
    };

    var left = (ctx.deadline || 0) - Date.now();
    var probeP = left > 6000
      ? probeStreamUrl(url)
      : Promise.resolve("unknown");
    return probeP.then(function (probe) {
      if (probe === "dead") {
        console.log(ctx.tag + " Dead file URL dropped: " + file);
        return [];
      }
      var left2 = (ctx.deadline || 0) - Date.now();
      if (left2 < 3000) return [stream];
      return searchSubs(info && info.imdb_id, ctx, file, Math.max(2000, Math.min(SUB_TIMEOUT, left2 - 3000)))
        .then(function (found) {
          var subs = buildSubs(res.subtitles, res.torrent_id, found, { isTv: ctx.isTv });
          var probeFn = function (sub, timeout) { return probeSubCached(ctx, sub, timeout); };
          return verifySubs(subs, probeFn, 5, Date.now() + Math.min(VERIFY_TIMEOUT, left2));
        }).then(function (live) {
          stream.subtitles = live || [];
          return [stream];
        }, function () {
          return [stream];
        });
    });
  }

  function finalizeHits(hits, ctx, info) {
    var out = [];
    var chain = Promise.resolve();
    (hits || []).forEach(function (hit) {
      chain = chain.then(function () {
        return finalize(hit.res, hit.item, ctx, info, hit.winner || hit.item).then(function (streams) {
          (streams || []).forEach(function (s) { out.push(s); });
        }, function () { return null; });
      });
    });
    return chain.then(function () { return out; });
  }

  function idxOr(value, fallback) {
    if (value === null || typeof value === "undefined" || value === "") return fallback;
    var n = Number(value);
    return isNaN(n) || n < 0 ? fallback : n;
  }

  function getStreams(tmdbId, mediaType, season, episode) {
    var ctx = {
      tag: "[TungTube]",
      tmdbId: parseInt(tmdbId, 10),
      isTv: isTvType(mediaType),
      /* season/episode 0 are real values (specials); only a missing or
         invalid value falls back to 1. */
      season: idxOr(season, 1),
      episode: idxOr(episode, 1)
    };
    if (!ctx.tmdbId) return Promise.resolve([]);
    var started = Date.now();
    ctx.deadline = started + HARD_BUDGET;

    var listUrl = BASE + "/api/streams/" + (ctx.isTv ? "tv" : "movie") + "/" + ctx.tmdbId +
      "?hevc=1" + (ctx.isTv ? "&season=" + ctx.season + "&episode=" + ctx.episode : "");
    console.log(ctx.tag + " Fetching " + (ctx.isTv ? "tv" : "movie") + " " + ctx.tmdbId +
      (ctx.isTv ? " S" + ctx.season + "E" + ctx.episode : ""));

    var infoP = getJson(BASE + "/api/title/" + (ctx.isTv ? "tv" : "movie") + "/" + ctx.tmdbId, 12000);
    var seasonP = ctx.isTv
      ? getJson(BASE + "/api/season/" + ctx.tmdbId + "/" + ctx.season, 8000)
      : Promise.resolve(null);
    var metaP = Promise.all([infoP, seasonP]);

    function fetchList(retry) {
      return getJson(listUrl, STREAMS_TIMEOUT).then(function (list) {
        if ((!list || !Array.isArray(list.items)) && retry < 1 && Date.now() - started < 20000) {
          return wait(700).then(function () { return fetchList(retry + 1); });
        }
        return list;
      });
    }

    return fetchList(0).then(function (list) {
      if (!list || !Array.isArray(list.items) || !list.items.length) {
        console.log(ctx.tag + " No streams" + (list && list.not_out ? " (not out yet)" : ""));
        return [];
      }
      var cands = pickCandidates(list.items, ctx);
      if (!cands.length) {
        console.log(ctx.tag + " " + list.items.length + " items, none cached");
        return [];
      }
      /* The title/year check needs /api/title before the first play call.
         infoP already ran concurrently with the list fetch, so this wait is
         normally free; on failure titleMatch degrades to unknown. */
      return metaP.then(function (arr) {
        var info = arr[0] || null, season = arr[1];
        ctx.info = info;
        ctx.byHash = {};
        list.items.forEach(function (x) { if (x && x.info_hash) ctx.byHash[x.info_hash] = x; });
        ctx.runtime = ctx.isTv
          ? seasonRuntime(season, ctx.episode)
          : Number(info && info.runtime) || 0;
        var deadline = started + PLAY_DEADLINE;
        return resolveBuckets(cands, ctx, deadline, started).then(function (sel) {
          var hits = sel.hits || [];
          if (!hits.length) { console.log(ctx.tag + " No playable version"); return []; }
          return finalizeHits(hits, ctx, info).then(function (streams) {
            if (streams.length) return streams;
            /* every selected file probed dead: fall back once, unverified */
            if (sel.fallback && hits.indexOf(sel.fallback) === -1) {
              return finalize(sel.fallback.res, sel.fallback.item, ctx, info,
                sel.fallback.winner || sel.fallback.item);
            }
            return streams;
          });
        });
      });
    }).then(function (out) {
      out = (out || []).filter(function (s) { return !!s.url; });
      console.log(ctx.tag + " Found " + out.length + " streams");
      return out;
    }).catch(function (err) {
      console.log(ctx.tag + " Error: " + (err && err.message));
      return [];
    });
  }

  var api = {
    getStreams: getStreams,
    _test: {
      qFromText: qFromText,
      qRank: qRank,
      fmtSize: fmtSize,
      langFromName: langFromName,
      buildSubs: buildSubs,
      verifySubs: verifySubs,
      pickCandidates: pickCandidates,
      groupBuckets: groupBuckets,
      qualityVerdict: qualityVerdict,
      qTokenRanks: qTokenRanks,
      effectiveRank: effectiveRank,
      classifyHit: classifyHit,
      fileDedupeKey: fileDedupeKey,
      isRaced: isRaced,
      matchesEpisode: matchesEpisode,
      normalizeForMatch: normalizeForMatch,
      titleMatch: titleMatch,
      parseYear: parseYear,
      isPackTitle: isPackTitle,
      sourceRank: sourceRank,
      pickCodec: pickCodec,
      detectHdr: detectHdr,
      audioLabel: audioLabel,
      pickSource: pickSource,
      bitrateMbps: bitrateMbps,
      seasonRuntime: seasonRuntime,
      displayName: displayName,
      isTvType: isTvType
    }
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    this.getStreams = getStreams;
  }
})();
