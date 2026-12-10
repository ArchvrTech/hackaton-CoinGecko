# CoinGecko Onchain — Riset Endpoint untuk "Solana New-Pool Scout"

**Proyek:** Solana New-Pool Scout — agen penyaring pool Solana baru (track AI Agents, hackathon Superteam x CoinGecko "Long Tail")
**Tanggal riset:** 2026-12-10 (~05:34–05:36 UTC / 12:34–12:36 WIB), semua panggilan live via `curl`, tanpa API key
**Sumber kit:** https://faint-thicket-5vqq.here.now/KIT.md (Long Tail Builder Kit)
**Hackathon:** build 1–15 Des 2026, submit tutup 15 Des 23:59 UTC; free Analyst key via form https://tally.so/r/4arjxO (tutup 12 Des 23:59 UTC)

---

## 1. Ringkasan eksekutif — yang terbukti jalan TANPA key

| # | Endpoint (public `api.coingecko.com/api/v3`) | Tanpa key? | Keterangan |
|---|---|---|---|
| 1 | `GET /onchain/networks/solana/trending_pools` | ✅ 200 (3/3 percobaan) | 20 pool, field lengkap incl. `pool_created_at`, `reserve_in_usd`, volume, tx |
| 2 | `GET /simple/price?ids=solana&vs_currencies=usd` | ✅ 200 (20/20 rapid) | Harga SOL + 24h change |
| 3 | `GET /coins/markets?vs_currency=usd&ids=solana` | ✅ 200 | Market data SOL |
| 4 | `GET /search/trending` | ✅ 200 | Trending coins (bukan onchain pools) |
| 5 | `GET /onchain/networks/solana/new_pools` | ⚠️ **FLAKY — 401 hampir selalu** | 1× berhasil (200) dari ~8 percobaan; sisanya 401 "Requests without API key are not allowed for this endpoint" |
| 6 | `GET /onchain/networks/solana/pools/{address}` | ❌ 401 | Butuh key |
| 7 | `GET /onchain/networks/solana/pools/multi/{addresses}` | ❌ 401 | Butuh key |
| 8 | `GET /onchain/networks/solana/tokens/{address}` (+`?include=top_pools`) | ❌ 401 | Butuh key |
| 9 | `GET /onchain/networks/solana/tokens/{address}/info` | ❌ 401 | Butuh key (padahal KIT bilang "All") |
| 10 | `GET /onchain/simple/networks/solana/token_price/{addresses}` | ❌ 401 | Butuh key (padahal KIT bilang "All") |
| 11 | `GET /onchain/search/pools?query=...&network=solana` | ❌ 401 | Butuh key |
| 12 | `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | ❌ 401 | Butuh key |
| 13 | `GET /onchain/networks/solana/tokens/{address}/top_holders` | ❌ 401 | Butuh key (KIT: Analyst+) |
| 14 | `GET /onchain/networks` , `/onchain/networks/solana/dexes` | ❌ 401 | Butuh key |
| 15 | `GET /onchain/pools/megafilter` | ❌ 401 | Butuh key (KIT: Analyst+) |
| 16 | `GET /onchain/networks/solana/tokens/{address}/pools` | ❌ 401 | Butuh key |

**Kesimpulan kritis:** klaim KIT "Plan: All" TIDAK sesuai kenyataan di public API tanpa key per 2026-12-10.
Hanya `trending_pools`, `simple/price`, `coins/markets`, `search/trending` yang konsisten 200 tanpa key.
`new_pools` — endpoint inti scout — 401 di ~7 dari 8 percobaan (satu-satunya 200 kemungkinan respons cache Cloudflare yang lolos gate). **Jangan andalkan CoinGecko public tanpa key untuk `new_pools`.**

### Error 401 (verbatim, semua endpoint di atas)
```json
{"status":{"timestamp":"2026-12-10T05:34:49.119Z","error_code":401,
 "error_message":"Requests without API key are not allowed for this endpoint. Sign up for an API plan at: https://www.coingecko.com/en/api/pricing."}}
