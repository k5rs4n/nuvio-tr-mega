import { useMemo } from 'react';
import { newProfile, randomToken, uniqueSlug } from '../lib/config';
import { rawUrl } from '../lib/github';
import type { ManifestScraper, PublisherProfile } from '../lib/types';
import { QualityFields } from '../QualityFields';
import { CopyField, Empty, Notice } from '../ui';
import type { TabProps } from './types';

export default function PublisherTab({ config, update, baseManifest }: TabProps) {
  const serverBase = (config.publisher.serverBase || '').trim();
  const { owner, name: repo, targetBranch } = config.repo;

  const availableScrapers = useMemo(() => {
    const base = (baseManifest?.scrapers || []).filter((s) => !config.scrapers.excluded.includes(s.id));
    return [...base, ...config.importedScrapers];
  }, [baseManifest, config.scrapers.excluded, config.importedScrapers]);

  function patchServerBase(value: string) {
    update((prev) => ({ ...prev, publisher: { ...prev.publisher, serverBase: value } }));
  }

  function addProfile() {
    const existing = [...config.publisher.profiles.map((p) => p.slug), ...config.publisher.addons.map((a) => a.slug)];
    const profile = newProfile('Yeni Profil');
    profile.slug = uniqueSlug('yeni-profil', existing);
    update((prev) => ({ ...prev, publisher: { ...prev.publisher, profiles: [...prev.publisher.profiles, profile] } }));
  }

  function patchProfile(slug: string, patch: Partial<PublisherProfile>) {
    update((prev) => ({
      ...prev,
      publisher: {
        ...prev.publisher,
        profiles: prev.publisher.profiles.map((p) => (p.slug === slug ? { ...p, ...patch } : p)),
      },
    }));
  }

  function removeProfile(slug: string) {
    update((prev) => ({
      ...prev,
      publisher: { ...prev.publisher, profiles: prev.publisher.profiles.filter((p) => p.slug !== slug) },
    }));
  }

  function toggleScraper(profile: PublisherProfile, id: string) {
    const has = profile.scraperIds.includes(id);
    patchProfile(profile.slug, {
      scraperIds: has ? profile.scraperIds.filter((x) => x !== id) : [...profile.scraperIds, id],
    });
  }

  function toggleStremio(profile: PublisherProfile, slug: string) {
    const has = profile.stremioSlugs.includes(slug);
    patchProfile(profile.slug, {
      stremioSlugs: has ? profile.stremioSlugs.filter((x) => x !== slug) : [...profile.stremioSlugs, slug],
    });
  }

  return (
    <section aria-label="Yayıncı Modu">
      <div className="card">
        <h2>Yayıncı Modu</h2>
        <p className="hint">
          Profiller, Nuvio eklentisinin yalnızca istenen kalitedeki stream'leri döndürmesini sağlar: tarama evdeki
          yayıncı sunucusunda yapılır, sonuç profilin kalite kurallarına göre süzülür. Yayınlanan profil sağlayıcısı yalnızca
          sunucuya istek atar.
        </p>
        <label className="field">
          <span>Yayıncı sunucusu adresi (Tailscale Funnel URL'i, sonda / olmadan)</span>
          <input
            type="url"
            value={config.publisher.serverBase}
            onChange={(e) => patchServerBase(e.target.value)}
            placeholder="https://m2.<tailnet>.ts.net"
          />
        </label>
        <p className="hint">
          Örnek uç nokta: <code>{serverBase ? `${serverBase}/api/p/<slug>/streams?id=...&type=...&token=...` : '<sunucu>/api/p/<slug>/streams'}</code>
        </p>
        {config.publisher.profiles.some((p) => p.enabled) && !serverBase && (
          <Notice kind="warn">Etkin profil var ama sunucu adresi boş. Yayından önce sunucu adresini gir.</Notice>
        )}
      </div>

      <div className="card">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <h3 style={{ flex: '1 1 auto', margin: 0 }}>Profiller ({config.publisher.profiles.length})</h3>
          <button type="button" className="btn btn-small" onClick={addProfile}>
            + Yeni profil
          </button>
        </div>
        <p className="hint">
          Kalite kuralları yalnızca daraltıcıdır: global kalite kuralları özel ise sağlayıcılar zaten sarmalanmıştır ve
          profildeki kurallar ek olarak uygulanır. Her profil bir token ile korunur; token'lar yayınlanan yapılandırmada ve
          sohbet/log'larda paylaşılmamalıdır.
        </p>
        {config.publisher.profiles.length === 0 ? (
          <Empty>Henüz profil yok. "Yeni profil" ile başla.</Empty>
        ) : (
          config.publisher.profiles.map((profile) => {
            const manifestUrl = rawUrl(owner, repo, targetBranch, `_custom/published/${profile.slug}/manifest.json`);
            const endpoint = serverBase ? `${serverBase}/api/p/${encodeURIComponent(profile.slug)}/streams` : '';
            return (
              <div className={`profile-card ${profile.enabled ? '' : 'disabled'}`} key={profile.slug}>
                <div className="card-head">
                  <label className="check">
                    <input type="checkbox" checked={profile.enabled} onChange={(e) => patchProfile(profile.slug, { enabled: e.target.checked })} />
                    Etkin
                  </label>
                  <strong>{profile.name}</strong>
                  <span className="pill pill-accent">{profile.slug}</span>
                  <button type="button" className="btn btn-danger btn-small" onClick={() => removeProfile(profile.slug)}>
                    Sil
                  </button>
                </div>

                <div className="row">
                  <label className="field">
                    <span>Ad</span>
                    <input type="text" value={profile.name} onChange={(e) => patchProfile(profile.slug, { name: e.target.value })} />
                  </label>
                  <label className="field">
                    <span>Slug (URL'in parçası; yayından sonra değiştirmek eski adresi geçersiz kılar)</span>
                    <input
                      type="text"
                      value={profile.slug}
                      onChange={(e) => patchProfile(profile.slug, { slug: e.target.value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-') })}
                    />
                    {!/^[a-z0-9][a-z0-9-]*$/.test(profile.slug) && (
                      <span style={{ color: 'var(--danger)' }}>Slug boş olamaz veya tire ile başlayamaz; küçük harf, rakam ve tire kullan.</span>
                    )}
                  </label>
                  <label className="field">
                    <span>Logo URL</span>
                    <input type="url" value={profile.logo} onChange={(e) => patchProfile(profile.slug, { logo: e.target.value })} />
                  </label>
                </div>
                <div className="spacer" />
                <label className="field">
                  <span>Açıklama</span>
                  <input type="text" value={profile.description} onChange={(e) => patchProfile(profile.slug, { description: e.target.value })} />
                </label>
                <div className="spacer" />
                <div className="row">
                  <label className="field">
                    <span>En fazla sonuç</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={profile.maxResults}
                      onChange={(e) => patchProfile(profile.slug, { maxResults: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
                    />
                  </label>
                  <label className="field">
                    <span>Önbellek (sn, 0 = kapalı)</span>
                    <input
                      type="number"
                      min={0}
                      max={3600}
                      value={profile.cacheTtlSec}
                      onChange={(e) => patchProfile(profile.slug, { cacheTtlSec: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                    />
                  </label>
                </div>
                <div className="spacer" />
                <div className="copy-field">
                  <label>
                    <span>Profil token'ı (gizli tut)</span>
                    <input type="text" readOnly value={profile.token} onFocus={(e) => e.currentTarget.select()} />
                  </label>
                  <button type="button" className="btn btn-small btn-secondary" onClick={() => patchProfile(profile.slug, { token: randomToken() })}>
                    Yenile
                  </button>
                </div>

                <div className="spacer" />
                <div className="hint">Taranacak Nuvio kaynakları (manifest sağlayıcıları):</div>
                {availableScrapers.length === 0 ? (
                  <Empty>Temel manifest yüklenmedi veya kullanılabilir kaynak yok.</Empty>
                ) : (
                  <div className="scroll-checks">
                    {availableScrapers.map((s: ManifestScraper) => (
                      <label className="check" key={s.id}>
                        <input
                          type="checkbox"
                          checked={profile.scraperIds.includes(s.id)}
                          disabled={s.supportsStreams === false}
                          onChange={() => toggleScraper(profile, s.id)}
                        />
                        {s.name}
                        {s.supportsStreams === false ? ' (stream yok)' : ''}
                      </label>
                    ))}
                  </div>
                )}
                <div className="spacer" />
                <div className="hint">Taranacak Stremio addonları:</div>
                {config.stremio.length === 0 ? (
                  <Empty>Stremio sekmesinden addon ekleyebilirsin.</Empty>
                ) : (
                  <div className="scroll-checks">
                    {config.stremio.map((src) => (
                      <label className="check" key={src.slug}>
                        <input
                          type="checkbox"
                          checked={profile.stremioSlugs.includes(src.slug)}
                          disabled={!src.enabled}
                          onChange={() => toggleStremio(profile, src.slug)}
                        />
                        {String(src.manifest?.name || src.slug)}
                        {!src.enabled ? ' (devre dışı)' : ''}
                      </label>
                    ))}
                  </div>
                )}

                <div className="spacer" />
                <div className="hint">Kalite kuralları:</div>
                <QualityFields rules={profile.quality} onChange={(quality) => patchProfile(profile.slug, { quality })} />

                <div className="spacer" />
                <CopyField label="Yayınlanan profil manifest URL'i (yayından sonra)" value={manifestUrl} />
                {endpoint && <CopyField label="Sunucu uç noktası" value={endpoint} />}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
