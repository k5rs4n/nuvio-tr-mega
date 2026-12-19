import { useMemo, useState } from 'react';
import { slugify, uniqueScraperIdentity, uniqueSlug } from '../lib/config';
import {
  createSingleScraperImport,
  loadNuvioPluginImport,
  parseNuvioManifestText,
  type NuvioImportResult,
} from '../lib/importers';
import type { ComposerConfig, ImportedScraper, ManifestScraper, PluginManifest } from '../lib/types';
import { Empty, Notice } from '../ui';
import type { TabProps } from './types';

function importSlugsOf(config: ComposerConfig): string[] {
  const out = new Set<string>();
  for (const s of config.importedScrapers) {
    const m = /^providers\/_imports\/([^/]+)\//.exec(s.filename || '');
    if (m) out.add(m[1]);
  }
  return Array.from(out);
}

function removePayloadsForSlug(files: Record<string, string>, slug: string): Record<string, string> {
  const prefix = `providers/_imports/${slug}/`;
  const next: Record<string, string> = {};
  for (const [path, content] of Object.entries(files)) {
    if (!path.startsWith(prefix)) next[path] = content;
  }
  return next;
}

function payloadSlugOf(scraper: ManifestScraper): string | null {
  const m = /^providers\/_imports\/([^/]+)\//.exec(scraper.filename || '');
  return m ? m[1] : null;
}

