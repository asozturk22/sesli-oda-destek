# Sesli Oda — Destekçi listesi

Bu depo, Patreon destekçilerini saatte bir okuyup Sesli Oda'nın kullandığı **imzalı** `supporters.json` dosyasını üretir.

- E-postalar **hiçbir yerde yayınlanmaz.** Listede sadece e-postadan türetilmiş açık anahtarlar, seviye ve teşekkür adı (ör. "Ahmet Ö.") bulunur.
- Liste stüdyonun imza anahtarıyla imzalanır; program imzayı doğrular, sahte liste kabul edilmez.
- Seviyeler kalıcıdır: toplam destek $2 → Bronz, $5 → Gümüş, $10 → Altın. Aktif $3+ aylık destek → renkli isim.

## Gizli değerler (Settings → Secrets and variables → Actions)

| Ad | Nereden |
|---|---|
| `SIGN_KEY` | Stüdyonun imza anahtarı (destek-imza-gizli.txt) |
| `PATREON_ACCESS_TOKEN` | Patreon → Clients & API Keys → Creator's Access Token |
| `PATREON_REFRESH_TOKEN` | Aynı sayfa → Creator's Refresh Token |
| `PATREON_CLIENT_ID` | Aynı sayfa → Client ID |
| `PATREON_CLIENT_SECRET` | Aynı sayfa → Client Secret |
| `GH_PAT` | GitHub ince ayarlı erişim anahtarı (bu depo için *Secrets: Read and write*); Patreon anahtarı yenilenince otomatik kaydetmek için |

Bu değerleri **kimseyle paylaşma**, sohbetlere veya ekran görüntülerine koyma.

## Elle çalıştırma
Actions → "Destekçi listesini güncelle" → Run workflow.

## Yerel deneme
```
npm ci
SIGN_KEY=... node sync.mjs --fake fake-members.json
```
