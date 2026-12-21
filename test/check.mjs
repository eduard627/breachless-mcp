// npm test: (1) no internal paths, notes or mail addresses in the files of this repo; (2) the server runs locally:
// starts local.mjs on a spare port with the data file (downloaded if missing), lists the tools and asks get_rules.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SELF = fileURLToPath(import.meta.url);
let fails = 0;
const check = (name, ok, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  " + String(extra || "").slice(0, 300))); if (!ok) fails++; };

// 1. Files of the repo (not node_modules, .git or the downloaded data)
const FORBIDDEN = [
  [/data\/tools|docs\/plans|docs\/process|research\/|compare-source|mcp\/README/, "internal path"],
  [/breachless-monitor|"monitor"/, "the monitor or its client class"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/, "mail address"],
  [/\((?:owner|read)\b[^)]*20\d\d\)/i, "internal note or its date"],
];
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (![".git", "node_modules", "_data"].includes(e.name)) walk(p); }
    else if (p !== SELF) files.push(p);
  }
})(ROOT);
const left = [];
for (const f of files) fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => {
  for (const [rx, why] of FORBIDDEN) if (rx.test(line)) left.push(path.relative(ROOT, f) + ":" + (i + 1) + ": " + why);
});
check("no internal paths, monitor, mail addresses or note dates (" + files.length + " files)", !left.length, left.join("; "));

// 2. Local run
const port = 3900 + Math.floor(Math.random() * 90);
const extra = process.argv[2] ? ["--data", process.argv[2]] : [];
const srv = spawn(process.execPath, [path.join(ROOT, "local.mjs"), ...extra], { env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"] });
await new Promise((ok, no) => { srv.stdout.on("data", d => String(d).includes("/mcp") && ok()); srv.on("exit", c => no(new Error("local.mjs exited " + c))); setTimeout(() => no(new Error("no start in 60 s")), 60000); });
const rpc = async (method, params) => {
  const r = await fetch("http://127.0.0.1:" + port + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const t = await r.text();
  return JSON.parse(t.includes("data: ") ? t.split("data: ")[1].split("\n")[0] : t).result;
};
try {
  const tools = (await rpc("tools/list", {})).tools.map(t => t.name).sort();
  check("tools/list: the five tools", tools.join() === "compare_firms,get_rules,list_firms,room_before_breach,rule_changes", tools.join());
  const r = (await rpc("tools/call", { name: "get_rules", arguments: { firm: "HyroTrader", topic: "bots" } })).structuredContent;
  check("get_rules answers with a quote, its source and the final word", r && r.final_word === "Your firm's dashboard is the final word."
    && r.firm_rules && r.firm_rules[0].firm_quote && /^https:\/\//.test(r.firm_rules[0].firm_quote.source_url), JSON.stringify(r).slice(0, 200));
  const bad = await fetch("http://127.0.0.1:" + port + "/mcp", { method: "POST", headers: { origin: "https://example.com", "content-type": "application/json" }, body: "{}" });
  check("a request from another site's page is refused", bad.status === 403, bad.status);
} finally { srv.kill(); }
console.log("CHECK: " + (fails ? "FAIL (" + fails + ")" : "PASS"));
process.exit(fails ? 1 : 0);
