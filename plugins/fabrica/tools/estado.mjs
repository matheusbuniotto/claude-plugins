#!/usr/bin/env node
// Estado de uma run, sem IA. Uma run nunca some em silêncio: ela termina "pronta",
// "esperando" o CEO ou "parada" com motivo e próximo passo. O hook stop.mjs cobra isso.
//   node "$FABRICA"/tools/estado.mjs set <pasta> <passo>                      (andando)
//   node "$FABRICA"/tools/estado.mjs set <pasta> esperando "<o que o CEO decide>"
//   node "$FABRICA"/tools/estado.mjs set <pasta> pronta
//   node "$FABRICA"/tools/estado.mjs set <pasta> parada "<motivo>" "<próximo passo>"
//   node "$FABRICA"/tools/estado.mjs show <pasta>
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const FINAL = new Set(["esperando", "pronta", "parada"]);

export function next(prev, [step, a, b], session, now = new Date().toISOString()) {
  const base = { session: session || prev?.session || null, at: now, history: [...(prev?.history || []), ...(prev ? [{ step: prev.step, at: prev.at }] : [])].slice(-20) };
  if (step === "parada") {
    if (!a || !b) throw new Error('parada exige motivo e próximo passo: set <pasta> parada "motivo" "próximo passo"');
    return { ...base, state: "parada", step: prev?.step || "?", why: a, next: b };
  }
  if (step === "esperando") {
    if (!a) throw new Error('esperando exige o que o CEO decide');
    return { ...base, state: "esperando", step: prev?.step || "?", waiting: a };
  }
  if (step === "pronta") return { ...base, state: "pronta", step: "entrega" };
  return { ...base, state: "andando", step };
}

// Runs desta sessão que ainda estão andando.
export function openRuns(runsDir, session) {
  if (!existsSync(runsDir)) return [];
  return readdirSync(runsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => {
    const f = join(runsDir, d.name, "status.json");
    if (!existsSync(f)) return [];
    try {
      const s = JSON.parse(readFileSync(f, "utf8"));
      return s.state === "andando" && s.session && s.session === session ? [{ run: d.name, ...s }] : [];
    } catch { return []; }
  });
}

function main() {
  const [cmd, dir, ...rest] = process.argv.slice(2);
  if (!dir) { console.error("uso: estado.mjs set <pasta> <passo|esperando|pronta|parada> [...] | show <pasta>"); process.exit(2); }
  const f = join(dir, "status.json");
  const prev = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
  if (cmd === "show") return console.log(prev ? JSON.stringify(prev, null, 2) : "sem estado");
  if (cmd !== "set" || !rest[0]) process.exit(2);
  try {
    const s = next(prev, rest, process.env.CLAUDE_CODE_SESSION_ID);
    mkdirSync(dir, { recursive: true });
    writeFileSync(f, JSON.stringify(s, null, 2) + "\n");
    console.log(`estado: ${s.state} · ${s.step}${s.why ? " · " + s.why : ""}${s.waiting ? " · " + s.waiting : ""}`);
  } catch (e) { console.error(e.message); process.exit(2); }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