```

### Rate limit yang diamati
- 20× `simple/price` cepat berturut-turut: semua 200, **tidak ada 429**.
- 10× `trending_pools` cepat: semua 200, tidak ada 429.
- Tidak ada header `x-ratelimit-*` di respons; `Cache-Control: max-age=30, public, must-revalidate, s-maxage=60` pada `trending_pools` (respons ter-cache 30–60 dtk — jangan polling lebih sering dari ~30 dtk; cache `cf-cache-status: HIT` sering muncul).
- Batas resmi public tanpa key (dokumen CoinGecko, tidak diuji sampai kena): ~5–15 calls/min untuk Demo plan; scout harian (sekali sehari + beberapa retry) aman jauh di bawah itu.

---

## 2. Fallback yang TERBUKTI jalan tanpa key: GeckoTerminal API

GeckoTerminal adalah produk onchain CoinGecko — model data **identik** (field sama), base URL beda, **tanpa key sama sekali**.
Base: `https://api.geckoterminal.com/api/v2` — semua endpoint di bawah 200 tanpa key (diuji 2026-12-10).

| Endpoint (GeckoTerminal) | Status | Dipakai untuk |
|---|---|---|
| `GET /networks/solana/new_pools?page=1` | ✅ 200 | **Sumber utama pool baru** (pengganti CG `new_pools`) |
| `GET /networks/solana/trending_pools` | ✅ 200 | Cross-check trending |
| `GET /networks/solana/pools/{address}` | ✅ 200 | Detail pool |
| `GET /networks/solana/pools/multi/{addresses}` | ⚠️ belum diuji live (dokumen: s.d. 30 alamat) | Detail pool batch |
| `GET /networks/solana/tokens/{address}?include=top_pools` | ✅ 200 | Token + top pools |
| `GET /networks/solana/tokens/{address}/info` | ✅ 200 | **Security: mint/freeze authority, holders, GT score, dev** |
| `GET /simple/networks/solana/token_price/{addresses}` | ✅ 200 | Harga token batch |
| `GET /search/pools?query=...&network=solana` | ✅ 200 | Cari pool |
| `GET /networks/solana/pools/{pool}/ohlcv/{timeframe}` | ✅ (dokumen; pola sama — belum diuji live di sesi ini, lihat §6) | Candles |
| `GET /networks/solana/tokens/{address}/pools` | ✅ (dokumen; belum diuji live di sesi ini) | Semua pool suatu token |

> Catatan kepatuhan: GeckoTerminal API publik gratis untuk read; tetap cantumkan atribusi CoinGecko/GeckoTerminal. Untuk submission hackathon, sumber data inti tetap CoinGecko (GeckoTerminal = lini onchain CoinGecko) — dan dengan Analyst key gratis, pindahkan base URL ke `pro-api.coingecko.com` (lihat §5).

---

## 3. Network ID & cara membedakan pool baru vs lama

- **Network ID Solana: `solana`** (dipakai di semua path `/onchain/networks/solana/...` dan `/networks/solana/...`).
- **Wrapped SOL:** `So11111111111111111111111111111111111111112`.
- **Umur pool:** field `attributes.pool_created_at` (ISO 8601 UTC, mis. `"2026-12-10T05:34:15Z"`).
  - "Baru" = `pool_created_at` dalam 24 jam terakhir (scout: filter `now - pool_created_at <= 24h`; untuk brief harian, jendela 24 jam).
  - `new_pools` mengembalikan pool terurut dari yang terbaru: halaman 1 GT pada 05:35 UTC berisi pool berumur <1 menit (newest `05:35:23Z`, oldest di page `05:34:56Z` — ~20 pool/menit di Solana).
  - `trending_pools` TIDAK terurut by umur — ada `pool_created_at` juga tapi isinya pool lama yang lagi ramai (contoh: `2026-12-09T12:10:13Z`, ~17 jam).
- **DEX:** `relationships.dex.data.id` — nilai yang terlihat: `pump-fun`, `pumpswap`, `meteora-damm-v2`, `meteora-dbc`. Filter `pump-fun`/`pumpswap` = mayoritas token baru.
- **Pasangan:** `relationships.base_token.data.id` = `solana_<mint>`, `relationships.quote_token.data.id` — hampir selalu `solana_So111...1112` (SOL).

---

## 4. Contoh respons NYATA (dipotong, field kunci utuh)

Semua sampel lengkap tersimpan di `research/samples/` (file JSON mentah dari panggilan live 2026-12-10 05:36 UTC).

