// Núcleo da fábrica: acha a peça do projeto (.fabrica/project.json) e completa com padrões.
// Ordem: $FABRICA_PROJECT → $CLAUDE_PROJECT_DIR/.fabrica → subindo a partir do cwd → a partir daqui.
// O núcleo não sabe nada do projeto além do que está nesse arquivo.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULTS = {
  name: "projeto",
  lang: "pt-BR",
  conventions: ".fabrica/PROJECT.md",
  runs: ".fabrica/runs",
  env: {},
  checks: [],
  build: null,
  risk: { low: [], high: [], maxLines: 400 },
  lint: { banned: [], windups: [], visited: null, titleMax: 60, descMax: 155 },
  skills: {},
};

// Sempre alto, em qualquer projeto.
export const CORE_HIGH = [
  ["^\\.github/", "mexe em CI"],
  ["^factory/(checks|lib|roles\\.json)|^\\.fabrica/project\\.json$|^\\.claude/(settings|hooks)", "mexe em gate da fábrica"],
  ["(^|/)(package(-lock)?\\.json|pnpm-lock\\.yaml|yarn\\.lock|requirements[^/]*\\.txt|go\\.(mod|sum)|Cargo\\.(toml|lock))$", "mexe em dependência"],
  ["\\.env|secret|credential|token|\\.key$", "nome de arquivo sensível"],
];

function find() {
  const env = process.env.FABRICA_PROJECT;
  if (env && existsSync(env)) return env;
  const pd = process.env.CLAUDE_PROJECT_DIR && join(process.env.CLAUDE_PROJECT_DIR, ".fabrica/project.json");
  if (pd && existsSync(pd)) return pd;
  // Plugin: o núcleo mora no cache do Claude Code, então sobe a partir de onde o comando roda.
  for (const start of [process.cwd(), dirname(fileURLToPath(import.meta.url))]) {
    for (let d = start; ; ) {
      const f = join(d, ".fabrica/project.json");
      if (existsSync(f)) return f;
      const up = dirname(d);
      if (up === d) break;
      d = up;
    }
  }
  return null;
}

export function loadProject() {
  const file = find();
  const p = file ? JSON.parse(readFileSync(file, "utf8")) : {};
  const root = file ? resolve(dirname(file), "..") : process.cwd();
  return {
    ...DEFAULTS, ...p, root, file,
    risk: { ...DEFAULTS.risk, ...p.risk },
    lint: { ...DEFAULTS.lint, ...p.lint },
  };
}
