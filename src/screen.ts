// Screening rules for new Solana pools.
// All thresholds come from the research file (research/coingecko-endpoints.md
// §5) and src/config.ts. Rules are the scout's own computation — not
// CoinGecko fields — and the brief says so. No trading recommendation.
//
// Unknown data (e.g. holders === null for very new tokens) is recorded as a
// "note: ..." reason and never invented. A missing value only fails a check
// when that check cannot be evaluated without it (age, liquidity, trades).
import { config } from "./config.js";
import type { PoolData, TokenInfo } from "./coingecko.js";

export interface ScreenResult {
  verdict: "pass" | "fail";
  reasons: string[];
}

// Bands from the research file. Only the liquidity floor and the holder cap
// are config-driven; the rest are the research defaults.
const MAX_POOL_AGE_HOURS = 24;
const FDV_MIN_USD = 10_000;
const FDV_MAX_USD = 5_000_000;
const MIN_UNIQUE_TRADERS_24H = 50;
const MIN_BUY_RATIO = 0.55;

const fmtUsd = (n: number): string =>
  "$" + Math.round(n).toLocaleString("en-US");

function fmtAge(ms: number): string {
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m`;
  const h = ms / 3_600_000;
  return `${h < 10 ? h.toFixed(1) : Math.round(h)}h`;
}

// Fresh-pool floor: a minutes-old pool cannot have $10k liquidity or 50
// traders yet, so the watchlist tier only asks for $1k + clean security.
const FRESH_MIN_LIQUIDITY_USD = 1_000;

export function screenPool(pool: PoolData, info: TokenInfo | null, now = new Date()): ScreenResult {
  const ok: string[] = [];
  const bad: string[] = [];
  const notes: string[] = [];

  // 1. Age: at least MIN_POOL_AGE_HOURS old (too fresh = no signal yet),
  //    at most 24h old (older = no longer "new").
  if (!pool.poolCreatedAt) {
    bad.push("pool_created_at missing — age unknown, cannot verify pool is new");
  } else {
    const ageMs = now.getTime() - Date.parse(pool.poolCreatedAt);
    if (Number.isNaN(ageMs) || ageMs < 0) {
      bad.push("pool_created_at unparsable — age unknown");
    } else if (ageMs < config.minPoolAgeHours * 3_600_000) {
      bad.push(
        `pool only ${fmtAge(ageMs)} old (< ${config.minPoolAgeHours}h minimum) — too new to judge`,
      );
    } else if (ageMs > MAX_POOL_AGE_HOURS * 3_600_000) {
      bad.push(`pool ${fmtAge(ageMs)} old (> ${MAX_POOL_AGE_HOURS}h) — no longer new`);
    } else {
      ok.push(`pool age ${fmtAge(ageMs)} (within 24h window, ≥ ${config.minPoolAgeHours}h)`);
    }
  }

  // 2. Liquidity: reserve_in_usd >= MIN_LIQUIDITY_USD.
  if (pool.liquidityUsd === null) {
    bad.push("liquidity unknown (reserve_in_usd missing)");
  } else if (pool.liquidityUsd < config.minLiquidityUsd) {
    bad.push(`liquidity ${fmtUsd(pool.liquidityUsd)} < minimum ${fmtUsd(config.minLiquidityUsd)}`);
  } else {
    ok.push(`liquidity ${fmtUsd(pool.liquidityUsd)} ≥ ${fmtUsd(config.minLiquidityUsd)}`);
  }

  // 3. Activity: enough unique traders, buys outweigh sells.
  const buys = pool.buys24h;
  const sells = pool.sells24h;
  if (buys === null || sells === null) {
    notes.push("note: 24h buy/sell counts unavailable (unknown)");
  } else if (buys + sells === 0) {
    bad.push("no trades in the last 24h");
  } else {
    const ratio = buys / (buys + sells);
    const pct = (ratio * 100).toFixed(0);
    if (ratio < MIN_BUY_RATIO) {
      bad.push(`buy ratio ${pct}% < 55% (buys ${buys}, sells ${sells})`);
    } else {
      ok.push(`buy ratio ${pct}% (buys ${buys}, sells ${sells})`);
    }
  }
  if (pool.uniqueTraders24h === null) {
    notes.push("note: 24h unique trader count unknown");
  } else if (pool.uniqueTraders24h < MIN_UNIQUE_TRADERS_24H) {
    bad.push(`only ${pool.uniqueTraders24h} unique traders in 24h (< ${MIN_UNIQUE_TRADERS_24H})`);
  } else {
    ok.push(`${pool.uniqueTraders24h} unique traders in 24h (≥ ${MIN_UNIQUE_TRADERS_24H})`);
  }

  // 4. FDV band: $10k–$5M (drops dust and giants). market_cap_usd as fallback.
  const fdv = pool.fdvUsd ?? pool.marketCapUsd;
  if (fdv === null) {
    notes.push("note: FDV unknown (fdv_usd and market_cap_usd both null)");
  } else if (fdv < FDV_MIN_USD) {
    bad.push(`FDV ${fmtUsd(fdv)} below ${fmtUsd(FDV_MIN_USD)} floor`);
  } else if (fdv > FDV_MAX_USD) {
    bad.push(`FDV ${fmtUsd(fdv)} above ${fmtUsd(FDV_MAX_USD)} cap`);
  } else {
    ok.push(`FDV ${fmtUsd(fdv)} within ${fmtUsd(FDV_MIN_USD)}–${fmtUsd(FDV_MAX_USD)} band`);
  }

  // 5. Security, from token info (only when available).
  if (info === null) {
    notes.push("note: token security info unavailable — mint/freeze authority, honeypot and holders not checked");
  } else {
    if (info.mintAuthority === "yes") {
      bad.push("mint authority still active (supply can be inflated)");
    } else if (info.mintAuthority === "no") {
      ok.push("mint authority revoked");
    } else {
      notes.push("note: mint authority unknown");
    }
    if (info.freezeAuthority === "yes") {
      bad.push("freeze authority still active (holders can be frozen)");
    } else if (info.freezeAuthority === "no") {
      ok.push("freeze authority revoked");
    } else {
      notes.push("note: freeze authority unknown");
    }
    if (info.isHoneypot === "yes") {
      bad.push("flagged as honeypot");
    } else if (info.isHoneypot === "no") {
      ok.push("not flagged as honeypot");
    } else {
      notes.push("note: honeypot status unknown");
    }
    if (info.top10HolderPct === null) {
      notes.push("note: top-10 holder share not yet indexed (unknown)");
    } else if (info.top10HolderPct > config.maxTop10HolderPct) {
      bad.push(
        `top-10 holders own ${info.top10HolderPct.toFixed(1)}% (> ${config.maxTop10HolderPct}% max)`,
      );
    } else {
      ok.push(`top-10 holders own ${info.top10HolderPct.toFixed(1)}% (≤ ${config.maxTop10HolderPct}%)`);
    }
    if (info.gtScore === null) {
      notes.push("note: gt_score not yet computed (null)");
    } else {
      notes.push(`note: gt_score ${info.gtScore}`);
    }
    if (info.developerHoldingPct !== null) {
      notes.push(`note: developer holds ${info.developerHoldingPct.toFixed(1)}%`);
    }
  }

  const verdict = bad.length === 0 ? "pass" : "fail";
  return { verdict, reasons: verdict === "pass" ? [...ok, ...notes] : [...bad, ...notes] };
}

/**
 * Fresh-pool screen (watchlist tier). Minutes-old pools have no trading
 * history to judge, so this only asks: some liquidity + clean security.
 * A pass means "worth watching", not "vetted" — the brief says so.
 */
export function screenFresh(pool: PoolData, info: TokenInfo | null): ScreenResult {
  const ok: string[] = [];
  const bad: string[] = [];
  const notes: string[] = [];

  if (pool.liquidityUsd === null) {
    bad.push("liquidity unknown (reserve_in_usd missing)");
  } else if (pool.liquidityUsd < FRESH_MIN_LIQUIDITY_USD) {
    bad.push(`liquidity ${fmtUsd(pool.liquidityUsd)} < ${fmtUsd(FRESH_MIN_LIQUIDITY_USD)} watch floor`);
  } else {
    ok.push(`liquidity ${fmtUsd(pool.liquidityUsd)} ≥ ${fmtUsd(FRESH_MIN_LIQUIDITY_USD)}`);
  }

  if (info === null) {
    notes.push("note: token security info unavailable — mint/freeze authority, honeypot and holders not checked");
  } else {
    if (info.mintAuthority === "yes") {
      bad.push("mint authority still active (supply can be inflated)");
    } else if (info.mintAuthority === "no") {
      ok.push("mint authority revoked");
    } else {
      notes.push("note: mint authority unknown");
    }
    if (info.freezeAuthority === "yes") {
      bad.push("freeze authority still active (holders can be frozen)");
    } else if (info.freezeAuthority === "no") {
      ok.push("freeze authority revoked");
    } else {
      notes.push("note: freeze authority unknown");
    }
    if (info.isHoneypot === "yes") {
      bad.push("flagged as honeypot");
    } else if (info.isHoneypot === "no") {
      ok.push("not flagged as honeypot");
    } else {
      notes.push("note: honeypot status unknown");
    }
    if (info.top10HolderPct === null) {
      notes.push("note: top-10 holder share not yet indexed (unknown)");
    } else if (info.top10HolderPct > config.maxTop10HolderPct) {
      bad.push(
        `top-10 holders own ${info.top10HolderPct.toFixed(1)}% (> ${config.maxTop10HolderPct}% max)`,
      );
    } else {
      ok.push(`top-10 holders own ${info.top10HolderPct.toFixed(1)}% (≤ ${config.maxTop10HolderPct}%)`);
    }
  }

  const verdict = bad.length === 0 ? "pass" : "fail";
  return { verdict, reasons: verdict === "pass" ? [...ok, ...notes] : [...bad, ...notes] };
}
