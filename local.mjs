// Run the Breachless MCP server on this computer: npm install, then npm start (or: node local.mjs).
// Downloads the rule data from https://breachless.dev/mcp-data.json into api/_data/mcp.json (again when it is older than a
// day, or with --refresh; --data <file> uses a file you already have), then serves http://127.0.0.1:3000/mcp (PORT to change).
// It listens on 127.0.0.1 only and refuses requests from web pages of other sites (Origin check, as the MCP spec asks of
// local servers). Read-only: it answers from the downloaded file and calls nothing else.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(DIR, "api", "_data", "mcp.json");
const DATA_URL = "https://breachless.dev/mcp-data.json";
const PORT = Number(process.env.PORT || 3000);
const DAY = 24 * 3600 * 1000;
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };

async function getData() {
  fs.mkdirSync(path.dirname(DATA), { recursive: true });
  const given = arg("--data");
  if (given) { JSON.parse(fs.readFileSync(given, "utf8")); fs.copyFileSync(given, DATA); return; }
  let age = Infinity;
  try { age = Date.now() - fs.statSync(DATA).mtimeMs; } catch (e) { /* no file yet */ }
  if (age < DAY && !process.argv.includes("--refresh")) return;
  try {
    const r = await fetch(DATA_URL);
    if (!r.ok) throw new Error("HTTP " + r.status);
    const text = await r.text();
    JSON.parse(text);
    fs.writeFileSync(DATA, text);
  } catch (e) {
    if (age === Infinity) throw new Error("Could not download " + DATA_URL + ": " + e.message);
    console.error("Could not download " + DATA_URL + " (" + e.message + "); using the copy from " + new Date(Date.now() - age).toISOString());
  }
}

await getData();
const { serve } = await import("./api/mcp.mjs");
const built = JSON.parse(fs.readFileSync(DATA, "utf8")).built;
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

http.createServer(async (req, res) => {
  try {
    if (req.headers.origin && !LOCAL_ORIGIN.test(req.headers.origin)) { res.writeHead(403); return res.end("Origin not allowed.\n"); }
    const url = new URL(req.url, "http://127.0.0.1:" + PORT);
    if (url.pathname !== "/mcp") { res.writeHead(404); return res.end("Not found. The server is at /mcp.\n"); }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const hasBody = !["GET", "HEAD"].includes(req.method);
    const out = await serve(new Request(url, { method: req.method, headers: req.headers, body: hasBody ? Buffer.concat(chunks) : undefined }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    if (out.body) for await (const c of out.body) res.write(c);
    res.end();
  } catch (e) {
    if (!res.headersSent) res.writeHead(500);
    res.end("Server error.\n");
  }
}).listen(PORT, "127.0.0.1", () => console.log("Breachless MCP server: http://127.0.0.1:" + PORT + "/mcp (data built " + built + ")"));
