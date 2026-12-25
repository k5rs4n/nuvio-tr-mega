"use strict";

const assert = require("assert");
const path = require("path");

const FILM_HTML = `<!doctype html><html><body>
  <h1>The Matrix</h1>
  <iframe src="https://four.pichive.online/iframe.php?v=matrix"></iframe>
</body></html>`;

const SERIES_HTML = `<!doctype html><html><body>
  <h1>Breaking Bad</h1>
  <iframe data-src="https://four.pichive.online/iframe.php?v=bb"></iframe>
</body></html>`;

const PLAYER_HTML = `<html><body><script>file: "https://cdn.example/master.m3u8"</script></body></html>`;

function response(status, body, url) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    url: url || "",
    text: async () => text,
    json: async () => (typeof body === "string" ? JSON.parse(body) : body)
  };
}

const hits = [];
global.fetch = async (url) => {
  const href = String(url);
  hits.push(href);
  if (href.includes("siteurl.txt")) {
    return response(200, "selcukflix:https://selcukflix.app\n", href);
  }
  if (href.includes("/external_ids")) {
    const imdb = href.includes("/tv/") ? "tt0903747" : "tt0133093";
    return response(200, { imdb_id: imdb }, href);
  }
  if (href.includes("themoviedb.org") && href.includes("/tv/")) {
    return response(200, { name: "Breaking Bad", original_name: "Breaking Bad" }, href);
  }
  if (href.includes("themoviedb.org") && href.includes("/movie/")) {
    return response(200, { title: "Matrix", original_title: "The Matrix" }, href);
  }
  if (href.includes("/api/bg/searchContent")) {
    return response(404, "", href);
  }
  if (href.includes("four.pichive.online/iframe.php")) {
    return response(200, PLAYER_HTML, href);
  }
  if (href.includes("cdn.example/master.m3u8")) {
    return response(200, "#EXTM3U\n", href);
  }
  if (href.includes("selcukflix.app/dizi/breaking-bad/sezon-1/bolum-1")) {
    return response(200, SERIES_HTML, href);
  }
  if (href.includes("selcukflix.app/film/the-matrix")) {
    return response(200, FILM_HTML, href);
  }
  return response(404, "Sayfa bulunamadi", href);
};

const provider = require(path.join(__dirname, "../providers/patronSelcukFlix.js"));

(async () => {
  const film = await provider.getStreams("603", "movie");
  assert.ok(film.length > 0, "film page without secureData should yield a stream");
  assert.ok(film.some((stream) => String(stream.url).includes("cdn.example/master.m3u8")), JSON.stringify(film));
  assert.ok(hits.some((url) => url.includes("/film/the-matrix")), "slug film page was not requested");
  assert.ok(!hits.some((url) => url.includes("ezgegan.com")), "dead ezgegan host was requested");

  const series = await provider.getStreams("1396", "series", 1, 1);
  assert.ok(series.length > 0, "series page without secureData should yield a stream");
  assert.ok(hits.some((url) => url.includes("/dizi/breaking-bad/sezon-1/bolum-1")));
  console.log("selcukflix-html: ok");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
