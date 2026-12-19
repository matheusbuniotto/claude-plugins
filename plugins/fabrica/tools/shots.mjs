#!/usr/bin/env node
// Prints de antes e depois, sem IA. Gera PNGs, mede a página e monta um review.html em cartas
// com espaço para o feedback do CEO. A 🐞 Bia só escreve o veredito (notes.json) depois.
//
//   node "$FABRICA"/tools/shots.mjs --before <repo> --after <repo> --pages /a/,/b/ --out <runs>/001 [--build] [--open]
//   node "$FABRICA"/tools/shots.mjs render <runs>/001        (remonta o HTML depois do notes.json)
//   node "$FABRICA"/tools/shots.mjs review <runs>/001        (abre, espera o CEO enviar, imprime o feedback)
//   --focus "<css>"  recorta também só o trecho que mudou (focus-*.png): a Bia lê só isso.
import { createServer } from "node:http";
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { join, resolve, normalize, extname, basename, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { loadProject } from "../lib/project.mjs";

const project = loadProject();

export const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 },
];

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".json": "application/json", ".woff2": "font/woff2", ".ico": "image/x-icon", ".xml": "application/xml", ".txt": "text/plain" };

// URL do site → arquivo dentro de dist. Nunca sai de dist.
export function fileFor(dist, urlPath) {
  const clean = decodeURIComponent(urlPath.split(/[?#]/)[0]);
  let rel = normalize(clean).replace(/^([/\\])+/, "");
  if (rel.startsWith("..")) return null;
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  else if (!extname(rel)) rel += "/index.html";
  const full = resolve(dist, rel);
  return full.startsWith(resolve(dist)) ? full : null;
}

// Regras determinísticas a partir das medidas. Mesmo input, mesmo resultado.
export function autoChecks(viewport, before, after) {
  const out = [];
  if (!after) return [{ level: "❌", msg: "página não abriu no depois" }];
  if (after.status !== 200) out.push({ level: "❌", msg: `depois respondeu ${after.status}` });
  if (after.scrollWidth > viewport.width)
    out.push({ level: "❌", msg: `estoura a largura: ${after.scrollWidth}px > ${viewport.width}px${after.wide.length ? ` (${after.wide.join(", ")})` : ""}` });
  const errB = before?.consoleErrors ?? 0;
  if (after.consoleErrors > errB) out.push({ level: "⚠️", msg: `erros no console: ${errB} → ${after.consoleErrors}` });
  if (before && before.status === 200) {
    const d = after.height - before.height;
    out.push({ level: "ℹ️", msg: `altura ${before.height}px → ${after.height}px (${d >= 0 ? "+" : ""}${d}px)` });
  } else {
    out.push({ level: "ℹ️", msg: "página nova (sem antes)" });
  }
  if (!out.some((c) => c.level !== "ℹ️")) out.unshift({ level: "✅", msg: "sem estouro de largura nem erro novo" });
  return out;
}

const js = (v) => JSON.stringify(v).replace(/</g, "\\u003c"); // seguro dentro de <script>
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// before-x.png → focus-before-x.png, na mesma pasta. Nunca o mesmo arquivo do print inteiro.
export const focusName = (png) => join(dirname(png), "focus-" + basename(png));
export const keyOf = (page, vp) => `${page}|${vp}`;

// Lê a carta <pasta>.md: a review mostra os mesmos trade-offs que a carta, sem reescrever nada.
export function parseCard(dir) {
  const f = dir.replace(/\/+$/, "") + ".md";
  const out = { title: "", changed: "", goal: "", scope: "", facts: "", rows: [], risk: "", cost: "", ask: "" };
  if (!existsSync(f)) return out;
  const t = readFileSync(f, "utf8");
  const line = (re) => (t.match(re)?.[1] || "").trim();
  out.title = line(/^#\s+(.+)$/m).replace(/^🃏\s*/, "");
  const field = (name) => line(new RegExp(`\\*\\*${name}:\\*\\*\\s*(.+)`));
  out.changed = field("O que mudou");
  out.goal = field("Objetivo");
  out.scope = field("Plano vs entregue");
  out.facts = field("Revisar fatos em");
  out.risk = field("Risco");
  out.cost = field("Custo(?: estimado)?");
  out.ask = field("Sua decisão");
  const table = t.match(/\| Checagem[^\n]*\n\|[-| ]+\|\n((?:\|[^\n]*\|\n?)+)/);
  if (table) out.rows = table[1].trim().split("\n").map((r) => r.split("|").slice(1, -1).map((c) => c.trim())).filter((r) => r.length >= 3);
  return out;
}
export const cardQuestion = (dir) => parseCard(dir).ask;

const LEVEL = { "✅": "ok", "⚠️": "warn", "⛔": "bad", "❌": "bad", "ℹ️": "info" };
// Markdown mínimo da carta: só `código` e **negrito**, sempre depois de escapar.
const inline = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");

const kv = (pairs) => pairs.filter(([, v]) => v).map(([k, v]) => `<div class="kv"><span>${k}</span><div>${inline(v)}</div></div>`).join("");

export function renderHtml(manifest, notes = {}, card = {}) {
  if (typeof card === "string") card = { ask: card };
  const ask = card.ask || "";
  const N = manifest.entries.length;
  const screens = manifest.entries.map((e, i) => {
    const k = keyOf(e.page, e.viewport);
    const n = notes[k];
    const label = `${e.viewport === "mobile" ? "📱" : "🖥️"} ${e.viewport} · ${e.page}`;
    const pic = (side, kind) => {
      const f = e[side]?.[kind];
      if (f) return `<a href="${esc(f)}" target="_blank"><img src="${esc(f)}" alt="${side} ${esc(label)}" loading="lazy"></a>`;
      return `<div class="none">${side === "before" ? (kind === "focus" && e.before?.png ? "não existia antes" : "sem antes") : "sem depois"}</div>`;
    };
    const pair = (kind) => `<div class="pair ${esc(e.viewport)}"><figure><figcaption>Antes</figcaption>${pic("before", kind)}</figure><figure><figcaption>Depois</figcaption>${pic("after", kind)}</figure></div>`;
    return `<section class="screen" id="s${i}" data-key="${esc(k)}">
  <h3>${esc(label)}</h3>
  <dl class="find">
    <dt>Medido</dt><dd>${e.checks.map((c) => `<span class="pill ${LEVEL[c.level] || "info"}">${c.level} ${esc(c.msg)}</span>`).join(" ")}</dd>
    <dt>Julgado (Bia)</dt><dd>${n ? `<span class="pill ${LEVEL[n.verdict] || "info"}">${esc(n.verdict)}</span> ${esc(n.note)}` : `<span class="pill warn">⚠️ a Bia ainda não olhou</span>`}</dd>
  </dl>
  ${e.after?.focus ? `${pair("focus")}<details><summary>Página inteira</summary>${pair("png")}</details>` : pair("png")}
  <div class="vote"><div class="seg">${["✅ Aprovar", "✏️ Ajustar", "❌ Recusar"].map((b) => `<button type="button" data-v="${b}">${b}</button>`).join("")}</div>
  <textarea hidden placeholder="O que mudar nesta tela?"></textarea></div>
</section>`;
  }).join("\n");
  const rows = (card.rows || []).map(([c, who, res]) => `<tr><td>${inline(c)}</td><td>${inline(who)}</td><td>${inline(res)}</td></tr>`).join("");
  const nav = manifest.entries.map((e, i) => `<a href="#s${i}" data-i="${i}"><span class="mark">○</span>${e.viewport === "mobile" ? "📱" : "🖥️"} ${esc(e.viewport)}<small>${esc(e.page)}</small></a>`).join("");
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(card.title || manifest.title)}</title>
<style>
:root{--bg:#fff;--side:#f8f9fb;--ink:#23262f;--mut:#6b7280;--line:#e5e7eb;--acc:#3651d4;--ok:#1f8a4c;--okb:#e8f6ee;--warn:#a8680a;--warnb:#fdf4e3;--bad:#c2372d;--badb:#fdecea;--infob:#f1f3f7}
@media (prefers-color-scheme:dark){:root{--bg:#17181c;--side:#1d1f24;--ink:#e6e7ea;--mut:#9aa0ab;--line:#2c2f36;--acc:#8ea2ff;--ok:#5fd08f;--okb:#17301f;--warn:#f0b65a;--warnb:#33290f;--bad:#ff8a80;--badb:#3a1c1a;--infob:#23262d}}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:16px}
body{margin:0;font:15px/1.6 system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--ink)}
.wrap{display:grid;grid-template-columns:230px minmax(0,1fr);min-height:100vh}
aside{position:sticky;top:0;height:100vh;overflow:auto;background:var(--side);border-right:1px solid var(--line);padding:20px 14px}
aside .brand{font-weight:700;margin-bottom:16px}aside .grp{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--mut);margin:16px 8px 6px}
aside a{display:block;padding:6px 8px;border-radius:6px;color:var(--ink);text-decoration:none;font-size:14px}aside a:hover{background:var(--line)}
aside a small{display:block;color:var(--mut);font-size:12px;margin-left:20px}.mark{display:inline-block;width:20px}
main{max-width:900px;padding:28px 32px 150px}
h1{font-size:26px;line-height:1.25;margin:0 0 6px}h2{font-size:18px;margin:36px 0 12px;padding-bottom:6px;border-bottom:1px solid var(--line)}
h3{font-size:16px;margin:0 0 10px}.lead{font-size:16px;color:var(--mut);margin:0 0 18px}
code{font:13px ui-monospace,monospace;background:var(--infob);padding:1px 5px;border-radius:4px}
table{width:100%;border-collapse:collapse;font-size:14px}th{text-align:left;font-weight:600;color:var(--mut);font-size:12px;text-transform:uppercase;letter-spacing:.05em}
th,td{padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}td:first-child{font-weight:600;width:28%}td:nth-child(2){width:18%;white-space:nowrap}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:8px;vertical-align:middle;background:var(--mut)}.dot.ok{background:var(--ok)}.dot.warn{background:var(--warn)}.dot.bad{background:var(--bad)}
.callout{border-left:3px solid var(--mut);background:var(--infob);padding:10px 14px;border-radius:0 6px 6px 0;margin:14px 0}.callout.high{border-color:var(--bad);background:var(--badb)}.callout.high b{color:var(--bad)}
.kv{display:grid;grid-template-columns:150px 1fr;gap:12px;padding:6px 0;border-bottom:1px solid var(--line);font-size:14px}.kv span{color:var(--mut)}
.meta{color:var(--mut);font-size:13px}
.screen{border:1px solid var(--line);border-radius:10px;padding:18px;margin:0 0 18px}
.find{display:grid;grid-template-columns:110px 1fr;gap:6px 12px;margin:0 0 14px;font-size:14px}.find dt{color:var(--mut);font-weight:600}.find dd{margin:0}
.pill{display:inline-block;font-size:13px;padding:1px 8px;border-radius:999px;background:var(--infob);margin:0 4px 4px 0}
.pill.ok{background:var(--okb);color:var(--ok)}.pill.warn{background:var(--warnb);color:var(--warn)}.pill.bad{background:var(--badb);color:var(--bad)}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}.pair.mobile{max-width:600px}
figure{margin:0}figcaption{font-size:12px;color:var(--mut);margin-bottom:4px;text-transform:uppercase;letter-spacing:.06em}
figure img{width:100%;max-height:540px;object-fit:cover;object-position:top;border:1px solid var(--line);border-radius:6px;display:block}
.none{border:1px dashed var(--line);border-radius:6px;padding:36px 10px;text-align:center;color:var(--mut);font-size:14px}
details{margin-top:10px}summary{cursor:pointer;color:var(--acc);font-size:14px}
.vote{margin-top:14px;display:grid;gap:8px}
.seg{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;width:max-content;max-width:100%}
.seg button{border:0;border-right:1px solid var(--line);background:var(--bg);color:var(--ink);padding:9px 14px;min-height:44px;font:inherit;font-size:14px;cursor:pointer}.seg button:last-child{border-right:0}
.seg button.on{background:var(--ink);color:var(--bg)}
button:focus-visible,textarea:focus-visible,a:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
textarea{width:100%;min-height:60px;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font:inherit;font-size:14px;background:var(--bg);color:var(--ink)}
.bar{position:fixed;left:230px;right:0;bottom:0;background:var(--bg);border-top:1px solid var(--line);padding:12px 32px;box-shadow:0 -4px 16px #0000000d}
.bar .in{max-width:836px;display:grid;gap:8px}.bar .q{font-weight:600;font-size:15px}
.bar .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.bar textarea{flex:1 1 220px;min-height:44px}
#send{background:var(--acc);color:#fff;border:0;border-radius:8px;padding:10px 18px;min-height:44px;font:inherit;font-weight:600;cursor:pointer}#send:disabled{opacity:.4;cursor:not-allowed}
.link{background:none;border:0;color:var(--mut);text-decoration:underline;font:inherit;font-size:13px;cursor:pointer;padding:4px}
#ok{color:var(--ok);font-size:13px}
#done{position:fixed;inset:0;background:#000a;display:none;place-items:center;z-index:9}#done div{background:var(--bg);padding:28px 36px;border-radius:12px;font-size:19px;text-align:center}
@media (max-width:820px){.kv{grid-template-columns:1fr;gap:2px}}
@media (max-width:820px){.wrap{grid-template-columns:1fr}aside{display:none}.bar{left:0;padding:10px 14px}main{padding:20px 14px 190px}.find{grid-template-columns:1fr}td:nth-child(2){white-space:normal}}
</style>
<div class="wrap">
<aside>
<div class="brand">Carta</div>
<a href="#resumo">Resumo</a>
<div class="grp">Telas · <span id="prog">0/${N}</span></div>
${nav}
<div class="grp">Fim</div><a href="#" onclick="document.querySelector('.bar textarea').focus();return false">Decisão</a>
</aside>
<main>
<h1>${esc(card.title || manifest.title)}</h1>
${card.changed ? `<p class="lead">${inline(card.changed)}</p>` : ""}
${kv([["Objetivo", card.goal], ["Plano vs entregue", card.scope]])}
<h2 id="resumo">Resumo</h2>
${rows ? `<table><thead><tr><th>Checagem</th><th>Quem</th><th>Resultado</th></tr></thead><tbody>${rows}</tbody></table>` : ""}
${card.risk ? `<div class="callout ${/^\s*alto/i.test(card.risk) ? "high" : "low"}"><b>Risco</b> ${inline(card.risk)}</div>` : ""}
${kv([["Revisar fatos em", card.facts], ["Custo", card.cost]])}
<p class="meta">Prints e medidas por script em ${esc(manifest.date)}. Seu voto fica salvo neste navegador.</p>
<h2>Telas</h2>
${screens}
</main>
</div>
<div class="bar"><div class="in">
<div class="q">${ask ? inline(ask) : "Sua decisão sobre a carta"}</div>
<div class="row"><div class="seg" id="dec">${["✅ Aprovar", "✏️ Ajustar", "❌ Recusar"].map((b) => `<button type="button" data-d="${b}">${b}</button>`).join("")}</div>
<textarea id="geral" placeholder="Algo para a Rumo? (opcional)"></textarea>
<button type="button" id="send" hidden disabled>Enviar para a Rumo</button></div>
<div class="row"><button type="button" id="allok" class="link">aprovar todas as telas</button><button type="button" id="copy" class="link">copiar</button><button type="button" id="dl" class="link">baixar</button><span id="ok"></span></div>
</div></div>
<div id="done"><div>✅ Enviado.<br><small class="meta">A Rumo já recebeu. Pode fechar a aba.</small></div></div>
<script>
const KEY = ${js("shots:" + manifest.title + ":" + manifest.date)};
const state = JSON.parse(localStorage.getItem(KEY) || "{}");
const save = () => { localStorage.setItem(KEY, JSON.stringify(state)); paint(); };
const MARK = { "✅ Aprovar": "✅", "✏️ Ajustar": "✏️", "❌ Recusar": "❌" };
const cards = [...document.querySelectorAll(".screen")];
const label = (c) => c.querySelector("h3").textContent;
function paint() {
  let voted = 0;
  cards.forEach((c, i) => {
    const s = state[c.dataset.key] || {};
    if (s.v) voted++;
    c.querySelectorAll(".seg button").forEach((x) => x.classList.toggle("on", x.dataset.v === s.v));
    const t = c.querySelector("textarea"); t.hidden = !(s.v && s.v !== "✅ Aprovar") && !s.text;
    document.querySelector('aside a[data-i="' + i + '"] .mark').textContent = MARK[s.v] || "○";
  });
  document.getElementById("prog").textContent = voted + "/" + cards.length;
  document.querySelectorAll("#dec button").forEach((x) => x.classList.toggle("on", x.dataset.d === state._decisao));
  document.getElementById("send").disabled = !state._decisao;
}
cards.forEach((c, i) => {
  const s = (state[c.dataset.key] ||= {});
  const t = c.querySelector("textarea"); t.value = s.text || "";
  t.oninput = () => { s.text = t.value; save(); };
  c.querySelectorAll(".seg button").forEach((b) => (b.onclick = () => {
    s.v = b.dataset.v; save();
    if (s.v !== "✅ Aprovar") t.focus(); else if (cards[i + 1]) cards[i + 1].scrollIntoView({ block: "start" });
  }));
});
document.querySelectorAll("#dec button").forEach((b) => (b.onclick = () => { state._decisao = b.dataset.d; save(); if (b.dataset.d !== "✅ Aprovar") document.getElementById("geral").focus(); }));
document.getElementById("allok").onclick = () => { cards.forEach((c) => ((state[c.dataset.key] ||= {}).v = "✅ Aprovar")); save(); };
const g = document.getElementById("geral"); g.value = state._geral || ""; g.oninput = () => { state._geral = g.value; save(); };
function md() {
  const lines = ["Decisão da carta: " + (state._decisao || "sem decisão"), ""];
  cards.forEach((c) => { const s = state[c.dataset.key] || {}; lines.push("- " + label(c) + ": " + (s.v || "sem voto") + (s.text ? " · " + s.text : "")); });
  if (state._geral) lines.push("", "Geral: " + state._geral);
  return lines.join("\\n") + "\\n";
}
const ok = (m) => { document.getElementById("ok").textContent = m; setTimeout(() => (document.getElementById("ok").textContent = ""), 2500); };
// Aberto pelo "shots.mjs review": o botão manda o feedback direto para a Rumo.
function payload() {
  return { decisao: state._decisao || null, geral: state._geral || "", cards: cards.map((c) => ({ key: c.dataset.key, tela: label(c), voto: (state[c.dataset.key] || {}).v || null, comentario: (state[c.dataset.key] || {}).text || "" })) };
}
if (location.protocol.startsWith("http")) {
  const b = document.getElementById("send"); b.hidden = false;
  b.onclick = async () => {
    b.disabled = true;
    const r = await fetch("/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload()) }).catch(() => null);
    if (r && r.ok) document.getElementById("done").style.display = "grid"; else { b.disabled = false; ok("Não consegui enviar. Use copiar."); }
  };
}
document.getElementById("copy").onclick = () => navigator.clipboard.writeText(md()).then(() => ok("Copiado. Cole no chat da Rumo."));
document.getElementById("dl").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([md()], { type: "text/markdown" })); a.download = "feedback.md"; a.click(); ok("Baixado."); };
paint();
</script></html>`;
}

function serve(dist) {
  return new Promise((ok) => {
    const srv = createServer((req, res) => {
      const f = fileFor(dist, req.url || "/");
      if (!f || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); return res.end("404"); }
      res.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream" });
      res.end(readFileSync(f));
    });
    srv.listen(0, "127.0.0.1", () => ok({ srv, origin: `http://127.0.0.1:${srv.address().port}` }));
  });
}

