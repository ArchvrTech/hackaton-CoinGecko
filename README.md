# 🔭 Solana New-Pool Scout

An autonomous agent that screens **new Solana pools** with live CoinGecko onchain data and publishes a **daily brief** — to Telegram, a small web dashboard, and Markdown/JSON files.

It fetches the newest Solana pools, runs each one through a two-tier screen (a strict "vetted" check and a lighter "watchlist" check for minutes-old pools), and writes a brief where **every number comes from a live API call — nothing is invented**. Unknown values are recorded as `unknown`, never guessed.

Built for the **Superteam × CoinGecko "Long Tail" hackathon** (AI Agents track), 1–15 December 2026.

> **Not investment advice.** Every pool in a brief links to its CoinGecko/GeckoTerminal page and Solscan so you can verify it yourself before acting.

---

## Screenshots

Dashboard showing the live brief generated 2026-12-10 05:49 UTC (16 pools screened: 1 vetted, 2 to watch, 13 rejected):

![Dashboard — top of the daily brief, with the vetted TWO / SOL card](screenshots/dashboard.png)

Full page — vetted card, both watchlist cards (COOK / USDC, CCAT / WBTC), and rejected pools with their reasons:

![Dashboard — vetted, watchlist and rejected cards](screenshots/dashboard-vetted.png)

---

## Quickstart

**Requirements:** Node.js **>= 20** (the repo declares `"engines": { "node": ">=20" }`). No other setup, no database, no build step.

```bash
git clone <this repo>
cd superteam-longtail-scout
npm install

# 1. Generate a brief (live run, ~1 minute — see "How a run works" below)
npm run scout

# 2. View it on the dashboard
npm run dev
# open http://localhost:3000
```

That is the whole setup. With no `.env` at all the scout runs in **Mode A** (see below) and produces a real brief — the screenshots above were generated exactly this way.

### Other commands

| Command | What it does |
|---|---|
| `npm run scout` | Run one screening pass; writes `briefs/<timestamp>.json` + `.md` and updates `briefs/latest.json`; sends Telegram if configured |
| `npm run dev` | Start the dashboard server on `http://localhost:3000` |
| `npm run build` | Compile TypeScript to `dist/` (`tsc`) |
| `npm run typecheck` | `tsc --noEmit` |

---

## Configuration (`.env`)

Copy `.env.example` to `.env` and fill in what you need. **Every variable is optional** — the scout runs with none of them set. Never commit a real key; `.env` is not part of the repo.

```bash
cp .env.example .env
```

| Variable | Default | What it does |
|---|---|---|
| `COINGECKO_API_KEY` | *(empty)* | CoinGecko Analyst/Pro key. Empty → **Mode A** (GeckoTerminal, no key). Set → **Mode B** (CoinGecko Pro API) with automatic fallback to Mode A on 401/403. The key is never logged. |
| `TELEGRAM_BOT_TOKEN` | *(empty)* | Telegram bot token. Empty → the brief is still written to `briefs/` and the dashboard; it just isn't sent anywhere. |
| `TELEGRAM_CHAT_ID` | *(empty)* | Chat/channel the brief is sent to. |
| `MIN_LIQUIDITY_USD` | `10000` | Minimum liquidity (USD) for the vetted tier. |
| `MIN_POOL_AGE_HOURS` | `1` | Minimum pool age (hours) for the vetted tier. |
| `MAX_TOP10_HOLDER_PCT` | `50` | Maximum top-10 holder share (%) in both tiers (when the data is indexed). |
| `PORT` | `3000` | Dashboard port. |

---

## How a run works

`npm run scout` (`src/scout.ts`) does one pass:

