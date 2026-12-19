#!/usr/bin/env node
// ⚙️ Tio Caixa: soma o custo real de uma carta, sem IA. A Rumo registra o subagent_tokens que
// cada subagente devolve; o total entra na carta no lugar do chute.
//   node "$FABRICA"/tools/caixa.mjs add <pasta da carta> <agente> <modelo> <tokens> [--usd 0.0012]
//   node "$FABRICA"/tools/caixa.mjs total <pasta da carta>
import { readFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const PRICES = JSON.parse(readFileSync(new URL("../caixa.json", import.meta.url), "utf8"));

export function usdFor(model, tokens, prices = PRICES) {
  const p = prices.models[model];
  if (!p) return null;
  const perM = p.in * prices.in_share + p.out * (1 - prices.in_share);
  return (tokens / 1e6) * perM;
}

const k = (n) => (n >= 1000 ? Math.round(n / 1000) + " mil" : String(n));

export function summarize(rows, prices = PRICES) {
  let usd = 0, tokens = 0, unknown = [];
  const by = {};
  for (const r of rows) {
    const c = r.usd ?? usdFor(r.model, r.tokens, prices);
    if (c == null) unknown.push(r.model); else usd += c;
    tokens += r.tokens;
    by[r.agent] = (by[r.agent] || 0) + r.tokens;
  }
  const parts = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([a, t]) => `${a} ${k(t)}`).join(", ");
  return `~$${usd.toFixed(2)} · ${k(tokens)} tokens reais (${parts})${unknown.length ? ` · sem preço para: ${[...new Set(unknown)].join(", ")}` : ""} · preço misto de $FABRICA/caixa.json`;
}

function main() {
  const [cmd, dir, agent, model, tok] = process.argv.slice(2);
  if (!dir) { console.error("uso: caixa.mjs add <pasta> <agente> <modelo> <tokens> [--usd X] | total <pasta>"); process.exit(2); }
  const file = join(dir, "cost.jsonl");
  if (cmd === "add") {
    const tokens = Number(tok);
    if (!agent || !model || !Number.isFinite(tokens) || tokens < 0) { console.error("tokens inválido"); process.exit(2); }
    const i = process.argv.indexOf("--usd");
    const row = { at: new Date().toISOString(), agent, model, tokens, ...(i > -1 ? { usd: Number(process.argv[i + 1]) } : {}) };
    mkdirSync(dir, { recursive: true });
    appendFileSync(file, JSON.stringify(row) + "\n");
    return console.log(`💸 +${k(tokens)} ${agent} (${model})`);
  }
  if (cmd === "total") {
    if (!existsSync(file)) return console.log("💸 nada registrado");
    const rows = readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
    return console.log("💸 " + summarize(rows));
  }
  process.exit(2);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
