#!/usr/bin/env node
// ⚙️ Ferramenta de web da fábrica: busca (SearXNG) e leitura de página (Firecrawl) no self-host.
// Sem IA. Saída curta por padrão, para não encher o contexto.
//   node "$FABRICA"/tools/web.mjs search "pergunta" [--time day|week|month|year] [--limit 8]
//   node "$FABRICA"/tools/web.mjs scrape https://exemplo.com [--max-chars 6000]
// Config por ambiente (nenhum endereço fica no repo):
//   FIRECRAWL_API_URL  (obrigatório)   SEARXNG_URL (opcional; padrão: mesmo host na porta 8888)
//   FIRECRAWL_API_KEY  (opcional; qualquer valor serve no self-host)
import { pathToFileURL } from "node:url";
import { looksSensitive } from "./jev.mjs";

const DEFAULT_MAX_CHARS = 6000;

export function searxUrl(env = process.env) {
  if (env.SEARXNG_URL) return env.SEARXNG_URL.replace(/\/$/, "");
  if (!env.FIRECRAWL_API_URL) return "";
  const u = new URL(env.FIRECRAWL_API_URL);
  u.port = "8888";
  return u.origin;
}

// Bloqueia alvos internos: o Firecrawl roda na sua rede e não deve ser usado para ler a rede.
export function checkPublicUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return "URL inválida"; }
  if (!["http:", "https:"].includes(u.protocol)) return "só http(s)";
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".ts.net")) return "host interno";
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === "::1" || h.startsWith("[")) return "endereço privado";
  return "";
}

export function trim(text, max = DEFAULT_MAX_CHARS) {
  const t = String(text ?? "").replace(/\n{3,}/g, "\n\n").trim();
  return t.length <= max ? t : `${t.slice(0, max)}\n\n… [cortado: ${t.length - max} caracteres. Use --max-chars para ver mais]`;
}

async function withRetry(fn) {
  try { return await fn(); } catch (e) {
    await new Promise((r) => setTimeout(r, 5000)); // cold start: uma segunda tentativa
    return fn();
  }
}

export async function search(query, { time, limit = 8, env = process.env } = {}) {
  if (looksSensitive(query)) throw new Error("🔒 a busca parece ter dado pessoal ou segredo; não enviada");
  const base = searxUrl(env);
  if (!base) throw new Error("defina FIRECRAWL_API_URL (ou SEARXNG_URL)");
  const url = new URL(`${base}/search`);
  url.search = new URLSearchParams({ q: query, format: "json", ...(time ? { time_range: time } : {}) });
  const res = await withRetry(() => fetch(url, { signal: AbortSignal.timeout(30000) }));
  if (!res.ok) throw new Error(`SearXNG HTTP ${res.status}`);
  const data = await res.json();
  const usable = (r) => /^https?:\/\/[^/?#\s]+\.[^/?#\s]+/.test(String(r.url)); // descarta redirecionadores quebrados (http:///url?...)
  return (data.results ?? []).filter(usable).slice(0, limit).map((r) => ({
    title: r.title, url: r.url, snippet: String(r.content ?? "").slice(0, 200),
  }));
}

export async function scrape(target, { maxChars = DEFAULT_MAX_CHARS, env = process.env } = {}) {
  const bad = checkPublicUrl(target);
  if (bad) throw new Error(`🚫 ${bad}: ${target}`);
  if (!env.FIRECRAWL_API_URL) throw new Error("defina FIRECRAWL_API_URL");
  const call = () => fetch(`${env.FIRECRAWL_API_URL.replace(/\/$/, "")}/v2/scrape`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.FIRECRAWL_API_KEY ?? "fc-selfhosted"}` },
    body: JSON.stringify({ url: target, formats: ["markdown"], onlyMainContent: true, maxAge: 3600000 }),
    signal: AbortSignal.timeout(180000), // 1ª chamada pode acordar o stack (30 a 45 s)
  });
  const res = await withRetry(call);
  if (!res.ok) throw new Error(`Firecrawl HTTP ${res.status}`);
  const data = await res.json();
  return trim(data?.data?.markdown ?? "", maxChars);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  const flag = (name, d) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : d; };
  try {
    if (cmd === "search" && arg) {
      const rows = await search(arg, { time: flag("--time"), limit: Number(flag("--limit", 8)) });
      console.log(rows.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet}`).join("\n") || "(sem resultados)");
    } else if (cmd === "scrape" && arg) {
      console.log(await scrape(arg, { maxChars: Number(flag("--max-chars", DEFAULT_MAX_CHARS)) }));
    } else {
      console.error('uso: web.mjs search "pergunta" [--time year] [--limit 8] | web.mjs scrape <url> [--max-chars 6000]');
      process.exit(2);
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