export default function ImportTab({ config, update, baseManifest, setPayloads }: TabProps) {
  // --- Nuvio manifest import ---
  const [manifestUrl, setManifestUrl] = useState('');
  const [slug, setSlug] = useState('');
  const [manifest, setManifest] = useState<PluginManifest | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loadingManifest, setLoadingManifest] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);

  const usedIdsBase = useMemo(() => new Set<string>((baseManifest?.scrapers || []).map((s) => s.id)), [baseManifest]);
  const usedNamesBase = useMemo(() => new Set<string>((baseManifest?.scrapers || []).map((s) => s.name)), [baseManifest]);

  async function fetchManifest() {
    setManifestError(null);
    setManifest(null);
    setImportNotice(null);
    setImportErrors([]);
    const url = manifestUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      setManifestError('Geçerli bir http(s) manifest URL adresi gir.');
      return;
    }
    setLoadingManifest(true);
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json, text/plain, */*' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseNuvioManifestText(await res.text());
      setManifest(parsed);
      setSelected(new Set(parsed.scrapers.map((s) => s.id)));
      if (!slug.trim()) setSlug(slugify(parsed.name || 'import'));
    } catch (e: any) {
      setManifestError(`Manifest yüklenemedi: ${e?.message || e}`);
    } finally {
      setLoadingManifest(false);
    }
  }

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function runImport() {
    if (!manifest) return;
    setImportNotice(null);
    setImportErrors([]);
    if (selected.size === 0) {
      setImportErrors(['En az bir kaynak seçmelisin.']);
      return;
    }
    const url = manifestUrl.trim();
    const baseSlug = slug.trim() || manifest.name || 'import';
    const cleanSlug = uniqueSlug(baseSlug, importSlugsOf(config));
    setImporting(true);
    try {
      const result: NuvioImportResult = await loadNuvioPluginImport(manifest, url, {
        slug: cleanSlug,
        selectedIds: Array.from(selected),
      });
      const usedIds = new Set(usedIdsBase);
      const usedNames = new Set(usedNamesBase);
      for (const imp of config.importedScrapers) {
        usedIds.add(imp.id);
        usedNames.add(imp.name);
      }
      const addedScrapers: ManifestScraper[] = [];
      const addedFiles: Record<string, string> = {};
      for (const entry of result.scrapers) {
        const ident = uniqueScraperIdentity(entry.scraper.id, entry.scraper.name, usedIds, usedNames);
        addedScrapers.push({ ...entry.scraper, id: ident.id, name: ident.name });
        Object.assign(addedFiles, entry.files);
      }
      if (addedScrapers.length) {
        update((prev) => ({ ...prev, importedScrapers: [...prev.importedScrapers, ...addedScrapers] }));
        setPayloads((prev) => ({ ...prev, ...addedFiles }));
        setImportNotice(`${addedScrapers.length} kaynak içe aktarıldı (${Object.keys(addedFiles).length} dosya).`);
      } else {
        setImportErrors(['Hiçbir kaynak içe aktarılamadı.', ...result.errors]);
      }
      if (addedScrapers.length && result.errors.length) setImportErrors(result.errors);
    } catch (e: any) {
      setImportErrors([`İçe aktarma hatası: ${e?.message || e}`]);
    } finally {
      setImporting(false);
    }
  }

  return (
    <section aria-label="İçe Aktar">
      <div className="card">
        <h2>İçe Aktar</h2>
        <p className="hint">
          Başka bir Nuvio eklentisinin manifestinden seçtiğin kaynakları (göreli require dosyaları dahil) veya tek bir JS
          sağlayıcısını içe aktar. İçe aktarılan kaynaklar yayında manifestin sonuna eklenir.
        </p>
      </div>

      <div className="card">
        <h3>Nuvio eklenti manifestinden içe aktar</h3>
        <div className="row">
          <label className="field">
            <span>Manifest URL *</span>
            <input
              type="url"
              value={manifestUrl}
              onChange={(e) => setManifestUrl(e.target.value)}
              placeholder="https://raw.githubusercontent.com/.../manifest.json"
            />
          </label>
          <label className="field">
            <span>Hedef klasör slug'ı (boşsa addan üretilir)</span>
            <input type="text" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="ornek-eklenti" />
          </label>
        </div>
        <div className="spacer" />
        <button type="button" className="btn" onClick={fetchManifest} disabled={loadingManifest}>
          {loadingManifest ? 'Manifest getiriliyor...' : 'Manifesti getir'}
        </button>
        {manifestError && <Notice kind="error">{manifestError}</Notice>}
      </div>

      {manifest && (
        <div className="card">
          <h3>
            {manifest.name} <span className="pill">{manifest.scrapers.length} kaynak</span>
          </h3>
          <div className="row tight" style={{ marginBottom: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => setSelected(new Set(manifest.scrapers.map((s) => s.id)))}
            >
              Tümünü seç
            </button>
            <button type="button" className="btn btn-secondary btn-small" onClick={() => setSelected(new Set())}>
              Seçimi temizle
            </button>
          </div>
          <div className="list">
            {manifest.scrapers.map((s) => (
              <div className="list-row" key={s.id}>
                <input type="checkbox" checked={selected.has(s.id)} onChange={() => toggleSelected(s.id)} aria-label={`${s.name} seç`} />
                <div className="grow">
                  <div className="name">{s.name}</div>
                  <div className="sub">
                    {s.id} · {s.filename}
                  </div>
                </div>
                <span className="pill">{s.supportsStreams === false ? 'katalog' : 'stream'}</span>
              </div>
            ))}
          </div>
          {importErrors.length > 0 && (
            <Notice kind="warn">
              Uyarılar:
              <ul>
                {importErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </Notice>
          )}
          {importNotice && <Notice kind="ok">{importNotice}</Notice>}
          <div className="spacer" />
          <button type="button" className="btn" onClick={runImport} disabled={importing}>
            {importing ? 'İçe aktarılıyor...' : `Seçilenleri içe aktar (${selected.size})`}
          </button>
        </div>
      )}

      <SingleScraperForm config={config} update={update} baseManifest={baseManifest} setPayloads={setPayloads} />

      <div className="card">
        <h3>İçe aktarılan kaynaklar ({config.importedScrapers.length})</h3>
        {config.importedScrapers.length === 0 ? (
          <Empty>Henüz içe aktarılan kaynak yok.</Empty>
        ) : (
          <div className="list">
            {config.importedScrapers.map((s) => {
              const pSlug = payloadSlugOf(s);
              return (
                <div className="list-row" key={s.id}>
                  <div className="grow">
                    <div className="name">{s.name}</div>
                    <div className="sub">
                      {s.id} · {s.filename}
                    </div>
                  </div>
                  <span className="pill pill-accent">içe aktarılan</span>
                  <button
                    type="button"
                    className="btn btn-danger btn-small"
                    onClick={() => {
                      update((prev) => ({ ...prev, importedScrapers: prev.importedScrapers.filter((x) => x.id !== s.id) }));
                      if (pSlug) setPayloads((prev) => removePayloadsForSlug(prev, pSlug));
                    }}
                  >
                    Kaldır
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <p className="hint">Kaldırılan kaynağın payload dosyaları da localStorage taslağından silinir; bir sonraki yayında custom dala yazılmaz.</p>
      </div>
    </section>
  );
}

function SingleScraperForm({
  config,
  update,
  baseManifest,
  setPayloads,
}: {
  config: ComposerConfig;
  update: TabProps['update'];
  baseManifest: PluginManifest | null;
  setPayloads: TabProps['setPayloads'];
}) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [logo, setLogo] = useState('');
  const [description, setDescription] = useState('');
  const [author, setAuthor] = useState('');
  const [version, setVersion] = useState('1.0.0');
  const [supportedTypes, setSupportedTypes] = useState('movie,tv');
  const [supportsStreams, setSupportsStreams] = useState(true);
  const [supportsSearch, setSupportsSearch] = useState(false);
  const [supportsComments, setSupportsComments] = useState(false);
  const [js, setJs] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    try {
      setJs(await file.text());
    } catch (e: any) {
      setError(`Dosya okunamadı: ${e?.message || e}`);
    }
  }

  function add() {
    setOk(null);
    setError(null);
    try {
      const cleanSlug = uniqueSlug(slug.trim() || id.trim() || name.trim(), importSlugsOf(config));
      const types = supportedTypes
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      const entry: ImportedScraper = createSingleScraperImport(
        {
          id: id.trim(),
          name: name.trim(),
          logo: logo.trim() || undefined,
          description: description.trim() || undefined,
          author: author.trim() || undefined,
          version: version.trim() || '1.0.0',
          supportedTypes: types,
          supportsStreams,
          supportsSearch,
          supportsComments,
          catalogs: [],
        },
        js,
        cleanSlug
      );
      const usedIds = new Set<string>((baseManifest?.scrapers || []).map((s) => s.id));
      const usedNames = new Set<string>((baseManifest?.scrapers || []).map((s) => s.name));
      for (const imp of config.importedScrapers) {
        usedIds.add(imp.id);
        usedNames.add(imp.name);
      }
      const ident = uniqueScraperIdentity(entry.scraper.id, entry.scraper.name, usedIds, usedNames);
      const scraper: ManifestScraper = { ...entry.scraper, id: ident.id, name: ident.name };
      update((prev) => ({ ...prev, importedScrapers: [...prev.importedScrapers, scraper] }));
      setPayloads((prev) => ({ ...prev, ...entry.files }));
      setOk(`"${scraper.name}" içe aktarıldı (${Object.keys(entry.files).length} dosya).`);
      setId('');
      setName('');
      setSlug('');
      setLogo('');
      setDescription('');
      setAuthor('');
      setVersion('1.0.0');
      setSupportedTypes('movie,tv');
      setSupportsStreams(true);
      setSupportsSearch(false);
      setSupportsComments(false);
      setJs('');
    } catch (e: any) {
      setError(e?.message ? String(e.message) : 'İçe aktarma hatası');
    }
  }

  return (
    <div className="card">
      <h3>Tekil JS sağlayıcısı içe aktar</h3>
      <p className="hint">
        `getStreams(tmdbId, mediaType, season, episode)` (veya katalog için `getCatalog`) ihraç eden tek dosyalık bir Nuvio
        sağlayıcısı ekle. `setTimeout` kullanan sağlayıcılara otomatik timer shim eklenir.
      </p>
      <div className="row">
        <label className="field">
          <span>Eklenti kimliği (id) *</span>
          <input type="text" value={id} onChange={(e) => setId(e.target.value)} placeholder="ornek-provider" />
        </label>
        <label className="field">
          <span>Eklenti adı *</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Örnek Provider" />
        </label>
        <label className="field">
          <span>Klasör slug'ı</span>
          <input type="text" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="ornek-provider" />
        </label>
        <label className="field">
          <span>Yazar</span>
          <input type="text" value={author} onChange={(e) => setAuthor(e.target.value)} />
        </label>
      </div>
      <div className="spacer" />
      <div className="row">
        <label className="field">
          <span>Logo URL</span>
          <input type="url" value={logo} onChange={(e) => setLogo(e.target.value)} />
        </label>
        <label className="field">
          <span>Desteklenen türler (virgülle)</span>
          <input type="text" value={supportedTypes} onChange={(e) => setSupportedTypes(e.target.value)} placeholder="movie,tv" />
        </label>
        <label className="field">
          <span>Versiyon</span>
          <input type="text" value={version} onChange={(e) => setVersion(e.target.value)} />
        </label>
      </div>
      <div className="spacer" />
      <label className="field">
        <span>Açıklama</span>
        <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <div className="spacer" />
      <div className="row tight">
        <label className="check">
          <input type="checkbox" checked={supportsStreams} onChange={(e) => setSupportsStreams(e.target.checked)} />
          Stream destekler
        </label>
        <label className="check">
          <input type="checkbox" checked={supportsSearch} onChange={(e) => setSupportsSearch(e.target.checked)} />
          Arama destekler
        </label>
        <label className="check">
          <input type="checkbox" checked={supportsComments} onChange={(e) => setSupportsComments(e.target.checked)} />
          Yorum destekler
        </label>
      </div>
      <div className="spacer" />
      <label className="field">
        <span>JS dosyası seç (veya aşağıya yapıştır)</span>
        <input type="file" accept=".js,.cjs,.mjs,text/javascript" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      <div className="spacer" />
      <textarea rows={9} value={js} onChange={(e) => setJs(e.target.value)} placeholder="module.exports = { async getStreams(...) { ... } };" spellCheck={false} />
      {error && <Notice kind="error">{error}</Notice>}
      {ok && <Notice kind="ok">{ok}</Notice>}
      <div className="spacer" />
      <button type="button" className="btn" onClick={add}>
        Sağlayıcıyı ekle
      </button>
    </div>
  );
}
