# Nuvio Plugin Composer

`k5rs4n/nuvio-tr-mega` mega eklentisini tarayıcıdan kişiselleştiren statik SPA ve **Yayıncı Modu** sunucusu.

- **Kaynaklar:** 146+ scraper'dan istediklerini dahil et, sırala, hariç tut; başka Nuvio eklentilerinden veya tekil JS
  dosyalarından kaynak içe aktar.
- **Kalite:** 4K/1080p/720p öncelik sırası, minimum kalite, sağlayıcı başına sonuç limiti, dublaj/altyazı tercihi. Özel
  kurallar sağlayıcı dosyalarını sarmalayıcı (wrapper) ile sarar; varsayılan kurallarda dosyalar değişmez.
- **Kataloglar:** Mevcut katalogları gizle/yeniden adlandır/sırala; kendi listenden (CSV/TSV/JSON) veya bir siteden
  (regex ile) yeni katalog üret.
- **CloudStream:** İçe aktarılan depolardan özel `repo.json` + `plugins.json` derle; eklentileri seç, yeniden adlandır,
  sırala. `.cs3` adresleri ve hash'leri değişmez.
- **Stremio:** Addonları hem Nuvio sağlayıcısı (katalog + stream) olarak ekle hem de sunucunun barındırdığı özel bir
  Stremio addonunda birleştir.
- **Yayıncı Modu (profiller):** Sunucu, profildeki kaynakları tarar ve yalnızca profilin kalite kurallarına uyan
  stream'leri döner. Nuvio tarafında profil sağlayıcısı sadece sunucuya istek atar.
- **Yayınla:** Tüm çıktılar GitHub Git Data API ile tek commit halinde `custom` dalına yazılır.

## Klasör yapısı

```
composer/
├── src/
│   ├── App.tsx, main.tsx, ui.tsx, QualityFields.tsx, styles.css
│   ├── tabs/            # Kaynaklar, Kalite, Kataloglar, İçe Aktar, CloudStream, Stremio, Yayıncı Modu, Yayınla
│   └── lib/             # Saf TS kütüphaneleri (tarayıcı + test + sunucu ortak)
├── server/              # Yayıncı Modu Node HTTP sunucusu (vm runtime, SSRF koruması, önbellek)
├── tests/               # Vitest (kütüphaneler + sunucu güvenlik/runtime/loader/HTTP)
├── deploy/              # M2 systemd user unit + dağıtım README
└── package.json
```

`src/lib/` modülleri: `types`, `quality`, `wrap`, `config`, `manifest`, `github`, `catalog`, `cs`, `stremio`,
`importers`, `compose`.

## Yerel geliştirme

```bash
cd composer
npm install
npm run dev        # Vite geliştirme sunucusu
npm test           # Vitest (89 test)
npm run typecheck  # tsc --noEmit
npm run build      # dist/ üretir (base: /nuvio-tr-mega/)
npm run server     # Yayıncı sunucusu (varsayılan 127.0.0.1:8787)
```

## Yayınlama akışı

1. Tarayıcıda taslak `localStorage`'da saklanır (`nuvio-composer:draft:v1`, `nuvio-composer:payloads:v1`).
2. **Yayınla** sekmesine GitHub PAT girilir (`nuvio-composer:pat:v1`; yalnızca bu tarayıcıda tutulur, repoya/log'a
   yazılmaz). Fine-grained token için bu depoya **Contents: Read and write** izni yeterlidir.
3. Yayınlama:
   - `main` dalının güncel commit SHA'sı alınır; temel `manifest.json` ve (gerekiyorsa) sarılacak temel sağlayıcı
     dosyaları bu SHA'dan okunur.
   - `composeBundle` tüm çıktıları üretir: `manifest.json`, sarılmış sağlayıcılar, `_custom/catalogs`, Stremio
     sağlayıcıları, `_custom/published/<slug>/manifest.json` + `provider.js`, `_custom/published/_all/manifest.json`,
     `_custom/cs/repo.json` + `plugins.json`, `_custom/config.json`, `_custom/payloads.json`.
   - `publishCounter` bir artırılır; manifest sürümü `<baseVersion><suffix>.<counter>` olur.
   - `publishFiles` blob → tree (`base_tree` = main) → commit (parent = main) → `custom` dalını force-update eder.
     `custom` dalı tamamen uygulamaya aittir; her yayın `main` üzerine yeniden kurulur.
4. **Yayındaki ayarları yükle** butonu `custom` dalındaki `_custom/config.json` + `_custom/payloads.json` dosyalarını
   geri yükler.
5. **Önizleme oluştur** PAT gerektirmez; yalnızca özet, uyarılar ve üretilecek URL'leri gösterir.

## GitHub Pages

`.github/workflows/composer-pages.yml` workflow'u `main` dalına `composer/**` değişikliği geldiğinde test + build yapıp
`composer/dist` klasörünü GitHub Pages'e dağıtır. Depo ayarlarında **Settings → Pages → Build and deployment → Source:
GitHub Actions** seçili olmalıdır. Yayın adresi: `https://k5rs4n.github.io/nuvio-tr-mega/`.