### 4.1 New pools — GeckoTerminal (pengganti CG `new_pools`)
`GET https://api.geckoterminal.com/api/v2/networks/solana/new_pools?page=1` → 200, 20 pool/page
```json
{"data":[{
  "id":"solana_GgDWFMv3nQ8pzz7nytbGAVcNX2sretv5rH7fPf7e4Qhh","type":"pool",
  "attributes":{
    "address":"GgDWFMv3nQ8pzz7nytbGAVcNX2sretv5rH7fPf7e4Qhh",
    "name":"Realty / SOL",
    "pool_created_at":"2026-12-10T05:34:15Z",
    "base_token_price_usd":"0.0000074329457398834355449170625490265176635432112691216694294260853",
    "quote_token_price_usd":"60.948891317494835328872572791329756469532370597",
    "fdv_usd":"5800.605565","market_cap_usd":null,
    "price_change_percentage":{"m5":"0","m15":"0","m30":"0","h1":"0","h6":"0","h24":"0"},
    "transactions":{"m5":{"buys":5,"sells":0,"buyers":5,"sellers":0,"unique_traders":5},
                    "h24":{"buys":5,"sells":0,"buyers":5,"sellers":0,"unique_traders":5}},
    "volume_usd":{"m5":"31.3965127619","h24":"31.3965127619"},
    "reserve_in_usd":"3802.0272865191"},
  "relationships":{
    "base_token":{"data":{"id":"solana_9zvXje9pVTYDy9MpUodJjqtj2fgyaES5V12PyedvRLTY","type":"token"}},
    "quote_token":{"data":{"id":"solana_So11111111111111111111111111111111111111112","type":"token"}},
    "dex":{"data":{"id":"pump-fun","type":"dex"}}}}]}
```
**Field screening dari respons ini:** `pool_created_at` (umur), `reserve_in_usd` (likuiditas — di sini cuma $3.802), `fdv_usd` ($5.800), `volume_usd.h24` + `transactions.h24.buys/sells/unique_traders` (aktivitas & rasio buy/sell), `price_change_percentage` (momentum), `dex.id` (asal launchpad).

### 4.2 New pools — CoinGecko public (SATU-SATUNYA respons 200 yang berhasil)
`GET https://api.coingecko.com/api/v3/onchain/networks/solana/new_pools` → 200 (1 dari ~8 percobaan; sisanya 401)
- Struktur **identik** dengan §4.1 (field sama persis). Contoh pool pertama saat itu: `DAHnCFDG4estgzEaWEHFqnmGftjoG4vbTCUAJ4g533F6`, `base_token_price_usd: 0.0000465...`.
- Jangan jadikan ini jalur utama tanpa key — tidak bisa diandalkan.

### 4.3 Trending pools — CoinGecko public ✅ tanpa key
`GET https://api.coingecko.com/api/v3/onchain/networks/solana/trending_pools` → 200, 20 pool
```json
{"data":[{
  "id":"solana_HdngvFTYVLFETcmv5ND3G3upH4yNR5r6NLyFUJtYD5mo","type":"pool",
  "attributes":{
    "address":"HdngvFTYVLFETcmv5ND3G3upH4yNR5r6NLyFUJtYD5mo",
    "name":"TWO / SOL",
    "pool_created_at":"2026-12-09T12:10:13Z",
    "fdv_usd":"910810.138437813","market_cap_usd":"910810.138437813",
    "base_token_price_usd":"0.00094130497455303203217969675149034918856245802489324138099707228",
    "quote_token_price_usd":"60.863490957634452878875817488099398148325046428",
    "price_change_percentage":{"m5":"2.665","m15":"-7.167","m30":"1.396","h1":"39.126","h6":"20.977","h24":"3420.357"},
    "transactions":{"h24":{"buys":39759,"sells":32670,"buyers":9759,"sellers":8485,"unique_traders":11598}},
    "volume_usd":{"h24":"3210775.04256513"},
    "reserve_in_usd":"74252.5389"},
  "relationships":{
    "base_token":{"data":{"id":"solana_7jHGjfwer6d7eMjvPuHJdxpRxsQk7TDZ7BxVyHEFpump","type":"token"}},
    "quote_token":{"data":{"id":"solana_So11111111111111111111111111111111111111112","type":"token"}},
    "dex":{"data":{"id":"pumpswap","type":"dex"}}}}]}
```
Field sama dengan new_pools. Berguna sebagai cross-check "pool baru yang langsung trending".

