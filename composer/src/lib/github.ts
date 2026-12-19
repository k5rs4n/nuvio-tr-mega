import type { FileMap } from './types';

export type FetchLike = (input: string | URL, init?: any) => Promise<Response>;

export interface GitHubPublishOptions {
  owner: string;
  repo: string;
  token: string;
  baseBranch: string;
  targetBranch: string;
  files: FileMap;
  message: string;
  fetchImpl?: FetchLike;
  apiBase?: string;
  concurrency?: number;
}

export interface GitHubPublishResult {
  commitSha: string;
  treeSha: string;
  baseCommitSha: string;
  branch: string;
  files: number;
}

export class GitHubApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
  }
}

async function pool<T, R>(items: T[], limit: number, worker: (item: T, idx: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function run() {
    while (true) {
      const idx = next++;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx], idx);
    }
  }
  const runners = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, () => run());
  await Promise.all(runners);
  return results;
}

function encodeUtf8Base64(text: string): string {
  // Works in both browser and Node 22+.
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function publishFiles(opts: GitHubPublishOptions): Promise<GitHubPublishResult> {
  const fetchImpl: FetchLike = opts.fetchImpl || ((input, init) => fetch(input, init));
  const apiBase = (opts.apiBase || 'https://api.github.com').replace(/\/+$/, '');
  const repoBase = `${apiBase}/repos/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.repo)}`;

  async function api<T>(method: string, path: string, body?: unknown, allow404 = false): Promise<T | null> {
    const res = await fetchImpl(repoBase + path, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${opts.token}`,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'nuvio-plugin-composer',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (allow404 && res.status === 404) return null;
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const msg = (data && data.message) || text || `HTTP ${res.status}`;
      throw new GitHubApiError(res.status, `GitHub API ${method} ${path} (${res.status}): ${msg}`);
    }
    return data as T;
  }

  // 1. Base branch head -> commit -> tree
  const baseRef = await api<{ object: { sha: string } }>('GET', `/git/ref/heads/${encodeURIComponent(opts.baseBranch)}`);
  if (!baseRef?.object?.sha) throw new GitHubApiError(500, 'Base branch ref not found');
  const baseCommitSha = baseRef.object.sha;
  const baseCommit = await api<{ tree: { sha: string } }>('GET', `/git/commits/${baseCommitSha}`);
  if (!baseCommit?.tree?.sha) throw new GitHubApiError(500, 'Base commit tree not found');
  const baseTreeSha = baseCommit.tree.sha;

  // 2. Blobs (utf-8)
  const entries = Object.entries(opts.files).sort(([a], [b]) => a.localeCompare(b));
  const blobs = await pool(entries, opts.concurrency || 5, async ([path, content]) => {
    const blob = await api<{ sha: string }>('POST', '/git/blobs', {
      content: encodeUtf8Base64(content),
      encoding: 'base64',
    });
    if (!blob?.sha) throw new GitHubApiError(500, `Blob creation failed for ${path}`);
    return { path, sha: blob.sha };
  });

  // 3. Tree on top of base_tree
  const tree = await api<{ sha: string }>('POST', '/git/trees', {
    base_tree: baseTreeSha,
    tree: blobs.map((b) => ({ path: b.path, mode: '100644', type: 'blob', sha: b.sha })),
  });
  if (!tree?.sha) throw new GitHubApiError(500, 'Tree creation failed');

  // 4. Commit with main as parent
  const commit = await api<{ sha: string }>('POST', '/git/commits', {
    message: opts.message,
    tree: tree.sha,
    parents: [baseCommitSha],
  });
  if (!commit?.sha) throw new GitHubApiError(500, 'Commit creation failed');

  // 5. Force-update (or create) target branch
  const existing = await api<{ object: { sha: string } }>('GET', `/git/ref/heads/${encodeURIComponent(opts.targetBranch)}`, undefined, true);
  if (existing) {
    await api('PATCH', `/git/refs/heads/${encodeURIComponent(opts.targetBranch)}`, { sha: commit.sha, force: true });
  } else {
    await api('POST', '/git/refs', { ref: `refs/heads/${opts.targetBranch}`, sha: commit.sha });
  }

  return {
    commitSha: commit.sha,
    treeSha: tree.sha,
    baseCommitSha,
    branch: opts.targetBranch,
    files: entries.length,
  };
}

export function rawUrl(owner: string, repo: string, branch: string, path: string): string {
  return `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${path.replace(/^\/+/, '')}`;
}
