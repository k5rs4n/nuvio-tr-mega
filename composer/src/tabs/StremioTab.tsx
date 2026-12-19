import { useState } from 'react';
import { newCustomAddon, randomToken, uniqueSlug } from '../lib/config';
import {
  catalogKeyOf,
  effectiveCatalogs,
  manifestSupports,
  normalizeStremioManifest,
  stremioAddonUrls,
} from '../lib/stremio';
import type { CustomStremioAddon, StremioAddonConfig } from '../lib/types';
import { QualityFields } from '../QualityFields';
import { CopyField, Empty, moveInArray, Notice } from '../ui';
import type { TabProps } from './types';

interface OrderableCatalog {
  key: string;
  type: string;
  id: string;
  name: string;
}

function orderedAddonCatalogs(addon: StremioAddonConfig): OrderableCatalog[] {
  const cats: OrderableCatalog[] = ((addon.manifest?.catalogs || []) as any[]).map((c) => ({
    key: catalogKeyOf(String(c.type), String(c.id)),
    type: String(c.type),
    id: String(c.id),
    name: String(c.name || c.id),
  }));
  const order = addon.catalogs?.order || [];
  if (!order.length) return cats;
  const positions = new Map<string, number>();
  order.forEach((k, i) => positions.set(k, i));
  return cats
    .map((c, i) => ({ c, i, p: positions.has(c.key) ? positions.get(c.key)! : Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => (a.p !== b.p ? a.p - b.p : a.i - b.i))
    .map((x) => x.c);
}

export default function StremioTab({ config, update }: TabProps) {
  const [manifestUrl, setManifestUrl] = useState('');
  const [slug, setSlug] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const serverBase = (config.publisher.serverBase || '').trim();

  async function addAddon() {
    setError(null);
    setOk(null);
    const url = manifestUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      setError('Geçerli bir http(s) Stremio addon manifest URL adresi gir.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const manifest = normalizeStremioManifest(await res.json());
      const cleanSlug = uniqueSlug(slug.trim() || manifest.name || 'addon', config.stremio.map((a) => a.slug));
      const addon: StremioAddonConfig = {
        slug: cleanSlug,
        manifestUrl: url,
        manifest,
        includeCatalogs: manifestSupports(manifest, 'catalog') && (manifest.catalogs || []).length > 0,
        includeStreams: manifestSupports(manifest, 'stream'),
        enabled: true,
        catalogs: { hidden: [], rename: {}, order: [] },
      };
      update((prev) => ({ ...prev, stremio: [...prev.stremio, addon] }));
      setManifestUrl('');
      setSlug('');
      setOk(`"${manifest.name}" eklendi (${cleanSlug}).`);
    } catch (e: any) {
      setError(`Addon eklenemedi: ${e?.message || e}. Addon sunucusu CORS'a izin vermiyor olabilir.`);
    } finally {
      setLoading(false);
    }
  }

  function patchAddon(addonSlug: string, patch: Partial<StremioAddonConfig>) {
    update((prev) => ({
      ...prev,
      stremio: prev.stremio.map((a) => (a.slug === addonSlug ? { ...a, ...patch } : a)),
    }));
  }

  function patchCatalogEdit(addon: StremioAddonConfig, patch: Partial<StremioAddonConfig['catalogs']>) {
    patchAddon(addon.slug, { catalogs: { ...addon.catalogs, ...patch } });
  }

  function moveAddonCatalog(addon: StremioAddonConfig, key: string, dir: -1 | 1) {
    const keys = orderedAddonCatalogs(addon).map((c) => c.key);
    const idx = keys.indexOf(key);
    if (idx < 0) return;
    patchCatalogEdit(addon, { order: moveInArray(keys, idx, dir) });
  }

  function removeAddon(addonSlug: string) {
    update((prev) => ({ ...prev, stremio: prev.stremio.filter((a) => a.slug !== addonSlug) }));
  }

  function addCustom() {
    const existing = [...config.publisher.profiles.map((p) => p.slug), ...config.publisher.addons.map((a) => a.slug)];
    const base = newCustomAddon('Yeni Addon');
    base.slug = uniqueSlug('yeni-addon', existing);
    update((prev) => ({ ...prev, publisher: { ...prev.publisher, addons: [...prev.publisher.addons, base] } }));
  }

  function patchCustom(addonSlug: string, patch: Partial<CustomStremioAddon>) {
    update((prev) => ({
      ...prev,
      publisher: {
        ...prev.publisher,
        addons: prev.publisher.addons.map((a) => (a.slug === addonSlug ? { ...a, ...patch } : a)),
      },
    }));
  }

  function removeCustom(addonSlug: string) {
    update((prev) => ({
      ...prev,
      publisher: { ...prev.publisher, addons: prev.publisher.addons.filter((a) => a.slug !== addonSlug) },
    }));
  }

  function toggleCustomSource(addon: CustomStremioAddon, sourceSlug: string) {
    const has = addon.stremioSlugs.includes(sourceSlug);
    patchCustom(addon.slug, {
      stremioSlugs: has ? addon.stremioSlugs.filter((s) => s !== sourceSlug) : [...addon.stremioSlugs, sourceSlug],
    });
  }

  return (
    <section aria-label="Stremio">
      <div className="card">
        <h2>Stremio Addonları</h2>
        <p className="hint">
          Stremio addonlarını iki şekilde kullan: düzenlenebilir katalog + stream sağlayıcısı olarak Nuvio eklentisine dahil
          et, ve/veya birden fazla addonu birleştiren sunucu tarafından barındırılan özel bir Stremio addonu oluştur.
        </p>
        <Notice kind="info">
          <strong>Bilinen sınırlama:</strong> Stremio addonları <code>tt...</code> (IMDb) kimliği bekliyorsa Nuvio'nun
          gönderdiği <code>tmdbId</code> ile eşleşmeyebilir. Manifestteki <code>idPrefixes</code> alanına uyulur; addon
          sunucusu CORS başlığı vermelidir.
        </Notice>
      </div>

      <div className="card">
        <h3>Stremio addonu içe aktar</h3>
        <div className="row">
          <label className="field">
            <span>Manifest URL *</span>
            <input
              type="url"
              value={manifestUrl}
              onChange={(e) => setManifestUrl(e.target.value)}
              placeholder="https://ornek-addon.com/manifest.json"
            />
          </label>
          <label className="field">
            <span>Slug (boşsa addon adından üretilir)</span>
            <input type="text" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="ornek-addon" />
          </label>
        </div>
        <div className="spacer" />
        <button type="button" className="btn" onClick={addAddon} disabled={loading}>
          {loading ? 'Manifest getiriliyor...' : 'Addonu ekle'}
        </button>
        {error && <Notice kind="error">{error}</Notice>}
        {ok && <Notice kind="ok">{ok}</Notice>}
      </div>

      <div className="card">
        <h3>İçe aktarılan addonlar ({config.stremio.length})</h3>
        {config.stremio.length === 0 ? (
          <Empty>Henüz Stremio addonu eklenmedi.</Empty>
        ) : (
          config.stremio.map((addon) => {
            const cats = orderedAddonCatalogs(addon);
            const hidden = new Set(addon.catalogs.hidden || []);
            const allCatalogs = addon.manifest?.catalogs || [];
            return (
              <div className={`profile-card ${addon.enabled ? '' : 'disabled'}`} key={addon.slug}>
                <div className="card-head">
                  <label className="check">
                    <input type="checkbox" checked={addon.enabled} onChange={(e) => patchAddon(addon.slug, { enabled: e.target.checked })} />
                    Etkin
                  </label>
                  <strong>{String(addon.manifest?.name || addon.slug)}</strong>
                  <span className="pill pill-accent">{addon.slug}</span>
                  <span className="pill">v{String(addon.manifest?.version || '?')}</span>
                  <button type="button" className="btn btn-danger btn-small" onClick={() => removeAddon(addon.slug)}>
                    Sil
                  </button>
                </div>
                <div className="sub" style={{ marginBottom: 8 }}>
                  {String(addon.manifest?.id || '')} · kaynaklar: {((addon.manifest?.resources || []) as any[]).map((r) => (typeof r === 'string' ? r : r?.name)).filter(Boolean).join(', ') || 'yok'}
                </div>
                <div className="row tight" style={{ marginBottom: 10 }}>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={addon.includeCatalogs}
                      onChange={(e) => patchAddon(addon.slug, { includeCatalogs: e.target.checked })}
                      disabled={!manifestSupports(addon.manifest, 'catalog')}
                    />
                    Katalogları dahil et ({effectiveCatalogs(addon).length} görünür)
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={addon.includeStreams}
                      onChange={(e) => patchAddon(addon.slug, { includeStreams: e.target.checked })}
                      disabled={!manifestSupports(addon.manifest, 'stream')}
                    />
                    Stream'leri dahil et
                  </label>
                </div>

                {allCatalogs.length > 0 && (
                  <>
                    <div className="hint">Kataloglar (görünürlük, yeni ad ve sıra):</div>
                    <div className="list">
                      {cats.map((cat, idx) => {
                        const isHidden = hidden.has(cat.key);
                        return (
                          <div className={`list-row ${isHidden ? 'dim' : ''}`} key={cat.key}>
                            <input
                              type="checkbox"
                              checked={!isHidden}
                              disabled={!addon.includeCatalogs}
                              aria-label={`${cat.name} görünür`}
                              onChange={(e) => {
                                const set = new Set(addon.catalogs.hidden || []);
                                if (e.target.checked) set.delete(cat.key);
                                else set.add(cat.key);
                                patchCatalogEdit(addon, { hidden: Array.from(set) });
                              }}
                            />
                            <div className="grow">
                              <div className="name">
                                {cat.name} <span className="pill">{cat.type}</span>
                              </div>
                              <div className="sub">{cat.id}</div>
                            </div>
                            <input
                              type="text"
                              style={{ maxWidth: 220 }}
                              placeholder="Yeni ad (isteğe bağlı)"
                              aria-label={`${cat.name} yeni ad`}
                              value={addon.catalogs.rename?.[cat.key] || ''}
                              disabled={!addon.includeCatalogs}
                              onChange={(e) => {
                                const rename = { ...(addon.catalogs.rename || {}) };
                                if (e.target.value.trim()) rename[cat.key] = e.target.value;
                                else delete rename[cat.key];
                                patchCatalogEdit(addon, { rename });
                              }}
                            />
                            <button
                              type="button"
                              className="btn btn-secondary btn-small"
                              onClick={() => moveAddonCatalog(addon, cat.key, -1)}
                              disabled={idx === 0 || !addon.includeCatalogs}
                              aria-label={`${cat.name} yukarı taşı`}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-small"
                              onClick={() => moveAddonCatalog(addon, cat.key, 1)}
                              disabled={idx === cats.length - 1 || !addon.includeCatalogs}
                              aria-label={`${cat.name} aşağı taşı`}
                            >
                              ↓
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
        <p className="hint">
          Etkin addonlar yayında Nuvio manifestine birer sağlayıcı olarak eklenir ve Yayıncı Modu profillerinde seçilebilir.
        </p>
      </div>

      <div className="card">
        <div className="card-head" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <h3 style={{ flex: '1 1 auto', margin: 0 }}>Özel Stremio addonları (sunucu) ({config.publisher.addons.length})</h3>
          <button type="button" className="btn btn-small" onClick={addCustom}>
            + Yeni addon
          </button>
        </div>
        <p className="hint">
          Birden fazla Stremio addonunun kataloglarını ve stream'lerini tek addonda birleştir. Yayıncı sunucusu bu addonu{' '}
          <code>/addons/&lt;slug&gt;/&lt;token&gt;/manifest.json</code> altında sunar; kalite kuralları sunucuda uygulanır.
        </p>
        {config.publisher.addons.length === 0 ? (
          <Empty>Henüz özel Stremio addonu yok.</Empty>
        ) : (
          config.publisher.addons.map((addon) => {
            const urls = serverBase ? stremioAddonUrls(serverBase, addon) : null;
            return (
              <div className={`profile-card ${addon.enabled ? '' : 'disabled'}`} key={addon.slug}>
                <div className="card-head">
                  <label className="check">
                    <input type="checkbox" checked={addon.enabled} onChange={(e) => patchCustom(addon.slug, { enabled: e.target.checked })} />
                    Etkin
                  </label>
                  <strong>{addon.name}</strong>
                  <span className="pill pill-accent">{addon.slug}</span>
                  <button type="button" className="btn btn-danger btn-small" onClick={() => removeCustom(addon.slug)}>
                    Sil
                  </button>
                </div>
                <div className="row">
                  <label className="field">
                    <span>Ad</span>
                    <input type="text" value={addon.name} onChange={(e) => patchCustom(addon.slug, { name: e.target.value })} />
                  </label>
                  <label className="field">
                    <span>Logo URL</span>
                    <input type="url" value={addon.logo} onChange={(e) => patchCustom(addon.slug, { logo: e.target.value })} />
                  </label>
                  <label className="field">
                    <span>En fazla sonuç</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={addon.maxResults}
                      onChange={(e) => patchCustom(addon.slug, { maxResults: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
                    />
                  </label>
                  <label className="field">
                    <span>Önbellek (sn)</span>
                    <input
                      type="number"
                      min={0}
                      max={3600}
                      value={addon.cacheTtlSec}
                      onChange={(e) => patchCustom(addon.slug, { cacheTtlSec: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                    />
                  </label>
                </div>
                <div className="spacer" />
                <label className="field">
                  <span>Açıklama</span>
                  <input type="text" value={addon.description} onChange={(e) => patchCustom(addon.slug, { description: e.target.value })} />
                </label>
                <div className="spacer" />
                <div className="copy-field">
                  <label>
                    <span>Erişim token'ı (gizli tut; yeniden üretmek eski adresi geçersiz kılar)</span>
                    <input type="text" readOnly value={addon.token} onFocus={(e) => e.currentTarget.select()} />
                  </label>
                  <button type="button" className="btn btn-small btn-secondary" onClick={() => patchCustom(addon.slug, { token: randomToken() })}>
                    Yenile
                  </button>
                </div>
                <div className="spacer" />
                <div className="hint">Kaynak Stremio addonları:</div>
                {config.stremio.length === 0 ? (
                  <Empty>Önce yukarıdan Stremio addonu ekle.</Empty>
                ) : (
                  <div className="scroll-checks">
                    {config.stremio.map((src) => (
                      <label className="check" key={src.slug}>
                        <input
                          type="checkbox"
                          checked={addon.stremioSlugs.includes(src.slug)}
                          disabled={!src.enabled}
                          onChange={() => toggleCustomSource(addon, src.slug)}
                        />
                        {String(src.manifest?.name || src.slug)}
                        {!src.enabled ? ' (devre dışı)' : ''}
                      </label>
                    ))}
                  </div>
                )}
                <div className="spacer" />
                <div className="hint">Kalite kuralları:</div>
                <QualityFields rules={addon.quality} onChange={(quality) => patchCustom(addon.slug, { quality })} />
                <div className="spacer" />
                {urls ? (
                  <CopyField label="Stremio manifest URL (yayından sonra etkin)" value={urls.manifestUrl} />
                ) : (
                  <Notice kind="warn">Manifest adresi için Yayıncı Modu sekmesinde sunucu adresini gir.</Notice>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
