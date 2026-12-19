#!/usr/bin/env node
// Seu Fiscal: roda os checks do projeto (.fabrica/project.json → checks), sem IA.
//   node "$FABRICA"/checks/run.mjs [repo]   (repo = worktree a checar; padrão: o projeto)
// Check: { name, cmd, needs?: [nomes], timeout?: segundos }. Sem "needs", roda em paralelo.
// Dependência que falhou → pulado. Progresso com tempo no stderr; tabela curta no stdout.
// Falhou? Só as últimas 15 linhas do log. Exit 1 se algo falhar.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadProject } from "../lib/project.mjs";

export function plan(checks) {
  const names = new Set(checks.map((c) => c.name));
  for (const c of checks) for (const n of c.needs || []) if (!names.has(n)) throw new Error(`check "${c.name}" depende de "${n}", que não existe`);
  return checks;
}

function exec({ cmd }, { cwd, env, timeoutS }) {
  return new Promise((done) => {
    const t0 = Date.now();
    const child = spawn("bash", ["-c", cmd], { cwd, env, detached: true });
    let out = "";
    child.stdout.on("data", (c) => (out += c));
    child.stderr.on("data", (c) => (out += c));
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid, "SIGKILL"); } catch {} }, timeoutS * 1000);
    child.on("close", (code) => { clearTimeout(timer); done({ code: timedOut ? 124 : code, out, secs: Math.round((Date.now() - t0) / 1000) }); });
  });
}

// Roda respeitando "needs"; o que não depende de nada sai em paralelo.
export async function runAll(checks, opts, run = exec) {
  const res = {};
  const pending = new Set(checks.map((c) => c.name));
  const running = new Map();
  while (pending.size || running.size) {
    for (const c of checks) {
      if (!pending.has(c.name)) continue;
      const needs = c.needs || [];
      if (needs.some((n) => res[n] && res[n].status !== "ok")) {
        res[c.name] = { status: "skip", why: needs.find((n) => res[n].status !== "ok") };
        pending.delete(c.name);
        opts.log?.(`– ${c.name} pulado (${res[c.name].why} falhou)`);
        continue;
      }
      if (needs.every((n) => res[n]?.status === "ok")) {
        pending.delete(c.name);
        opts.log?.(`… ${c.name}`);
        running.set(c.name, run(c, { ...opts, timeoutS: c.timeout || opts.timeoutS }).then((r) => {
          res[c.name] = { ...r, status: r.code === 0 ? "ok" : r.code === 124 ? "timeout" : "fail" };
          running.delete(c.name);
          opts.log?.(`${r.code === 0 ? "✅" : r.code === 124 ? "⏱️" : "❌"} ${c.name} ${r.secs}s`);
        }));
      }
    }
    if (running.size) await Promise.race(running.values());
    else if (pending.size) throw new Error("dependência circular em checks");
  }
  return res;
}

async function main() {
  const project = loadProject();
  const root = resolve(process.argv[2] || project.root);
  const env = { ...process.env, ROOT: root };
  for (const [k, v] of Object.entries(project.env)) env[k] ??= v;
  if (!project.checks.length) { console.log("Nenhum check em .fabrica/project.json"); process.exit(1); }
  const checks = plan(project.checks);
  const t0 = Date.now();
  const res = await runAll(checks, { cwd: root, env, timeoutS: Number(process.env.STEP_TIMEOUT || 300), log: (m) => console.error(m) });
  const logs = mkdtempSync(join(tmpdir(), "fiscal-"));
  const rows = [], tails = [];
  for (const { name } of checks) {
    const r = res[name];
    if (r.status === "skip") { rows.push(`| – | ${name} · pulado (${r.why} falhou) |`); continue; }
    const log = join(logs, `${name}.log`);
    writeFileSync(log, r.out);
    if (r.status === "ok") { rows.push(`| ✅ | ${name} · ${r.secs}s |`); continue; }
    rows.push(`| ${r.status === "timeout" ? "⏱️" : "❌"} | ${name} · ${r.secs}s${r.status === "timeout" ? " · travou" : ""} · log: ${log} |`);
    tails.push(`── ${name} (fim do log) ──\n${r.out.trim().split("\n").slice(-15).join("\n")}`);
  }
  const fail = Object.values(res).some((r) => r.status !== "ok");
  console.log(["| | Check |", "|---|---|", ...rows].join("\n"));
  if (tails.length) console.log("\n" + tails.join("\n\n"));
  console.log(`${fail ? "Falhou" : "Tudo verde"} em ${Math.round((Date.now() - t0) / 1000)}s.`);
  process.exit(fail ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error("run:", e.message); process.exit(2); });