1. **Fetch candidates** — the 20 newest Solana pools (`new_pools`, page 1) and the 20 trending Solana pools (`trending_pools`), in parallel.
2. **Enrich** — for the 8 newest and the top 8 trending pools, fetch token security info (`tokens/{address}/info`): mint/freeze authority, honeypot flag, holder distribution, GT score, developer holding. Only 8 + 8 are enriched per run as a rate-limit budget; the brief notes how many candidates were skipped.
3. **Screen** — two tiers (see below).
4. **Write the brief** — `briefs/YYYY-MM-DD-HHMM.json`, the same timestamp as `.md`, and `briefs/latest.json` (what the dashboard reads).
5. **Send Telegram** (optional, never fails the run) — a short HTML message with the top 5 vetted and top 3 watchlist pools, each linked to its source.
6. **Print a summary** to stdout.

A run takes roughly a minute: the client waits ≥ 1 s between API calls and retries 429/5xx responses (see "Limitations").

### Example output

Latest verified live run, **2026-12-10 05:49 UTC** (`briefs/2026-12-10-0549.md`, also the brief in the screenshots):

```
Screened: 16 pools — 1 vetted, 2 to watch, 13 rejected.
Vetted: TWO / SOL — liquidity $70,388, 24h volume $3,227,720,
        11,651 unique traders, FDV $813,834, mint + freeze revoked.
Watch:  COOK / USDC ($1,293 liq), CCAT / WBTC ($2,504 liq) — minutes old,
        security-clean, too new to vet.
```

An earlier run the same morning (`briefs/2026-12-10-0547.md`) screened 16 pools with 1 vetted, 6 to watch, 9 rejected — the same vetted pool (TWO / SOL), different fresh-pool churn, which is expected: Solana mints ~20 new pools a minute.

---

## How the screening works

Two tiers, because a pool that is minutes old has no trading history to judge yet.

### Tier 1 — Vetted (full strict screen)

Applied to trending pools. **All** of these must hold:

| Check | Rule |
|---|---|
| Age | Pool is **1–24 hours old** (`pool_created_at`). Younger = no signal yet; older = no longer "new". |
| Liquidity | `reserve_in_usd` ≥ `MIN_LIQUIDITY_USD` (default **$10,000**) |
| Activity | **≥ 50 unique traders** in 24h and a **buy ratio ≥ 55%** (buys / (buys + sells)) |
| FDV band | `fdv_usd` (falling back to `market_cap_usd`) within **$10,000 – $5,000,000** — drops dust and giants |
| Security | Mint authority **revoked**, freeze authority **revoked**, **not flagged as honeypot**, top-10 holders **≤ `MAX_TOP10_HOLDER_PCT`%** (default 50%) |

### Tier 2 — Watchlist (security-only screen)

Applied to the newest pools. A minutes-old pool cannot have $10k liquidity or 50 traders yet, so this tier only asks:

- Liquidity ≥ **$1,000**, and
- the same security checks as above (mint/freeze revoked, not a honeypot, top-10 ≤ 50% when indexed).

A watchlist pass means **"worth watching", not vetted** — the brief, the dashboard badge ("👁 WATCH — fresh, not vetted"), and the Telegram message all say so.

### How "unknown" is handled

The screen never invents a value. If a field is missing, the pool's reasons list records it as a `note: … (unknown)` — e.g. `note: top-10 holder share not yet indexed (unknown)`, `note: honeypot status unknown`. A missing value only **fails** a check when that check cannot be evaluated without it (age, liquidity, trades). A missing value never silently counts as a pass: e.g. an "unknown" honeypot status is a note, while a `"yes"` honeypot flag is a fail. All verdicts and labels are computed by this scout, not CoinGecko fields — the brief says so.

---

## How CoinGecko API is used

The client is `src/coingecko.ts`. It is **dual-mode**:

