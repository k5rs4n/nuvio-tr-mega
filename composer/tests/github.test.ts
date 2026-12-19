import { describe, expect, it } from 'vitest';
import { publishFiles } from '../src/lib/github';

function fakeGitHub(opts: { targetExists: boolean; failOn?: string }) {
  const calls: { method: string; url: string; body: any }[] = [];
  const fetchImpl = async (input: any, init?: any) => {
    const url = String(input);
    const method = init?.method || 'GET';
    const body = init?.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    if (opts.failOn && url.includes(opts.failOn)) {
      return new Response(JSON.stringify({ message: 'boom' }), { status: 422 });
    }
    if (method === 'GET' && url.endsWith('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'main-sha' } }), { status: 200 });
    }
    if (method === 'GET' && url.endsWith('/git/commits/main-sha')) {
      return new Response(JSON.stringify({ tree: { sha: 'base-tree' } }), { status: 200 });
    }
    if (method === 'POST' && url.endsWith('/git/blobs')) {
      return new Response(JSON.stringify({ sha: 'blob-' + calls.filter((c) => c.url.endsWith('/git/blobs')).length }), { status: 201 });
    }
    if (method === 'POST' && url.endsWith('/git/trees')) {
      return new Response(JSON.stringify({ sha: 'new-tree' }), { status: 201 });
    }
    if (method === 'POST' && url.endsWith('/git/commits')) {
      return new Response(JSON.stringify({ sha: 'new-commit' }), { status: 201 });
    }
    if (method === 'GET' && url.includes('/git/ref/heads/custom')) {
      return opts.targetExists
        ? new Response(JSON.stringify({ object: { sha: 'old-custom' } }), { status: 200 })
        : new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    if (method === 'PATCH') {
      return new Response(JSON.stringify({ object: { sha: 'new-commit' } }), { status: 200 });
    }
    if (method === 'POST' && url.endsWith('/git/refs')) {
      return new Response(JSON.stringify({ ref: 'refs/heads/custom' }), { status: 201 });
    }
    return new Response(JSON.stringify({ message: 'unexpected ' + method + ' ' + url }), { status: 500 });
  };
  return { calls, fetchImpl };
}

describe('publishFiles (Git Data API)', () => {
  const baseOpts = {
    owner: 'k5rs4n',
    repo: 'nuvio-tr-mega',
    token: 'test-token',
    baseBranch: 'main',
    targetBranch: 'custom',
    message: 'publish',
  };

  it('creates blobs, a tree on top of base_tree, commit with main parent and force-updates existing branch', async () => {
    const gh = fakeGitHub({ targetExists: true });
    const result = await publishFiles({
      ...baseOpts,
      files: { 'manifest.json': '{"a":1}', '_custom/config.json': '{}' },
      fetchImpl: gh.fetchImpl as any,
    });
    expect(result).toMatchObject({ commitSha: 'new-commit', branch: 'custom', files: 2 });
    const treeCall = gh.calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/trees'))!;
    expect(treeCall.body.base_tree).toBe('base-tree');
    expect(treeCall.body.tree).toHaveLength(2);
    expect(treeCall.body.tree.every((e: any) => e.mode === '100644' && e.type === 'blob')).toBe(true);
    const commitCall = gh.calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/commits'))!;
    expect(commitCall.body.parents).toEqual(['main-sha']);
    const patchCall = gh.calls.find((c) => c.method === 'PATCH')!;
    expect(patchCall.url).toContain('/git/refs/heads/custom');
    expect(patchCall.body).toEqual({ sha: 'new-commit', force: true });
    // token present in headers, never in URL
    expect(gh.calls.every((c) => !c.url.includes('test-token'))).toBe(true);
  });

  it('creates the target branch when missing', async () => {
    const gh = fakeGitHub({ targetExists: false });
    await publishFiles({ ...baseOpts, files: { 'manifest.json': '{}' }, fetchImpl: gh.fetchImpl as any });
    const createCall = gh.calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/refs'))!;
    expect(createCall.body).toEqual({ ref: 'refs/heads/custom', sha: 'new-commit' });
  });

  it('throws with status on GitHub API error', async () => {
    const gh = fakeGitHub({ targetExists: true, failOn: '/git/trees' });
    await expect(publishFiles({ ...baseOpts, files: { 'manifest.json': '{}' }, fetchImpl: gh.fetchImpl as any })).rejects.toThrow(/422/);
  });
});
