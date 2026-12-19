import test from "node:test";
import assert from "node:assert/strict";
import { assess, visualChange, scope, rulesFrom } from "./risk.mjs";

const f = (path, status = "M", added = 10, removed = 2) => ({ path, status, added, removed });

test("página de conteúdo e teste: baixo", () => {
  const r = assess([f("web/src/pages/olimpia-para-casal.astro"), f("web/src/content-pages.js"), f("web/tests/x.test.js", "A")]);
  assert.equal(r.level, "baixo");
});
test("backend, CI, gate, dependência e analytics: alto", () => {
  for (const p of ["api/server.js", ".github/workflows/ci.yml", "factory/checks/run.sh", "web/package.json", "docs/analytics/events.yml", "web/src/layouts/Base.astro"])
    assert.equal(assess([f(p)]).level, "alto", p);
});
test("apagar arquivo é alto mesmo em página", () => assert.match(assess([f("web/src/pages/x.astro", "D")]).why[0], /apaga/));
test("arquivo fora do conteúdo é alto", () => assert.match(assess([f("web/src/lib/quote.js")]).why.join(), /fora do conteúdo/));
test("diff grande é alto", () => assert.match(assess([f("web/src/pages/x.astro", "M", 380, 40)]).why.join(), /diff grande/));
test("visual: só quando muda estilo, tabela, imagem ou componente", () => {
  assert.equal(visualChange("+++ b/x.astro\n+<p>Texto novo sobre a Vila.</p>\n-<p>velho</p>"), false);
  for (const l of ['+<table class="passeios">', '+<Photo name="x"/>', "-  th{width:36%}<style>", '+<div style="gap:4px">'])
    assert.equal(visualChange("+++ b/x\n" + l), true, l);
});
test("plano vs entregue", () => {
  const files = [f("web/src/pages/a.astro"), f("web/tests/a.test.js"), f("web/src/content-pages.js"), f("factory/runs/001.md")];
  assert.equal(scope(files, ["web/src/pages/a.astro", "web/tests/"]), "fora do plano: web/src/content-pages.js");
  assert.equal(scope(files.slice(0, 2), ["web/src/pages/a.astro", "web/tests/"]), "dentro do plano");
});
test("núcleo sem projeto ainda pega CI e dependência", () => {
  const r = rulesFrom({ risk: {} });
  assert.equal(assess([f(".github/workflows/x.yml")], r).level, "alto");
  assert.equal(assess([f("package.json")], r).level, "alto");
});
