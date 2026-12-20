import { useState } from 'react';
import { applyDetection, detectSource, type DetectResult } from '../lib/detect';
import { Empty, Notice } from '../ui';
import type { TabProps } from './types';

const KIND_LABEL: Record<DetectResult['kind'], string> = {
  nuvio: 'Nuvio eklentisi',
  stremio: 'Stremio addonu',
  cloudstream: 'CloudStream deposu',
};

export default function SmartImportTab({ config, update, setPayloads, onApplied }: TabProps & { onApplied?: (tab: string) => void }) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState<DetectResult | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function detect() {
    setError(null);
    setOk(null);
    setResult(null);
    setSelected(new Set());
    if (!url.trim()) {
      setError('Bir adres gir.');
      return;
    }
    setLoading(true);
    try {
      const found = await detectSource(url);
      setResult(found);
      setSelected(new Set(found.items.map((it) => it.id)));
    } catch (e: any) {
      setError(`Algılanamadı: ${e?.message || e}`);
    } finally {
      setLoading(false);
    }
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function add() {
    if (!result) return;
    setError(null);
    setOk(null);
    setApplying(true);
    try {
      const outcome = await applyDetection(result, Array.from(selected), config);
      update(() => outcome.config);
      if (Object.keys(outcome.files).length) setPayloads((prev) => ({ ...prev, ...outcome.files }));
      setOk(outcome.message);
      setResult(null);
      setSelected(new Set());
      setUrl('');
      onApplied?.(outcome.tab);
    } catch (e: any) {
      setError(`Eklenemedi: ${e?.message || e}`);
    } finally {
      setApplying(false);
    }
  }

  return (
    <section aria-label="Akıllı İçe Aktar">
      <div className="card">
        <h2>Akıllı İçe Aktar</h2>
        <p className="hint">
          Tek bir adres yapıştır; Nuvio eklentisi, Stremio addonu ve CloudStream deposu otomatik algılanır. Hiçbir şey
          onaylamadan eklenmez: önce ne bulunduğunu görürsün, istemediğini seçimden çıkarırsın.
        </p>
        <div className="row">
          <label className="field">
            <span>Adres (manifest.json / repo.json / plugins.json)</span>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !loading) void detect();
              }}
              placeholder="https://raw.githubusercontent.com/.../repo.json"
            />
          </label>
        </div>
        <div className="spacer" />
        <button type="button" className="btn" onClick={() => void detect()} disabled={loading}>
          {loading ? 'Algılanıyor...' : 'Algıla'}
        </button>
        {error && <Notice kind="error">{error}</Notice>}
        {ok && <Notice kind="ok">{ok}</Notice>}
      </div>

      {result && (
        <div className="card">
          <h3>
            {result.title} <span className="pill pill-accent">{KIND_LABEL[result.kind]}</span> <span className="pill">{result.summary}</span>
          </h3>

          {result.warnings.length > 0 && (
            <Notice kind="warn">
              Bazı istekler başarısız oldu:
              <ul>
                {result.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </Notice>
          )}

          {result.items.length === 0 ? (
            <Empty>Bu addon tek parça olarak eklenecek (seçilecek alt öğe yok).</Empty>
          ) : (
            <>
              <div className="row tight" style={{ marginBottom: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => setSelected(new Set(result.items.map((it) => it.id)))}
                >
                  Tümünü seç
                </button>
                <button type="button" className="btn btn-secondary btn-small" onClick={() => setSelected(new Set())}>
                  Seçimi temizle
                </button>
              </div>
              <div className="list">
                {result.items.map((it) => (
                  <div className="list-row" key={it.id}>
                    <input
                      type="checkbox"
                      checked={selected.has(it.id)}
                      onChange={() => toggle(it.id)}
                      aria-label={`${it.name} seç`}
                    />
                    <div className="grow">
                      <div className="name">{it.name}</div>
                      <div className="sub">{it.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="spacer" />
          <button type="button" className="btn" onClick={() => void add()} disabled={applying}>
            {applying
              ? 'Ekleniyor...'
              : result.items.length
                ? `Seçilenleri ekle (${selected.size})`
                : 'Ekle'}
          </button>
        </div>
      )}
    </section>
  );
}
