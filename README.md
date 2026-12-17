# NuvioTR Mega Plugin

nuviotr.github.io'daki 10 Nuvio plugin'inin tek manifest'te birleştirilmiş hali.
Toplam **146 scraper**.

## Kurulum

Nuvio uygulamasında şu URL'i plugin olarak ekleyin:

`https://raw.githubusercontent.com/k5rs4n/nuvio-tr-mega/main/manifest.json`

## Kaynaklar

| Slug | Plugin | Scraper | Durum |
|------|--------|---------|-------|
| manitux | Manitux Nuvio Eklentileri | 8 | OK |
| izlelan | izlelan Eklentileri | 40 | OK |
| patron | patr0n Eklentileri | 11 | OK |
| wiosinema | Wiojelt WioSinema Eklentileri | 17 | OK |
| wiocinema | Wiojelt WioCinema Eklentileri | 10 | OK |
| dexter | Dexter.pw (justemir84) | 20 | OK |
| jasoelys | Jasoelys | 7 | OK |
| burhanb3 | burhanb3 (Nuvio TR HD) | 7 | OK |
| cvnflix | CVNFlix | 24 | OK |
| tvmatik | TVMatik | 2 | OK |

## Yeniden üretme

```powershell
powershell -ExecutionPolicy Bypass -File "SecondBrain\04-Tools\Build-NuvioMegaPlugin.ps1"
```

Cloudstream pluginleri ve sunucu tabanlı katalog addon'ları bu pakete dahil değildir.