# Yayıncı Modu Sunucusu — M2 Dağıtımı

Sunucu (`composer/server/`) Node 22+ ile çalışır ve varsayılan olarak yalnızca `127.0.0.1:8787` üzerini dinler; dışarıya
Tailscale Funnel, Cloudflare tüneli veya `HOST=0.0.0.0` ile tailnet üzerinden açılır. Yayınlanan veriler `custom` dalındaki `manifest.json` ve `_custom/config.json` dosyalarından okunur;
bu yüzden Composer'dan yayın yaptıktan sonra sunucuyu yeniden başlatmak gerekmez (TTL kadar sonra yenilenir).

## Ön koşullar (M2: `ssh server`)

- Node 22+ (`node` PATH'te olmalı; unit `ExecStart=/usr/bin/env node` kullanır).
- Depo kopyası: `~/nuvio-tr-mega` (farklıysa `WorkingDirectory` ve `ExecStart` yollarını güncelle).
- Bağımlılıklar: `cd ~/nuvio-tr-mega/composer && npm ci`.
- Tailscale Funnel, Tailscale admin konsolunda düğüm (node) için etkinleştirilmiş olmalı (Funnel node attribute).

## Kurulum

```bash
mkdir -p ~/.config/systemd/user
cp ~/nuvio-tr-mega/composer/deploy/nuvio-composer-publisher.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now nuvio-composer-publisher.service
loginctl enable-linger "$USER"
```

Durum ve loglar:

```bash
systemctl --user status nuvio-composer-publisher.service
journalctl --user -u nuvio-composer-publisher.service -f
curl -sS http://127.0.0.1:8787/health
```

Beklenen yanıt: `{"ok":true,"service":"nuvio-plugin-composer-publisher"}`.

## İsteğe bağlı ortam değişkenleri

`~/.config/nuvio-composer-publisher.env` (izinler `chmod 600`; sır içermez, yalnızca ayar):

```dotenv
RATE_LIMIT=180
RATE_WINDOW_SEC=60
PROVIDER_TIMEOUT_MS=12000
CONFIG_TTL_SEC=60
PROVIDER_TTL_SEC=300
DEBUG_LOGS=0
TMDB_API_KEY=<TMDB v3 anahtarı>
```

`TMDB_API_KEY` gizli bilgidir; repoya/commit'e yazılmaz, yalnızca bu `chmod 600` dosyada tutulur ve
sağlayıcı sandbox'ına `globalThis.TMDB_API_KEY` olarak verilir. Boşsa TMDB metadata'sına ihtiyaç
duyan sağlayıcılar stream döndürmez.

`DEBUG_LOGS=1` yalnızca kaynak kimliği/sonuç sayısı/süre basar; token veya sorgu dizesi asla loglanmaz.

## Tailscale Funnel

```bash
tailscale funnel --bg 8787
tailscale funnel status
```

Kurulu Tailscale sürümüne göre komut `tailscale funnel --bg http://127.0.0.1:8787` biçiminde de olabilir;
`tailscale funnel --help` çıktısına bak. Funnel adresi `https://m2.<tailnet>.ts.net` biçimindedir. Bu adresi
Composer'da **Yayıncı Modu → Yayıncı sunucusu adresi** alanına yaz (sonda `/` olmadan).

Doğrulama:

```bash
curl -sS https://m2.<tailnet>.ts.net/health
```

Funnel'ı kapatmak için: `tailscale funnel reset`.

## Güncelleme

```bash
cd ~/nuvio-tr-mega
git pull --ff-only
cd composer
npm ci          # yalnızca package-lock.json değiştiyse gerekli
systemctl --user restart nuvio-composer-publisher.service
```

## Uç noktalar

| Yol | Açıklama |
|-----|----------|
| `GET /health` | Sağlık kontrolü |
| `GET /api/p/<slug>/streams?id=&type=&season=&episode=&token=` | Profil stream taraması (sunucu tarafı sağlayıcı çalıştırma + kalite süzme) |
| `GET /addons/<slug>/<token>/manifest.json` | Özel Stremio addon manifesti |
| `GET /addons/<slug>/<token>/catalog/<type>/<encodedId>.json[/<extra>]` | Yapılandırılmış kaynak addon katalog proxy'si |
| `GET /addons/<slug>/<token>/stream/<type>/<id>.json` | Yapılandırılmış kaynak addon stream toplama |

Yalnızca `_custom/config.json` içinde tanımlı, etkin slug'lar ve geçerli token'lar sunulur. Rastgele URL proxy'si yoktur.

## Güvenlik notları

- Varsayılan olarak sunucu yalnızca `127.0.0.1` dinler; dış erişim Funnel/tünel üzerindendir. `TRUST_PROXY=1` yalnızca
  bir proxy arkasında anlamlıdır.
- Tailnet içinden doğrudan erişim gerekiyorsa `HOST=0.0.0.0` (tüm arayüzler) veya `HOST=100.x.y.z` (yalnızca Tailscale
  arayüzü) ayarla; bu durumda `http://<tailscale-ip>:8787` tailnet'teki tüm cihazlardan (PC dahil) çalışır ve root
  gerekmez. İnternete açık değildir; yalnızca tailnet üyeleri erişebilir. SSH port-forward alternatifi:
  `ssh -N -L 8787:127.0.0.1:8787 user@host` → `http://127.0.0.1:8787`.
- Cloudflare Quick Tunnel kullanılıyorsa URL her `cloudflared` yeniden başlatmasında değişir; `custom` dalındaki
  `serverBase`'i güncel tutmak için `nuvio-composer-sync-server-base.timer` (2 dk) + `nuvio-composer-sync-server-base.sh`
  kullanılabilir. Karşılaştırma raw CDN yerine GitHub API üzerinden yapılmalıdır; aksi halde cache nedeniyle her turda
  yeniden yayın (sayaç artışı) olur.
- Sağlayıcı kodu `node:vm` bağlamında çalışır; giden tüm HTTP istekleri SSRF korumasından geçer (loopback, özel ağ,
  CGNAT/Tailscale `100.64.0.0/10`, link-local/metadata, `.ts.net`, `.local` ve benzeri adresler engellenir; yönlendirmeler
  her adımda yeniden doğrulanır).
- Profil ve addon token'ları `custom` dalındaki `_custom/config.json` içinde yer alır; depo herkese açıksa bu token'lar
  tahmin edilemez yetenek (capability) URL'leri gibi davranır. Token'ı bilen herkes ilgili profili/addonu kullanabilir;
  sızarsa Composer'dan **Yenile** ile değiştirip yeniden yayınla.
- İstek başına IP tabanlı kayan pencere hız sınırı uygulanır; aşımda `429` + `Retry-After` döner.
- Sunucu yalnızca genel GitHub raw içeriğini okur; GitHub token'ı gerektirmez.
