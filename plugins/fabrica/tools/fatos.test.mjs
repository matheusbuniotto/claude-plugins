import test from "node:test";
import assert from "node:assert/strict";
import { earliest } from "./fatos.mjs";

test("menor data da coluna vale até", () => {
  const md = "| fato | fonte | lido em | vale até | v |\n|---|---|---|---|---|\n| Catavento R$ 50 | x | 18/12/2026 | 31/12/2026 | ✅ |\n| Exposição | y | 18/12/2026 | 31/03/2027 | ✅ |\n| Vila 19h | z | 18/12/2026 | — | ⚠️ |";
  assert.deepEqual({ ...earliest(md), t: 0 }, { t: 0, date: "31/12/2026", fact: "Catavento R$ 50" });
});
test("sem coluna ou sem data: null", () => {
  assert.equal(earliest("| fato | fonte |\n|---|---|\n| a | b |"), null);
  assert.equal(earliest("| fato | vale até |\n|---|---|\n| a | — |"), null);
});
