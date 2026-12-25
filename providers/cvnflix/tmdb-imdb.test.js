'use strict';

const assert = require('assert');
const path = require('path');

const seen = [];
global.fetch = async (url) => {
  const target = String(url);
  seen.push(target);
  if (target.includes('/find/tt0903747')) {
    return { ok: true, status: 200, json: async () => ({ tv_results: [{ id: 1396 }], movie_results: [] }), text: async () => '{}' };
  }
  return { ok: true, status: 200, json: async () => ({ id: 1396, name: 'Breaking Bad' }), text: async () => '{}' };
};

require(path.join(__dirname, 'providers/dizibox.js'));

(async () => {
  await fetch('https://api.themoviedb.org/3/tv/tt0903747?api_key=abc&language=tr-TR');
  await fetch('https://api.themoviedb.org/3/series/tt0903747/external_ids?api_key=abc');
  assert.ok(seen.some((url) => url.includes('/find/tt0903747')));
  assert.ok(seen.some((url) => url.includes('/tv/1396?api_key=abc')));
  assert.ok(seen.some((url) => url.includes('/tv/1396/external_ids?api_key=abc')));
  assert.ok(!seen.some((url) => /\/(?:tv|movie|series)\/tt\d+/.test(url.replace('/find/', '/skip/'))));
  console.log('tmdb imdb id rewrite ok');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
