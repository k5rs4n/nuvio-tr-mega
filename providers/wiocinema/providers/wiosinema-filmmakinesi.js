/* SPDX-License-Identifier: GPL-3.0-only
 * WioSinema FilmMakinesi native HTML/JS scraper for Nuvio.
 * Scrapes Turkish movies and series from FilmMakinesi.
 */
"use strict";

var HOST = "https://filmmakinesi.co";
var TMDB_API = "https://api.themoviedb.org/3";
var TMDB_KEY = (typeof globalThis!=="undefined"&&globalThis.TMDB_API_KEY)||"";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";

function foldTitle(value) {
  return String(value || "")
    .replace(/[çÇ]/g, "c").replace(/[ğĞ]/g, "g").replace(/[ıİ]/g, "i")
    .replace(/[öÖ]/g, "o").replace(/[şŞ]/g, "s").replace(/[üÜ]/g, "u")
    .toLowerCase()
    .replace(/\b(?:the|a|an)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function titlesMatch(expected, candidate) {
  var left = foldTitle(expected);
  var right = foldTitle(candidate);
  if (!left || !right) return false;
  if (left === right) return true;
  var shortLen = Math.min(left.length, right.length);
  var longLen = Math.max(left.length, right.length);
  if (shortLen < 4 || shortLen / longLen < 0.72) return false;
  return right.indexOf(left) === 0 || left.indexOf(right) === 0;
}

function resolveTmdbId(tmdbId, isTv) {
  var clean = String(tmdbId == null ? "" : tmdbId).replace(/^tmdb:/i, "").trim();
  if (!/^tt\d+$/i.test(clean)) return Promise.resolve(clean);
  var url = TMDB_API + "/find/" + encodeURIComponent(clean) + "?api_key=" + TMDB_KEY + "&external_source=imdb_id";
  return fetch(url, { headers: { "User-Agent": UA, "Accept": "application/json" } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) {
      var list = isTv ? ((data && data.tv_results) || []) : ((data && data.movie_results) || []);
      if (!list.length) list = ((data && data.tv_results) || []).concat((data && data.movie_results) || []);
      return list[0] && list[0].id ? String(list[0].id) : clean;
    })
    .catch(function () { return clean; });
}

function getMediaInfo(tmdbId, isTv) {
  return resolveTmdbId(tmdbId, isTv).then(function (id) {
    if (!/^\d+$/.test(String(id))) return null;
    var path = isTv ? "/tv/" : "/movie/";
    var url = TMDB_API + path + encodeURIComponent(String(id)) + "?api_key=" + TMDB_KEY + "&language=tr-TR";
    return fetch(url, { headers: { "User-Agent": UA, "Accept": "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; });
  }).catch(function () { return null; });
}

function parseSearchCards(html) {
  var cards = [];
  var seen = {};
  var re = /<a\b([^>]*class=["'][^"']*mini-poster[^"']*["'][^>]*)>([\s\S]*?)<\/a>/gi;
  var match;
  while ((match = re.exec(String(html || "")))) {
    var attrs = match[1];
    var href = (attrs.match(/href=["']([^"']+)["']/i) || [])[1] || "";
    if (!/filmmakinesi\.co\//i.test(href) || seen[href]) continue;
    var body = match[2];
    var title = (body.match(/class=["'][^"']*mini-poster-title[^"']*["'][^>]*>([^<]+)/i) || [])[1]
      || (body.match(/alt=["']([^"']+)["']/i) || [])[1]
      || body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    title = title.replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").trim();
    if (!title) continue;
    seen[href] = true;
    cards.push({ url: href, title: title });
  }
  return cards;
}

function pickCard(cards, info) {
  var expected = [];
  if (info) {
    [info.title, info.name, info.original_title, info.original_name].forEach(function (value) {
      if (value && expected.indexOf(value) === -1) expected.push(value);
    });
  }
  if (!expected.length) return null;
  for (var i = 0; i < cards.length; i++) {
    for (var j = 0; j < expected.length; j++) {
      if (titlesMatch(expected[j], cards[i].title)) return cards[i];
    }
  }
  return null;
}

function searchFilmMakinesi(query) {
  var url = HOST + "/?s=" + encodeURIComponent(query);
  return fetch(url, { headers: { "User-Agent": UA, "Referer": HOST + "/" } })
    .then(function (r) { return r.ok ? r.text() : ""; })
    .catch(function () { return ""; });
}

function getStreams(tmdbId, mediaType, season, episode) {
  if (tmdbId == null) return Promise.resolve([]);
  var isTv = (mediaType === "tv" || mediaType === "series") && season != null && episode != null;

  return getMediaInfo(tmdbId, isTv)
    .then(function (info) {
      var names = info ? [info.original_title, info.original_name, info.title, info.name].filter(Boolean) : [];
      var query = names[0] || null;
      if (!query) return { html: "", title: "", info: info };
      return searchFilmMakinesi(query).then(function (html) {
        if ((!html || !pickCard(parseSearchCards(html), info)) && names.length > 1) {
          return searchFilmMakinesi(names[names.length - 1]).then(function (html2) {
            return { html: html2 || html, title: names[0], info: info };
          });
        }
        return { html: html, title: names[0], info: info };
      });
    })
    .then(function (ctx) {
      if (!ctx || !ctx.html) return [];
      var card = pickCard(parseSearchCards(ctx.html), ctx.info);
      if (!card) return [];
      var itemUrl = card.url;
      if (isTv) {
        itemUrl = itemUrl.replace(/\/$/, "") + "/sezon-" + season + "-bolum-" + episode + "/";
      }

      return fetch(itemUrl, { headers: { "User-Agent": UA, "Referer": HOST + "/" } })
        .then(function (r) { return r.ok ? r.text() : ""; })
        .then(function (pageHtml) {
          var iframeMatch = /<iframe[^>]*src=["'](https?:\/\/[^"'\s>]*(?:embed|player|oynat)[^"'\s>]*)["']/i.exec(pageHtml);
          if (!iframeMatch) return [];
          var embedUrl = iframeMatch[1];

          return [{
            name: "WioSinema • FilmMakinesi",
            title: "FilmMakinesi • " + ctx.title + " • 1080p",
            url: embedUrl,
            quality: 1080,
            provider: "wiosinema-filmmakinesi",
            format: "video",
            headers: { "User-Agent": UA, "Referer": HOST + "/" }
          }];
        });
    })
    .catch(function (error) {
      console.error("[WioSinema FilmMakinesi] " + (error && error.message ? error.message : String(error)));
      return [];
    });
}

module.exports = { getStreams: getStreams };
