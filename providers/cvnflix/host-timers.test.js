'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');

function load(file) {
  const abs = path.resolve(file);
  const m = new Module(abs);
  m.filename = abs;
  m.paths = Module._nodeModulePaths(path.dirname(abs));
  m._compile(fs.readFileSync(abs, 'utf8'), abs);
  return m.exports;
}

const providerPath = path.join(__dirname, 'providers/powersinema.js');
const mod = load(providerPath);

const handle = setTimeout(() => {}, 60_000);
assert.strictEqual(typeof handle, 'object', 'host setTimeout must return a timer object');
assert.strictEqual(typeof handle.unref, 'function', 'timer handle must support unref()');
assert.strictEqual(typeof handle.refresh, 'function', 'host timers that support refresh() must stay intact');
handle.unref();
clearTimeout(handle);

(async () => {
  const response = await fetch('https://example.com/', { method: 'GET' });
  assert.ok(response.status >= 200 && response.status < 500, `fetch status ${response.status}`);
  assert.strictEqual(typeof mod.getStreams, 'function');
  const streams = await mod.getStreams('tt0133093', 'movie', null, null);
  assert.ok(Array.isArray(streams), 'getStreams must return an array');
  console.log(`host timer fetch ok; powersinema streams=${streams.length}`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
