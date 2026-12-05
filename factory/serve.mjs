// 工場のダッシュボードを、この PC だけで見る（http://localhost:4310）
// 使い方: node factory/serve.mjs [--port 4310]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve(new URL(".", import.meta.url).pathname);
const i = process.argv.indexOf("--port");
const PORT = Number(i >= 0 ? process.argv[i + 1] : 4310);
const TYPES = { ".html": "text/html; charset=utf-8", ".json": "application/json", ".jsonl": "text/plain; charset=utf-8", ".diff": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8", ".png": "image/png" };

http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = path.join(DIR, p === "/" ? "dashboard.html" : p);
  if (!file.startsWith(DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, "127.0.0.1", () => console.log(`工場のダッシュボード: http://localhost:${PORT}`));