### 4.4 Token info — GeckoTerminal ✅ tanpa key (security screening)
`GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/9zvXje9pVTYDy9MpUodJjqtj2fgyaES5V12PyedvRLTY/info` → 200
```json
{"data":{"id":"solana_9zvXje9pVTYDy9MpUodJjqtj2fgyaES5V12PyedvRLTY","type":"token",
 "attributes":{
  "address":"9zvXje9pVTYDy9MpUodJjqtj2fgyaES5V12PyedvRLTY",
  "name":"Realty","symbol":"Realty","decimals":6,
  "image_url":"https://assets.geckoterminal.com/r3xvr2lur7koegrirz5vwzev6d8a",
  "coingecko_coin_id":null,
  "websites":["https://launchonrealty.fun"],
  "twitter_handle":"LaunchOnRealty/status/2130898756178465123",
  "description":"Real-world properties, on-chain markets. Launch tokens backed by real estate on Solana.",
  "gt_score":null,
  "gt_score_details":{"pool":0.0,"transaction":0.0,"creation":0.0,"info":0.0,"holders":0.0},
  "gt_verified":false,
  "categories":["Pump Fun"],"gt_category_ids":["pump-fun"],
  "holders":{"count":null,"distribution_percentage":null,"last_updated":null},
  "mint_authority":"no","freeze_authority":"no",
  "is_honeypot":"unknown","is_nsfw":false,
  "developer_address":"HSNj2TM1yRYJ1zPdYzSgcj6ocjmHHKtGHYCEaop31va3",
  "developer_holding_percentage":"0.0",
  "launchpad_details":{"graduation_percentage":72.0,"completed":false,"completed_at":null,
    "migrated_destination_pool_address":null}}}}
```
**Field security:** `mint_authority` (`"no"` = revoked, aman; `"yes"` = masih bisa mint), `freeze_authority` (sama), `is_honeypot` (`"yes"/"no"/"unknown"`), `holders.count` + `holders.distribution_percentage` (**`null` untuk token sangat baru** — data holder belum terindeks; jangan jadikan `null` = 0), `gt_score` + `gt_score_details` (0.0 semua untuk token baru), `developer_address` + `developer_holding_percentage`, `launchpad_details.graduation_percentage` (pump.fun).
- ⚠️ **CoinGecko `.../tokens/{address}/info` sendiri 401 tanpa key** — field di atas terverifikasi live di GeckoTerminal (backend data sama), bukan di `api.coingecko.com`. Dengan Analyst key, endpoint CG-nya mengembalikan field yang sama (per KIT §2–3).

### 4.5 Token (+ top pools) — GeckoTerminal ✅ tanpa key
`GET https://api.geckoterminal.com/api/v2/networks/solana/tokens/9zvXje9pVTYDy9MpUodJjqtj2fgyaES5V12PyedvRLTY?include=top_pools` → 200
```json
{"data":{"id":"solana_9zvXje9pVTYDy9MpUodJjqtj2fgyaES5V12PyedvRLTY","type":"token",
 "attributes":{"address":"9zvXje9pVTYDy9MpUodJjqtj2fgyaES5V12PyedvRLTY",
  "name":"Realty","symbol":"Realty","decimals":6,
  "total_supply":"1000000000000000.0","normalized_total_supply":"1000000000.0",
  "price_usd":"0.000007861951575","fdv_usd":"7861.951575035",
  "total_reserve_in_usd":null,"volume_usd":{"h24":null},"market_cap_usd":null,
  "launchpad_details":{"graduation_percentage":72.0,"completed":false,"completed_at":null,
   "migrated_destination_pool_address":null}},
 "relationships":{"top_pools":{"data":[{"id":"solana_GgDWFMv3nQ8pzz7nytbGAVcNX2sretv5rH7fPf7e4Qhh","type":"token"}]}}},
 "included":[{ "...pool lengkap seperti §4.1, dengan tambahan field token_price_usd..." }]}
```
**Field screening:** `fdv_usd`, `total_reserve_in_usd` (likuiditas gabungan semua pool), `price_usd`, `normalized_total_supply`, `launchpad_details`.

