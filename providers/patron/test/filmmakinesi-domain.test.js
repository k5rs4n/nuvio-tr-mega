"use strict";

const assert = require("assert");
const path = require("path");

const JUNK = `
<a class="mini-poster" href="https://filmmakinesi.co/cocuk-yasasi/"><span class="mini-poster-title">Cocuk Yasasi</span></a>
<a class="mini-poster" href="https://filmmakinesi.co/the-gray-man/"><span class="mini-poster-title">The Gray Man</span></a>
<a class="mini-poster" href="/film/unrelated-film/"><span class="mini-poster-title">Deniz Canavari</span></a>
`;

const MATRIX = `
<a class="mini-poster" href="/the-gray-man/"><span class="mini-poster-title">The Gray Man</span></a>
<a class="mini-poster" href="/the-matrix/"><span class="mini-poster-title">The Matrix</span></a>
`;

function response(status, body) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => (typeof body === "string" ? JSON.parse(body) : body)
  };
}

const hits = [];
global.fetch = async (url) => {
  const href = String(url);
  hits.push(href);
  if (href.includes("siteurl.txt")) {
    return response(200, "filmmakinesi:https://filmmakinesi.to/\n");
  }
  if (href.includes("filmmakinesi.to")) {
    return response(403, "blocked");
  }
  if (href.includes("themoviedb.org") && href.includes("/movie/603")) {
    return response(200, { title: "Matrix", original_title: "The Matrix", imdb_id: "tt0133093" });
  }
  if (href.includes("themoviedb.org") && href.includes("/movie/550")) {
    return response(200, { title: "Dovus Kulubu", original_title: "Fight Club", imdb_id: "tt0137523" });
  }
  if (href.includes("knl_ajax_search=1") && /[?&]s=The%20Matrix\b/.test(href)) {
    return response(200, MATRIX);
  }
  if (href.includes("knl_ajax_search=1") || href.includes("/?s=")) {
    return response(200, JUNK);
  }
  if (href.includes("filmmakinesi.co/the-matrix")) {
    return response(200, '<iframe src="https://player.example/embed"></iframe>');
  }
  if (href.includes("player.example/embed")) {
    return response(200, '<script>var src="https://cdn.example/master.m3u8";</script>');
  }
  if (href.includes("filmmakinesi.co")) {
    return response(200, "");
  }
  return response(404, "");
};

const provider = require(path.join(__dirname, "../providers/patronFilmMakinesi.js"));

(async () => {
  const film = await provider.getStreams("603", "movie");
  assert.ok(hits.some((url) => url.includes("https://filmmakinesi.co/?knl_ajax_search=1")), hits.join("\n"));
  assert.ok(!hits.some((url) => url.includes("filmmakinesi.to")), "stale .to domain was requested:\n" + hits.join("\n"));
  assert.ok(film.some((stream) => String(stream.url).includes("cdn.example/master.m3u8")), JSON.stringify(film));
  assert.ok(!hits.some((url) => url.includes("/the-gray-man")), "unrelated search card was opened");

  const unrelated = await provider.getStreams("550", "movie");
  assert.deepStrictEqual(unrelated, []);
  assert.ok(!hits.some((url) => url.includes("filmmakinesi.to")));
  console.log("filmmakinesi-domain: ok");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
