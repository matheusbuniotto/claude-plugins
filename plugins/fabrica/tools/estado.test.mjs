import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { next, openRuns } from "./estado.mjs";

test("parada exige motivo e próximo passo", () => {
  assert.throws(() => next(null, ["parada", "travou"], "s"));
  const s = next({ state: "andando", step: "checks", session: "s", at: "t" }, ["parada", "teste travou", "rodar sem dev-gate"], null);
  assert.equal(s.state, "parada");
  assert.equal(s.step, "checks");
  assert.equal(s.session, "s");
});
test("passo comum fica andando e guarda histórico", () => {
  const a = next(null, ["triagem"], "s");
  const b = next(a, ["construir"], "x");
  assert.equal(b.state, "andando");
  assert.equal(b.history[0].step, "triagem");
  assert.equal(b.session, "x");
});

function runs(states) {
  const d = mkdtempSync(join(tmpdir(), "runs-"));
  for (const [name, s] of Object.entries(states)) { mkdirSync(join(d, name)); writeFileSync(join(d, name, "status.json"), JSON.stringify(s)); }
  return d;
}

test("só runs andando da mesma sessão contam", () => {
  const d = runs({ a: { state: "andando", step: "x", session: "s1" }, b: { state: "andando", step: "y", session: "s2" }, c: { state: "esperando", session: "s1" } });
  assert.deepEqual(openRuns(d, "s1").map((r) => r.run), ["a"]);
  assert.deepEqual(openRuns(d, "s3"), []);
});

test("hook Stop bloqueia run andando e libera na segunda vez", () => {
  const root = mkdtempSync(join(tmpdir(), "proj-"));
  mkdirSync(join(root, ".fabrica"));
  writeFileSync(join(root, ".fabrica/project.json"), JSON.stringify({ runs: "r" }));
  mkdirSync(join(root, "r/001-x"), { recursive: true });
  writeFileSync(join(root, "r/001-x/status.json"), JSON.stringify({ state: "andando", step: "checks", session: "s1" }));
  const hook = new URL("../checks/stop.mjs", import.meta.url).pathname;
  const run = (input) => spawnSync("node", [hook], { input: JSON.stringify(input), env: { ...process.env, FABRICA_PROJECT: join(root, ".fabrica/project.json") }, encoding: "utf8" });
  const r1 = run({ session_id: "s1" });
  assert.equal(r1.status, 2);
  assert.match(r1.stderr, /001-x.*checks/);
  assert.equal(run({ session_id: "s1", stop_hook_active: true }).status, 0);
  assert.equal(run({ session_id: "outra" }).status, 0);
});
