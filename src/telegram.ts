// Telegram sender. Optional: returns false (no throw) when not configured.
import { config } from "./config.js";

export async function sendTelegram(text: string): Promise<boolean> {
  if (!config.telegramBotToken || !config.telegramChatId) {
    console.log("[telegram] not configured — skipping send");
    return false;
  }
  const url = `https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: config.telegramChatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
  if (!res.ok) {
    console.error(`[telegram] send failed: HTTP ${res.status} ${await res.text()}`);
    return false;
  }
  console.log("[telegram] brief sent");
  return true;
}
