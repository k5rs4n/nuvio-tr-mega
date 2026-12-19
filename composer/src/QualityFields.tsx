import { defaultQualityRules, QUALITY_KEYS } from './lib/quality';
import type { QualityKey, QualityRules } from './lib/types';
import { moveInArray } from './ui';

export const QUALITY_LABELS: Record<QualityKey, string> = {
  '4k': '4K / 2160p',
  '1080p': '1080p',
  '720p': '720p',
  '480p': '480p',
  '360p': '360p',
  unknown: 'Bilinmeyen',
};

/** Reusable quality-rules editor for publisher profiles and custom Stremio addons. */
export function QualityFields({ rules, onChange }: { rules: QualityRules; onChange: (rules: QualityRules) => void }) {
  const order: QualityKey[] = rules.order.filter((k) => QUALITY_KEYS.includes(k as QualityKey)) as QualityKey[];
  for (const k of QUALITY_KEYS) if (!order.includes(k)) order.push(k);

  function move(key: QualityKey, dir: -1 | 1) {
    onChange({ ...rules, order: moveInArray(order, order.indexOf(key), dir) });
  }

  return (
    <div className="grid-2">
      <div>
        <div className="hint">Kalite öncelik sırası</div>
        <div className="list">
          {order.map((k, idx) => (
            <div className="list-row" key={k}>
              <div className="grow">
                <div className="name">{QUALITY_LABELS[k]}</div>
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
      <div>
        <div className="row">
          <label className="field">
            <span>Minimum kalite</span>
            <select value={rules.minQuality ?? ''} onChange={(e) => onChange({ ...rules, minQuality: (e.target.value || null) as QualityKey | null })}>
              <option value="">Yok (tümü)</option>
              {QUALITY_KEYS.filter((k) => k !== 'unknown').map((k) => (
                <option key={k} value={k}>
                  {QUALITY_LABELS[k]} ve üstü
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Ses tercihi</span>
            <select value={rules.preferAudio} onChange={(e) => onChange({ ...rules, preferAudio: e.target.value as QualityRules['preferAudio'] })}>
              <option value="none">Fark etmez</option>
              <option value="dub">Türkçe dublaj öncelikli</option>
              <option value="sub">Altyazılı öncelikli</option>
            </select>
          </label>
          <label className="field">
            <span>Sonuç başına en fazla (0 = sınırsız)</span>
            <input
              type="number"
              min={0}
              max={50}
              value={rules.maxPerScraper}
              onChange={(e) => onChange({ ...rules, maxPerScraper: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
            />
          </label>
        </div>
        <div className="spacer" />
        <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange(defaultQualityRules())}>
          Varsayılana dön
        </button>
      </div>
    </div>
  );
}
