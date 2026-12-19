# Nuvio Plugin Composer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a static web app + publisher server that composes a personalized NuvioTR plugin from `k5rs4n/nuvio-tr-mega`, supports CloudStream/Stremio customization, and publishes server-backed single-purpose plugins.

**Architecture:** React+Vite+TS SPA in `composer/` with pure TS library modules in `composer/src/lib/`. A Node publisher server in `composer/server/` runs upstream providers in an isolated `node:vm` context with a guarded fetch bridge and serves profile/addon endpoints. Publishing uses GitHub Git Data API to force-update the `custom` branch from `main` with one commit.

**Tech Stack:** TypeScript, React 18, Vite, Vitest, Node 22+, cheerio, crypto-js, GitHub REST API, Tailscale Funnel on m2.

**Spec:** Design v2 approved in conversation (2026-12-19).

## Global Constraints
- Never put the GitHub PAT in the repo/logs; it lives only in `localStorage`.
- `custom` branch is fully owned by the app; every publish rebases on latest `main` with `base_tree`.
- Provider wrapper must copy `module.exports` with property descriptors and never throw into original flow.
- Server must block private/Tailscale/CGNAT addresses on outbound fetch (SSRF guard) and never log tokens.
- Existing `manifest.json` and `providers/` on `main` are never modified by the build; only `composer/`, workflow, and docs are added.

## Review Focus
- Provider export uses getter-only `getStreams` (manimux `__toCommonJS`); wrapper must still override.
- Upstream provider throws / times out; profile returns results from remaining providers.
- Stremio/CloudStream responses missing fields or with non-200 status; composer shows clear error, no crash.
- Custom catalog lists with both `imdbId` and `tmdbId`; item id is opaque and `externalIds` carries both.
- Legacy provider using `setTimeout` without runtime timers; timer shim is applied on import.

---

### Task 1: Scaffold `composer/` project
- Create `composer/package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/main.tsx`, `src/App.tsx`, `src/styles.css`.
- Verify: `npm install`, `npm run build`.

### Task 2: Shared types + quality ranking
- `src/lib/types.ts`, `src/lib/quality.ts` (single-source JS rank implementation used by wrapper and TS), tests `tests/quality.test.ts`.
- Verify: Vitest pass.

### Task 3: Manifest composition + wrapper generation
- `src/lib/manifest.ts`, `src/lib/wrap.ts`, `src/lib/config.ts`.
- Wrapper uses `getOwnPropertyDescriptors`, replaces `getStreams`, applies quality order/min/maxPerScraper/preferAudio, fails safe.
- Tests: wrapper executes with vm on a getter-export fixture; manifest ordering/rename/version bump.

### Task 4: GitHub publish
- `src/lib/github.ts`: `publishFiles` using Git Data API (blobs → tree with base_tree → commit → force ref).
- Test with fake fetch covering ref missing/update.

### Task 5: Custom catalogs (list/site)
- `src/lib/catalog.ts`: list JSON/CSV parsing, generated `getCatalog` providers, manifest entries.
- Tests execute generated providers against fake fetch via vm.

### Task 6: CloudStream + Stremio libraries
- `src/lib/cs.ts`: repo/plugin list parsing, custom repo generation.
- `src/lib/stremio.ts`: manifest normalization, URL building, mapping metas/streams, custom addon manifest, proxy helpers.
- Tests.

### Task 7: Importers (Nuvio manifest, single JS)
- `src/lib/importers.ts`: fetch manifest + files + relative requires, timer shim, id/name dedupe, single JS metadata.
- Tests.

### Task 8: Compose static bundle + publisher artifacts
- `src/lib/compose.ts`: builds manifest, wrapped files, custom catalogs, imported payloads, publisher profile/provider files, package manifest, CS repo, config/payloads JSON.
- Tests.

### Task 9: Publisher server
- `composer/server/` (`index.ts`, `runtime.ts`, `loader.ts`, `profiles.ts`, `stremio-addon.ts`, `security.ts`): Node HTTP, vm runtime with guarded fetch, cache, endpoints `/health`, `/api/p/<slug>/streams`, `/addons/<slug>/<token>/...`.
- Tests via ephemeral server + fake loader/network.

### Task 10: SPA tabs
- `src/tabs/*`: Sources, Quality, Catalogs, Import, CloudStream, Stremio, Publisher, Publish; localStorage draft; URL copy; reload-from-custom.
- Verify: `npm run build`, `tsc --noEmit`.

### Task 11: Deploy files + docs
- `.github/workflows/composer-pages.yml`, `composer/deploy/` (systemd unit, README), `composer/README.md`.
- Verify: workflow YAML present; build artifact exists.

### Task 12: Final verification
- `npm test`, `npm run typecheck`, `npm run build`; local smoke of server `/health`; commit locally.
