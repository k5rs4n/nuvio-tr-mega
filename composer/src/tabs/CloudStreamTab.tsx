import { useState } from 'react';
import {
  csPluginDisplayName,
  csRepoUrl,
  csSelection,
  csSelectionKey,
  loadCsPluginsFromRepoLike,
  type CsRepoImportResult,
} from '../lib/cs';
import type { CsPlugin } from '../lib/types';
import { Empty, moveInArray, Notice } from '../ui';
import type { TabProps } from './types';

export default function CloudStreamTab({ config, update, pat: _pat, setPat: _setPat }: TabProps) {
  const [repoUrl, setRepoUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CsRepoImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cs = config.cs;

  async function scan() {
    setError(null);
    setResult(null);
    const url = repoUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      setError('Geçerli bir http(s) depo URL adresi gir (repo.json, plugins.json veya NuvioTR repos.json).');
      return;
    }
    setLoading(true);
    try {
      const res = await loadCsPluginsFromRepoLike(url);
      setResult(res);
      if (res.plugins.length === 0 && res.errors.length === 0) {
        setError('Bu adreste CloudStream eklentisi bulunamadı.');
      }
    } catch (e: any) {
      setError(`Depo taranamadı: ${e?.message || e}`);
    } finally {
      setLoading(false);
    }
  }

  function addPlugin(p: CsPlugin) {
    const key = csSelectionKey(p);
    update((prev) => {
      if (prev.cs.selections.some((s) => s.key === key)) return prev;
      return {
        ...prev,
        cs: {
          ...prev.cs,
          selections: [...prev.cs.selections, { key, plugin: p, enabled: true, name: p.name || p.internalName }],
        },
      };
    });
  }

  function removePlugin(key: string) {
    update((prev) => ({ ...prev, cs: { ...prev.cs, selections: prev.cs.selections.filter((s) => s.key !== key) } }));
  }

  function togglePlugin(p: CsPlugin) {
    const existing = csSelection(cs, p);
    if (existing) removePlugin(existing.key);
    else addPlugin(p);
  }

  function patchSelection(key: string, patch: { enabled?: boolean; name?: string }) {
    update((prev) => ({
      ...prev,
      cs: {
        ...prev.cs,
        selections: prev.cs.selections.map((s) => (s.key === key ? { ...s, ...patch } : s)),
      },
    }));
  }

  function moveSelection(index: number, dir: -1 | 1) {
    update((prev) => ({
      ...prev,
      cs: { ...prev.cs, selections: moveInArray(prev.cs.selections, index, dir) },
    }));
  }

  function patchCs(patch: Partial<typeof cs>) {
    update((prev) => ({ ...prev, cs: { ...prev.cs, ...patch } }));
  }

  const customRepoUrl = csRepoUrl(config.repo.owner, config.repo.name, config.repo.targetBranch);
  const enabledCount = cs.selections.filter((s) => s.enabled).length;

  return (
    <section aria-label="CloudStream">
      <div className="card">
        <h2>CloudStream Deposu</h2>
        <p className="hint">
          İçe aktardığın CloudStream depolarındaki eklentilerden kendi deponu oluştur: seç, yeniden adlandır, sırala veya
          gizle. <code>.cs3</code> dosya adresleri ve hash'leri değiştirilmez; yalnızca depo meta verisi ve eklenti listesi
          özelleştirilir.
        </p>
      </div>

      <div className="card">
        <h3>Depo içe aktar</h3>
        <div className="row">
          <label className="field">
            <span>CloudStream deposu URL (repo.json / plugins.json / NuvioTR repos.json)</span>
            <input
              type="url"
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="https://raw.githubusercontent.com/.../repo.json"
            />
          </label>
        </div>
        <div className="spacer" />
        <button type="button" className="btn" onClick={scan} disabled={loading}>
          {loading ? 'Taranıyor...' : 'Depoyu tara'}
        </button>
        {error && <Notice kind="error">{error}</Notice>}
      </div>

      {result && (
        <div className="card">
          <h3>
            {result.repoName} <span className="pill">{result.plugins.length} eklenti</span>
          </h3>
          {result.errors.length > 0 && (
            <Notice kind="warn">
              Bazı istekler başarısız oldu:
              <ul>
                {result.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </Notice>
          )}
          <div className="row tight" style={{ marginBottom: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => result.plugins.forEach(addPlugin)}
              disabled={result.plugins.length === 0}
            >
              Tümünü ekle
            </button>
          </div>
          {result.plugins.length === 0 ? (
            <Empty>Bu depoda eklenti bulunamadı.</Empty>
          ) : (
            <div className="list">
              {result.plugins.map((p) => {
                const key = csSelectionKey(p);
                const checked = cs.selections.some((s) => s.key === key);
                return (
                  <div className="list-row" key={key}>
                    <input type="checkbox" checked={checked} onChange={() => togglePlugin(p)} aria-label={`${p.name} seç`} />
                    {p.iconUrl ? (
                      <img src={p.iconUrl} alt="" width={24} height={24} style={{ borderRadius: 5, objectFit: 'cover' }} />
                    ) : null}
                    <div className="grow">
                      <div className="name">{p.name}</div>
                      <div className="sub">
                        {p.internalName}
                        {p.version != null ? ` · v${p.version}` : ''}
                        {p.language ? ` · ${p.language}` : ''}
                      </div>
                    </div>
                    <span className="pill">{p.url.split('/').pop() || '.cs3'}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="card">
        <h3>Özel depom ({enabledCount} etkin / {cs.selections.length} seçili)</h3>
        {cs.selections.length === 0 ? (
          <Empty>Henüz eklenti seçilmedi. Yukarıdan bir depo tarayıp eklenti ekleyebilirsin.</Empty>
        ) : (
          <div className="list">
            {cs.selections.map((s, idx) => (
              <div className={`list-row ${s.enabled ? '' : 'dim'}`} key={s.key}>
                <input
                  type="checkbox"
                  checked={s.enabled}
                  onChange={(e) => patchSelection(s.key, { enabled: e.target.checked })}
                  aria-label={`${csPluginDisplayName(s)} etkin`}
                />
                <div className="grow">
                  <input
                    type="text"
                    value={s.name}
                    onChange={(e) => patchSelection(s.key, { name: e.target.value })}
                    aria-label={`${s.plugin.internalName} görünen ad`}
                    placeholder={s.plugin.name}
                  />
                  <div className="sub">
                    {s.plugin.internalName}
                    {s.plugin.version != null ? ` · v${s.plugin.version}` : ''} · {s.plugin.url}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => moveSelection(idx, -1)}
                  disabled={idx === 0}
                  aria-label="Yukarı taşı"
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => moveSelection(idx, 1)}
                  disabled={idx === cs.selections.length - 1}
                  aria-label="Aşağı taşı"
                >
                  ↓
                </button>
                <button type="button" className="btn btn-danger btn-small" onClick={() => removePlugin(s.key)}>
                  Kaldır
                </button>
              </div>
            ))}
          </div>
        )}
        <p className="hint">
          Görünen ad yalnızca depo listesindeki <code>name</code> alanını değiştirir; <code>internalName</code>, dosya adresi ve
          hash aynı kalır. Etkin olmayan eklentiler yayınlanan depoya eklenmez.
        </p>
      </div>

      <div className="card">
        <h3>Depo bilgileri</h3>
        <div className="row">
          <label className="field">
            <span>Depo adı</span>
            <input type="text" value={cs.repoName} onChange={(e) => patchCs({ repoName: e.target.value })} />
          </label>
          <label className="field">
            <span>Depo ikon URL</span>
            <input type="url" value={cs.repoIconUrl} onChange={(e) => patchCs({ repoIconUrl: e.target.value })} />
          </label>
        </div>
        <div className="spacer" />
        <label className="field">
          <span>Açıklama</span>
          <input type="text" value={cs.repoDescription} onChange={(e) => patchCs({ repoDescription: e.target.value })} />
        </label>
        <div className="spacer" />
        <p className="hint">
          Yayından sonra CloudStream'de eklenecek depo adresi:{' '}
          <code>{enabledCount > 0 ? customRepoUrl : 'En az bir eklenti seçilince oluşur'}</code>
        </p>
      </div>
    </section>
  );
}