## Yayıncı sunucusu

M2 dağıtımı ve Tailscale Funnel için: [`deploy/README.md`](deploy/README.md).

### Uç noktalar

| Yol | Açıklama |
|-----|----------|
| `GET /health` | Sağlık kontrolü |
| `GET /api/p/<slug>/streams?id=&type=&season=&episode=&token=` | Profil stream taraması |
| `GET /addons/<slug>/<token>/manifest.json` | Özel Stremio addon manifesti |
| `GET /addons/<slug>/<token>/catalog/<type>/<encodedId>.json[/<extra>]` | Kaynak addon katalog proxy'si |
| `GET /addons/<slug>/<token>/stream/<type>/<id>.json` | Kaynak addon stream toplama |

### Ortam değişkenleri

| Değişken | Varsayılan | Açıklama |
|----------|------------|----------|
| `PORT` / `HOST` | `8787` / `127.0.0.1` | Dinleme adresi |
| `REPO_OWNER` / `REPO` / `BRANCH` | `k5rs4n` / `nuvio-tr-mega` / `custom` | Okunan yayın dalı |
| `CONFIG_TTL_SEC` | `60` | `manifest.json` + `_custom/config.json` önbellek süresi |
| `PROVIDER_TTL_SEC` | `300` | Sağlayıcı kaynak dosyası önbellek süresi |
| `PROVIDER_TIMEOUT_MS` | `12000` | Tek sağlayıcı çağrısı için zaman aşımı |
| `RATE_LIMIT` / `RATE_WINDOW_SEC` | `180` / `60` | IP başına kayan pencere istek bütçesi |
| `TRUST_PROXY` | `0` (unit'te `1`) | `X-Forwarded-For` ilk IP'sini kullan |
| `DEBUG_LOGS` | `0` | Kaynak kimliği/sonuç/süre logu (token ve sorgu asla loglanmaz) |
| `TMDB_API_KEY` | boş | Sağlayıcılara `globalThis.TMDB_API_KEY` olarak verilen TMDB v3 anahtarı (repoya yazılmaz; boşsa TMDB metadata isteyen sağlayıcılar sonuç döndürmez) |

### Çalışma zamanı ve güvenlik

- **vm sandbox:** Sağlayıcılar `node:vm` içinde taze bağlamla çalışır; `fetch`, `URL`, `TextDecoder`, `atob`/`btoa`,
  zamanlayıcılar ve kısıtlı `require` (`cheerio`, `crypto-js`) sağlanır. `cheerio` sürümü 1.0.0, `crypto-js` 4.2.0.
  Zamanlayıcılar çağrı sonunda temizlenir; zaman aşımında çağrı `timeout` hatasıyla terk edilir.
- **SSRF koruması:** Tüm giden istekler (sağlayıcı `fetch`'i, Stremio katalog/stream proxy'si) `createGuardedFetch`
  üzerinden gider. Loopback, RFC1918, CGNAT/Tailscale (`100.64.0.0/10`), link-local/metadata (`169.254.169.254`),
  multicast, IPv6 ULA/link-local, IPv4-mapped özel adresler, `localhost`, `.local`, `.ts.net` engellenir; DNS sonucu
  kontrol edilir; yönlendirmeler her adımda yeniden doğrulanır, çapraz host yönlendirmelerinde hassas başlıklar atılır.
- **Erişim kontrolü:** Yalnızca `_custom/config.json`'da tanımlı etkin slug'lar sunulur; token karşılaştırması sabit
  zamanlıdır. Bilinmeyen katalog/kimlik istekleri 404 döner; rastgele URL proxy edilemez.
- **Önbellek:** Yapılandırma TTL + ETag ile yenilenir, ağ hatasında son bilinen iyi anlık görüntü kullanılır. Profil ve
  addon sonuçları `cacheTtlSec` boyunca (in-flight tekilleştirme ile) önbelleğe alınır.
- **Log redaksiyonu:** Log satırları yalnızca `metot rota-etiketi durum süre` içerir; sorgu dizeleri ve token'lar asla
  yazılmaz.

## Bilinen sınırlamalar

- Stremio addonları `tt...` (IMDb) kimliği bekliyorsa Nuvio'nun gönderdiği `tmdbId` ile eşleşmeyebilir; manifestteki
  `idPrefixes` uygulanır (`stremio.ts`). Addon sunucusu CORS başlığı vermelidir.
- Profil kalite kuralları yalnızca daraltıcıdır: global kalite kuralları özel ise sağlayıcılar zaten sarılmıştır;
  profildeki kurallar sunucuda ek olarak uygulanır.
- `custom` dalı depoyla aynı görünürlüktedir; profil/addon token'ları `_custom/config.json` içinde ve yayınlanan
  sağlayıcı URL'lerinde bulunur. Token'lar tahmin edilemez yetenek URL'leri olarak ele alınmalı, sızarsa yenilenmelidir.
- İçe aktarılan büyük payload'lar `localStorage` sınırına takılabilir; bu durumda uyarı gösterilir.
