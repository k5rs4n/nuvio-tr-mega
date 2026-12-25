'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');

const playerPage = `<script>jwplayer('player').setup(JSON.parse('{\\u0022file\\u0022:\\u0022https:\\\\\\/\\\\\\/cdn.example\\\\\\/movie.m3u8\\u0022,\\u0022type\\u0022:\\u0022hls\\u0022,\\u0022tracks\\u0022:[{\\u0022file\\u0022:\\u0022https:\\\\\\/\\\\\\/cdn.example\\\\\\/tr.vtt\\u0022,\\u0022kind\\u0022:\\u0022captions\\u0022,\\u0022label\\u0022:\\u0022Türkçe\\u0022}]}'));</script>`;
const moviePage = `<h1>Matrix</h1><a href="https://www.imdb.com/title/tt0133093/">IMDb</a>
videoPlayerData(JSON.parse('{\\u0022dual\\u0022:[{\\u0022link\\u0022:\\u0022abc123\\u0022,\\u0022quality\\u0022:\\u00221080p\\u0022,\\u0022template\\u0022:\\u0022PGlmcmFtZSBkYXRhLXNyYz0iLy9la3NlbmxvYWQudG9wL2VwbGF5ZXIve3VybH0iPjwvaWZyYW1lPg==\\u0022,\\u0022slug\\u0022:\\u0022matrix-izle\\u0022}]}'), 'dual')`;

const pages = {
  'https://v3-cinemeta.strem.io/meta/movie/tt0133093.json': JSON.stringify({ meta: { name: 'The Matrix', releaseInfo: '1999' } }),
  'https://filmekseni.pro/api/search?q=The%20Matrix': JSON.stringify({ data: [{ title: 'Matrix', slug: 'matrix-izle', contentableType: 'App\\Models\\Movie', posterUrl: 'https://filmekseni.pro/p.webp', releaseYear: '1999', imdbRating: 8.7 }] }),
  'https://filmekseni.pro/api/search?q=Matrix': JSON.stringify({ data: [{ title: 'Matrix', slug: 'matrix-izle', contentableType: 'App\\Models\\Movie', posterUrl: 'https://filmekseni.pro/p.webp', releaseYear: '1999', imdbRating: 8.7 }] }),
  'https://filmekseni.pro/matrix-izle/': moviePage,
  'https://eksenload.top/eplayer/abc123': playerPage
};

global.fetch = async (url) => {
  const body = pages[String(url)];
  if (body == null) throw new Error('unexpected url ' + url);
  return { ok: true, status: 200, url: String(url), headers: { get: () => null }, text: async () => body };
};

function load(file) {
  const abs = path.resolve(file);
  const m = new Module(abs);
  m.filename = abs;
  m.paths = Module._nodeModulePaths(path.dirname(abs));
  m._compile(fs.readFileSync(abs, 'utf8'), abs);
  return m.exports;
}

(async () => {
  const mod = load(path.join(__dirname, '../providers/filmekseni.js'));
  const found = await mod.search({ query: 'Matrix' });
  assert.ok(found.items.some((item) => item.url === 'https://filmekseni.pro/matrix-izle/'), 'search should use filmekseni.pro');
  const streams = await mod.getStreams('tt0133093', 'movie', null, null);
  assert.equal(streams.length, 1);
  assert.equal(streams[0].url, 'https://cdn.example/movie.m3u8');
  assert.ok(streams[0].subtitles.some((track) => track.url === 'https://cdn.example/tr.vtt'));
  const empty = await mod.search({ query: '' });
  assert.deepEqual(empty.items, []);
  console.log('filmekseni domain, title match, and jwplayer parser ok');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
