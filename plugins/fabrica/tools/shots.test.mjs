import test from "node:test";
import assert from "node:assert/strict";
import { fileFor, autoChecks, renderHtml, cardQuestion, parseCard, focusName } from "./shots.mjs";

const vp = { name: "mobile", width: 390, height: 844 };
const ok = { status: 200, scrollWidth: 390, height: 1000, consoleErrors: 0, wide: [] };

test("fileFor mapeia rota para index.html e não sai de dist", () => {
  assert.equal(fileFor("/d", "/a/"), "/d/a/index.html");
  assert.equal(fileFor("/d", "/a"), "/d/a/index.html");
  assert.equal(fileFor("/d", "/x.css?v=1"), "/d/x.css");
  for (const evil of ["/../etc/passwd", "/%2e%2e/%2e%2e/etc/passwd", "/a/../../x"]) {
    const f = fileFor("/d", evil);
    assert.ok(f === null || f.startsWith("/d/"), `${evil} → ${f}`);
  }
});
test("estouro de largura reprova", () => {
  const c = autoChecks(vp, ok, { ...ok, scrollWidth: 412, wide: ["table"] });
  assert.equal(c[0].level, "❌");
  assert.match(c[0].msg, /412px > 390px/);
});
test("erro novo no console alerta", () => assert.ok(autoChecks(vp, ok, { ...ok, consoleErrors: 2 }).some((c) => c.level === "⚠️")));
test("sem problema dá ✅ e informa altura", () => {
  const c = autoChecks(vp, ok, { ...ok, height: 1500 });
  assert.equal(c[0].level, "✅");
  assert.match(c[1].msg, /\+500px/);
});
test("página nova sem antes", () => assert.ok(autoChecks(vp, null, ok).some((c) => /página nova/.test(c.msg))));
test("html escapa texto e mostra nota da Bia", () => {
  const m = { title: "<t>", date: "d", entries: [{ page: "/a/", viewport: "mobile", after: { png: "a.png" }, checks: [{ level: "✅", msg: "ok" }] }] };
  const h = renderHtml(m, { "/a/|mobile": { verdict: "⚠️", note: "<b>x</b>" } });
  assert.ok(!h.includes("<t>") && h.includes("&lt;t&gt;"));
  assert.ok(h.includes("&lt;b&gt;x&lt;/b&gt;") && h.includes("Julgado (Bia)"));
  assert.ok(h.includes("textarea") && h.includes("Enviar para a Rumo"));
  assert.ok(!h.includes("<details>"), "sem recorte, mostra só a página inteira");
});
test("recorte vem primeiro e a pergunta da carta aparece escapada", () => {
  const m = { title: "t", date: "d", entries: [{ page: "/a/", viewport: "mobile", after: { png: "a.png", focus: "focus-a.png" }, checks: [{ level: "⚠️", msg: "x" }] }] };
  const h = renderHtml(m, {}, "abro <PR>?");
  assert.ok(h.indexOf("focus-a.png") < h.indexOf('src="a.png"'));
  assert.ok(h.includes("abro &lt;PR&gt;?"));
});
test("cardQuestion lê a decisão de <pasta>.md", async () => {
  const { mkdtempSync, writeFileSync: wf } = await import("node:fs");
  const { join } = await import("node:path");
  const d = join(mkdtempSync(join((await import("node:os")).tmpdir(), "cq-")), "001-x");
  assert.equal(cardQuestion(d), "");
  wf(d + ".md", "x\n👉 **Sua decisão:** abro o PR?\n");
  assert.equal(cardQuestion(d + "/"), "abro o PR?");
  wf(d + ".md", "# Carta #9 · x\n**O que mudou:** a `<b>`\n**Objetivo:** g\n**Plano vs entregue:** dentro do plano\n| Checagem | Quem | Resultado |\n|---|---|---|\n| Testes | script | ⚠️ → ✅ |\n**Risco:** alto · r\n**Revisar fatos em:** 31/03/2027\n**Sua decisão:** sim?\n");
  const c = parseCard(d);
  assert.equal(c.title, "Carta #9 · x");
  assert.deepEqual(c.rows, [["Testes", "script", "⚠️ → ✅"]]);
  assert.equal(c.scope, "dentro do plano");
  assert.equal(c.facts, "31/03/2027");
  const h = renderHtml({ title: "t", date: "d", entries: [] }, {}, c);
  assert.ok(h.includes("<code>&lt;b&gt;</code>") && h.includes("callout high") && h.includes("Plano vs entregue"));
});

test("review recebe o feedback por POST, grava e encerra", async () => {
  const { mkdtempSync, readFileSync: rf, writeFileSync: wf } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { startReview } = await import("./shots.mjs");
  const dir = mkdtempSync(join(tmpdir(), "rev-"));
  wf(join(dir, "review.html"), "<p>oi</p>");
  let done;
  const finished = new Promise((r) => (done = r));
  const { url } = await startReview(dir, { onDone: done });
  assert.equal(await (await fetch(url)).text(), "<p>oi</p>");
  assert.equal((await fetch(url + "../../etc/passwd")).status, 404);
  assert.equal((await fetch(url + "feedback", { method: "POST", headers: { "content-type": "text/plain" }, body: "x" })).status, 415);
  assert.equal((await fetch(url + "feedback", { method: "POST", headers: { "content-type": "application/json", origin: "https://mal.com" }, body: "{}" })).status, 403);
  const fb = { decisao: "✅ Aprovar", geral: "boa", cards: [{ key: "/a/|mobile", tela: "📱 mobile · /a/", voto: "✏️ Ajustar", comentario: "tabela longa" }] };
  const r = await fetch(url + "feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fb) });
  assert.equal(r.status, 200);
  const { md } = await finished;
  assert.match(md, /Decisão da carta: ✅ Aprovar/);
  assert.match(md, /✏️ Ajustar · tabela longa/);
  assert.equal(JSON.parse(rf(join(dir, "feedback.json"), "utf8")).decisao, "✅ Aprovar");
});

test("recorte nunca sobrescreve o print inteiro", () => {
  assert.equal(focusName("/r/001/after-a-mobile.png"), "/r/001/focus-after-a-mobile.png");
  assert.equal(focusName("before-a.png"), "focus-before-a.png");
});