// "review": serve a pasta da carta só em 127.0.0.1, espera o CEO clicar em Enviar,
// grava feedback.json e feedback.md, imprime o feedback e sai. A Rumo roda em segundo plano
// e é acordada quando o processo termina: nada de copiar e colar.
export function startReview(dir, { port = 0, timeoutMin = 240, onDone, page = "review.html", out = "feedback", label = "Decisão da carta" } = {}) {
  return new Promise((ready) => {
    let srv;
    const timer = setTimeout(() => { srv.close(); onDone?.({ timeout: true }); }, timeoutMin * 60000);
    srv = createServer((req, res) => {
      const origin = `http://127.0.0.1:${srv.address().port}`;
      if (req.method === "POST" && req.url === "/feedback") {
        if (req.headers.origin && req.headers.origin !== origin) { res.writeHead(403); return res.end("origem"); }
        if (!String(req.headers["content-type"] || "").startsWith("application/json")) { res.writeHead(415); return res.end("json"); }
        let body = "";
        req.on("data", (c) => { body += c; if (body.length > 100000) req.destroy(); });
        req.on("end", () => {
          let fb;
          try { fb = JSON.parse(body); if (!Array.isArray(fb.cards)) throw 0; } catch { res.writeHead(400); return res.end("inválido"); }
          const md = [`# Feedback do CEO · ${new Date().toISOString().slice(0, 16).replace("T", " ")}`, "", `${label}: ${fb.decisao || "sem decisão"}`, "",
            ...fb.cards.map((c) => `- ${c.tela}: ${c.voto || "sem voto"}${c.comentario ? " · " + c.comentario : ""}`),
            ...(fb.geral ? ["", `Geral: ${fb.geral}`] : [])].join("\n") + "\n";
          writeFileSync(join(dir, `${out}.json`), JSON.stringify(fb, null, 2));
          writeFileSync(join(dir, `${out}.md`), md);
          res.writeHead(200, { "content-type": "text/plain; charset=utf-8" }); res.end("ok");
          clearTimeout(timer); srv.close(); onDone?.({ md, fb });
        });
        return;
      }
      if (req.method !== "GET") { res.writeHead(405); return res.end(); }
      const f = (req.url || "/").split(/[?#]/)[0] === "/" ? join(dir, page) : fileFor(dir, req.url);
      if (!f || !existsSync(f) || !statSync(f).isFile() || !/\.(html|png)$/.test(f)) { res.writeHead(404); return res.end("404"); }
      res.writeHead(200, { "content-type": TYPES[extname(f)], "cache-control": "no-store" });
      res.end(readFileSync(f));
    });
    srv.listen(port, "127.0.0.1", () => ready({ srv, url: `http://127.0.0.1:${srv.address().port}/` }));
  });
}

// Build e pasta de saída vêm do projeto (.fabrica/project.json → build, env).
function build(repo) {
  const env = { ...process.env, ROOT: repo };
  for (const [k, v] of Object.entries(project.env)) env[k] ??= v;
  console.error(`build: ${repo}`);
  const r = spawnSync("bash", ["-c", project.build.cmd], { cwd: repo, env, stdio: ["ignore", "ignore", "inherit"], timeout: 300000 });
  if (r.status !== 0) throw new Error(`build falhou em ${repo}`);
}

async function launch() {
  // O plugin não traz node_modules: usa o Playwright do projeto, depois o global.
  let pw;
  const root = loadProject().root;
  for (const dir of [root, join(root, "factory")]) { try { pw = createRequire(join(dir, "package.json"))("playwright"); break; } catch {} }
  if (!pw) { try { pw = await import("playwright"); } catch { throw new Error("falta o Playwright: rode `npm i -D playwright` no projeto (ou em factory/)"); } }
  const { chromium } = pw;
  try { return await chromium.launch(); }
  catch { return await chromium.launch({ channel: "chrome" }); } // usa o Chrome instalado se o do Playwright faltar
}

async function measure(browser, origin, page, vp, png, focus) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
  const tab = await ctx.newPage();
  // Só o servidor local: nada de analytics, fonte ou terceiro (privacidade e mesmo resultado sempre).
  await tab.route("**/*", (r) => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
  let consoleErrors = 0;
  tab.on("console", (m) => { if (m.type() === "error" && !/net::ERR_FAILED|ERR_BLOCKED/.test(m.text())) consoleErrors++; });
  tab.on("pageerror", () => consoleErrors++);
  const resp = await tab.goto(origin + page, { waitUntil: "load", timeout: 30000 }).catch(() => null);
  const status = resp ? resp.status() : 0;
  if (status !== 200) { await ctx.close(); return { status, consoleErrors, scrollWidth: 0, height: 0, wide: [] }; }
  await tab.emulateMedia({ reducedMotion: "reduce" });
  // Imagem com loading="lazy" não aparece no print de página inteira: força carregar antes.
  await tab.evaluate(async () => {
    const imgs = [...document.images];
    imgs.forEach((i) => { i.loading = "eager"; });
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 5000); }))));
  });
  const m = await tab.evaluate((w) => {
    const wide = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (r.right > w + 1 && getComputedStyle(el).position !== "fixed") {
        wide.push(el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/)[0] : ""));
        if (wide.length >= 3) break;
      }
    }
    return { scrollWidth: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight, wide };
  }, vp.width);
  await tab.screenshot({ path: png, fullPage: true });
  // Recorte só da parte que mudou: é o que a Bia lê (imagem pequena = menos tokens e mais legível).
  let focusPng = null;
  if (focus) {
    // Junta todos os elementos do seletor (ex.: "#titulo, table.passeios") num recorte só.
    const b = await tab.evaluate((sel) => {
      const rs = [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((r) => r.height);
      if (!rs.length) return null;
      const top = Math.min(...rs.map((r) => r.top)) + scrollY, bottom = Math.max(...rs.map((r) => r.bottom)) + scrollY;
      return { y: top, height: bottom - top };
    }, focus).catch(() => null);
    if (b) {
      focusPng = focusName(png);
      await tab.screenshot({ path: focusPng, fullPage: true, clip: { x: 0, y: Math.max(0, b.y - 16), width: vp.width, height: Math.min(b.height + 32, 2400) } });
    }
  }
  await ctx.close();
  return { status, consoleErrors, ...m, focusPng };
}

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : def;
}

