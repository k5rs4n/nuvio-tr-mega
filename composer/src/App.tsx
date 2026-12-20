import { useCallback, useEffect, useMemo, useState } from 'react';
import { defaultConfig, DRAFT_STORAGE_KEY, mergeConfig, PAT_STORAGE_KEY, PAYLOADS_STORAGE_KEY } from './lib/config';
import { rawUrl } from './lib/github';
import { parseNuvioManifestText } from './lib/importers';
import type { ComposerConfig, PluginManifest } from './lib/types';
import { Notice } from './ui';
import type { TabProps } from './tabs/types';
import SourcesTab from './tabs/SourcesTab';
import QualityTab from './tabs/QualityTab';
import CatalogsTab from './tabs/CatalogsTab';
import ImportTab from './tabs/ImportTab';
import SmartImportTab from './tabs/SmartImportTab';
import CloudStreamTab from './tabs/CloudStreamTab';
import StremioTab from './tabs/StremioTab';
import PublisherTab from './tabs/PublisherTab';
import PublishTab from './tabs/PublishTab';

function loadInitialConfig(): ComposerConfig {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw) return mergeConfig(JSON.parse(raw));
  } catch {
    /* corrupted draft -> defaults */
  }
  return defaultConfig();
}

function loadInitialPayloads(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PAYLOADS_STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      const files = data && typeof data === 'object' && data.files && typeof data.files === 'object' ? data.files : data;
      if (files && typeof files === 'object' && !Array.isArray(files)) {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(files)) if (typeof v === 'string') out[k] = v;
        return out;
      }
    }
  } catch {
    /* ignore */
  }
  return {};
}

function loadInitialPat(): string {
  try {
    return localStorage.getItem(PAT_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

type TabId = 'smart' | 'sources' | 'quality' | 'catalogs' | 'import' | 'cloudstream' | 'stremio' | 'publisher' | 'publish';

const TAB_LIST: { id: TabId; label: string }[] = [
  { id: 'smart', label: 'Akıllı İçe Aktar' },
  { id: 'sources', label: 'Kaynaklar' },
  { id: 'quality', label: 'Kalite' },
  { id: 'catalogs', label: 'Kataloglar' },
  { id: 'import', label: 'İçe Aktar' },
  { id: 'cloudstream', label: 'CloudStream' },
  { id: 'stremio', label: 'Stremio' },
  { id: 'publisher', label: 'Yayıncı Modu' },
  { id: 'publish', label: 'Yayınla' },
];

export default function App() {
  const [config, setConfig] = useState<ComposerConfig>(loadInitialConfig);
  const [payloads, setPayloadsState] = useState<Record<string, string>>(loadInitialPayloads);
  const [pat, setPat] = useState<string>(loadInitialPat);
  const [active, setActive] = useState<TabId>('smart');
  const [epoch, setEpoch] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [baseManifest, setBaseManifest] = useState<PluginManifest | null>(null);
  const [baseLoading, setBaseLoading] = useState(false);
  const [baseError, setBaseError] = useState<string | null>(null);

  const { owner, name: repo, baseBranch } = config.repo;

  const loadBaseManifest = useCallback(async () => {
    setBaseLoading(true);
    setBaseError(null);
    try {
      const url = rawUrl(owner, repo, baseBranch, 'manifest.json');
      const res = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const manifest = parseNuvioManifestText(await res.text());
      setBaseManifest(manifest);
    } catch (e: any) {
      setBaseError(`Temel manifest yüklenemedi (${owner}/${repo}@${baseBranch}): ${e?.message || e}`);
    } finally {
      setBaseLoading(false);
    }
  }, [owner, repo, baseBranch]);

  useEffect(() => {
    void loadBaseManifest();
  }, [loadBaseManifest]);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(config));
      setSaveError(null);
    } catch {
      setSaveError('Taslak tarayıcı deposuna kaydedilemedi (localStorage dolu veya kapalı). Yayından önce içe aktarılan dosya boyutlarını azaltmayı dene.');
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(PAYLOADS_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, files: payloads }));
    } catch {
      setSaveError('İçe aktarılan dosyalar tarayıcı deposuna kaydedilemedi (localStorage sınırı aşıldı olabilir).');
    }
  }, [payloads]);

  useEffect(() => {
    try {
      if (pat) localStorage.setItem(PAT_STORAGE_KEY, pat);
      else localStorage.removeItem(PAT_STORAGE_KEY);
    } catch {
      /* token persistence is best effort */
    }
  }, [pat]);

  const update = useCallback((updater: (prev: ComposerConfig) => ComposerConfig) => {
    setConfig((prev) => mergeConfig(updater(prev)));
  }, []);

  const setPayloads = useCallback((updater: (prev: Record<string, string>) => Record<string, string>) => {
    setPayloadsState((prev) => updater(prev));
  }, []);

  const replaceDraft = useCallback((nextConfig: ComposerConfig, nextPayloads: Record<string, string>) => {
    setConfig(mergeConfig(nextConfig));
    setPayloadsState(nextPayloads);
    setEpoch((e) => e + 1);
  }, []);

  const tabProps: TabProps = useMemo(
    () => ({
      config,
      update,
      baseManifest,
      payloads,
      setPayloads,
      replaceDraft,
      pat,
      setPat,
    }),
    [config, update, baseManifest, payloads, setPayloads, replaceDraft, pat]
  );

  const panels: { id: TabId; node: JSX.Element }[] = [
    { id: 'smart', node: <SmartImportTab {...tabProps} onApplied={(t) => setActive(t as TabId)} /> },
    { id: 'sources', node: <SourcesTab {...tabProps} /> },
    { id: 'quality', node: <QualityTab {...tabProps} /> },
    { id: 'catalogs', node: <CatalogsTab {...tabProps} /> },
    { id: 'import', node: <ImportTab {...tabProps} /> },
    { id: 'cloudstream', node: <CloudStreamTab {...tabProps} /> },
    { id: 'stremio', node: <StremioTab {...tabProps} /> },
    { id: 'publisher', node: <PublisherTab {...tabProps} /> },
    { id: 'publish', node: <PublishTab {...tabProps} /> },
  ];

  return (
    <div>
      <header className="app-header">
        <h1>Nuvio Plugin Composer</h1>
        <p>
          <code>{owner}/{repo}</code> için kişisel eklenti derleyici · Ayarlar bu tarayıcıda saklanır · Yayın hedefi{' '}
          <code>{config.repo.targetBranch}</code> dalı
        </p>
      </header>

      <nav className="tabs" role="tablist" aria-label="Bölümler">
        {TAB_LIST.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={active === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setActive(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <main>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
          <span className="pill">
            {baseLoading
              ? 'Temel manifest yükleniyor...'
              : baseManifest
                ? `Temel manifest: ${baseManifest.scrapers?.length || 0} kaynak · v${baseManifest.version || '?'}`
                : 'Temel manifest yüklenmedi'}
          </span>
          <button type="button" className="btn btn-secondary btn-small" onClick={() => void loadBaseManifest()} disabled={baseLoading}>
            Temel manifesti yenile
          </button>
        </div>
        {baseError && (
          <Notice kind="error">
            {baseError}{' '}
            <button type="button" className="btn btn-secondary btn-small" onClick={() => void loadBaseManifest()}>
              Tekrar dene
            </button>
          </Notice>
        )}
        {saveError && <Notice kind="warn">{saveError}</Notice>}

        <div key={epoch}>
          {panels.map((p) => (
            <div key={p.id} id={`panel-${p.id}`} role="tabpanel" aria-labelledby={`tab-${p.id}`} hidden={active !== p.id}>
              {p.node}
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
