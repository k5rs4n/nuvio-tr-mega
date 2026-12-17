'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');

const urls = [];
global.fetch = async (url) => {
  const target = String(url);
  urls.push(target);
  return {
    ok: true,
    status: 200,
    url: target,
    headers: { get() { return null; } },
    text: async () => '{"results":[]}',
    json: async () => ({ results: [] })
  };
};

const file = path.join(__dirname, '../providers/filmmakinesi.js');
const abs = path.resolve(file);
const m = new Module(abs);
m.filename = abs;
m.paths = Module._nodeModulePaths(path.dirname(abs));
m._compile(fs.readFileSync(abs, 'utf8'), abs);

(async () => {
  await m.exports.search({ query: 'Matrix' });
  assert.ok(urls.some((url) => url.startsWith('https://filmmakinesi.co/?s=')), 'search should use filmmakinesi.co/?s=');
  assert.ok(!urls.some((url) => url.includes('filmmakinesi.to')), 'filmmakinesi.to must not be requested');
  console.log('filmmakinesi host ok');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
