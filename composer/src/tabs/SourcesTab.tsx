import { useMemo, useState } from 'react';
import { orderBaseScrapers } from '../lib/manifest';
import { scraperGroup } from '../lib/config';
import type { ManifestScraper } from '../lib/types';
import type { TabProps } from './types';
import { Empty, moveInArray, Notice } from '../ui';

export default function SourcesTab({ config, update, baseManifest, setPayloads }: TabProps) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('all');

  const baseScrapers = baseManifest?.scrapers || [];
  const groups = useMemo(() => Array.from(new Set(baseScrapers.map(scraperGroup))).sort(), [baseScrapers]);

  const included = useMemo(() => orderBaseScrapers(baseScrapers, config), [baseScrapers, config]);
  const excludedSet = new Set(config.scrapers.excluded);
  const excluded = baseScrapers.filter((s) => excludedSet.has(s.id));

  const q = query.trim().toLowerCase();
  const matches = (s: ManifestScraper) => {
    if (group !== 'all' && scraperGroup(s) !== group) return false;
    if (!q) return true;
    return `${s.name} ${s.id} ${scraperGroup(s)}`.toLowerCase().includes(q);
  };
  const includedView = included.filter(matches);
  const excludedView = excluded.filter(matches);

  function move(id: string, dir: -1 | 1) {
    const ids = included.map((s) => s.id);
    const idx = ids.indexOf(id);
    if (idx < 0) return;
    const nextIds = moveInArray(ids, idx, dir);
    update((prev) => ({
      ...prev,
      scrapers: {
        ...prev.scrapers,
        order: [...nextIds, ...prev.scrapers.order.filter((x) => !ids.includes(x))],
      },
    }));
  }

  function setExcluded(id: string, exclude: boolean) {
    update((prev) => {
      const set = new Set(prev.scrapers.excluded);
      if (exclude) set.add(id);
      else set.delete(id);
      return { ...prev, scrapers: { ...prev.scrapers, excluded: Array.from(set) } };
    });
  }

  function removeImported(id: string) {
    const scraper = config.importedScrapers.find((s) => s.id === id);
    const m = scraper ? /^providers\/_imports\/([^/]+)\//.exec(scraper.filename || '') : null;
    update((prev) => ({ ...prev, importedScrapers: prev.importedScrapers.filter((s) => s.id !== id) }));
    if (m) {
      const prefix = `providers/_imports/${m[1]}/`;
      setPayloads((prev) => {
        const next: Record<string, string> = {};
        for (const [path, content] of Object.entries(prev)) if (!path.startsWith(prefix)) next[path] = content;
        return next;
      });
    }
  }

  const total = baseScrapers.length;
  return (
    <section aria-label="Kaynaklar">
      <div className="card">
        <h2>Kaynaklar (Scraper'lar)</h2>
        <p className="hint">
          Mega eklentideki {total} kaynaktan istediklerini dahil et, sıralamasını değiştir. Sıra, stream sonuçlarının eşit
          kalitede hangi sırayla gösterileceğini belirler. Yeni upstream kaynaklar otomatik olarak sona eklenir.
        </p>
        <div className="status-line">
          <span className="stat">
            Dahil: <strong>{included.length}</strong>
          </span>
          <span className="stat">
            Hariç: <strong>{excluded.length}</strong>
          </span>
          <span className="stat">
            İçe aktarılan: <strong>{config.importedScrapers.length}</strong>
          </span>
        </div>
        {!baseManifest && <Notice kind="warn">Temel manifest henüz yüklenmedi. Kaynak listesi Yayınla sekmesinden tekrar denenebilir.</Notice>}
      </div>

      <div className="card">
        <div className="row">
          <label className="field">
            <span>Ara</span>
            <input type="search" placeholder="Ad, kimlik veya grup..." value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <label className="field">
            <span>Grup</span>
            <select value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="all">Tümü</option>
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="card">
        <h3>Dahil edilen kaynaklar ({includedView.length})</h3>
        {includedView.length === 0 ? (
          <Empty>Gösterilecek kaynak yok.</Empty>
        ) : (
          <div className="list">
            {includedView.map((s) => {
              const idx = included.findIndex((x) => x.id === s.id);
              return (
                <div className="list-row" key={s.id}>
                  <input
                    type="checkbox"
                    aria-label={`${s.name} dahil`}
                    checked
                    onChange={() => setExcluded(s.id, true)}
                  />
                  <div className="grow">
                    <div className="name">{s.name}</div>
                    <div className="sub">
                      {s.id} · {scraperGroup(s)}
                    </div>
                  </div>
                  <span className="pill">{s.supportsStreams ? 'stream' : 'sadece katalog'}</span>
                  <button type="button" className="btn btn-secondary btn-small" onClick={() => move(s.id, -1)} disabled={idx <= 0} aria-label={`${s.name} yukarı taşı`}>
                    ↑
                  </button>
                  <button type="button" className="btn btn-secondary btn-small" onClick={() => move(s.id, 1)} disabled={idx < 0 || idx >= included.length - 1} aria-label={`${s.name} aşağı taşı`}>
                    ↓
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="card">
        <h3>Hariç tutulan kaynaklar ({excludedView.length})</h3>
        {excludedView.length === 0 ? (
          <Empty>Hariç tutulan kaynak yok.</Empty>
        ) : (
          <div className="list">
            {excludedView.map((s) => (
              <div className="list-row dim" key={s.id}>
                <input type="checkbox" aria-label={`${s.name} dahil et`} checked={false} onChange={() => setExcluded(s.id, false)} />
                <div className="grow">
                  <div className="name">{s.name}</div>
                  <div className="sub">
                    {s.id} · {scraperGroup(s)}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => {
                    setExcluded(s.id, false);
                    const ids = included.map((x) => x.id);
                    if (!ids.includes(s.id)) {
                      update((prev) => ({ ...prev, scrapers: { ...prev.scrapers, order: [...ids, s.id] } }));
                    }
                  }}
                >
                  Dahil et
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {config.importedScrapers.length > 0 && (
        <div className="card">
          <h3>İçe aktarılan kaynaklar ({config.importedScrapers.length})</h3>
          <div className="list">
            {config.importedScrapers.map((s) => (
              <div className="list-row" key={s.id}>
                <div className="grow">
                  <div className="name">{s.name}</div>
                  <div className="sub">{s.filename}</div>
                </div>
                <span className="pill pill-accent">{s.id}</span>
                <button type="button" className="btn btn-danger btn-small" onClick={() => removeImported(s.id)}>
                  Kaldır
                </button>
              </div>
            ))}
          </div>
          <p className="hint">İçe aktarılan kaynağı kaldırdığında payload dosyaları tarayıcı taslağından da silinir.</p>
        </div>
      )}
    </section>
  );
}
