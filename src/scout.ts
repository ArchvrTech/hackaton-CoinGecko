// Scout orchestration (two streams):
//   - FRESH: newest pools (page 1) -> security-only screen -> watchlist.
//     Minutes-old pools have no trading history, so a full pass is impossible;
//     the watchlist only asks for some liquidity + clean security.
//   - VETTED: trending pools -> full strict screen (age 1-24h, liquidity,
//     traders, buy ratio, FDV band, security).
//   -> write brief (JSON + latest.json + Markdown) -> send Telegram
//   (optional; never fails the run) -> print a summary.
// Every number in the brief comes from a live API call, never invented.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import {
  getNewPools,
  getTrendingPools,
  getTokenInfo,
  getApiMode,
  getSourceLabel,
  type PoolData,
  type TokenInfo,
} from "./coingecko.js";
import { screenPool, screenFresh } from "./screen.js";
import {
  buildBrief,
  toPoolResult,
  renderMarkdown,
  renderTelegram,
  type Brief,
  type PoolResult,
} from "./brief.js";
import { sendTelegram } from "./telegram.js";

const ENRICH_FRESH = 8;
const ENRICH_TRENDING = 8;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const briefsDir = join(root, "briefs");

function stamp(d: Date): string {
  const iso = d.toISOString(); // 2026-12-10T05:41:00.000Z
  return `${iso.slice(0, 10)}-${iso.slice(11, 13)}${iso.slice(14, 16)}`;
}

async function enrich(pool: PoolData, notes: string[]): Promise<TokenInfo | null> {
  let info: TokenInfo | null = null;
  try {
    info = pool.baseMint ? await getTokenInfo(pool.baseMint) : null;
  } catch (err) {
    console.error(`[scout] token info failed for ${pool.baseMint}: ${(err as Error).message}`);
  }
  if (info === null) {
    notes.push(`Token info unavailable for ${pool.baseSymbol} (${pool.baseMint || "unknown mint"}) — security checks skipped for that pool.`);
  }
  return info;
}

async function main(): Promise<void> {
  const mode = getApiMode();
  console.log(`[scout] mode: ${mode} (${getSourceLabel()})`);
  console.log(
    `[scout] thresholds: vetted min liquidity $${config.minLiquidityUsd.toLocaleString("en-US")}, ` +
      `min pool age ${config.minPoolAgeHours}h, max top-10 holders ${config.maxTop10HolderPct}%`,
  );

  const notes: string[] = [
    `Source: ${getSourceLabel()}.`,
    "Vetted = full strict screen (age 1-24h, liquidity, traders, buy ratio, FDV band, security). Watchlist = fresh pools passing the security-only screen — worth watching, not vetted.",
    "Scores and labels are computed by this scout, not CoinGecko fields.",
    "Not investment advice — verify every pool at its linked source before acting.",
  ];

  const [fresh, trending] = await Promise.all([getNewPools(1), getTrendingPools()]);
  console.log(`[scout] fetched ${fresh.length} new pools + ${trending.length} trending pools`);

  const passed: PoolResult[] = [];
  const watch: PoolResult[] = [];
  const failed: PoolResult[] = [];
  let screened = 0;

  if (fresh.length === 0 && trending.length === 0) {
    notes.push("No pools returned by the API in this run — nothing screened.");
    console.error("[scout] ERROR: both pool fetches returned nothing; writing an empty brief");
  } else {
    // Fresh stream: newest pools, security-only screen -> watchlist.
    const freshCandidates = fresh.slice(0, ENRICH_FRESH);
    console.log(`[scout] screening ${freshCandidates.length} fresh pools (watchlist tier)…`);
    for (const pool of freshCandidates) {
      const info = await enrich(pool, notes);
      const result = screenFresh(pool, info);
      screened += 1;
      const pr = toPoolResult(pool, result.reasons);
      if (result.verdict === "pass") watch.push(pr);
      else failed.push(pr);
      console.log(`[scout] FRESH ${result.verdict.toUpperCase()} ${pool.name} — ${result.reasons[0] ?? ""}`);
    }
    // Vetted stream: trending pools, full strict screen.
    const trendCandidates = trending.slice(0, ENRICH_TRENDING);
    console.log(`[scout] screening ${trendCandidates.length} trending pools (vetted tier)…`);
    for (const pool of trendCandidates) {
      const info = await enrich(pool, notes);
      const result = screenPool(pool, info);
      screened += 1;
      const pr = toPoolResult(pool, result.reasons);
      if (result.verdict === "pass") passed.push(pr);
      else failed.push(pr);
      console.log(`[scout] VETTED ${result.verdict.toUpperCase()} ${pool.name} — ${result.reasons[0] ?? ""}`);
    }
    if (fresh.length > freshCandidates.length) {
      notes.push(`Only the ${freshCandidates.length} newest pools were screened (rate-limit budget); ${fresh.length - freshCandidates.length} more were returned on page 1.`);
    }
    if (trending.length > trendCandidates.length) {
      notes.push(`Only the top ${trendCandidates.length} trending pools were screened (rate-limit budget).`);
    }
  }

  const brief: Brief = buildBrief({ source: getSourceLabel(), screened, passed, watch, failed, notes });

  mkdirSync(briefsDir, { recursive: true });
  const base = join(briefsDir, stamp(new Date(brief.generated_at)));
  writeFileSync(`${base}.json`, JSON.stringify(brief, null, 2) + "\n");
  writeFileSync(join(briefsDir, "latest.json"), JSON.stringify(brief, null, 2) + "\n");
  writeFileSync(`${base}.md`, renderMarkdown(brief));
  console.log(`[scout] brief written: ${base}.json (+ latest.json, ${base}.md)`);

  try {
    await sendTelegram(renderTelegram(brief));
  } catch (err) {
    console.error(`[scout] telegram send threw (non-fatal): ${(err as Error).message}`);
  }

  console.log(`[scout] SUMMARY: screened=${screened} vetted=${passed.length} watch=${watch.length} failed=${failed.length} mode=${mode}`);
  if (passed.length > 0) {
    const top = passed[0]!;
    console.log(`[scout] top vetted: ${top.name} — liq ${top.liquidity_usd}, vol24h ${top.volume_24h_usd}, price ${top.price_usd} — ${top.coingecko_url}`);
  }
  if (fresh.length === 0 && trending.length === 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("[scout] fatal:", err);
  process.exitCode = 1;
});
