'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');

const fetched = [];
global.fetch = async (url) => {
  const target = String(url);
  fetched.push(target);
  const json = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
  if (target.includes('/find/tt0903747')) return json({ tv_results: [{ id: 1396 }], movie_results: [] });
  if (target.includes('/tv/1396')) {
    return json({ id: 1396, name: 'Breaking Bad', original_name: 'Breaking Bad' });
  }
  if (target.includes('/find/tt0133093')) return json({ movie_results: [{ id: 603 }], tv_results: [] });
  if (target.includes('/movie/603')) return json({ id: 603, title: 'The Matrix', original_title: 'The Matrix' });
  if (target.includes('s=Breaking')) {
    return {
      ok: true,
      status: 200,
      text: async () => '<a href="https://filmmakinesi.co/cocuk-yasasi/" class="mini-poster"><h4 class="mini-poster-title">Çocuk Yasası</h4></a><a href="https://filmmakinesi.co/the-gray-man/" class="mini-poster"><h4 class="mini-poster-title">The Gray Man</h4></a>'
    };
  }
  if (target.includes('s=The%20Matrix') || target.includes('s=Matrix')) {
    return {
      ok: true,
      status: 200,
      text: async () => '<a href="https://filmmakinesi.co/cocuk-yasasi/" class="mini-poster"><h4 class="mini-poster-title">Çocuk Yasası</h4></a><a href="https://filmmakinesi.co/the-matrix/" class="mini-poster"><h4 class="mini-poster-title">The Matrix</h4></a>'
    };
  }
  if (target.includes('/the-matrix/')) {
    return { ok: true, status: 200, text: async () => '<iframe src="https://player.example/embed/matrix"></iframe>' };
  }
  return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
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
  const mod = load(path.join(__dirname, '../providers/wiosinema-filmmakinesi.js'));
  const missed = await mod.getStreams('tt0903747', 'series', 1, 1);
  assert.deepEqual(missed, []);
  assert.ok(!fetched.some((url) => url.includes('/cocuk-yasasi/')), 'unrelated first card must not be opened');
  const hit = await mod.getStreams('tt0133093', 'movie', null, null);
  assert.equal(hit.length, 1);
  assert.equal(hit[0].url, 'https://player.example/embed/matrix');
  assert.ok(fetched.some((url) => url.includes('/the-matrix/')));
  console.log('filmmakinesi title match ok');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