### 4.6 Harga sederhana — CoinGecko public ✅ tanpa key
`GET https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true` → 200
```json
{"solana":{"usd":60.83,"usd_24h_change":1.9717630847477297}}
```
Dipakai untuk konteks harga SOL di brief (harga quote token). Versi onchain per-token (`/onchain/simple/.../token_price/...`) **401 tanpa key** — pakai GeckoTerminal:
`GET https://api.geckoterminal.com/api/v2/simple/networks/solana/token_price/9zvXje9pVTYDy9MpUodJjqtj2fgyaES5V12PyedvRLTY` → 200
```json
{"data":{"id":"efc7a6f4-cf9d-4d92-855b-f4aae842de24","type":"simple_token_price",
 "attributes":{"token_prices":{"9zvXje9pVTYDy9MpUodJjqtj2fgyaES5V12PyedvRLTY":"0.0000078619515750350117324424506261322162979736213008209987993504916"}}}}
```
Parameter opsional: `include_24hr_change=true`, `include_24hr_vol=true`, `include_market_cap=true`, `include_total_supply=true` (di CG; di GT dukung subset yang sama).

### 4.7 Lainnya (status saja)
- `GET /coins/markets?vs_currency=usd&ids=solana&price_change_percentage=24h` → 200: `current_price: 60.82`, `market_cap: 36125661453`, `market_cap_rank: 7`, `price_change_24h: 1.18`, dst.
- `GET /search/trending` → 200 (coins trending, bukan pools — kurang relevan untuk scout).
- `GET /onchain/networks/solana/pools/{address}` (GT) → 200; `GET /search/pools?query=SOL&network=solana` (GT) → 200. Keduanya 401 di CG tanpa key.

---

## 5. Rekomendasi arsitektur scout (kode tetap jalan tanpa key)

**Prinsip:** satu client dengan `base_url` yang bisa diganti; semua logika screening memakai field yang ada di KEDUA API (model respons identik).

```
Mode A (tanpa key — default, selalu jalan):
  base = https://api.geckoterminal.com/api/v2
  1. GET /networks/solana/new_pools?page=1..N   -> kandidat pool baru
  2. GET /networks/solana/tokens/{mint}/info    -> security screen (mint/freeze/honeypot/holders/dev)
  3. GET /networks/solana/tokens/{mint}?include=top_pools -> FDV, likuiditas total
  4. GET /simple/networks/solana/token_price/{mints}      -> harga batch (s.d. 30 alamat/request)
  5. Cross-check: GET https://api.coingecko.com/api/v3/onchain/networks/solana/trending_pools
     + GET /simple/price?ids=solana (harga SOL untuk konteks brief)

Mode B (dengan Analyst key gratis dari form hackathon — kalau key sudah didapat):
  base = https://pro-api.coingecko.com/api/v3
  header: x-cg-pro-api-key: $COINGECKO_API_KEY   (jangan hardcode; .env saja)
  1. GET /onchain/networks/solana/new_pools      -> sama, tapi resmi dari CG
  2. + GET /onchain/pools/megafilter?networks=solana&checks=good_gt_score&... -> screening server-side
     (KIT: no_honeypot TIDAK didukung di Solana; pakai checks=good_gt_score + token info)
  3. + GET /onchain/networks/solana/tokens/{mint}/top_holders -> konsentrasi top holder
  4. + GET /onchain/networks/solana/tokens/{mint}/top_traders, /holders_chart
  5. + GET /news, /insights (Analyst+) untuk konteks narasi brief (resep market-agent di KIT §4)
  Fallback otomatis: kalau Mode B 401/429 → pindah ke Mode A (GeckoTerminal) untuk endpoint yang sama.
```

**Aturan screening awal yang bisa diimplementasi dari field terverifikasi (tanpa key):**
- Umur: `pool_created_at` ≤ 24 jam.
- Likuiditas: `reserve_in_usd` ≥ ambang (mis. $5.000 — sesuaikan; pool baru pump.fun tipikal $3–10 rb di menit pertama).
- Aktivitas: `transactions.h24.unique_traders` ≥ 50 dan `buys > sells` (atau rasio buy ≥ 55%).
- FDV: `fdv_usd` dalam band (mis. $10 rb–$5 jt) untuk membuang dust & token raksasa.
- Security (dari token info): `mint_authority == "no"`, `freeze_authority == "no"`, `is_honeypot != "yes"`; `holders.count` kalau tidak null.
- Skor & label (BUY/WATCH/AVOID) adalah komputasi scout sendiri — KIT §5: "Any scores, labels or trading decisions you compute are yours, not Coingecko fields. Say so in the UI."
- **Tidak ada rekomendasi trading / ajakan beli** — brief berisi fakta + skor internal + link verifikasi.

