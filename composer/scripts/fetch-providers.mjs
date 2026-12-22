// fetch-providers.mjs
// Prefetches the published branch's manifest.json, _custom/config.json and every
// provider script listed in the manifest into a local directory so the publisher
// server can read them from disk (PROVIDER_DIR) instead of downloading 146 files
// from raw.githubusercontent.com during each scan (too slow from Render Free).
// Usage: node scripts/fetch-providers.mjs
// Env: REPO_OWNER, REPO, BRANCH, RAW_BASE, PROVIDER_DIR

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, posix, resolve } from 'node:path';

const owner = process.env.REPO_OWNER || 'k5rs4n';
const repo = process.env.REPO || 'nuvio-tr-mega';
const branch = process.env.BRANCH || 'custom';
const rawBase = (process.env.RAW_BASE || 'https://raw.githubusercontent.com').replace(/\/+$/, '');
const outDir = resolve(process.env.PROVIDER_DIR || '.providers-cache');
const baseUrl = `${rawBase}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}`;

function safeRel(p) {
  const clean = posix.normalize(String(p || '').replace(/\\/g, '/'));
  if (!clean || clean === '.' || clean.startsWith('..') || clean.startsWith('/')) throw new Error(`bad path: ${p}`);
  return clean;
}

async function fetchText(path, attempts = 4) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      const url = `${baseUrl}/${path.split('/').map(encodeURIComponent).join('/')}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text) throw new Error('empty body');
      return text;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 400 * i));
    }
  }
  throw lastErr;
}

async function save(path, text) {
  const dest = join(outDir, path);
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, text);
}

const [configText, manifestText] = await Promise.all([
  fetchText('_custom/config.json'),
  fetchText('manifest.json'),
]);
await save('_custom/config.json', configText);
await save('manifest.json', manifestText);

const manifest = JSON.parse(manifestText);
const files = Array.from(new Set((manifest.scrapers || []).map((s) => s && s.filename).filter(Boolean)))
  .map(safeRel)
  .filter((f) => f !== 'manifest.json');

let ok = 0;
const failed = [];
let cursor = 0;
async function worker() {
  while (cursor < files.length) {
    const f = files[cursor++];
    try {
      await save(f, await fetchText(f));
      ok++;
    } catch (e) {
      failed.push(`${f}: ${e.message}`);
    }
  }
}
await Promise.all(Array.from({ length: 12 }, worker));

console.log(`providers cached: ${ok}/${files.length} + config/manifest -> ${outDir}`);
if (failed.length) {
  console.warn(`failed providers (${failed.length}):\n${failed.slice(0, 10).join('\n')}`);
}
if (failed.length) process.exit(1);