- **Mode A — no key (default).** [GeckoTerminal](https://www.geckoterminal.com/dex-api), `api.geckoterminal.com/api/v2` — CoinGecko's onchain product, same data model as the CoinGecko onchain endpoints, no key needed. This is what every verified run so far used, because the public CoinGecko `new_pools` endpoint returns **401 without a key ~7 times out of 8** (verified live 2026-12-10; see `research/coingecko-endpoints.md` §1).
- **Mode B — with `COINGECKO_API_KEY`.** CoinGecko Pro API, `pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`. Pro/Analyst keys are served from `pro-api`, not `api.coingecko.com`. On 401/403 the client **falls back to Mode A automatically** for the same logical request.

Both modes return the same normalised shape (`PoolData` / `TokenInfo`), so screening logic is identical either way.

Endpoints used by the scout:

| Endpoint | Used for |
|---|---|
| `GET /networks/solana/new_pools?page=1` (Mode A) / `GET /onchain/networks/solana/new_pools` (Mode B) | Newest Solana pools, newest first (20/page) — the fresh-pool stream |
| `GET /networks/solana/trending_pools` (A) / `GET /onchain/networks/solana/trending_pools` (B) | Trending Solana pools — the vetted-pool stream |
| `GET /networks/solana/tokens/{address}/info` (A) / `GET /onchain/networks/solana/tokens/{address}/info` (B) | Security: mint/freeze authority, honeypot flag, holder count + top-10 distribution, GT score, developer holding |
| `GET /networks/solana/pools/{address}` (A) / `GET /onchain/networks/solana/pools/{address}` (B) | Single-pool detail — implemented in the client (`getPool`); the current scout flow gets its pool data from the two list endpoints, so it is not called per run |

The research behind these choices — live `curl` probes of every endpoint with and without a key, raw sample responses, and the architecture recommendation — is in `research/coingecko-endpoints.md` (and `research/samples/`).

**Attribution:** "Data by CoinGecko" appears in the dashboard header, at the foot of every Markdown brief, and in every Telegram message. Every pool links to its CoinGecko/GeckoTerminal pool page (`coingecko_url` in the JSON brief), and per-token GeckoTerminal pages are used as the token source in both modes.

---

## How Solana is used

- **Network:** all data is Solana onchain data — network id `solana` in every API path, pool/token addresses are Solana addresses (base58 mints and pool accounts).
- **Per-pool verification links:** every pool card in the dashboard and every pool in the brief links to its **Solscan** account page (`https://solscan.io/account/<pool_address>`) next to its CoinGecko pool page, so any figure can be checked against the chain.
- **Quote token:** pools are almost always quoted in SOL (wrapped SOL `So11111111111111111111111111111111111111112`); the brief shows the pair as e.g. `TWO / SOL`.

**Honest scope:** this is a read-only data agent. There is **no wallet connection, no signing, and no on-chain transaction** anywhere in the code — the Solana integration is onchain data + Solscan links. Nothing here buys, sells, or moves funds.

---

## Repository layout

```
.
├── README.md                 # this file
├── package.json              # scripts: scout / dev / build / typecheck (Node >= 20)
├── .env.example              # all env vars, with empty placeholders (no real keys)
├── tsconfig.json
├── src/
│   ├── scout.ts              # orchestration: fetch → enrich → screen → brief → Telegram
│   ├── coingecko.ts          # dual-mode CoinGecko/GeckoTerminal client + parsing
│   ├── screen.ts             # the two screening tiers (vetted + watchlist)
│   ├── brief.ts              # brief schema + Markdown / Telegram renderers
│   ├── telegram.ts           # optional Telegram send (Bot API sendMessage)
│   ├── server.ts             # zero-dependency dashboard server (node:http)
│   └── config.ts             # env vars + minimal .env loader, thresholds
├── public/
│   └── index.html            # dashboard (fetches /api/latest, renders cards)
├── briefs/
│   ├── latest.json           # newest brief — what the dashboard shows
│   ├── 2026-12-10-0549.json  # verified live run (1 vetted, 2 watch, 13 rejected)
│   ├── 2026-12-10-0549.md
│   ├── 2026-12-10-0547.json  # earlier live run the same morning
│   └── 2026-12-10-0547.md
├── research/
│   ├── coingecko-endpoints.md  # live endpoint research (what works without a key)
│   └── samples/              # raw JSON responses from the live probes
└── screenshots/
    ├── dashboard.png         # dashboard, top of the live brief
    └── dashboard-vetted.png  # dashboard, vetted + watchlist + rejected cards
```

The dashboard server (`src/server.ts`) is deliberately tiny: it serves `public/` plus two JSON endpoints — `GET /api/latest` (newest brief, 404 with a hint to run `npm run scout` if none exists) and `GET /api/briefs` (list of brief files, newest first).

---

## Scheduling the daily brief

The scout is a one-shot command, so any scheduler works. Example — run it every day at 06:00 UTC and keep the dashboard server running separately:

```cron
# daily brief (writes briefs/, sends Telegram if configured)
0 6 * * * cd /path/to/superteam-longtail-scout && npm run scout >> /var/log/scout.log 2>&1

# dashboard (run once, e.g. via systemd / pm2 / tmux — not cron)
npm run dev
```

The dashboard always shows `briefs/latest.json`, so it picks up each new brief without a restart.

---

## Limitations (honest)

- **Mode B is not yet verified live.** The free Analyst API key was requested via the hackathon form and is being delivered by email; it had **not arrived** when this README was written, so every run so far is Mode A (GeckoTerminal). The Mode B code path (Pro base URL, `x-cg-pro-api-key` header, 401/403 fallback) is implemented and typechecks, but its live behaviour against `pro-api.coingecko.com` is untested.
- **Telegram is untested with a real token.** The sender (`src/telegram.ts`) is a plain Bot API `sendMessage` call and logs clearly when unconfigured, but no message has been sent to a real chat yet.
- **Public-API rate limits are real.** During the verified 05:49 UTC run, GeckoTerminal returned **HTTP 429 on 3 of the 16 token/info calls** despite the ≥ 1 s gap between requests. The client retries 429/5xx up to 2 times (10 s, then 20 s, or the `Retry-After` header) instead of failing the enrichment outright — all three retries succeeded — but a run can take a couple of minutes under load, and a pool whose enrichment ultimately fails is screened with its security checks skipped and noted as such.
- **Very new pools often have no data yet.** In the 05:49 run, 5 of the 8 freshest pools returned no `reserve_in_usd` at all and failed the watchlist floor as "liquidity unknown". That is the API's reality for seconds-old pools, not a bug — and it is why the watchlist tier exists separately from the vetted tier.
- **Unknowns stay unknown.** Holder data for very new tokens is frequently `null` (not yet indexed); the honeypot flag is often `"unknown"`. These are reported as notes, never treated as 0 or as "clean".
- **Only 8 + 8 pools are enriched per run** (rate-limit budget). The brief says how many returned candidates were not screened.
- **Coverage:** only Solana (`solana` network), only page 1 of `new_pools` and the top trending pools. No historical backfill, no price alerts, no trading.

---

## Verification (done while writing this README)

- `npx tsc --noEmit` — clean.
- `npm install` — up to date, no errors.
- `npm run scout` — live run 2026-12-10 05:49 UTC, exit 0: fetched 20 new + 20 trending pools, screened 16, wrote `briefs/2026-12-10-0549.json` + `.md`, updated `latest.json`. Telegram skipped (not configured). Three 429s on token/info, all recovered by retry.
- `npm run dev` + `curl http://localhost:3000/api/latest` — **200**, returning the 0549 brief. (Note: a dev server from an earlier session was already listening on port 3000 when this was verified, so a second `npm run dev` correctly failed with `EADDRINUSE` — the running server is the same command serving the same repo.)
- Screenshots above were taken with headless Chromium against that live server and visually checked: they show the real 0549 brief (16 screened, 1 vetted TWO / SOL, 2 watch, 13 rejected), not fixtures.

---

## License

Private hackathon submission — not licensed for reuse. Data by [CoinGecko](https://www.coingecko.com/).
