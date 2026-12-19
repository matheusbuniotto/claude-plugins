import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { checkPublicUrl, searxUrl, trim, search, scrape } from "./web.mjs";

test("SearXNG deriva do host do Firecrawl, na porta 8888, sem endereço no repo", () => {
  assert.equal(searxUrl({ FIRECRAWL_API_URL: "http://exemplo.lan:3002" }), "http://exemplo.lan:8888");
  assert.equal(searxUrl({ SEARXNG_URL: "http://x:9/" , FIRECRAWL_API_URL: "http://a:1" }), "http://x:9");
  assert.equal(searxUrl({}), "");
});

test("bloqueia alvos internos e aceita sites públicos", () => {
  for (const u of ["http://localhost:3000", "http://127.0.0.1", "http://192.168.1.12:3002", "http://10.0.0.5", "http://172.20.1.1", "http://homelab.taild2c679.ts.net", "http://[::1]/", "file:///etc/passwd", "ftp://x.com", "nao-eh-url"]) {
    assert.notEqual(checkPublicUrl(u), "", u);
  }
  for (const u of ["https://www.termas.com.br/", "https://developers.google.com/search"]) {
    assert.equal(checkPublicUrl(u), "", u);
  }
});

test("trim corta e avisa quanto cortou", () => {
  assert.equal(trim("curto", 100), "curto");
  const t = trim("a".repeat(500), 100);
  assert.match(t, /cortado: 400 caracteres/);
  assert.ok(t.length < 250);
});

test("busca com dado pessoal nem sai da máquina", async () => {
  await assert.rejects(search("telefone 17 99999-0000 hotel", { env: { FIRECRAWL_API_URL: "http://127.0.0.1:1" } }), /dado pessoal/);
});

function fake(handler) {
  const server = createServer(handler);
  return new Promise((r) => server.listen(0, () => r(server)));
}

test("search usa SearXNG e respeita limit", async () => {
  let seen;
  const server = await fake((req, res) => {
    seen = req.url;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ results: Array.from({ length: 5 }, (_, i) => ({ title: `t${i}`, url: `https://s.com/${i}`, content: "c" })) }));
  });
  const env = { SEARXNG_URL: `http://127.0.0.1:${server.address().port}` };
  const rows = await search("termas olimpia", { limit: 3, time: "year", env });
  server.close();
  assert.equal(rows.length, 3);
  assert.match(seen, /q=termas\+olimpia/);
  assert.match(seen, /format=json/);
  assert.match(seen, /time_range=year/);
});

test("scrape chama /v2/scrape, manda markdown e corta a saída", async () => {
  let seen;
  const server = await fake((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(b) };
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ data: { markdown: "x".repeat(300) } }));
    });
  });
  const env = { FIRECRAWL_API_URL: `http://127.0.0.1:${server.address().port}` };
  const out = await scrape("https://www.termas.com.br/", { maxChars: 100, env });
  server.close();
  assert.equal(seen.url, "/v2/scrape");
  assert.equal(seen.auth, "Bearer fc-selfhosted");
  assert.deepEqual(seen.body.formats, ["markdown"]);
  assert.match(out, /cortado: 200/);
});

test("scrape recusa host interno antes de qualquer chamada", async () => {
  await assert.rejects(scrape("http://192.168.1.12:3002", { env: { FIRECRAWL_API_URL: "http://127.0.0.1:1" } }), /privado/);
});

test("search descarta links de redirecionamento sem host", async () => {
  const server = await fake((req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ results: [{ title: "ruim", url: "http:///url?opi=1", content: "" }, { title: "bom", url: "https://termas.com.br/", content: "" }] }));
  });
  const rows = await search("x", { env: { SEARXNG_URL: `http://127.0.0.1:${server.address().port}` } });
  server.close();
  assert.deepEqual(rows.map((r) => r.title), ["bom"]);
});
