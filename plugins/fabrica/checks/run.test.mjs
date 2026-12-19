import test from "node:test";
import assert from "node:assert/strict";
import { plan, runAll } from "./run.mjs";

const fake = (codes, order) => async (c) => { order.push(c.name); await new Promise((r) => setTimeout(r, 5)); return { code: codes[c.name] ?? 0, out: "", secs: 0 }; };

test("dependente de check que falhou é pulado; o resto roda", async () => {
  const order = [];
  const checks = [{ name: "testes" }, { name: "build" }, { name: "seo", needs: ["build"] }];
  const r = await runAll(checks, {}, fake({ build: 1 }, order));
  assert.equal(r.testes.status, "ok");
  assert.equal(r.build.status, "fail");
  assert.deepEqual(r.seo, { status: "skip", why: "build" });
  assert.ok(!order.includes("seo"));
});
test("sem needs roda em paralelo; com needs espera", async () => {
  const order = [];
  await runAll([{ name: "a" }, { name: "b" }, { name: "c", needs: ["a", "b"] }], {}, fake({}, order));
  assert.deepEqual(order.slice(0, 2).sort(), ["a", "b"]);
  assert.equal(order[2], "c");
});
test("timeout vira status próprio", async () => {
  const r = await runAll([{ name: "x" }], {}, fake({ x: 124 }, []));
  assert.equal(r.x.status, "timeout");
});
test("needs para check inexistente é erro claro", () => assert.throws(() => plan([{ name: "a", needs: ["zz"] }]), /zz/));
