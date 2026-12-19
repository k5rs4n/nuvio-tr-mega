import { useState } from 'react';
import { mergeConfig, PAT_STORAGE_KEY } from '../lib/config';
import { parseNuvioManifestText } from '../lib/importers';
import { composeBundle, type ComposeSummary } from '../lib/compose';
import { GitHubApiError, publishFiles, rawUrl } from '../lib/github';
import { CopyField, Notice } from '../ui';
import type { TabProps } from './types';

interface PreviewState {
  summary: ComposeSummary;
  version: string;
}

interface PublishedState extends PreviewState {
  commitSha: string;
  publishedAt: string;
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, { headers: { Accept: 'application/json, text/plain, */*' }, cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return res.text();
}

async function resolveBaseSha(owner: string, repo: string, branch: string, pat: string): Promise<string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (pat) headers.Authorization = `Bearer ${pat}`;
  const refPath = branch.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/ref/heads/${refPath}`,
    { headers }
  );
  const text = await res.text();
  if (!res.ok) {
    let msg = text.slice(0, 200);
    try {
      const data = JSON.parse(text);
      if (data?.message) msg = String(data.message);
    } catch {
      /* ignore */
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(`GitHub kimlik doğrulama hatası (HTTP ${res.status}): ${msg}. PAT geçerli mi ve Contents: Read and write izni var mı?`);
    }
    throw new Error(`GitHub ref alınamadı (HTTP ${res.status}): ${msg}`);
  }
  const data = JSON.parse(text);
  const ref = Array.isArray(data) ? data[0] : data;
  const sha = ref?.object?.sha;
  if (!sha) throw new Error('GitHub ref yanıtında commit SHA bulunamadı.');
  return String(sha);
}

function SummaryView({ state, published }: { state: PreviewState; published?: PublishedState }) {
  const s = state.summary;
  return (
    <div className="card">
      <h3>
        {published ? 'Yayınlandı' : 'Önizleme'} · sürüm <code>{state.version}</code>
      </h3>
      {published && (
        <p className="hint">
          Commit: <code>{published.commitSha}</code> · {new Date(published.publishedAt).toLocaleString('tr-TR')}
        </p>
      )}
      <div className="status-line">
        <span className="stat">Dosya: <strong>{s.files}</strong></span>
        <span className="stat">Kaynak: <strong>{s.scrapers}</strong></span>
        <span className="stat">Katalog: <strong>{s.catalogs}</strong></span>
        <span className="stat">Sarılan sağlayıcı: <strong>{s.wrappedProviders}</strong></span>
        <span className="stat">Özel katalog: <strong>{s.customCatalogs}</strong></span>
        <span className="stat">İçe aktarılan: <strong>{s.importedScrapers}</strong></span>
        <span className="stat">Stremio sağlayıcı: <strong>{s.stremioProviders}</strong></span>
        <span className="stat">Profil: <strong>{s.publisherProfiles}</strong></span>
        <span className="stat">Özel Stremio addon: <strong>{s.customAddons}</strong></span>
        <span className="stat">CloudStream: <strong>{s.csPlugins}</strong></span>
      </div>
      {s.warnings.length > 0 && (
        <Notice kind="warn">
          Uyarılar:
          <ul>
            {s.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </Notice>
      )}
      <div className="spacer" />
      <CopyField label="Nuvio mega manifest URL" value={s.nuvioManifestUrl} />
      {s.packageManifestUrl && <CopyField label="Yayıncı paketi manifest URL" value={s.packageManifestUrl} />}
      {s.csRepoUrl && <CopyField label="CloudStream depo URL" value={s.csRepoUrl} />}
      {s.profiles.map((p) => (
        <CopyField key={`p-${p.slug}`} label={`Profil manifest URL (${p.name})`} value={p.manifestUrl} />
      ))}
      {s.addons.map((a) => (
        <CopyField key={`a-${a.slug}`} label={`Özel Stremio addon manifest URL (${a.name})`} value={a.manifestUrl} />
      ))}
    </div>
  );
}

export default function PublishTab({ config, update, payloads, replaceDraft, pat, setPat }: TabProps) {
  const [busy, setBusy] = useState<'preview' | 'publish' | 'reload' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [published, setPublished] = useState<PublishedState | null>(null);

  const { owner, name: repo, baseBranch, targetBranch } = config.repo;

  async function runPreview() {
    setError(null);
    setNotice(null);
    setBusy('preview');
    try {
      const baseText = await fetchText(rawUrl(owner, repo, baseBranch, 'manifest.json'));
      const base = parseNuvioManifestText(baseText);
      const nextCounter = (config.plugin.publishCounter || 0) + 1;
      const composed = await composeBundle({
        config: { ...config, plugin: { ...config.plugin, publishCounter: nextCounter } },
        baseManifest: base,
        payloads: { schemaVersion: 1, files: payloads },
        fetchBaseProvider: (fn) => fetchText(rawUrl(owner, repo, baseBranch, fn)),
      });
      setPreview({ summary: composed.summary, version: composed.manifest.version });
      setPublished(null);
      setNotice('Önizleme oluşturuldu. Hiçbir şey yayınlanmadı.');
    } catch (e: any) {
      setError(`Önizleme oluşturulamadı: ${e?.message || e}`);
    } finally {
      setBusy(null);
    }
  }

  async function runPublish() {
    setError(null);
    setNotice(null);
    const token = pat.trim();
    if (!token) {
      setError('Yayınlamak için GitHub Personal Access Token gerekli. Token yalnızca bu tarayıcıda (localStorage) saklanır.');
      return;
    }
    if (!window.confirm(`"${targetBranch}" dalı "${baseBranch}" üzerine yeniden yazılarak yayınlanacak. Devam edilsin mi?`)) return;
    setBusy('publish');
    try {
      const sha = await resolveBaseSha(owner, repo, baseBranch, token);
      const base = parseNuvioManifestText(await fetchText(rawUrl(owner, repo, sha, 'manifest.json')));
      const nextCounter = (config.plugin.publishCounter || 0) + 1;
      const composed = await composeBundle({
        config: { ...config, plugin: { ...config.plugin, publishCounter: nextCounter } },
        baseManifest: base,
        payloads: { schemaVersion: 1, files: payloads },
        fetchBaseProvider: (fn) => fetchText(rawUrl(owner, repo, sha, fn)),
      });
      const files = { ...composed.files, 'manifest.json': JSON.stringify(composed.manifest, null, 2) + '\n' };
      const result = await publishFiles({
        owner,
        repo,
        token,
        baseBranch,
        targetBranch,
        files,
        message: `chore(composer): publish custom build #${nextCounter} (v${composed.manifest.version})`,
      });
      update((prev) => ({ ...prev, plugin: { ...prev.plugin, publishCounter: nextCounter } }));
      const state: PublishedState = {
        summary: composed.summary,
        version: composed.manifest.version,
        commitSha: result.commitSha,
        publishedAt: new Date().toISOString(),
      };
      setPreview({ summary: composed.summary, version: composed.manifest.version });
      setPublished(state);
      setNotice('Yayın tamamlandı. GitHub Pages / sunucu güncellemelerinin yansıması birkaç dakika sürebilir.');
    } catch (e: any) {
      if (e instanceof GitHubApiError) {
        setError(`Yayın hatası (HTTP ${e.status}): ${e.message}`);
      } else {
        setError(`Yayın hatası: ${e?.message || e}`);
      }
    } finally {
      setBusy(null);
    }
  }

  async function reloadFromCustom() {
    setError(null);
    setNotice(null);
    setBusy('reload');
    try {
      const [configText, payloadsText] = await Promise.all([
        fetchText(rawUrl(owner, repo, targetBranch, '_custom/config.json')),
        fetchText(rawUrl(owner, repo, targetBranch, '_custom/payloads.json')),
      ]);
      const loadedConfig = mergeConfig(JSON.parse(configText));
      const payloadData = JSON.parse(payloadsText);
      const files: Record<string, string> =
        payloadData && typeof payloadData === 'object' && payloadData.files && typeof payloadData.files === 'object'
          ? payloadData.files
          : {};
      replaceDraft(loadedConfig, files);
      setPreview(null);
      setPublished(null);
      setNotice(`"${targetBranch}" dalındaki yayınlanmış ayarlar yüklendi.`);
    } catch (e: any) {
      setError(`Yayındaki ayarlar yüklenemedi: ${e?.message || e}`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Yayınla">
      <div className="card">
        <h2>Yayınla</h2>
        <p className="hint">
          Yayınlama, GitHub Git Data API ile <code>{baseBranch}</code> dalının güncel ucunu taban alıp tüm dosyaları tek bir
          commit ile <code>{targetBranch}</code> dalına yazar. <code>{targetBranch}</code> dalı tamamen bu uygulamaya aittir;
          her yayında <code>{baseBranch}</code> üzerine yeniden kurulur. Manifest sürümü her yayında otomatik artar.
        </p>
        <div className="row">
          <div className="stat">
            Depo: <strong>{owner}/{repo}</strong>
          </div>
          <div className="stat">
            Taban dal: <strong>{baseBranch}</strong>
          </div>
          <div className="stat">
            Hedef dal: <strong>{targetBranch}</strong>
          </div>
          <div className="stat">
            Yayın sayacı: <strong>{config.plugin.publishCounter}</strong>
          </div>
        </div>
      </div>

      <div className="card">
        <h3>GitHub erişimi</h3>
        <p className="hint">
          Fine-grained Personal Access Token kullan; yalnızca bu depo için <strong>Contents: Read and write</strong> izni
          yeterlidir. Token yalnızca bu tarayıcının <code>localStorage</code>'ında (<code>{PAT_STORAGE_KEY}</code>) tutulur;
          repoya yazılmaz, log'a basılmaz ve yalnızca api.github.com'a gönderilir.
        </p>
        <div className="row">
          <label className="field">
            <span>GitHub PAT</span>
            <input
              type="password"
              autoComplete="off"
              value={pat}
              onChange={(e) => setPat(e.target.value)}
              placeholder="github_pat_... veya ghp_..."
            />
          </label>
        </div>
        <div className="row tight" style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-secondary btn-small" onClick={() => setPat('')} disabled={!pat}>
            Token'ı sil
          </button>
          <span className="hint" style={{ margin: 0 }}>
            {pat ? 'Token kaydedildi (yalnızca bu tarayıcı).' : 'Token girilmedi.'}
          </span>
        </div>
      </div>

      <div className="card">
        <h3>İşlemler</h3>
        <div className="row tight">
          <button type="button" className="btn btn-secondary" onClick={runPreview} disabled={busy !== null}>
            {busy === 'preview' ? 'Hazırlanıyor...' : 'Önizleme oluştur'}
          </button>
          <button type="button" className="btn" onClick={runPublish} disabled={busy !== null || !pat.trim()}>
            {busy === 'publish' ? 'Yayınlanıyor...' : 'Yayınla (custom dalı)'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={reloadFromCustom} disabled={busy !== null}>
            {busy === 'reload' ? 'Yükleniyor...' : 'Yayındaki ayarları yükle'}
          </button>
        </div>
        {error && <Notice kind="error">{error}</Notice>}
        {notice && <Notice kind="ok">{notice}</Notice>}
      </div>

      {preview && <SummaryView state={preview} published={published || undefined} />}
    </section>
  );
}
