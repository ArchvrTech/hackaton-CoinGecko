// Config from environment only. No secrets are ever hard-coded here.
// Reads a minimal .env file (KEY=VALUE lines) if present; real env wins.
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

function loadDotEnv(): void {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const path = join(root, ".env");
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim();
  }
}
loadDotEnv();

const num = (name: string, fallback: number): number => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

export const config = {
  coingeckoApiKey: process.env.COINGECKO_API_KEY || "",
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || "",
  telegramChatId: process.env.TELEGRAM_CHAT_ID || "",
  minLiquidityUsd: num("MIN_LIQUIDITY_USD", 10_000),
  minPoolAgeHours: num("MIN_POOL_AGE_HOURS", 1),
  maxTop10HolderPct: num("MAX_TOP10_HOLDER_PCT", 50),
  port: num("PORT", 3000),
};