**Polling:** sekali sehari untuk brief + (opsional) tiap 30–60 mnt untuk kandidat; hormati `Cache-Control: max-age=30` dan backoff eksponensial kalau 429.

---

## 6. Yang BELUM terverifikasi (jangan diasumsikan)

1. **Respons body endpoint CG yang 401** (`pools/{address}`, `tokens/{address}`, `tokens/{address}/info`, `token_price`, `search/pools`, `ohlcv`, `top_holders`, `megafilter`): struktur field-nya diasumsikan sama dengan GeckoTerminal (didukung KIT + docs "Querying Onchain Data"), tapi **belum pernah terlihat langsung** dari `api.coingecko.com` di sesi ini. Verifikasi ulang begitu Analyst key didapat (Mode B).
2. **GeckoTerminal `ohlcv` dan `tokens/{address}/pools`**: hanya terverifikasi dari dokumentasi/panduan pihak ketiga, belum dipanggil live di sesi ini (pola URL sama, risiko rendah).
3. **`top_holders` / `holders_chart` / `top_traders` di GeckoTerminal publik**: tidak tercantum sebagai endpoint publik GT; kemungkinan hanya ada di CG Pro (Analyst+). Jangan andalkan tanpa key — holder concentration tanpa key hanya dari `token info.holders` (yang sering `null` untuk token baru).
4. **Rate limit angka pasti** (calls/min) untuk public tanpa key & untuk GT publik: tidak ada 429 yang teramati dalam ~30 panggilan cepat; angka resmi tidak diuji sampai kena. Implementasikan backoff + cache.
5. **Flakiness `new_pools` CG**: 1× 200 dari ~8 percobaan — penyebab pasti (cache edge vs gate inkonsisten) tidak diketahui. Anggap endpoint ini butuh key.
6. **Plan mapping KIT vs realita**: KIT menandai banyak endpoint "All" yang nyatanya 401 tanpa key — kemungkinan "All" di KIT berarti "semua plan BERBAYAR/Demo dengan key", bukan "tanpa key". Untuk submission, andalkan Mode A (GT) + Mode B (Analyst key).

---

## 7. Atribusi & link sumber data

- Panduan atribusi: https://brand.coingecko.com/resources/attribution-guide (KIT §5 — cantumkan "Data by CoinGecko" di setiap tampilan data).
- Link per pool: `https://www.geckoterminal.com/solana/pools/<pool_address>`
- Link per token: `https://www.geckoterminal.com/solana/tokens/<token_address>`
- Link per coin (kalau ada `coingecko_coin_id`): `https://www.coingecko.com/en/coins/<id>`
- Dokumen acuan: https://docs.coingecko.com/reference/endpoint-overview, https://docs.coingecko.com/docs/querying-onchain-data, https://www.geckoterminal.com/dex-api
- Hackathon: https://superteam.fun/earn/hackathon/long-tail · KIT: https://faint-thicket-5vqq.here.now/KIT.md

## 8. Catatan dari KIT yang relevan untuk track AI Agents

- Resep referensi AI Agents (`market-agent`): agen pasar 24/7 — news + insights + movers dikaitkan ke holdings via `related_coin_ids`; pergerakan harga sejak headline via market chart range. "Every number in the brief comes from a tool call." Scout ini mengikuti pola yang sama: setiap angka di brief harian harus berasal dari panggilan API di atas, bukan karangan.
- KIT §2: `no_honeypot` tidak didukung di Solana → pakai `checks=good_gt_score` (megafilter, Analyst+) + token info (`mint_authority`, `freeze_authority`, holder distribution).
- KIT §5: data CoinGecko harus jadi bagian inti produk; proyek harus memakai Solana (di sini: data onchain Solana); README wajib ada setup, `env.example`, "How Coingecko API is used", "How Solana is used", 2–4 screenshot; jangan bocorkan key di client code (key bocor = diskualifikasi).

## Lampiran: file sampel mentah
- `research/samples/cg-trending-pools.json` — CoinGecko `trending_pools` (200, tanpa key)
- `research/samples/gt-new-pools.json` — GeckoTerminal `new_pools` p.1 (200, tanpa key)
- `research/samples/gt-token-info.json` — GeckoTerminal token info Realty (200, tanpa key)
- `research/samples/gt-token.json` — GeckoTerminal token + top_pools (200, tanpa key)
- `research/samples/cg-simple-price.json` — CoinGecko `simple/price` SOL (200, tanpa key)
