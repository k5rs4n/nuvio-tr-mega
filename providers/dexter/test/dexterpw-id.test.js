'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');

const urls = [];
global.fetch = async (url) => {
  const target = String(url);
  urls.push(target);
  const json = (body, ok = true) => ({
    ok,
    status: ok ? 200 : 404,
    json: async () => body,
    text: async () => JSON.stringify(body)
  });
  if (target.includes('/find/tt0903747')) return json({ tv_results: [{ id: 1396 }], movie_results: [] });
  if (target.includes('/find/tt0133093')) return json({ movie_results: [{ id: 603 }], tv_results: [] });
  if (target.includes('/api/tv/1396/episode/1/1')) return json({ sources: [] });
  if (target.includes('/api/movie/603')) return json({ sources: [] });
  return json({ status_code: 34 }, false);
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
  const mod = load(path.join(__dirname, '../providers/dexterpw.js'));
  await mod.getStreams('tt0903747', 'series', 1, 1);
  await mod.getStreams('tt0133093', 'movie', null, null);
  assert.ok(urls.some((url) => url.includes('/api/tv/1396/episode/1/1')), 'series + IMDb id must use the TV episode route');
  assert.ok(!urls.some((url) => /\/api\/movie\/tt/.test(url)), 'IMDb ids must not be sent to /api/movie');
  assert.ok(urls.some((url) => url.includes('/api/movie/603')));
  console.log('dexter imdb mapping and series type ok');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
