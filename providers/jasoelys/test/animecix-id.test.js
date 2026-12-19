'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');

const urls = [];

global.fetch = async (url) => {
  const target = String(url);
  urls.push(target);
  const json = (body) => ({
    ok: true,
    status: 200,
    url: target,
    headers: { get() { return null; } },
    text: async () => JSON.stringify(body),
    json: async () => body
  });
  if (target.includes('/find/tt2560140')) {
    return json({ tv_results: [{ id: 1429, name: 'Attack on Titan' }], movie_results: [] });
  }
  if (target.includes('/tv/1429')) {
    return json({
      id: 1429,
      name: 'Attack on Titan',
      original_name: 'Shingeki no Kyojin',
      first_air_date: '2013-04-07',
      imdb_id: 'tt2560140',
      genres: [{ id: 16, name: 'Animation' }]
    });
  }
  if (target.includes('/secure/search/')) {
    return json({
      results: [{ id: 25, tmdb_id: 1429, imdb_id: 'tt2560140', name: 'Shingeki no Kyojin', name_english: 'Attack on Titan' }]
    });
  }
  if (target.includes('/secure/best-video')) {
    return {
      ok: true,
      status: 200,
      url: 'https://animecix.tv/embed/abc123?vid=9',
      headers: { get() { return null; } },
      text: async () => '',
      json: async () => ({})
    };
  }
  if (target.includes('tau-video.xyz/api/video/')) {
    return json({ urls: [{ url: 'https://cdn.example/aot.mp4', label: '1080p' }], subs: [], season_number: 1, episode_number: 1 });
  }
  return { ok: false, status: 404, url: target, headers: { get() { return null; } }, text: async () => '', json: async () => ({}) };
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
  const mod = load(path.join(__dirname, '../providers/animecix.js'));
  const streams = await mod.getStreams('tt2560140', 'series', 1, 1);
  assert.ok(streams.length >= 1, 'IMDb id should resolve to AnimeCix streams');
  assert.ok(urls.some((url) => url.includes('titleId=25')), 'search hit must use the site id, not the raw IMDb id');
  const numeric = await mod.getStreams('1429', 'tv', 1, 1);
  assert.ok(numeric.length >= 1, 'numeric TMDB id should still match tmdb_id');
  console.log('animecix imdb and tmdb ids match');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
