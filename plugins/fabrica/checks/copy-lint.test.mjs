import test from "node:test";
import assert from "node:assert/strict";
import { lint } from "./copy-lint.mjs";

const rules = (src) => lint(src).map((x) => `${x.level} ${x.rule}`);
const p = (t) => `<p>${t}</p>`;

test("palavra proibida bloqueia", () => assert.ok(rules(p("Um passeio imperdível pros dois.")).includes("❌ palavra proibida")));
test("palavra dentro de outra não conta", () => assert.deepEqual(rules(p("O melhoramento da praça acabou.")), []));
test("abertura de enrolação bloqueia", () => assert.ok(rules(p("A verdade é que o parque lota.")).includes("❌ abertura de enrolação")));
test("afirmar visita bloqueia, negar não", () => {
  assert.ok(rules(p("Visitamos o parque em julho.")).includes("❌ afirma ter visitado"));
  assert.deepEqual(rules(p("Não visitamos os parques para medir.")), []);
});
test("faixa redonda vira alerta", () => assert.ok(rules(p("A fila leva de 10 a 20 minutos.")).includes("⚠️ faixa sem fonte? confira")));
test("fragmentos colados viram alerta", () => assert.ok(rules(p("Sol. Água. Diversão.")).includes("⚠️ fragmentos colados")));
test("title longo bloqueia", () => assert.ok(rules(`<X seoTitle="${"a".repeat(61)}"/>`).includes("❌ title > 60")));
test("CSS e script não contam", () => assert.deepEqual(rules(`<style>.incrível{}</style><script>"o melhor"</script>${p("Abre às 9h.")}`), []));
test("texto limpo passa", () => assert.deepEqual(rules(p("O Thermas abre às 9h, segundo o site do parque.")), []));
