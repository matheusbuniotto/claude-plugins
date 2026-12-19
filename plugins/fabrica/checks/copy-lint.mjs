#!/usr/bin/env node
// copy-lint: o lado mecânico da skill copy-geo. Mesmo texto, mesmo resultado. Sem IA.
// O vocabulário (proibidas, enrolação, visita, limites) vem de .fabrica/project.json → lint.
//   node "$FABRICA"/checks/copy-lint.mjs <arquivo.astro|.md|.html> [...]
// ❌ = bloqueia (exit 1) · ⚠️ = revisar · ✅ = limpo
import { readFileSync } from "node:fs";
import { loadProject } from "../lib/project.mjs";


// Tira código e marcação: sobra o texto que o leitor vê.
export function visibleText(src) {
  return src
    .replace(/^---[\s\S]*?\n---/, " ")
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
}

export function paragraphs(src) {
  const body = visibleText(src);
  const ps = [...body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => m[1]);
  const list = ps.length ? ps : body.split(/\n\s*\n/);
  return list.map((p) => p.replace(/<[^>]+>/g, " ").replace(/\{[^}]*\}/g, "X").replace(/\s+/g, " ").trim()).filter(Boolean);
}

const sentences = (p) => p.split(/(?<=[.!?])\s+/).filter((s) => s.trim());
const words = (s) => s.split(/\s+/).filter(Boolean).length;

export function lint(src, cfg = loadProject().lint) {
  const BANNED = cfg.banned || [], WINDUPS = cfg.windups || [];
  const VISITED = cfg.visited ? new RegExp(cfg.visited, "i") : null;
  const out = [];
  const text = paragraphs(src).join("\n");
  const low = text.toLowerCase();
  for (const w of BANNED) {
    const m = low.match(new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])`, "u"));
    if (m) out.push({ level: "❌", rule: "palavra proibida", hit: m[0] });
  }
  for (const w of WINDUPS) if (low.includes(w)) out.push({ level: "❌", rule: "abertura de enrolação", hit: w });
  const v = VISITED && text.match(VISITED);
  if (v) out.push({ level: "❌", rule: "afirma ter visitado", hit: v[0] });
  const notXisY = low.match(/não é [^.]{1,60}?, é /g) || [];
  if (notXisY.length > 1) out.push({ level: "⚠️", rule: `"não é X, é Y" ${notXisY.length}×`, hit: notXisY[1] });
  const glued = text.match(/(?:^|[.!?]\s)((?:\p{Lu}\p{L}*(?:\s\p{L}+)?\.\s){2,}\p{Lu}\p{L}*(?:\s\p{L}+)?\.)/u);
  if (glued) out.push({ level: "⚠️", rule: "fragmentos colados", hit: glued[1] });
  const range = text.match(/\b(?:cerca de |uns |umas )?\d+\s?(?:a|–|-)\s?\d+\s?(?:minutos|min|horas|%)/i) || text.match(/\bcerca de \d+\s?(?:minutos|min|%)/i);
  if (range) out.push({ level: "⚠️", rule: "faixa sem fonte? confira", hit: range[0] });
  const bang = text.match(/[^\s!]{1,30}!/);
  if (bang) out.push({ level: "⚠️", rule: "exclamação", hit: bang[0] });
  const ps = paragraphs(src).filter((p) => words(p) >= 12);
  for (let i = 0; i + 2 < ps.length; i++) {
    const s = ps.slice(i, i + 3).map((p) => sentences(p).length);
    const w = ps.slice(i, i + 3).map(words);
    if (s[0] === s[1] && s[1] === s[2] && Math.max(...w) - Math.min(...w) <= 4) {
      out.push({ level: "⚠️", rule: "parágrafos retângulo", hit: `3 seguidos com ${s[0]} frases e ~${w[0]} palavras` });
      break;
    }
  }
  const t = src.match(/seoTitle="([^"]*)"/) || src.match(/^title:\s*["']?(.+?)["']?$/m);
  if (t && t[1].length > cfg.titleMax) out.push({ level: "❌", rule: `title > ${cfg.titleMax}`, hit: `${t[1].length} caracteres` });
  const d = src.match(/description="([^"]*)"/) || src.match(/^description:\s*["']?(.+?)["']?$/m);
  if (d && d[1].length > cfg.descMax) out.push({ level: "❌", rule: `description > ${cfg.descMax}`, hit: `${d[1].length} caracteres` });
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error("uso: copy-lint.mjs <arquivo> [...]"); process.exit(2); }
  let bad = false;
  for (const f of files) {
    const r = lint(readFileSync(f, "utf8"));
    console.log(`\n${r.some((x) => x.level === "❌") ? "❌" : r.length ? "⚠️" : "✅"} ${f}`);
    for (const x of r) console.log(`  ${x.level} ${x.rule}: "${x.hit}"`);
    if (r.some((x) => x.level === "❌")) bad = true;
  }
  process.exit(bad ? 1 : 0);
}
