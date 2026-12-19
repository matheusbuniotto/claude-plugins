#!/usr/bin/env node
// ⚙️ Seu Fiscal: hook PreToolUse (Bash). Lê o JSON do Claude Code no stdin.
// Exit 2 = bloqueia e devolve o motivo no stderr. Qualquer erro de leitura também bloqueia (falha fecha).
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

// Plugin: o hook vale em todo projeto, mas só age onde há peça da fábrica.
const inFabrica = (process.env.FABRICA_PROJECT && existsSync(process.env.FABRICA_PROJECT)) || existsSync(join(process.env.CLAUDE_PROJECT_DIR || process.cwd(), ".fabrica/project.json"));
if (!inFabrica) process.exit(0);

// Papéis: quem pode usar cada ferramenta e quem é só leitura vem de $FABRICA/roles.json.
// agent_type vem do Claude Code quando o comando parte de um subagente; sem ele é a sessão principal.
const ROLES_FILE = new URL("../roles.json", import.meta.url);
const WRITES = [
  /\bgit\s+(commit|push|add|rm|mv|reset|checkout|switch|merge|rebase|stash|cherry-pick|tag)\b/,
  /\b(sed|perl)\s+(-[a-zA-Z]*\s+)*-[a-zA-Z]*i/,
  /(?:^|[;&|]\s*)(rm|mv|cp|tee|touch|mkdir|chmod|ln)\s/,
  /\bnpm\s+(i|install|uninstall|update)\b/,
  /(?<![0-9&=-])>>?\s*(?!\/dev\/|\/tmp\/|&)\S/,
];

const RULES = [
  [/\bgit\s+push\b[^|;&]*(--force|-f\b|--force-with-lease)/, "push forçado"],
  [/\bgit\s+push\b[^|;&]*\b(origin\s+)?(main|master)\b/, "push direto em main"],
  [/\brailway\b[^|;&]*\b(up|deploy|redeploy)\b/, "deploy no Railway (decisão do CEO)"],
  [/\bgit\s+reset\s+--hard\b/, "git reset --hard"],
  [/\brm\s+-[a-zA-Z]*r[a-zA-Z]*f?\s+(\/|~|\$HOME)(\s|$)/, "rm -rf em diretório raiz ou home"],
  [/(?:^|[;&|]\s*)(?:cat|less|more|head|tail|bat|source|\.)\s+(?:[^|;&]*[\s/"'])?\.env(?:\.[\w-]+)?(?=[\s"']|$)/, "ler arquivo .env"],
  [/\bgh\s+pr\s+merge\b/, "merge de PR (decisão do CEO)"],
];

let command = "";
let role = "main";
let roles;
try {
  const input = JSON.parse(readFileSync(0, "utf8"));
  command = String(input?.tool_input?.command ?? "");
  role = input?.agent_type ? String(input.agent_type).replace(/^fabrica:/, "") : "main"; // agente do plugin vem como fabrica:<nome>
  roles = JSON.parse(readFileSync(ROLES_FILE, "utf8"));
} catch {
  console.error("🚦 guard: não consegui ler o comando; bloqueado por segurança.");
  process.exit(2);
}

for (const [re, why] of RULES) {
  if (re.test(command)) {
    console.error(`🚦 Seu Fiscal bloqueou: ${why}. Isso é decisão do CEO. Veja $FABRICA/GUARDRAILS.md`);
    process.exit(2);
  }
}
for (const [tool, who] of Object.entries(roles.tools ?? {})) {
  const name = tool.split("/").pop().replace(/[.]/g, "\\.");
  if (new RegExp(`(^|[\\s/"'])${name}\\b`).test(command) && !who.includes(role)) {
    console.error(`🚦 Seu Fiscal: ${tool} não é ferramenta de "${role}". Quem usa: ${who.join(", ")}. Devolva o pedido à Rumo. Veja $FABRICA/roles.json`);
    process.exit(2);
  }
}

// Texto entre aspas não é comando: grep '<h1>' não é redirecionamento.
const bare = command.replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, "''");
if ((roles.read_only ?? []).includes(role) && WRITES.some((re) => re.test(bare))) {
  console.error(`🚦 Seu Fiscal: "${role}" é só leitura e este comando escreve. Aponte o problema na sua resposta; quem corrige é o Zé.`);
  process.exit(2);
}
process.exit(0);
