import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { buildProfileProvider, buildWrappedProvider } from '../src/lib/wrap';
import { defaultQualityRules } from '../src/lib/quality';

function runProvider(code: string) {
  const module = { exports: {} as any };
  const ctx: any = {
    module,
    exports: module.exports,
    console,
    Promise,
    Object,
    Array,
    String,
    RegExp,
    JSON,
    setTimeout,
    clearTimeout,
    fetch: async () => ({ ok: true, json: async () => ({ streams: [{ name: 'srv', quality: '4K' }] }) }),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return module.exports;
}

describe('buildWrappedProvider', () => {
  it('wraps a plain module.exports.getStreams and filters by quality', async () => {
    const original = `module.exports = { async getStreams() { return [
      { name: 'a', quality: 720 }, { name: 'b', quality: '1080p' }, { name: 'c', quality: 2160 }
    ]; } };`;
    const wrapped = buildWrappedProvider(original, { ...defaultQualityRules(), minQuality: '1080p' });
    const exp = runProvider(wrapped);
    const rows = await exp.getStreams(1, 'movie');
    expect(rows.map((r: any) => r.name)).toEqual(['c', 'b']);
  });

  it('overrides getter-only getStreams exports (__toCommonJS style)', async () => {
    const original = `
      var __defProp = Object.defineProperty;
      var index_exports = {};
      __defProp(index_exports, 'getStreams', { get: () => getStreams, enumerable: true });
      __defProp(index_exports, 'other', { get: () => other, enumerable: true });
      async function getStreams() { return [{ name: 'x', quality: '480p' }, { name: 'y', quality: '4K' }]; }
      function other() { return 42; }
      module.exports = index_exports;
    `;
    const wrapped = buildWrappedProvider(original, { ...defaultQualityRules(), minQuality: '4k' });
    const exp = runProvider(wrapped);
    expect(await exp.getStreams(1, 'movie').then((r: any[]) => r.map((x) => x.name))).toEqual(['y']);
    expect(exp.other()).toBe(42);
  });

  it('keeps wrapper idempotent', () => {
    const original = `module.exports = { getStreams() { return []; } };`;
    const a = buildWrappedProvider(original, defaultQualityRules());
    expect(buildWrappedProvider(a, defaultQualityRules())).toBe(a);
  });

  it('fails safe: original throw returns empty array', async () => {
    const original = `module.exports = { getStreams() { throw new Error('boom'); } };`;
    const exp = runProvider(buildWrappedProvider(original, defaultQualityRules()));
    expect(await exp.getStreams(1, 'movie')).toEqual([]);
  });

  it('does not wrap providers without getStreams (catalog-only)', () => {
    const original = `module.exports = { getCatalog() { return { items: [] }; } };`;
    const wrapped = buildWrappedProvider(original, defaultQualityRules());
    const exp = runProvider(wrapped);
    expect(exp.getStreams).toBeUndefined();
    expect(typeof exp.getCatalog).toBe('function');
  });
});

describe('buildProfileProvider', () => {
  it('forwards args to the publisher server and returns streams', async () => {
    const code = buildProfileProvider('https://m2.example.ts.net/', '4keklentisi', 'tok123');
    let calledUrl = '';
    const module = { exports: {} as any };
    const ctx: any = {
      module,
      exports: module.exports,
      Promise,
      encodeURIComponent,
      fetch: async (url: string) => {
        calledUrl = url;
        return { ok: true, json: async () => ({ streams: [{ name: 'srv', quality: '4K' }] }) };
      },
    };
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(code, ctx);
    const rows = await module.exports.getStreams('tt1375666', 'movie');
    expect(rows).toEqual([{ name: 'srv', quality: '4K' }]);
    expect(calledUrl).toContain('https://m2.example.ts.net/api/p/4keklentisi/streams');
    expect(calledUrl).toContain('id=tt1375666');
    expect(calledUrl).toContain('token=tok123');
  });
});
