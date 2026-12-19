import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { decide, triage, looksSensitive } from "./jev.mjs";

const ans = (choice, confidence, sens = 0.02, safe = 0.9, disc = 0.05) => ({
  needs_discovery: { type: "noul", noul: disc },
  work: { type: "choice", choice, confidence },
  sensitive: { type: "noul", noul: sens },
  safe_unattended: { type: "noul", noul: safe },
});

test("confiança alta escolhe o degrau do tipo de trabalho", () => {
  assert.equal(decide(ans("script", 0.95)).step, 0);
  assert.equal(decide(ans("simple", 0.9)).step, 2);
  assert.equal(decide(ans("build", 0.8)).step, 3);
});

test("R6: confiança baixa cai no degrau seguro", () => {
  assert.equal(decide(ans("script", 0.5)).step, 3);
});

test("R1: Opus só com pedido do CEO", () => {
  assert.equal(decide(ans("hard", 0.95)).step, 3);
  assert.equal(decide(ans("hard", 0.95), { ceoAskedOpus: true }).step, 4);
});

test("resposta vazia ou estranha falha fechando no degrau seguro", () => {
  assert.equal(decide(undefined).step, 3);
  assert.equal(decide({ work: { choice: "banana", confidence: 0.99 } }).step, 3);
});

test("R8: sem chave, segue sem o Jev", async () => {
  delete process.env.OPENROUTER_API_KEY;
  process.env.JEV_KEY_FILE = "/nao/existe";
  const r = await triage("qualquer coisa");
  assert.equal(r.step, 3);
  assert.equal(r.skipped, true);
});

test("fala com o endpoint certo e usa a resposta", async () => {
  let seen;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(body) };
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ answers: ans("simple", 0.92) }));
    });
  });
  await new Promise((r) => server.listen(0, r));
  process.env.JEV_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.OPENROUTER_API_KEY = "chave-falsa-de-teste";
  const { triage: t } = await import(`./jev.mjs?x=${Date.now()}`);
  const r = await t("trocar uma frase do rodapé");
  server.close();
  assert.equal(seen.url, "/decisions");
  assert.equal(seen.auth, "Bearer chave-falsa-de-teste");
  assert.equal(seen.body.model, "~typesafe/jev-latest");
  assert.equal(r.step, 2);
});

test("filtro barra telefone, CPF, e-mail e chave antes de enviar", () => {
  for (const x of ["telefone 17 99999-0000", "(17) 3281-1234", "CPF 123.456.789-09", "joao@exemplo.com", "sk-or-v1-abcdefghijklmnop1234", "Authorization: Bearer abcdefghijklmnop1234"]) {
    assert.equal(looksSensitive(x), true, x);
  }
  for (const x of ["trocar uma frase do rodapé", "página para casal com 2 noites e R$ 1500", "ajustar o planejador de 4 pessoas"]) {
    assert.equal(looksSensitive(x), false, x);
  }
});

test("texto sensível nem chega na rede", async () => {
  process.env.OPENROUTER_API_KEY = "chave-falsa-de-teste";
  process.env.JEV_BASE_URL = "http://127.0.0.1:1";
  const r = await triage("cliente 17 99999-0000 quer cotação");
  assert.equal(r.sensitive, true);
  assert.match(r.reason, /filtro/);
});

test("discovery só quando é construir e o Jev achou vago ou novo", () => {
  assert.equal(decide(ans("build", 0.9, 0.02, 0.9, 0.85)).needs_discovery, true);
  assert.equal(decide(ans("build", 0.9, 0.02, 0.9, 0.1)).needs_discovery, false);
  assert.equal(decide(ans("simple", 0.9, 0.02, 0.9, 0.95)).needs_discovery, false);
  assert.equal(decide(ans("build", 0.3, 0.02, 0.9, 0.9)).needs_discovery, true); // degrau seguro 3 + novo: discovery
});
