import { useMemo, useState } from 'react';
import { parseListItems } from '../lib/catalog';
import { catalogKey, uniqueSlug } from '../lib/config';
import type { ComposerConfig, CustomCatalog, ListCatalog, ManifestCatalog, ManifestScraper, SiteCatalog } from '../lib/types';
import { Empty, moveInArray, Notice } from '../ui';
import type { TabProps } from './types';

function orderedCatalogs(scraper: ManifestScraper, order: string[]): ManifestCatalog[] {
  const cats = scraper.catalogs || [];
  const positions = new Map<string, number>();
  order.forEach((k, i) => {
    if (k.startsWith(`${scraper.id}::`)) positions.set(k.slice(scraper.id.length + 2), i);
  });
  if (!positions.size) return cats.slice();
  return cats
    .map((c, i) => ({ c, i, p: positions.has(c.id) ? positions.get(c.id)! : Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => (a.p !== b.p ? a.p - b.p : a.i - b.i))
    .map((x) => x.c);
}

function CustomCatalogCard({
  catalog,
  update,
}: {
  catalog: CustomCatalog;
  update: TabProps['update'];
}) {
  const [listText, setListText] = useState(() => JSON.stringify(catalog.kind === 'list' ? catalog.items : [], null, 2));
  const [listError, setListError] = useState<string | null>(null);

  function patch(p: Partial<ListCatalog> | Partial<SiteCatalog>) {
    update((prev) => ({
      ...prev,
      customCatalogs: prev.customCatalogs.map((c) => (c.slug === catalog.slug ? ({ ...c, ...p } as CustomCatalog) : c)),
    }));
  }

  function remove() {
    update((prev) => ({ ...prev, customCatalogs: prev.customCatalogs.filter((c) => c.slug !== catalog.slug) }));
  }

  function applyList() {
    try {
      const items = parseListItems(listText);
      if (!items.length) {
        setListError('Listede en az bir öğe olmalı.');
        return;
      }
      patch({ items } as Partial<ListCatalog>);
      setListError(null);
    } catch (e: any) {
      setListError(`Liste ayrıştırılamadı: ${e?.message || e}`);
    }
  }

  let regexError: string | null = null;
  if (catalog.kind === 'site' && catalog.pattern) {
    try {
      new RegExp(catalog.pattern, catalog.flags || 'g');
    } catch (e: any) {
      regexError = e?.message ? String(e.message) : 'Geçersiz regex';
    }
  }

  return (
    <div className="profile-card">
      <div className="card-head">
        <label className="check">
          <input type="checkbox" checked={catalog.enabled} onChange={(e) => patch({ enabled: e.target.checked })} />
          Etkin
        </label>
        <strong>{catalog.name}</strong>
        <span className="pill pill-accent">{catalog.kind === 'list' ? 'liste' : 'site'}</span>
        <span className="pill">{catalog.slug}</span>
        <button type="button" className="btn btn-danger btn-small" onClick={remove}>
          Sil
        </button>
      </div>

      <div className="row">
        <label className="field">
          <span>Eklenti adı (kaynak adı)</span>
          <input type="text" value={catalog.name} onChange={(e) => patch({ name: e.target.value })} />
        </label>
        <label className="field">
          <span>Katalog adı</span>
          <input type="text" value={catalog.catalogName} onChange={(e) => patch({ catalogName: e.target.value })} />
        </label>
        <label className="field">
          <span>İçerik türü</span>
          <select value={catalog.type} onChange={(e) => patch({ type: e.target.value as 'movie' | 'series' })}>
            <option value="movie">Film (movie)</option>
            <option value="series">Dizi (series)</option>
          </select>
        </label>
      </div>

      {catalog.kind === 'list' ? (
        <div className="spacer">
          <p className="hint">
            Öğeler: <strong>{catalog.items.length}</strong>. JSON dizisi veya CSV/TSV (başlık satırı ile: name/title, year, type,
            poster, description, imdbId, tmdbId, id) düzenleyebilirsin.
          </p>
          <textarea rows={8} value={listText} onChange={(e) => setListText(e.target.value)} spellCheck={false} />
          {listError && <Notice kind="error">{listError}</Notice>}
          <div className="spacer" />
          <button type="button" className="btn btn-secondary btn-small" onClick={applyList}>
            Listeyi uygula
          </button>
        </div>
      ) : (
        <>
          <div className="spacer" />
          <label className="field">
            <span>Sayfa URL şablonu ({"{page}"} sayfa numarasıyla değiştirilir)</span>
            <input
              type="url"
              value={catalog.urlTemplate}
              placeholder="https://ornek.com/filmler?sayfa={page}"
              onChange={(e) => patch({ urlTemplate: e.target.value } as Partial<SiteCatalog>)}
            />
          </label>
          <div className="spacer" />
          <label className="field">
            <span>Regex deseni (adlandırılmış gruplar: title/name, id, url, poster/image, year, description)</span>
            <textarea
              rows={4}
              value={catalog.pattern}
              placeholder={'<a[^>]+href="(?<url>[^"]+)"[^>]*>(?<title>[^<]+)</a>'}
              onChange={(e) => patch({ pattern: e.target.value } as Partial<SiteCatalog>)}
              spellCheck={false}
            />
          </label>
          <div className="spacer" />
          <label className="field">
            <span>Regex bayrakları (ör. gi)</span>
            <input
              type="text"
              value={catalog.flags}
              onChange={(e) => patch({ flags: e.target.value } as Partial<SiteCatalog>)}
              style={{ maxWidth: 140 }}
            />
          </label>
          {regexError ? (
            <Notice kind="error">Regex hatası: {regexError}</Notice>
          ) : (
            <p className="hint">Desen istemcide doğrulanır; çalışma zamanında `g` bayrağı otomatik eklenir.</p>
          )}
        </>
      )}
    </div>
  );
}

export default function CatalogsTab({ config, update, baseManifest }: TabProps) {
  const [query, setQuery] = useState('');

  const scrapersWithCatalogs = useMemo(
    () => (baseManifest?.scrapers || []).filter((s) => Array.isArray(s.catalogs) && s.catalogs.length > 0),
    [baseManifest]
  );
  const q = query.trim().toLowerCase();
  const filtered = scrapersWithCatalogs.filter((s) => {
    if (!q) return true;
    if (`${s.name} ${s.id}`.toLowerCase().includes(q)) return true;
    return (s.catalogs || []).some((c) => `${c.name} ${c.id}`.toLowerCase().includes(q));
  });

  const hidden = new Set(config.catalogs.hidden);
  const rename = config.catalogs.rename || {};

  function moveCatalog(scraper: ManifestScraper, catalogId: string, dir: -1 | 1) {
    const ids = orderedCatalogs(scraper, config.catalogs.order).map((c) => c.id);
    const idx = ids.indexOf(catalogId);
    if (idx < 0) return;
    const nextIds = moveInArray(ids, idx, dir);
    const prefix = `${scraper.id}::`;
    update((prev) => ({
      ...prev,
      catalogs: {
        ...prev.catalogs,
        order: [...prev.catalogs.order.filter((k) => !k.startsWith(prefix)), ...nextIds.map((id) => catalogKey(scraper.id, id))],
      },
    }));
  }

  function setHidden(key: string, hide: boolean) {
    update((prev) => {
      const set = new Set(prev.catalogs.hidden);
      if (hide) set.add(key);
      else set.delete(key);
      return { ...prev, catalogs: { ...prev.catalogs, hidden: Array.from(set) } };
    });
  }

  function setRename(key: string, name: string) {
    update((prev) => {
      const next = { ...prev.catalogs.rename };
      if (name.trim()) next[key] = name;
      else delete next[key];
      return { ...prev, catalogs: { ...prev.catalogs, rename: next } };
    });
  }

  return (
    <section aria-label="Kataloglar">
      <div className="card">
        <h2>Kataloglar</h2>
        <p className="hint">
          Mega eklentideki mevcut katalogları düzenle; kendi listenden veya bir siteden yeni katalog ekle. Stremio
          addonlarından gelen kataloglar Stremio sekmesinde düzenlenir.
        </p>
      </div>

      <div className="card">
        <h3>Mevcut kataloglar</h3>
        {!baseManifest && <Notice kind="warn">Temel manifest yüklenmedi; temel kataloglar listelenemiyor.</Notice>}
        <label className="field">
          <span>Ara (kaynak veya katalog adı)</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Örn. film, popüler, dizi..." />
        </label>
        <div className="spacer" />
        {scrapersWithCatalogs.length === 0 ? (
          <Empty>Temel manifestte katalog tanımlayan kaynak yok.</Empty>
        ) : filtered.length === 0 ? (
          <Empty>Aramaya uyan katalog yok.</Empty>
        ) : (
          filtered.map((scraper) => {
            const cats = orderedCatalogs(scraper, config.catalogs.order);
            return (
              <div className="card" key={scraper.id} style={{ background: 'var(--bg-soft)' }}>
                <h3>
                  {scraper.name} <span className="pill">{scraper.id}</span>
                </h3>
                <div className="list">
                  {cats.map((cat, idx) => {
                    const key = catalogKey(scraper.id, cat.id);
                    const isHidden = hidden.has(key);
                    return (
                      <div className={`list-row ${isHidden ? 'dim' : ''}`} key={cat.id}>
                        <input
                          type="checkbox"
                          checked={!isHidden}
                          aria-label={`${cat.name} görünür`}
                          onChange={(e) => setHidden(key, !e.target.checked)}
                        />
                        <div className="grow">
                          <div className="name">
                            {cat.name || cat.id} <span className="pill">{cat.type}</span>
                          </div>
                          <div className="sub">{cat.id}</div>
                        </div>
                        <input
                          type="text"
                          style={{ maxWidth: 240 }}
                          placeholder="Yeni ad (isteğe bağlı)"
                          aria-label={`${cat.name} yeni ad`}
                          value={rename[key] || ''}
                          onChange={(e) => setRename(key, e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-secondary btn-small"
                          onClick={() => moveCatalog(scraper, cat.id, -1)}
                          disabled={idx === 0}
                          aria-label={`${cat.name} yukarı taşı`}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-small"
                          onClick={() => moveCatalog(scraper, cat.id, 1)}
                          disabled={idx === cats.length - 1}
                          aria-label={`${cat.name} aşağı taşı`}
                        >
                          ↓
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="card">
        <h3>Özel kataloglar ({config.customCatalogs.length})</h3>
        {config.customCatalogs.length === 0 ? (
          <Empty>Henüz özel katalog eklenmedi. Aşağıdaki formlardan kendi listenden veya siteden ekleyebilirsin.</Empty>
        ) : (
          config.customCatalogs.map((cat) => <CustomCatalogCard key={cat.slug} catalog={cat} update={update} />)
        )}
      </div>

      <div className="grid-2">
        <ListCatalogForm config={config} update={update} />
        <SiteCatalogForm config={config} update={update} />
      </div>
    </section>
  );
}

function ListCatalogForm({ config, update }: { config: ComposerConfig; update: TabProps['update'] }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [catalogName, setCatalogName] = useState('');
  const [type, setType] = useState<'movie' | 'series'>('movie');
  const [text, setText] = useState('name,year,type,imdbId,tmdbId\n');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  function add() {
    setOk(null);
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Ad zorunlu.');
      return;
    }
    let items;
    try {
      items = parseListItems(text);
    } catch (e: any) {
      setError(`Liste ayrıştırılamadı: ${e?.message || e}`);
      return;
    }
    if (!items.length) {
      setError('Listede en az bir öğe olmalı. CSV başlık satırı + satırlar veya JSON dizisi kullan.');
      return;
    }
    const existing = config.customCatalogs.map((c) => c.slug);
    const cleanSlug = uniqueSlug(slug.trim() || cleanName, existing);
    const cat: ListCatalog = {
      kind: 'list',
      slug: cleanSlug,
      name: cleanName,
      catalogName: catalogName.trim() || cleanName,
      type,
      items,
      enabled: true,
    };
    update((prev) => ({ ...prev, customCatalogs: [...prev.customCatalogs, cat] }));
    setName('');
    setSlug('');
    setCatalogName('');
    setText('name,year,type,imdbId,tmdbId\n');
    setError(null);
    setOk(`"${cleanName}" eklendi (${items.length} öğe).`);
  }

  return (
    <div className="card">
      <h3>Kendi listemden katalog</h3>
      <p className="hint">CSV/TSV (başlık satırlı) veya JSON dizisi. Örnek: name,year,type,imdbId,tmdbId</p>
      <div className="row">
        <label className="field">
          <span>Ad *</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Klasiklerim" />
        </label>
        <label className="field">
          <span>Slug (boşsa addan üretilir)</span>
          <input type="text" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="klasiklerim" />
        </label>
        <label className="field">
          <span>Katalog adı</span>
          <input type="text" value={catalogName} onChange={(e) => setCatalogName(e.target.value)} placeholder="Klasiklerim" />
        </label>
        <label className="field">
          <span>Tür</span>
          <select value={type} onChange={(e) => setType(e.target.value as 'movie' | 'series')}>
            <option value="movie">Film</option>
            <option value="series">Dizi</option>
          </select>
        </label>
      </div>
      <div className="spacer" />
      <textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      {error && <Notice kind="error">{error}</Notice>}
      {ok && <Notice kind="ok">{ok}</Notice>}
      <div className="spacer" />
      <button type="button" className="btn" onClick={add}>
        Listeyi ekle
      </button>
    </div>
  );
}

function SiteCatalogForm({ config, update }: { config: ComposerConfig; update: TabProps['update'] }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [catalogName, setCatalogName] = useState('');
  const [type, setType] = useState<'movie' | 'series'>('movie');
  const [urlTemplate, setUrlTemplate] = useState('');
  const [pattern, setPattern] = useState('');
  const [flags, setFlags] = useState('gi');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  function add() {
    setOk(null);
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Ad zorunlu.');
      return;
    }
    if (!urlTemplate.trim()) {
      setError('URL şablonu zorunlu.');
      return;
    }
    if (!pattern.trim()) {
      setError('Regex deseni zorunlu.');
      return;
    }
    try {
      new RegExp(pattern, flags || 'g');
    } catch (e: any) {
      setError(`Regex hatası: ${e?.message || e}`);
      return;
    }
    const existing = config.customCatalogs.map((c) => c.slug);
    const cleanSlug = uniqueSlug(slug.trim() || cleanName, existing);
    const cat: SiteCatalog = {
      kind: 'site',
      slug: cleanSlug,
      name: cleanName,
      catalogName: catalogName.trim() || cleanName,
      type,
      urlTemplate: urlTemplate.trim(),
      pattern,
      flags: flags.trim() || 'g',
      enabled: true,
    };
    update((prev) => ({ ...prev, customCatalogs: [...prev.customCatalogs, cat] }));
    setName('');
    setSlug('');
    setCatalogName('');
    setUrlTemplate('');
    setPattern('');
    setFlags('gi');
    setError(null);
    setOk(`"${cleanName}" site kataloğu eklendi.`);
  }

  return (
    <div className="card">
      <h3>Siteden katalog</h3>
      <p className="hint">
        Sayfa HTML'i regex ile ayrıştırılır. Adlandırılmış gruplar kullan: <code>title</code> (veya <code>name</code>),{' '}
        <code>id</code>, <code>url</code>, <code>poster</code> (veya <code>image</code>), <code>year</code>, <code>description</code>.
        URL şablonundaki {'{page}'} sayfa numarasıyla değişir.
      </p>
      <div className="row">
        <label className="field">
          <span>Ad *</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Site Listesi" />
        </label>
        <label className="field">
          <span>Slug (boşsa addan üretilir)</span>
          <input type="text" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="site-listesi" />
        </label>
        <label className="field">
          <span>Katalog adı</span>
          <input type="text" value={catalogName} onChange={(e) => setCatalogName(e.target.value)} />
        </label>
        <label className="field">
          <span>Tür</span>
          <select value={type} onChange={(e) => setType(e.target.value as 'movie' | 'series')}>
            <option value="movie">Film</option>
            <option value="series">Dizi</option>
          </select>
        </label>
      </div>
      <div className="spacer" />
      <label className="field">
        <span>URL şablonu *</span>
        <input type="url" value={urlTemplate} onChange={(e) => setUrlTemplate(e.target.value)} placeholder="https://ornek.com/filmler?sayfa={page}" />
      </label>
      <div className="spacer" />
      <label className="field">
        <span>Regex deseni *</span>
        <textarea
          rows={3}
          value={pattern}
          onChange={(e) => setPattern(e.target.value)}
          placeholder={'<a[^>]+href="(?<url>[^"]+)"[^>]*>(?<title>[^<]+)</a>'}
          spellCheck={false}
        />
      </label>
      <div className="spacer" />
      <label className="field">
        <span>Bayraklar</span>
        <input type="text" value={flags} onChange={(e) => setFlags(e.target.value)} style={{ maxWidth: 140 }} />
      </label>
      {error && <Notice kind="error">{error}</Notice>}
      {ok && <Notice kind="ok">{ok}</Notice>}
      <div className="spacer" />
      <button type="button" className="btn" onClick={add}>
        Site kataloğunu ekle
      </button>
    </div>
  );
}
