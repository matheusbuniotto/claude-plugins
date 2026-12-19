#!/usr/bin/env node
// Hook Stop: a Rumo não encerra a vez com uma run "andando". Ou continua, ou registra
// "esperando", "pronta" ou "parada" com motivo. Cobra uma vez por parada (stop_hook_active).
import { join } from "node:path";
import { openRuns } from "../tools/estado.mjs";
import { loadProject } from "../lib/project.mjs";

let raw = "";
process.stdin.on("data", (c) => (raw += c));
process.stdin.on("end", () => {
  let input = {};
  try { input = JSON.parse(raw || "{}"); } catch { process.exit(0); }
  if (input.stop_hook_active) process.exit(0);
  const project = loadProject();
  if (!project.file) process.exit(0); // projeto sem fábrica
  const open = openRuns(join(project.root, project.runs), input.session_id);
  if (!open.length) process.exit(0);
  const r = open[0];
  console.error(`Run ${r.run} ainda está andando (passo: ${r.step}). Não pare em silêncio: continue o fluxo, ou registre com
node "$FABRICA"/tools/estado.mjs set ${project.runs}/${r.run} parada "<motivo>" "<próximo passo>"
(ou "esperando" / "pronta"). Depois avise o CEO em 2 linhas.`);
  process.exit(2);
});
