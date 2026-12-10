// Dual-mode CoinGecko onchain client.
//
// Mode B (COINGECKO_API_KEY set): CoinGecko Pro API, pro-api.coingecko.com/api/v3,
//   header x-cg-pro-api-key. Pro/Analyst keys are served from pro-api, not
//   api.coingecko.com. On 401/403 it falls back automatically to Mode A.
// Mode A (no key, default): GeckoTerminal, api.geckoterminal.com/api/v2 —
//   the same CoinGecko onchain data model, no key needed (see
//   research/coingecko-endpoints.md: CG public new_pools is 401 ~7/8 times
//   without a key, while GeckoTerminal works every time).
// The API key is never logged.
//
// Rate limits: at least ~1s between calls (throttle()).
import { config } from "./config.js";

export type ApiMode = "coingecko" | "geckoterminal";

const CG_BASE = "https://pro-api.coingecko.com/api/v3";
const GT_BASE = "https://api.geckoterminal.com/api/v2";
const WSOL = "So11111111111111111111111111111111111111112";

export const REQUEST_DELAY_MS = 1000;

/** Normalised pool, same shape whichever mode served it. */
export interface PoolData {
  poolAddress: string;
  baseMint: string;
  quoteMint: string;
  dex: string;
  name: string;
  baseSymbol: string;
  quoteSymbol: string;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  buys24h: number | null;
  sells24h: number | null;
  uniqueTraders24h: number | null;
  priceChange24hPct: number | null;
  poolCreatedAt: string | null;
}

/** Normalised token security info (from .../tokens/{address}/info). */
export interface TokenInfo {
  address: string;
  name: string | null;
  symbol: string | null;
  /** "yes" = still active, "no" = revoked, null = unknown */
  mintAuthority: string | null;
  freezeAuthority: string | null;
  /** "yes" | "no" | "unknown" | null */
  isHoneypot: string | null;
  gtScore: number | null;
  holdersCount: number | null;
  /** Top-10 holders' share (%), null when not yet indexed (very new tokens). */
  top10HolderPct: number | null;
  developerHoldingPct: number | null;
  coingeckoCoinId: string | null;
}

let mode: ApiMode = config.coingeckoApiKey ? "coingecko" : "geckoterminal";
let fellBack = false;

export function getApiMode(): ApiMode {
  return mode;
}

export function getSourceLabel(): string {
  return mode === "coingecko"
    ? "CoinGecko Pro API (pro-api.coingecko.com, onchain)"
    : "GeckoTerminal (api.geckoterminal.com, CoinGecko onchain data, no key)";
}

/** Public pool page for a pool address, per current mode. */
export function poolPageUrl(poolAddress: string, m: ApiMode = mode): string {
  return m === "coingecko"
    ? `https://www.coingecko.com/en/pools/solana/${poolAddress}`
    : `https://www.geckoterminal.com/solana/pools/${poolAddress}`;
}

export function tokenPageUrl(tokenAddress: string): string {
  // CoinGecko coin pages need a coin id; GeckoTerminal token pages work for
  // every mint, so they are the per-token source in both modes.
  return `https://www.geckoterminal.com/solana/tokens/${tokenAddress}`;
}

// --- throttling: >= REQUEST_DELAY_MS between calls --------------------------
let lastCallAt = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function throttle(): Promise<void> {
  const wait = lastCallAt + REQUEST_DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastCallAt = Date.now();
}

// --- low-level fetch ---------------------------------------------------------
type FetchResult = { status: number; json: unknown };

async function fetchJson(url: string, headers: Record<string, string>, retryCount = 0): Promise<FetchResult> {
  await throttle();
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: "application/json", ...headers } });
  } catch (err) {
    console.error(`[coingecko] network error for ${new URL(url).pathname}: ${(err as Error).message}`);
    return { status: 0, json: null };
  }
  // GeckoTerminal rate-limits token/info after a handful of calls (observed
  // HTTP 429 on the 6th call of a run despite the 1s gap). Back off and
  // retry 429/5xx instead of failing the enrichment outright.
  if ((res.status === 429 || res.status >= 500) && retryCount < 2) {
    const retryAfter = Number(res.headers.get("retry-after"));
    const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 10_000 * (retryCount + 1);
    console.log(`[coingecko] HTTP ${res.status} on ${new URL(url).pathname} — retrying in ${waitMs / 1000}s`);
    await sleep(waitMs);
    return fetchJson(url, headers, retryCount + 1);
  }
  if (!res.ok) return { status: res.status, json: null };
  try {
    return { status: res.status, json: (await res.json()) as unknown };
  } catch {
    return { status: res.status, json: null };
  }
}

/**
 * One logical GET, tried in Mode B first when a key exists, falling back to
 * Mode A (GeckoTerminal, same path shape minus the /onchain prefix) on
 * 401/403. Returns the parsed JSON body, or null on failure.
 */