function writeHtml(out) {
  const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
  const nf = join(out, "notes.json");
  const notes = existsSync(nf) ? JSON.parse(readFileSync(nf, "utf8")) : {};
  writeFileSync(join(out, "review.html"), renderHtml(manifest, notes, parseCard(out)));
  return join(out, "review.html");
}

async function main() {
  if (process.argv[2] === "render") return console.log(writeHtml(resolve(process.argv[3])));
  if (process.argv[2] === "review") {
    const dir = resolve(process.argv[3]);
    writeHtml(dir);
    const { url } = await startReview(dir, {
      timeoutMin: Number(arg("--timeout", 240)),
      onDone: ({ md, timeout }) => {
        if (timeout) { console.log("⏱️ Sem feedback no prazo. Nada foi decidido."); process.exit(3); }
        console.log(md); process.exit(0);
      },
    });
    console.error(`📨 Esperando o CEO em ${url}`);
    if (!process.argv.includes("--no-open")) spawnSync("open", [url]);
    return;
  }
  const before = arg("--before"), after = arg("--after"), out = resolve(arg("--out", ".fabrica/runs/shots"));
  const pages = (arg("--pages", "/") || "/").split(",").map((p) => p.trim()).filter(Boolean);
  if (!after) { console.error("uso: shots.mjs --before <repo> --after <repo> --pages /a/,/b/ --out <pasta> [--focus "<css>"] [--build] [--open]"); process.exit(2); }
  mkdirSync(out, { recursive: true });
  const sides = { before, after };
  for (const [, repo] of Object.entries(sides)) if (repo && (process.argv.includes("--build") || !existsSync(join(repo, project.build.dist)))) build(repo);
  const servers = {};
  for (const [side, repo] of Object.entries(sides)) if (repo) servers[side] = await serve(join(repo, project.build.dist));
  const browser = await launch();
  const entries = [];
  try {
    for (const page of pages) for (const vp of VIEWPORTS) {
      const e = { page, viewport: vp.name };
      for (const side of ["before", "after"]) {
        if (!servers[side]) continue;
        const png = `${side}-${page.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home"}-${vp.name}.png`;
        const { focusPng, ...m } = await measure(browser, servers[side].origin, page, vp, join(out, png), arg("--focus"));
        e[side] = { ...m, png: m.status === 200 ? png : null, focus: focusPng ? basename(focusPng) : null };
      }
      e.checks = autoChecks(vp, e.before, e.after);
      entries.push(e);
      console.error(`${e.checks[0].level} ${vp.name} ${page}`);
    }
  } finally {
    await browser.close();
    for (const s of Object.values(servers)) s.srv.close();
  }
  const manifest = { title: arg("--title", basename(out)), date: new Date().toISOString().slice(0, 16).replace("T", " "), entries };
  writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
  const html = writeHtml(out);
  console.log(html);
  if (process.argv.includes("--open")) spawnSync("open", [html]);
  if (entries.some((e) => e.checks.some((c) => c.level === "❌"))) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error("📸 shots:", e.message); process.exit(2); });
