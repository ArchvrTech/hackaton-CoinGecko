// Brief schema — exactly what the dashboard (public/index.html) expects:
//   { generated_at, source, screened, passed, watch, failed, notes }
// passed = vetted (full strict screen, trending pools 1-24h old).
// watch = fresh minutes-old pools that pass the security-only screen —
//   "worth watching", not vetted. failed = everything rejected.
// PoolResult carries one coingecko_url per pool so every figure is verifiable.
// renderMarkdown = the .md file next to the JSON brief.
// renderTelegram = short HTML message for Telegram; every number rides with
// its source link. No trading recommendation anywhere.
import { getApiMode, poolPageUrl } from "./coingecko.js";
import type { PoolData } from "./coingecko.js";

export interface PoolResult {
  base_symbol: string;
  quote_symbol: string;
  name: string;
  pool_address: string;
  liquidity_usd: number | null;
  volume_24h_usd: number | null;
  price_usd: number | null;
  pool_created_at: string | null;
  coingecko_url: string;
  reasons: string[];
}

export interface Brief {
  generated_at: string;
  source: string;
  screened: number;
  passed: PoolResult[];
  watch: PoolResult[];
  failed: PoolResult[];
  notes: string[];
}

export function toPoolResult(pool: PoolData, reasons: string[]): PoolResult {
  return {
    base_symbol: pool.baseSymbol,
    quote_symbol: pool.quoteSymbol,
    name: pool.name,
    pool_address: pool.poolAddress,
    liquidity_usd: pool.liquidityUsd,
    volume_24h_usd: pool.volume24hUsd,
    price_usd: pool.priceUsd,
    pool_created_at: pool.poolCreatedAt,
    coingecko_url: poolPageUrl(pool.poolAddress, getApiMode()),
    reasons,
  };
}

export function buildBrief(args: {
  source: string;
  screened: number;
  passed: PoolResult[];
  watch: PoolResult[];
  failed: PoolResult[];
  notes: string[];
}): Brief {
  return {
    generated_at: new Date().toISOString(),
    source: args.source,
    screened: args.screened,
    passed: args.passed,
    watch: args.watch,
    failed: args.failed,
    notes: args.notes,
  };
}

// --- formatting ---------------------------------------------------------------
export function fmtUsd(n: number | null): string {
  if (n === null) return "unknown";
  return "$" + Math.round(n).toLocaleString("en-US");
}

export function fmtPrice(n: number | null): string {
  if (n === null) return "unknown";
  if (n >= 0.01) return "$" + String(parseFloat(n.toFixed(4)));
  return "$" + n.toPrecision(3);
}

const escHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const escMd = (s: string): string => s.replace(/([\\|])/g, "\\$1");

// --- Markdown -----------------------------------------------------------------
export function renderMarkdown(b: Brief): string {
  const lines: string[] = [];
  lines.push(`# Solana New-Pool Scout — Daily Brief`);
  lines.push(``);
  lines.push(`Generated: ${b.generated_at}`);
  lines.push(`Source: ${b.source}`);
  lines.push(`Screened: ${b.screened} pools — ${b.passed.length} vetted, ${b.watch.length} to watch, ${b.failed.length} rejected.`);
  lines.push(``);
  lines.push(`## Vetted (${b.passed.length})`);
  lines.push(``);
  if (b.passed.length === 0) lines.push(`No pool passed the full screening in this run.`);
  for (const p of b.passed) {
    lines.push(
      `- **${escMd(p.base_symbol)} / ${escMd(p.quote_symbol)}** — ${escMd(p.name)} — ` +
        `liquidity ${fmtUsd(p.liquidity_usd)}, 24h volume ${fmtUsd(p.volume_24h_usd)}, ` +
        `price ${fmtPrice(p.price_usd)}, created ${p.pool_created_at ?? "unknown"} — [pool](${p.coingecko_url})`,
    );
    for (const r of p.reasons) lines.push(`  - ${r}`);
  }
  lines.push(``);
  lines.push(`## Watchlist (${b.watch.length}) — fresh pools, security-clean, too new to vet`);
  lines.push(``);
  if (b.watch.length === 0) lines.push(`No fresh pool passed the security-only screen in this run.`);
  for (const p of b.watch) {
    lines.push(
      `- **${escMd(p.base_symbol)} / ${escMd(p.quote_symbol)}** — ${escMd(p.name)} — ` +
        `liquidity ${fmtUsd(p.liquidity_usd)}, price ${fmtPrice(p.price_usd)}, created ${p.pool_created_at ?? "unknown"} — [pool](${p.coingecko_url})`,
    );
    for (const r of p.reasons) lines.push(`  - ${r}`);
  }
  lines.push(``);
  lines.push(`## Rejected (${b.failed.length})`);
  lines.push(``);
  if (b.failed.length === 0) lines.push(`Nothing rejected in this run.`);
  for (const p of b.failed) {
    lines.push(
      `- **${escMd(p.base_symbol)} / ${escMd(p.quote_symbol)}** — liquidity ${fmtUsd(p.liquidity_usd)} — [pool](${p.coingecko_url})`,
    );
    for (const r of p.reasons) lines.push(`  - ${r}`);
  }
  if (b.notes.length > 0) {
    lines.push(``);
    lines.push(`## Notes`);
    lines.push(``);
    for (const n of b.notes) lines.push(`- ${n}`);
  }
  lines.push(``);
  lines.push(`Data by CoinGecko. Scores and labels are computed by this scout, not CoinGecko fields. Not investment advice.`);
  return lines.join("\n") + "\n";
}

// --- Telegram (HTML, short — stays well under the 4096-char limit) ------------
export function renderTelegram(b: Brief): string {
  const lines: string[] = [];
  lines.push(`<b>🔭 Solana New-Pool Scout</b> — ${escHtml(b.generated_at.slice(0, 10))}`);
  lines.push(`Screened <b>${b.screened}</b> pools: <b>${b.passed.length} vetted</b>, ${b.watch.length} to watch, ${b.failed.length} rejected.`);
  lines.push(``);
  for (const p of b.passed.slice(0, 5)) {
    lines.push(
      `✅ <a href="${escHtml(p.coingecko_url)}">${escHtml(p.base_symbol)} / ${escHtml(p.quote_symbol)}</a> — ` +
        `liq ${escHtml(fmtUsd(p.liquidity_usd))}, vol 24h ${escHtml(fmtUsd(p.volume_24h_usd))}, price ${escHtml(fmtPrice(p.price_usd))}`,
    );
  }
  if (b.passed.length === 0) lines.push(`No pool passed the full screening in this run.`);
  if (b.passed.length > 5) lines.push(`…and ${b.passed.length - 5} more vetted — see dashboard.`);
  for (const p of (b.watch ?? []).slice(0, 3)) {
    lines.push(
      `👁 <a href="${escHtml(p.coingecko_url)}">${escHtml(p.base_symbol)} / ${escHtml(p.quote_symbol)}</a> — ` +
        `fresh, liq ${escHtml(fmtUsd(p.liquidity_usd))} (watch only, too new to vet)`,
    );
  }
  if (b.failed.length > 0) {
    lines.push(``);
    lines.push(`Rejected: ${b.failed.length} (top reason: ${escHtml(b.failed[0]?.reasons[0] ?? "—")})`);
  }
  lines.push(``);
  lines.push(`Source: ${escHtml(b.source)}. Data by CoinGecko. Not investment advice.`);
  return lines.join("\n");
}
