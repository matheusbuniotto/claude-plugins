#!/usr/bin/env node
// Abre o plano no navegador para o CEO decidir, sem copiar e colar. Sem IA.
//   node "$FABRICA"/tools/plano.mjs <pasta da run> [--timeout 240] [--no-open]
// Lê <pasta>/plano.md, gera plano.html, espera o clique (Sim / Ajustar / Parar),
// grava plano-feedback.md, imprime e sai. A Rumo roda em segundo plano e é acordada.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { startReview } from "./shots.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const inline = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");

// Markdown mínimo dos templates da fábrica: títulos, parágrafos, listas e tabelas.
export function mdToHtml(md) {
  const out = [];
  const lines = md.replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*\|/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      i--;
      const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const body = rows.filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r));
      out.push(`<table><thead><tr>${cells(body[0]).map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body.slice(1).map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
    } else if (/^#{1,3}\s/.test(l)) {
      const n = l.match(/^#+/)[0].length;
      out.push(`<h${n}>${inline(l.replace(/^#+\s*/, ""))}</h${n}>`);
    } else if (/^\s*[-*]\s/.test(l)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s/, ""));
      i--;
      out.push(`<ul>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`);
    } else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  return out.join("\n");
}

export function renderPlan(md) {
  const title = (md.match(/^#\s+(.+)$/m) || [, "Plano"])[1];
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{--bg:#fff;--ink:#23262f;--mut:#6b7280;--line:#e5e7eb;--acc:#3651d4;--infob:#f1f3f7}
@media (prefers-color-scheme:dark){:root{--bg:#17181c;--ink:#e6e7ea;--mut:#9aa0ab;--line:#2c2f36;--acc:#8ea2ff;--infob:#23262d}}
*{box-sizing:border-box}body{margin:0;font:16px/1.6 system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--ink)}
main{max-width:760px;margin:0 auto;padding:28px 20px 220px}h1{font-size:26px;line-height:1.25;margin:0 0 16px}h2,h3{font-size:17px;margin:24px 0 8px}
p{margin:10px 0}code{font:13px ui-monospace,monospace;background:var(--infob);padding:1px 5px;border-radius:4px}
table{width:100%;border-collapse:collapse;font-size:14px;margin:8px 0}th{text-align:left;color:var(--mut);font-size:12px;text-transform:uppercase;letter-spacing:.05em}th,td{padding:8px;border-bottom:1px solid var(--line);vertical-align:top}
.bar{position:fixed;left:0;right:0;bottom:0;background:var(--bg);border-top:1px solid var(--line);padding:12px 20px;box-shadow:0 -4px 16px #0000000d}
.in{max-width:760px;margin:0 auto;display:grid;gap:8px}.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.seg{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.seg button{border:0;border-right:1px solid var(--line);background:var(--bg);color:var(--ink);padding:9px 16px;min-height:44px;font:inherit;font-size:15px;cursor:pointer}.seg button:last-child{border-right:0}.seg button.on{background:var(--ink);color:var(--bg)}
textarea{flex:1 1 240px;min-height:44px;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font:inherit;font-size:14px;background:var(--bg);color:var(--ink)}
#send{background:var(--acc);color:#fff;border:0;border-radius:8px;padding:10px 18px;min-height:44px;font:inherit;font-weight:600;cursor:pointer}#send:disabled{opacity:.4;cursor:not-allowed}
button:focus-visible,textarea:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
#done{position:fixed;inset:0;background:#000a;display:none;place-items:center}#done div{background:var(--bg);padding:28px 36px;border-radius:12px;font-size:19px;text-align:center}
</style>
<main>${mdToHtml(md)}</main>
<div class="bar"><div class="in"><div class="row">
<div class="seg" id="dec">${["✅ Sim, siga", "✏️ Ajustar", "❌ Parar"].map((b) => `<button type="button" data-d="${b}">${b}</button>`).join("")}</div>
<textarea id="geral" placeholder="O que ajustar? (opcional)"></textarea>
<button type="button" id="send" disabled>Enviar para a Rumo</button></div></div></div>
<div id="done"><div>✅ Enviado.<br><small>A Rumo já recebeu. Pode fechar a aba.</small></div></div>
<script>
let d = null; const send = document.getElementById("send"), g = document.getElementById("geral");
document.querySelectorAll("#dec button").forEach((b) => (b.onclick = () => { d = b.dataset.d; document.querySelectorAll("#dec button").forEach((x) => x.classList.toggle("on", x === b)); send.disabled = false; if (!d.startsWith("✅")) g.focus(); }));
send.onclick = async () => {
  send.disabled = true;
  const r = await fetch("/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decisao: d, geral: g.value, cards: [] }) }).catch(() => null);
  if (r && r.ok) document.getElementById("done").style.display = "grid"; else { send.disabled = false; alert("Não consegui enviar."); }
};
</script></html>`;
}

async function main() {
  const dir = resolve(process.argv[2] || "");
  const src = join(dir, "plano.md");
  if (!process.argv[2] || !existsSync(src)) { console.error("uso: plano.mjs <pasta da run com plano.md>"); process.exit(2); }
  writeFileSync(join(dir, "plano.html"), renderPlan(readFileSync(src, "utf8")));
  const i = process.argv.indexOf("--timeout");
  const { url } = await startReview(dir, {
    page: "plano.html", out: "plano-feedback", label: "Decisão do plano",
    timeoutMin: i > -1 ? Number(process.argv[i + 1]) : 240,
    onDone: ({ md, timeout }) => {
      if (timeout) { console.log("Sem resposta no prazo. Nada foi decidido."); process.exit(3); }
      console.log(md); process.exit(0);
    },
  });
  console.error(`Esperando o CEO em ${url}`);
  if (!process.argv.includes("--no-open")) spawnSync("open", [url]);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error("plano:", e.message); process.exit(2); });
