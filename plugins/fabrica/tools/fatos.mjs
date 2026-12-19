#!/usr/bin/env node
// Validade dos fatos, sem IA: lê a tabela da pesquisa (fatos.md) e diz quando revisar.
//   node "$FABRICA"/tools/fatos.mjs <runs>/NNN-titulo/fatos.md
// Coluna "vale até" com dd/mm/aaaa. Saída: "Revisar fatos em: 31/03/2027 (fato)" ou "sem prazo".
import { readFileSync } from "node:fs";

export function earliest(md) {
  const lines = md.split("\n").filter((l) => l.trim().startsWith("|"));
  if (lines.length < 2) return null;
  const head = lines[0].split("|").map((c) => c.trim().toLowerCase());
  const col = head.findIndex((c) => /vale até|validade|expira/.test(c));
  if (col < 0) return null;
  let best = null;
  for (const l of lines.slice(2)) {
    const cells = l.split("|").map((c) => c.trim());
    const m = (cells[col] || "").match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (!m) continue;
    const t = Date.UTC(+m[3], +m[2] - 1, +m[1]);
    if (!best || t < best.t) best = { t, date: m[0], fact: cells[1] };
  }
  return best;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const b = earliest(readFileSync(process.argv[2], "utf8"));
  console.log(b ? `Revisar fatos em: ${b.date} (${b.fact})` : "Revisar fatos em: sem prazo");
}
