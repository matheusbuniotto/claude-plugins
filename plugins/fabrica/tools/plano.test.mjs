import test from "node:test";
import assert from "node:assert/strict";
import { mdToHtml, renderPlan } from "./plano.mjs";

test("markdown do template vira HTML escapado", () => {
  const h = mdToHtml("# Plano #1 · x\n\n**O que muda:** `a.astro` <script>\n\n| Tipo | O que |\n|---|---|\n| fato | y |\n\n- um\n- dois");
  assert.match(h, /<h1>Plano #1 · x<\/h1>/);
  assert.match(h, /<b>O que muda:<\/b> <code>a.astro<\/code> &lt;script&gt;/);
  assert.match(h, /<th>Tipo<\/th>.*<td>fato<\/td>/s);
  assert.match(h, /<li>um<\/li><li>dois<\/li>/);
});
test("página do plano tem as três decisões e envia para a Rumo", () => {
  const h = renderPlan("# P\n");
  for (const b of ["Sim, siga", "Ajustar", "Parar", "Enviar para a Rumo"]) assert.ok(h.includes(b), b);
});
