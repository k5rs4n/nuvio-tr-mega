import { createServer } from 'node:http';
import { createHandler } from './app';
import { ConfigLoader } from './loader';
import { ProviderRuntime } from './runtime';
import { createGuardedFetch, RateLimiter } from './security';

// Nuvio Plugin Composer - Yayıncı Modu sunucusu
// Env:
//   PORT (default 8787), HOST (default 127.0.0.1)
//   REPO_OWNER, REPO, BRANCH (default k5rs4n / nuvio-tr-mega / custom)
//   PROVIDER_TIMEOUT_MS (12000), CONFIG_TTL_SEC (60), PROVIDER_TTL_SEC (300)
//   RATE_LIMIT (180), RATE_WINDOW_SEC (60), TRUST_PROXY (0)
//   DEBUG_LOGS (0)

const env = process.env;
const port = Number(env.PORT || 8787);
const host = env.HOST || '127.0.0.1';
const owner = env.REPO_OWNER || 'k5rs4n';
const repo = env.REPO || 'nuvio-tr-mega';
const branch = env.BRANCH || 'custom';
const debugLogs = env.DEBUG_LOGS === '1';
const log = (line: string) => {
  if (debugLogs) console.log(`[publisher] ${line}`);
};

const loader = new ConfigLoader({
  owner,
  repo,
  branch,
  refreshTtlSec: Number(env.CONFIG_TTL_SEC || 60),
  providerTtlSec: Number(env.PROVIDER_TTL_SEC || 300),
  providerDir: env.PROVIDER_DIR || undefined,
  log,
});

const tmdbApiKey = env.TMDB_API_KEY || '';
if (!tmdbApiKey) {
  console.warn('TMDB_API_KEY is not set; providers that resolve TMDB metadata will return no streams.');
}
const runtime = new ProviderRuntime({
  guardedFetch: createGuardedFetch(),
  timeoutMs: Number(env.PROVIDER_TIMEOUT_MS || 12000),
  tmdbApiKey,
});

const handler = createHandler({
  loader,
  runProvider: async (input, args) => {
    const started = Date.now();
    const result = await runtime.getStreams(input.source, input.filename, args);
    if (debugLogs) {
      const extra = result.error ? ` error=${result.error}` : '';
      log(`provider ${input.id} rows=${result.rows.length} ${Date.now() - started}ms${extra}`);
    }
    return result;
  },
  fetchImpl: createGuardedFetch(),
  rateLimiter: new RateLimiter(Number(env.RATE_LIMIT || 180), Number(env.RATE_WINDOW_SEC || 60) * 1000),
  trustProxy: env.TRUST_PROXY === '1',
  log,
});

const server = createServer(handler);

server.listen(port, host, () => {
  console.log(`Nuvio Plugin Composer publisher listening on http://${host}:${port}`);
  console.log(`Source: https://raw.githubusercontent.com/${owner}/${repo}/${branch}/`);
});

function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
