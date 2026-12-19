#!/usr/bin/env node
// ⚙️ Risco de um diff, sem IA. Decide se o CEO precisa revisar o fim ou se a fábrica segue sozinha.
//   node "$FABRICA"/checks/risk.mjs <base> <head> [repo] [--plan a.astro,web/tests/]
// Saída: "risco: baixo|alto · N linhas · visual: sim|não · motivos". Exit 0 baixo, 10 alto.
// "visual: sim" = o diff mexe em estilo, classe, tabela, imagem ou componente: chama a 🐞 Bia.
import { spawnSync } from "node:child_process";

import { loadProject, CORE_HIGH } from "../lib/project.mjs";

// Regras: as do núcleo (CI, gate, dependência, segredo) + as do projeto (.fabrica/project.json → risk).
export function rulesFrom(project) {
  return {
    high: [...CORE_HIGH, ...(project.risk.high || [])].map(([re, msg]) => [new RegExp(re, "i"), msg]),
    low: (project.risk.low || []).map((re) => new RegExp(re)),
    maxLines: project.risk.maxLines || 400,
  };
}

export function assess(files, rules = rulesFrom(loadProject())) {
  const { high: HIGH, low, maxLines: MAX_LINES } = rules;
  const isLow = (p) => low.some((re) => re.test(p));
  const why = new Set();
  for (const { status, path } of files) {
    for (const [re, msg] of HIGH) if (re.test(path)) why.add(msg);
    if (status === "D") why.add(`apaga ${path}`);
    if (!isLow(path) && !HIGH.some(([re]) => re.test(path))) why.add(`fora do conteúdo: ${path}`);
  }
  const lines = files.reduce((n, f) => n + (f.added || 0) + (f.removed || 0), 0);
  if (lines > MAX_LINES) why.add(`diff grande (${lines} linhas)`);
  return { level: why.size ? "alto" : "baixo", why: [...why], lines };
}

// Linhas adicionadas ou removidas que mudam a aparência, não só o texto.
const VISUAL = /<style|class(Name)?=|<table|<img|<Photo|<picture|<svg|<[A-Z]\w+[\s/>]|\.css\b|style=/;
// Plano vs entregue: arquivos do diff que não estavam no pacote do Zé ("arquivos:").
export function scope(files, planned) {
  if (!planned.length) return "sem plano de arquivos";
  const out = files.map((f) => f.path).filter((p) => !planned.some((q) => p === q || (q.endsWith("/") && p.startsWith(q))) && !/^(factory|\.fabrica)\/runs\//.test(p));
  return out.length ? `fora do plano: ${out.join(", ")}` : "dentro do plano";
}

export function visualChange(patch) {
  return patch.split("\n").some((l) => /^[+-](?![+-])/.test(l) && VISUAL.test(l));
}

function gitFiles(base, head, repo) {
  const run = (args) => spawnSync("git", ["-C", repo, ...args], { encoding: "utf8" });
  const st = run(["diff", "--name-status", `${base}...${head}`]);
  const num = run(["diff", "--numstat", `${base}...${head}`]);
  if (st.status !== 0) throw new Error(st.stderr.trim() || "git diff falhou");
  const counts = Object.fromEntries(num.stdout.trim().split("\n").filter(Boolean).map((l) => { const [a, r, p] = l.split("\t"); return [p, { added: +a || 0, removed: +r || 0 }]; }));
  return st.stdout.trim().split("\n").filter(Boolean).map((l) => { const [s, ...p] = l.split("\t"); const path = p[p.length - 1]; return { status: s[0], path, ...counts[path] }; });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const pi = process.argv.indexOf("--plan");
  const planned = pi > -1 ? process.argv[pi + 1].split(",").map((x) => x.trim()).filter(Boolean) : [];
  const [base = "main", head = "HEAD", repo = "."] = process.argv.slice(2).filter((_, i, a) => a[i] !== "--plan" && a[i - 1] !== "--plan");
  try {
    const files = gitFiles(base, head, repo);
    const r = assess(files);
    const patch = spawnSync("git", ["-C", repo, "diff", "-U0", `${base}...${head}`], { encoding: "utf8", maxBuffer: 50e6 }).stdout || "";
    console.log(`risco: ${r.level} · ${r.lines} linhas · visual: ${visualChange(patch) ? "sim" : "não"}${r.why.length ? " · " + r.why.join("; ") : ""}`);
    console.log(`plano: ${scope(files, planned)}`);
    process.exit(r.level === "alto" ? 10 : 0);
  } catch (e) { console.error("risk:", e.message); process.exit(2); }
}
