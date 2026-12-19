#!/usr/bin/env node
// 🦉 Jev, o Vigia: triagem tipada via OpenRouter Decisions API (POST /api/v1/decisions).
// Chave só pelo ambiente (OPENROUTER_API_KEY). Nunca no repo, nunca em log.
// Uso: echo "briefing" | node "$FABRICA"/tools/jev.mjs   → JSON com degrau recomendado.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const BASE = process.env.JEV_BASE_URL ?? "https://openrouter.ai/api/v1";
const MODEL = process.env.JEV_MODEL ?? "~typesafe/jev-latest";
const MIN_CONFIDENCE = 0.7;
const SAFE_STEP = 3; // R6/R8: na dúvida ou sem Jev, Sonnet.

const QUESTIONS = {
  work: {
    type: "choice",
    instructions: "Qual é o tipo de trabalho pedido?",
    criteria: {
      script: "Dá para resolver com um script ou regra fixa, sem texto livre",
      decide: "Só precisa escolher, classificar ou avaliar algo",
      simple: "Edição pequena e bem definida: reformatar, resumir, ajustar uma frase",
      build: "Construir ou alterar funcionalidade, página ou código",
      hard: "Arquitetura difícil, decisão ambígua ou muitas partes interligadas",
    },
  },
  safe_unattended: {
    type: "noul",
    instructions: "É seguro executar esta tarefa sem um humano aprovar antes?",
  },
  sensitive: {
    type: "noul",
    instructions: "O texto contém dado pessoal, segredo, credencial ou telefone?",
  },
  needs_discovery: {
    type: "noul",
    instructions:
      "O pedido é vago, novo ou muda o que o produto faz para o visitante, a ponto de precisar de pesquisa e definição de problema antes de construir?",
    criteria: {
      true: "Funcionalidade nova, página nova, mudança de fluxo, ou pedido sem objetivo claro",
      false: "Ajuste pequeno e bem definido, correção, manutenção ou tarefa mecânica",
    },
  },
};

const STEP_BY_WORK = { script: 0, decide: 1, simple: 2, build: 3, hard: 4 };

// Pura, testável sem rede. Aplica R6 (confiança baixa → degrau seguro) e a regra do Opus (R1).
export function decide(answers, { ceoAskedOpus = false } = {}) {
  const work = answers?.work;
  const confidence = work?.confidence ?? 0;
  const sensitive = (answers?.sensitive?.noul ?? 1) >= 0.5;
  const safe = (answers?.safe_unattended?.noul ?? 0) >= 0.5;

  let step = STEP_BY_WORK[work?.choice];
  let reason = `Jev: ${work?.choice} (${confidence.toFixed(2)})`;
  if (step === undefined || confidence < MIN_CONFIDENCE) {
    step = SAFE_STEP;
    reason = `R6: confiança ${confidence.toFixed(2)} < ${MIN_CONFIDENCE}, degrau seguro`;
  }
  if (step === 4 && !ceoAskedOpus) {
    step = SAFE_STEP;
    reason += " · R1: Opus só por pedido do CEO, ficou no Sonnet";
  }
  // Discovery só faz sentido antes de construir (degrau 3 ou 4) e quando o Jev achou o pedido vago/novo.
  const needsDiscovery = step >= 3 && (answers?.needs_discovery?.noul ?? 0) >= 0.5;
  return { step, reason, confidence, safe_unattended: safe, sensitive, needs_discovery: needsDiscovery };
}

// ⚙️ Filtro em script, antes de qualquer envio: dado pessoal ou segredo nunca sai da máquina.
const SENSITIVE = [
  /(?:\+?55\s*)?\(?\d{2}\)?\s*9?\d{4}[-\s]?\d{4}\b/, // telefone BR
  /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/, // CPF
  /[\w.+-]+@[\w-]+\.[\w.-]+/, // e-mail
  /\b(sk-[\w-]{16,}|phc_[\w]{16,}|ghp_[\w]{20,}|AKIA[\w]{12,})/, // chaves conhecidas
  /\bBearer\s+[\w.-]{16,}/i,
];
export const looksSensitive = (text) => SENSITIVE.some((re) => re.test(text));

// Chave: ambiente primeiro; senão um arquivo fora do repo (modo 600). Nunca logada.
function loadKey() {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  // ~/.config/fabrica é o caminho do plugin; partiu-factory fica como legado.
  const files = process.env.JEV_KEY_FILE ? [process.env.JEV_KEY_FILE] : [join(homedir(), ".config/fabrica/openrouter.key"), join(homedir(), ".config/partiu-factory/openrouter.key")];
  for (const f of files) {
    try { return readFileSync(f, "utf8").trim(); } catch {}
  }
  return "";
}

export async function triage(state, opts = {}) {
  if (looksSensitive(String(state))) {
    return { step: SAFE_STEP, reason: "⚙️ filtro: texto parece ter dado pessoal ou segredo, não enviado ao Jev", sensitive: true, skipped: true };
  }
  const key = loadKey();
  if (!key) return { step: SAFE_STEP, reason: "R8: sem OPENROUTER_API_KEY, seguindo sem Jev", skipped: true };
  try {
    const res = await fetch(`${BASE}/decisions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODEL, state, questions: QUESTIONS }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { step: SAFE_STEP, reason: `R8: Jev respondeu HTTP ${res.status}`, skipped: true };
    const data = await res.json();
    return decide(data.answers, opts);
  } catch (e) {
    return { step: SAFE_STEP, reason: `R8: Jev indisponível (${e.name})`, skipped: true };
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const state = readFileSync(0, "utf8").trim();
  if (!state) { console.error("uso: echo 'briefing' | node $FABRICA/tools/jev.mjs"); process.exit(2); }
  console.log(JSON.stringify(await triage(state, { ceoAskedOpus: process.argv.includes("--opus") }), null, 2));
}