async function dualGet(cgPath: string, gtPath: string): Promise<unknown> {
  if (mode === "coingecko") {
    // Header value is never logged.
    const r = await fetchJson(`${CG_BASE}${cgPath}`, { "x-cg-pro-api-key": config.coingeckoApiKey });
    if (r.status === 401 || r.status === 403) {
      if (!fellBack) {
        console.log(`[coingecko] Mode B rejected (HTTP ${r.status}) — falling back to GeckoTerminal (Mode A)`);
        fellBack = true;
      }
      mode = "geckoterminal";
    } else if (r.json !== null) {
      return r.json;
    } else {
      console.error(`[coingecko] Mode B request failed (HTTP ${r.status}): ${cgPath}`);
      return null;
    }
  }
  const r = await fetchJson(`${GT_BASE}${gtPath}`, {});
  if (r.json === null) {
    console.error(`[coingecko] GeckoTerminal request failed (HTTP ${r.status}): ${gtPath}`);
    return null;
  }
  return r.json;
}

// --- parsing -----------------------------------------------------------------
function toNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function toStr(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function stripNetwork(id: unknown): string {
  return typeof id === "string" ? id.replace(/^solana_/, "") : "";
}

function parsePool(raw: unknown): PoolData | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const a = (r.attributes ?? {}) as Record<string, unknown>;
  const rel = (r.relationships ?? {}) as Record<string, { data?: { id?: string } }>;
  const address = toStr(a.address);
  if (!address) return null;
  const name = toStr(a.name) ?? address;
  const parts = name.split(" / ");
  const tx24 = (a.transactions as Record<string, Record<string, unknown>> | undefined)?.h24 ?? {};
  const vol24 = (a.volume_usd as Record<string, unknown> | undefined)?.h24;
  const chg24 = (a.price_change_percentage as Record<string, unknown> | undefined)?.h24;
  const baseMint = stripNetwork(rel.base_token?.data?.id);
  const quoteMint = stripNetwork(rel.quote_token?.data?.id);
  return {
    poolAddress: address,
    baseMint,
    quoteMint,
    dex: toStr(rel.dex?.data?.id) ?? "unknown",
    name,
    baseSymbol: parts[0] ?? name,
    quoteSymbol: parts[1] ?? (quoteMint === WSOL ? "SOL" : "unknown"),
    priceUsd: toNum(a.base_token_price_usd),
    fdvUsd: toNum(a.fdv_usd),
    marketCapUsd: toNum(a.market_cap_usd),
    liquidityUsd: toNum(a.reserve_in_usd),
    volume24hUsd: toNum(vol24),
    buys24h: toNum(tx24.buys),
    sells24h: toNum(tx24.sells),
    uniqueTraders24h: toNum(tx24.unique_traders),
    priceChange24hPct: toNum(chg24),
    poolCreatedAt: toStr(a.pool_created_at),
  };
}

function parseTokenInfo(raw: unknown): TokenInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const a = ((raw as Record<string, unknown>).attributes ?? {}) as Record<string, unknown>;
  const address = toStr(a.address);
  if (!address) return null;
  const holders = (a.holders ?? {}) as Record<string, unknown>;
  return {
    address,
    name: toStr(a.name),
    symbol: toStr(a.symbol),
    mintAuthority: toStr(a.mint_authority),
    freezeAuthority: toStr(a.freeze_authority),
    isHoneypot: toStr(a.is_honeypot),
    gtScore: toNum(a.gt_score),
    holdersCount: toNum(holders.count),
    top10HolderPct: toNum(holders.distribution_percentage),
    developerHoldingPct: toNum(a.developer_holding_percentage),
    coingeckoCoinId: toStr(a.coingecko_coin_id),
  };
}

function dataArray(json: unknown): unknown[] {
  if (!json || typeof json !== "object") return [];
  const d = (json as Record<string, unknown>).data;
  return Array.isArray(d) ? d : [];
}

function dataObject(json: unknown): unknown {
  if (!json || typeof json !== "object") return null;
  const d = (json as Record<string, unknown>).data;
  return Array.isArray(d) ? (d[0] ?? null) : d;
}

// --- public API ---------------------------------------------------------------
/** Trending Solana pools (top 20 by traction). Verified 200 without a key. */
export async function getTrendingPools(): Promise<PoolData[]> {
  const json = await dualGet(
    "/onchain/networks/solana/trending_pools",
    "/networks/solana/trending_pools",
  );
  if (json === null) return [];
  return dataArray(json).map(parsePool).filter((p): p is PoolData => p !== null);
}

/** Newest Solana pools, newest first (20 per page). */
export async function getNewPools(page = 1): Promise<PoolData[]> {
  const json = await dualGet(
    "/onchain/networks/solana/new_pools",
    `/networks/solana/new_pools?page=${page}`,
  );
  if (json === null) return [];
  return dataArray(json).map(parsePool).filter((p): p is PoolData => p !== null);
}

/** Detail for one pool. */
export async function getPool(poolAddress: string): Promise<PoolData | null> {
  const json = await dualGet(
    `/onchain/networks/solana/pools/${poolAddress}`,
    `/networks/solana/pools/${poolAddress}`,
  );
  if (json === null) return null;
  return parsePool(dataObject(json));
}

/** Security info for one token (mint/freeze authority, honeypot, holders, GT score). */
export async function getTokenInfo(tokenAddress: string): Promise<TokenInfo | null> {
  const json = await dualGet(
    `/onchain/networks/solana/tokens/${tokenAddress}/info`,
    `/networks/solana/tokens/${tokenAddress}/info`,
  );
  if (json === null) return null;
  return parseTokenInfo(dataObject(json));
}
