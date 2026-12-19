import { defaultQualityRules, QUALITY_KEYS, qualityRulesActive, rankStreams } from '../lib/quality';
import type { QualityKey } from '../lib/types';
import type { TabProps } from './types';
import { moveInArray } from '../ui';

const QUALITY_LABELS: Record<QualityKey, string> = {
  '4k': '4K / 2160p',
  '1080p': '1080p',
  '720p': '720p',
  '480p': '480p',
  '360p': '360p',
  unknown: 'Bilinmeyen',
};

const SAMPLE_ROWS = [
  { name: 'Örnek 720p', title: 'Film 720p', quality: 720 },
  { name: 'Örnek 1080p', title: 'Film 1080p', quality: 1080 },
  { name: 'Örnek 4K', title: 'Film 4K HDR', quality: 2160 },
  { name: 'Örnek Dublaj', title: 'Film 1080p Türkçe Dublaj', quality: 1080 },
  { name: 'Örnek Altyazılı', title: 'Film 1080p Altyazılı', quality: 1080 },
  { name: 'Örnek Kalitesiz', title: 'Bilinmeyen kaynak', quality: '' },
];

export default function QualityTab({ config, update }: TabProps) {
  const rules = config.quality;
  const order: QualityKey[] = [...rules.order.filter((k) => QUALITY_KEYS.includes(k as QualityKey))] as QualityKey[];
  for (const k of QUALITY_KEYS) if (!order.includes(k)) order.push(k);
  const active = qualityRulesActive(rules);

  function setRules(patch: Partial<typeof rules>) {
    update((prev) => ({ ...prev, quality: { ...prev.quality, ...patch } }));
  }

  function move(key: QualityKey, dir: -1 | 1) {
    const idx = order.indexOf(key);
    setRules({ order: moveInArray(order, idx, dir) });
  }

  const preview = rankStreams(
    SAMPLE_ROWS.map((r) => ({ ...r })),
    { ...rules, order }
  );

  return (
    <section aria-label="Kalite">
      <div className="card">
        <h2>Kalite Sıralaması</h2>
        <p className="hint">
          Bu kurallar hem yayınlanan eklentideki sağlayıcı sarmalayıcılarına (statik mod) hem de Yayıncı Modu profillerine
          uygulanır. Varsayılan kurallarda sağlayıcı dosyaları değiştirilmeden yayınlanır.
        </p>
        <div className="status-line">
          <span className={`pill ${active ? 'pill-accent' : ''}`}>{active ? 'Özel kurallar aktif' : 'Varsayılan kurallar'}</span>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3>Kalite öncelik sırası</h3>
          <div className="list">
            {order.map((k, idx) => (
              <div className="list-row" key={k}>
                <div className="grow">
                  <div className="name">{QUALITY_LABELS[k]}</div>
                  <div className="sub">{k}</div>
                </div>
                <button type="button" className="btn btn-secondary btn-small" onClick={() => move(k, -1)} disabled={idx === 0} aria-label={`${QUALITY_LABELS[k]} yukarı`}>
                  ↑
                </button>
                <button type="button" className="btn btn-secondary btn-small" onClick={() => move(k, 1)} disabled={idx === order.length - 1} aria-label={`${QUALITY_LABELS[k]} aşağı`}>
                  ↓
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h3>Kurallar</h3>
          <div className="spacer" />
          <label className="field">
            <span>Minimum kalite (altındakiler gizlenir)</span>
            <select
              value={rules.minQuality ?? ''}
              onChange={(e) => setRules({ minQuality: (e.target.value || null) as QualityKey | null })}
            >
              <option value="">Yok (tümü)</option>
              {QUALITY_KEYS.filter((k) => k !== 'unknown').map((k) => (
                <option key={k} value={k}>
                  {QUALITY_LABELS[k]} ve üstü
                </option>
              ))}
            </select>
          </label>
          <div className="spacer" />
          <label className="field">
            <span>Sağlayıcı başına en fazla sonuç (0 = sınırsız)</span>
            <input
              type="number"
              min={0}
              max={50}
              value={rules.maxPerScraper}
              onChange={(e) => setRules({ maxPerScraper: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
            />
          </label>
          <div className="spacer" />
          <label className="field">
            <span>Ses tercihi (aynı kalitede öncelik)</span>
            <select value={rules.preferAudio} onChange={(e) => setRules({ preferAudio: e.target.value as typeof rules.preferAudio })}>
              <option value="none">Fark etmez</option>
              <option value="dub">Türkçe dublaj öncelikli</option>
              <option value="sub">Altyazılı öncelikli</option>
            </select>
          </label>
          <div className="spacer" />
          <button type="button" className="btn btn-secondary" onClick={() => setRules(defaultQualityRules())}>
            Varsayılana dön
          </button>
        </div>
      </div>

      <div className="card">
        <h3>Önizleme</h3>
        <p className="hint">Örnek sonuçların bu kurallarla sıralanmış hali:</p>
        {preview.length === 0 ? (
          <p className="empty">Bu kurallarla hiçbir örnek sonuç kalmıyor.</p>
        ) : (
          <div className="list">
            {preview.map((r) => (
              <div className="list-row" key={r.name}>
                <div className="grow">
                  <div className="name">{r.name}</div>
                  <div className="sub">{r.title}</div>
                </div>
                <span className="pill pill-accent">{String(r.quality || 'bilinmiyor')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
