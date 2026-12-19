// Shared domain types for the composer, generated artifacts and publisher server.

export type QualityKey = '4k' | '1080p' | '720p' | '480p' | '360p' | 'unknown';

export interface QualityRules {
  order: QualityKey[];
  minQuality: QualityKey | null;
  maxPerScraper: number;
  preferAudio: 'none' | 'dub' | 'sub';
}

export interface ManifestCatalog {
  id: string;
  name: string;
  type: string;
  supportsPagination?: boolean;
  [key: string]: unknown;
}

export interface ManifestScraper {
  id: string;
  name: string;
  logo?: string;
  version?: string;
  filename: string;
  supportedTypes?: string[];
  contentLanguage?: string[];
  supportsStreams?: boolean;
  supportsSearch?: boolean;
  supportsComments?: boolean;
  catalogs?: ManifestCatalog[];
  author?: string;
  description?: string;
  enabled?: boolean;
  hasSettings?: boolean;
  [key: string]: unknown;
}

export interface PluginManifest {
  name: string;
  version: string;
  description?: string;
  logo?: string;
  author?: string;
  id?: string;
  scrapers: ManifestScraper[];
  [key: string]: unknown;
}

export interface StreamRow {
  name?: string;
  title?: string;
  description?: string;
  quality?: unknown;
  format?: string;
  type?: string;
  url?: string;
  headers?: Record<string, string>;
  subtitles?: unknown[];
  [key: string]: unknown;
}

export interface ExternalIds {
  tmdbId?: string;
  imdbId?: string;
}

export interface CatalogItem {
  id: string;
  name: string;
  type: string;
  year?: number | string;
  description?: string;
  poster?: string;
  url?: string;
  score?: number;
  externalIds?: ExternalIds;
  [key: string]: unknown;
}

export interface CatalogResult {
  items: CatalogItem[];
  nextPageToken?: string | null;
}

// ---------------------------------------------------------------------------
// Custom catalogs
// ---------------------------------------------------------------------------

export interface ListCatalogItemInput {
  name: string;
  year?: number;
  type?: 'movie' | 'series';
  poster?: string;
  description?: string;
  imdbId?: string;
  tmdbId?: string;
  id?: string;
}

export interface ListCatalog {
  kind: 'list';
  slug: string;
  name: string;
  catalogName: string;
  type: 'movie' | 'series';
  items: ListCatalogItemInput[];
  enabled: boolean;
}

export interface SiteCatalog {
  kind: 'site';
  slug: string;
  name: string;
  catalogName: string;
  type: 'movie' | 'series';
  urlTemplate: string;
  pattern: string;
  flags: string;
  enabled: boolean;
}

export type CustomCatalog = ListCatalog | SiteCatalog;

// ---------------------------------------------------------------------------
// CloudStream
// ---------------------------------------------------------------------------

export interface CsPlugin {
  internalName: string;
  name: string;
  description?: string;
  url: string;
  iconUrl?: string;
  version?: number;
  fileSize?: number;
  fileHash?: string;
  apiVersion?: number;
  status?: number;
  language?: string;
  authors?: string[];
  tvTypes?: string[];
  repositoryUrl?: string;
  [key: string]: unknown;
}

export interface CsSelection {
  key: string; // unique key: internalName + '|' + url
  plugin: CsPlugin;
  enabled: boolean;
  name: string; // editable display name
}

export interface CsConfig {
  repoName: string;
  repoIconUrl: string;
  repoDescription: string;
  selections: CsSelection[];
}

// ---------------------------------------------------------------------------
// Stremio addons
// ---------------------------------------------------------------------------

export interface StremioCatalogEdit {
  hidden: string[]; // catalog keys: `${type}:${id}`
  rename: Record<string, string>;
  order: string[];
}

export interface StremioAddonConfig {
  slug: string;
  manifestUrl: string;
  manifest: Record<string, any>;
  includeCatalogs: boolean;
  includeStreams: boolean;
  enabled: boolean;
  catalogs: StremioCatalogEdit;
}

// ---------------------------------------------------------------------------
// Imports
// ---------------------------------------------------------------------------

export interface ImportedScraper {
  scraper: ManifestScraper;
  /** payload path (filename) -> file content */
  files: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Publisher mode
// ---------------------------------------------------------------------------

export interface PublisherProfile {
  slug: string;
  name: string;
  logo: string;
  description: string;
  enabled: boolean;
  token: string;
  /** ids of manifest scrapers (mega or imported) to scan */
  scraperIds: string[];
  /** slugs of imported Stremio addons to query */
  stremioSlugs: string[];
  quality: QualityRules;
  maxResults: number;
  cacheTtlSec: number;
}

export interface CustomStremioAddon {
  slug: string;
  name: string;
  logo: string;
  description: string;
  enabled: boolean;
  token: string;
  /** source Stremio addon slugs */
  stremioSlugs: string[];
  quality: QualityRules;
  maxResults: number;
  cacheTtlSec: number;
}

// ---------------------------------------------------------------------------
// Composer config (persisted in custom branch _custom/config.json + localStorage draft)
// ---------------------------------------------------------------------------

export interface ComposerConfig {
  schemaVersion: 1;
  repo: { owner: string; name: string; baseBranch: string; targetBranch: string };
  plugin: { name: string; description: string; logo: string; author: string; versionSuffix: string; publishCounter: number };
  scrapers: { excluded: string[]; order: string[] };
  quality: QualityRules;
  catalogs: { hidden: string[]; rename: Record<string, string>; order: string[] };
  customCatalogs: CustomCatalog[];
  importedScrapers: ManifestScraper[];
  cs: CsConfig;
  stremio: StremioAddonConfig[];
  publisher: { serverBase: string; profiles: PublisherProfile[]; addons: CustomStremioAddon[] };
}

export interface PayloadsFile {
  schemaVersion: 1;
  /** path under repo (providers/_imports/...) -> file content */
  files: Record<string, string>;
}

/** A generated file map: repo relative path -> text content. */
export type FileMap = Record<string, string>;
