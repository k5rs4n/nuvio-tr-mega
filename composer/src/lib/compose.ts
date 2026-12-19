import {
  customCatalogFilename,
  customCatalogManifestEntry,
  customCatalogProviderSource,
} from './catalog';
import { buildCsRepoFiles, csPluginDisplayName, csRepoUrl } from './cs';
import { rawUrl } from './github';
import { composeManifest } from './manifest';
import { qualityRulesActive } from './quality';
import {
  buildCustomAddonManifest,
  buildStremioProvider,
  buildStremioScraperEntry,
  stremioAddonUrls,
} from './stremio';
import { buildProfileProvider, buildWrappedProvider } from './wrap';
import type {
  ComposerConfig,
  FileMap,
  ManifestScraper,
  PayloadsFile,
  PluginManifest,
  PublisherProfile,
} from './types';

export interface ComposeInput {
  config: ComposerConfig;
  baseManifest: PluginManifest;
  /** Fetches an original provider file from the base branch (e.g. raw/<mainSha>/<filename>). */
  fetchBaseProvider?: (filename: string) => Promise<string>;
  payloads?: PayloadsFile;
}

export interface PublisherLinks {
  slug: string;
  name: string;
  manifestUrl: string;
  providerUrl: string;
}

export interface CustomAddonLink {
  slug: string;
  name: string;
  manifestUrl: string;
  baseUrl: string;
}

export interface ComposeSummary {
  files: number;
  scrapers: number;
  catalogs: number;
  wrappedProviders: number;
  customCatalogs: number;
  importedScrapers: number;
  stremioProviders: number;
  publisherProfiles: number;
  customAddons: number;
  csPlugins: number;
  warnings: string[];
  nuvioManifestUrl: string;
  packageManifestUrl: string;
  csRepoUrl: string;
  profiles: PublisherLinks[];
  addons: CustomAddonLink[];
}

export interface ComposeResult {
  manifest: PluginManifest;
  files: FileMap;
  summary: ComposeSummary;
}

export function profileScraperEntry(profile: PublisherProfile, filename: string): ManifestScraper {
  return {
    id: `pub-${profile.slug}`,
    name: profile.name,
    logo: profile.logo || undefined,
    version: '1.0.0',
    filename,
    supportedTypes: ['movie', 'tv'],
    contentLanguage: ['tr'],
    supportsStreams: true,
    supportsSearch: false,
    supportsComments: false,
    catalogs: [],
    author: 'Nuvio Plugin Composer',
    description: profile.description || 'Yayıncı modu profili: tüm tarama sunucuda yapılır.',
    enabled: true,
  };
}

function validateSlugUniqueness(items: { slug: string; label: string }[], warnings: string[]): void {
  const seen = new Set<string>();
  for (const it of items) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(it.slug)) {
      warnings.push(`${it.label}: geçersiz slug (${it.slug || 'boş'}). Küçük harf, rakam ve tire kullan.`);
    }
    if (seen.has(it.slug)) warnings.push(`${it.label}: aynı slug birden fazla kez kullanılıyor (${it.slug}).`);
    seen.add(it.slug);
  }
}

