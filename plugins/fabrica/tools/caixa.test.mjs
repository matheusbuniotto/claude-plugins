import test from "node:test";
import assert from "node:assert/strict";
import { usdFor, summarize } from "./caixa.mjs";

const prices = { in_share: 0.5, models: { sonnet: { in: 2, out: 4 } } };

test("preço misto por milhão", () => assert.equal(usdFor("sonnet", 1e6, prices), 3));
test("modelo sem preço não vira zero escondido", () => {
  const s = summarize([{ agent: "zé", model: "sonnet", tokens: 500000 }, { agent: "x", model: "gpt", tokens: 10 }], prices);
  assert.match(s, /~\$1\.50/);
  assert.match(s, /sem preço para: gpt/);
});
test("usd informado (Jev) vale mais que a tabela e soma por agente", () => {
  const s = summarize([{ agent: "jev", model: "jev", tokens: 900, usd: 0.01 }, { agent: "zé", model: "sonnet", tokens: 2000 }, { agent: "zé", model: "sonnet", tokens: 3000 }], prices);
  assert.match(s, /zé 5 mil, jev 900/);
  assert.match(s, /~\$0\.03/);
});
