// Tiny zero-dependency dashboard server.
// Serves public/ plus /api/latest (newest brief JSON) and /api/briefs (list).
import { createServer } from "node:http";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pubDir = join(root, "public");
const briefsDir = join(root, "briefs");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/api/latest") {
    const p = join(briefsDir, "latest.json");
    if (!existsSync(p)) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "no brief yet — run: npm run scout" }));
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[".json"] });
    res.end(readFileSync(p));
    return;
  }
  if (url.pathname === "/api/briefs") {
    const files = existsSync(briefsDir)
      ? readdirSync(briefsDir).filter((f) => f.endsWith(".json") && f !== "latest.json").sort().reverse()
      : [];
    res.writeHead(200, { "Content-Type": MIME[".json"] });
    res.end(JSON.stringify(files));
    return;
  }
  const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
  const path = join(pubDir, file);
  if (!path.startsWith(pubDir) || !existsSync(path)) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("not found");
    return;
  }
  res.writeHead(200, { "Content-Type": MIME[extname(path)] ?? "application/octet-stream" });
  res.end(readFileSync(path));
});

server.listen(config.port, () => {
  console.log(`dashboard: http://localhost:${config.port}`);
  console.log(`briefs API: http://localhost:${config.port}/api/latest`);
});
