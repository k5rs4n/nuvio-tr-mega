'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');

const urls = [];
const pad = (html) => html + ' '.repeat(2200);

global.fetch = async (url, init) => {
  const target = String(url);
  urls.push(target + ' ' + ((init && init.method) || 'GET'));
  const body = (text, ok = true) => ({
    ok,
    status: ok ? 200 : 404,
    url: target,
    headers: { get() { return null; } },
    text: async () => text,
    json: async () => JSON.parse(text)
  });
  if (target.includes('/find/tt0903747')) {
    return body(JSON.stringify({ tv_results: [{ id: 1396, name: 'Breaking Bad' }], movie_results: [] }));
  }
  if (target.includes('/tv/1396')) {
    return body(JSON.stringify({
      id: 1396,
      name: 'Breaking Bad',
      original_name: 'Breaking Bad',
      first_air_date: '2008-01-20',
      imdb_id: 'tt0903747',
      genres: []
    }));
  }
  if (target.includes('/ara?')) return body('<html>Sayfa bulunamadı</html>');
  if (target.endsWith('/api/mj')) {
    const payload = JSON.parse(init.body);
    assert.equal(payload.action, 'getBrowseTitles');
    assert.equal(payload.params[0], 'breaking');
    return body(JSON.stringify({
      result: { items: [{ title: 'Breaking Bad', original_title: 'Breaking Bad', imdb: 'tt0903747', year: 2008, title_type: 'series', url: '/dizi/breaking-bad-2' }] }
    }));
  }
  if (target.endsWith('/dizi/breaking-bad-2') || target.endsWith('/dizi/breaking-bad-2/')) {
    return body(pad('<a href="/breaking-bad-1-sezon-1-bolum-c02">1. Sezon 1. Bölüm</a>'));
  }
  if (target.includes('/breaking-bad-1-sezon-1-bolum-c02')) {
    return body(pad('<script>"sources":[{"src":"https://example.test/iframe.php?v=1","lang":"sub","quality":"1080P"}]</script>'));
  }
  return body('', false);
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
  const mod = load(path.join(__dirname, '../providers/dizilla.js'));
  await mod.getStreams('tt0903747', 'series', 1, 1);
  assert.ok(urls.some((url) => url.includes('/api/mj POST')), 'empty /ara page should fall back to /api/mj');
  assert.ok(urls.some((url) => url.includes('/breaking-bad-1-sezon-1-bolum-c02')), 'episode link from the series page should be requested');
  console.log('dizilla api search and episode link ok');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