/** Builds all generated repository files and the composed manifest for a publish. */
export async function composeBundle(input: ComposeInput): Promise<ComposeResult> {
  const { config, baseManifest } = input;
  const files: FileMap = {};
  const warnings: string[] = [];
  const payloads: PayloadsFile = input.payloads || { schemaVersion: 1, files: {} };

  // 1. Custom catalogs
  const customEntries: ManifestScraper[] = [];
  let customCatalogCount = 0;
  for (const cc of config.customCatalogs || []) {
    if (!cc.enabled) continue;
    const entry = customCatalogManifestEntry(cc);
    if (!entry) continue;
    customEntries.push(entry);
    files[customCatalogFilename(cc)] = customCatalogProviderSource(cc);
    customCatalogCount++;
  }

  // 2. Imported Stremio addons as Nuvio providers
  const stremioEntries: ManifestScraper[] = [];
  for (const addon of config.stremio || []) {
    if (!addon.enabled) continue;
    if (!addon.includeCatalogs && !addon.includeStreams) continue;
    const entry = buildStremioScraperEntry(addon);
    stremioEntries.push(entry);
    files[entry.filename] = buildStremioProvider(addon, config.quality);
  }

  // 3. Compose manifest
  const manifest = composeManifest(baseManifest, config, {
    imported: config.importedScrapers || [],
    custom: customEntries,
    stremio: stremioEntries,
  });

  // 4. Imported payload files (already timer-shimmed at import time)
  for (const [path, content] of Object.entries(payloads.files || {})) {
    files[path] = content;
  }

  // 5. Quality wrapper on base providers (only when rules differ from defaults)
  let wrapped = 0;
  if (qualityRulesActive(config.quality)) {
    const baseFilenames = new Set((baseManifest.scrapers || []).map((s) => s.filename));
    const generatedPrefixes = ['providers/_imports/', 'providers/_custom/'];
    const payloadPaths = new Set(Object.keys(payloads.files || {}));
    for (const scraper of manifest.scrapers) {
      const fn = scraper.filename;
      if (!baseFilenames.has(fn) || payloadPaths.has(fn) || generatedPrefixes.some((p) => fn.startsWith(p))) continue;
      if (!input.fetchBaseProvider) {
        warnings.push(`Temel sağlayıcı kaynağı okunamadı: ${fn}`);
        continue;
      }
      try {
        const original = await input.fetchBaseProvider(fn);
        files[fn] = buildWrappedProvider(original, config.quality);
        wrapped++;
      } catch (e: any) {
        warnings.push(`${scraper.id}: sarılamadı (${e?.message || e})`);
      }
    }
  }

  // 6. Publisher profiles: individual manifests + provider + package manifest
  const owner = config.repo.owner;
  const repo = config.repo.name;
  const branch = config.repo.targetBranch;
  const serverBase = (config.publisher.serverBase || '').trim();
  const enabledProfiles = (config.publisher.profiles || []).filter((p) => p.enabled);
  validateSlugUniqueness(
    [
      ...enabledProfiles.map((p) => ({ slug: p.slug, label: `Profil ${p.name}` })),
      ...(config.publisher.addons || []).filter((a) => a.enabled).map((a) => ({ slug: a.slug, label: `Addon ${a.name}` })),
    ],
    warnings
  );
  if (enabledProfiles.length && !serverBase) {
    warnings.push('Yayıncı Modu: sunucu adresi girilmedi. Profil eklentileri sunucuya ulaşamaz.');
  }

  const profileLinks: PublisherLinks[] = [];
  const packageScrapers: ManifestScraper[] = [];
  for (const profile of enabledProfiles) {
    const basePath = `_custom/published/${profile.slug}`;
    const manifestText = {
      name: profile.name,
      version: '1.0.0',
      description: profile.description || 'Yayıncı modu: tarama sunucuda yapılır.',
      ...(profile.logo ? { logo: profile.logo } : {}),
      author: config.plugin.author || 'Nuvio Plugin Composer',
      scrapers: [profileScraperEntry(profile, 'provider.js')],
    };
    files[`${basePath}/manifest.json`] = JSON.stringify(manifestText, null, 2) + '\n';
    files[`${basePath}/provider.js`] = buildProfileProvider(serverBase, profile.slug, profile.token);
    profileLinks.push({
      slug: profile.slug,
      name: profile.name,
      manifestUrl: rawUrl(owner, repo, branch, `${basePath}/manifest.json`),
      providerUrl: rawUrl(owner, repo, branch, `${basePath}/provider.js`),
    });

    packageScrapers.push(profileScraperEntry(profile, `providers/${profile.slug}.js`));
    files[`_custom/published/_all/providers/${profile.slug}.js`] = buildProfileProvider(serverBase, profile.slug, profile.token);
  }

  let packageManifestUrl = '';
  if (packageScrapers.length) {
    const pluginName = config.plugin.name.trim() || baseManifest.name || 'Nuvio';
    const pkgManifest = {
      name: `${pluginName} - Yayıncı Paketi`,
      version: `1.0.0-custom.${config.plugin.publishCounter}`,
      description: 'Yayıncı modu profillerini tek manifestte toplayan paket.',
      ...(config.plugin.logo.trim() ? { logo: config.plugin.logo.trim() } : {}),
      author: config.plugin.author || 'Nuvio Plugin Composer',
      scrapers: packageScrapers,
    };
    files['_custom/published/_all/manifest.json'] = JSON.stringify(pkgManifest, null, 2) + '\n';
    packageManifestUrl = rawUrl(owner, repo, branch, '_custom/published/_all/manifest.json');
  }

  // 7. CloudStream custom repo
  const csEnabled = (config.cs?.selections || []).filter((s) => s.enabled);
  if (csEnabled.length) {
    Object.assign(files, buildCsRepoFiles(config.cs, { owner, repo, branch }));
  } else {
    // Ensure stale repo files from a previous publish do not linger (custom branch is rebuilt from main anyway).
  }

  // 8. Config + payloads (single source of truth for reload and publisher server)
  const configOut: ComposerConfig = { ...config };
  files['_custom/config.json'] = JSON.stringify(configOut, null, 2) + '\n';
  files['_custom/payloads.json'] = JSON.stringify({ schemaVersion: 1, files: { ...(payloads.files || {}) } }, null, 2) + '\n';

  // 9. Custom Stremio addons links + validation
  const addonLinks: CustomAddonLink[] = (config.publisher.addons || [])
    .filter((a) => a.enabled)
    .map((a) => {
      // Validate manifest generation; throws are surfaced by caller in tests, keep defensive here.
      try {
        buildCustomAddonManifest(a, config.stremio || []);
      } catch {
        /* handled at publish time */
      }
      const urls = stremioAddonUrls(serverBase, a);
      return { slug: a.slug, name: a.name, manifestUrl: urls.manifestUrl, baseUrl: urls.baseUrl };
    });

  const manifestCatalogs = manifest.scrapers.reduce((n, s) => n + (Array.isArray(s.catalogs) ? s.catalogs.length : 0), 0);

  const summary: ComposeSummary = {
    files: Object.keys(files).length,
    scrapers: manifest.scrapers.length,
    catalogs: manifestCatalogs,
    wrappedProviders: wrapped,
    customCatalogs: customCatalogCount,
    importedScrapers: config.importedScrapers.length,
    stremioProviders: stremioEntries.length,
    publisherProfiles: enabledProfiles.length,
    customAddons: addonLinks.length,
    csPlugins: csEnabled.length,
    warnings,
    nuvioManifestUrl: rawUrl(owner, repo, branch, 'manifest.json'),
    packageManifestUrl,
    csRepoUrl: csEnabled.length ? csRepoUrl(owner, repo, branch) : '',
    profiles: profileLinks,
    addons: addonLinks,
  };

  return { manifest, files, summary };
}

export function customAddonManifestFor(config: ComposerConfig, slug: string): Record<string, any> | null {
  const addon = (config.publisher.addons || []).find((a) => a.slug === slug && a.enabled);
  if (!addon) return null;
  return buildCustomAddonManifest(addon, config.stremio || []);
}

export function csRepoSelectionSummary(config: ComposerConfig): string[] {
  return (config.cs?.selections || []).filter((s) => s.enabled).map((s) => csPluginDisplayName(s));
}
