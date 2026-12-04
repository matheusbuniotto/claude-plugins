// Multi-stack auto-detection, gate composition, $0 diff-aware protection, and task archetypes.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

const SKIP_DIRS = new Set(["node_modules", "target", "dist", "build", "venv", "plugins", "vendor"]);
const readText = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");
const readJson = (p) => {
  try {
    return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
  } catch {
    return null;
  }
};

export function hasCmd(bin) {
  return spawnSync("sh", ["-c", `command -v ${bin}`], { stdio: "ignore" }).status === 0;
}

export function pyCmd(cwd, tool) {
  if (existsSync(join(cwd, "uv.lock"))) return `uv run ${tool}`;
  if (existsSync(join(cwd, "poetry.lock"))) return `poetry run ${tool}`;
  if (existsSync(join(cwd, ".venv/bin", tool))) return `.venv/bin/${tool}`;
  return tool;
}

function findDbtDir(cwd) {
  if (existsSync(join(cwd, "dbt_project.yml"))) return ".";
  try {
    for (const d of readdirSync(cwd, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name.startsWith(".") || SKIP_DIRS.has(d.name)) continue;
      if (existsSync(join(cwd, d.name, "dbt_project.yml"))) return d.name;
    }
  } catch {
    return null;
  }
  return null;
}

export function detectStacks(cwd = ".", explicit = null) {
  const dbtDir = findDbtDir(cwd);
  const nodePm = existsSync(join(cwd, "pnpm-lock.yaml"))
    ? "pnpm"
    : existsSync(join(cwd, "bun.lock")) || existsSync(join(cwd, "bun.lockb"))
      ? "bun"
      : existsSync(join(cwd, "yarn.lock"))
        ? "yarn"
        : "npm";

  if (Array.isArray(explicit) && explicit.length && !explicit.includes("auto")) {
    return { stacks: [...new Set(explicit)], dbtDir, nodePm };
  }

  const stacks = [];
  const hasAny = (...files) => files.some((f) => existsSync(join(cwd, f)));
  if (hasAny("pyproject.toml", "uv.lock", "pytest.ini", "setup.py", "requirements.txt", "ruff.toml", ".ruff.toml")) {
    stacks.push("python");
  }
  if (dbtDir) stacks.push("dbt");
  if (hasAny("go.mod")) stacks.push("go");
  if (hasAny("Cargo.toml")) stacks.push("rust");
  if (hasAny("package.json", "tsconfig.json")) stacks.push("node");
  return { stacks, dbtDir, nodePm };
}

function canonicalGate(cwd, detected) {
  if (existsSync(join(cwd, "scripts/check.mjs"))) return "node scripts/check.mjs";
  if (existsSync(join(cwd, "scripts/check.sh"))) return "bash scripts/check.sh";
  if (existsSync(join(cwd, "scripts/check.py"))) return `${pyCmd(cwd, "python3")} scripts/check.py`;
  const pkg = readJson(join(cwd, "package.json"));
  if (pkg?.scripts?.check) return `${detected.nodePm} run -s check`;
  for (const jf of ["justfile", "Justfile"]) {
    if (/^check\s*:/m.test(readText(join(cwd, jf)))) return "just check";
  }
  if (/^check\s*:/m.test(readText(join(cwd, "Makefile")))) return "make check";
  for (const tf of ["Taskfile.yml", "Taskfile.yaml"]) {
    if (/^\s*check\s*:/m.test(readText(join(cwd, tf)))) return "task check";
  }
  return null;
}

export function resolveCheck(cwd, detected, cfg = {}, changedFiles = []) {
  if (cfg.check?.trim()) return cfg.check.trim();
  const canonical = canonicalGate(cwd, detected);
  if (canonical) return canonical;

  const cmds = [];
  for (const s of detected.stacks) {
    if (s === "python") {
      const pyproj = readText(join(cwd, "pyproject.toml"));
      const pyCmds = [];
      if (existsSync(join(cwd, "ruff.toml")) || existsSync(join(cwd, ".ruff.toml")) || /\[tool\.ruff\b/.test(pyproj) || existsSync(join(cwd, ".venv/bin/ruff"))) {
        pyCmds.push(`${pyCmd(cwd, "ruff")} check .`);
      }
      if (existsSync(join(cwd, "pyrightconfig.json")) || /\[tool\.pyright\b/.test(pyproj)) {
        pyCmds.push(pyCmd(cwd, "pyright"));
      } else if (existsSync(join(cwd, "mypy.ini")) || existsSync(join(cwd, ".mypy.ini")) || /\[tool\.mypy\b/.test(pyproj)) {
        pyCmds.push(`${pyCmd(cwd, "mypy")} .`);
      }
      if (existsSync(join(cwd, "pytest.ini")) || /\[tool\.pytest\b/.test(pyproj) || existsSync(join(cwd, "tests")) || existsSync(join(cwd, "uv.lock"))) {
        pyCmds.push(`(${pyCmd(cwd, "pytest")} -q || [ $? -eq 5 ])`);
      }
      // unittest exits 5 when no tests ran (Python 3.12+); an empty suite is not a red gate.
      cmds.push(pyCmds.length ? pyCmds.join(" && ") : `(${pyCmd(cwd, "python3")} -m unittest discover || [ $? -eq 5 ])`);
    } else if (s === "dbt") {
      const dirFlag = detected.dbtDir && detected.dbtDir !== "." ? ` --project-dir ${detected.dbtDir}` : "";
      const modelsPrefix = detected.dbtDir && detected.dbtDir !== "." ? `${detected.dbtDir}/models/` : "models/";
      const hasFluff =
        existsSync(join(cwd, ".sqlfluff")) ||
        (detected.dbtDir && detected.dbtDir !== "." && existsSync(join(cwd, detected.dbtDir, ".sqlfluff")));
      if (cfg.dbtMode === "build") {
        const models = [...new Set(
          changedFiles
            .map((f) => f.replace(/\\/g, "/"))
            .filter((f) => f.startsWith(modelsPrefix) && f.endsWith(".sql"))
            .map((f) => basename(f, ".sql")),
        )];
        cmds.push(
          models.length
            ? `${pyCmd(cwd, "dbt")} build${dirFlag} --select ${models.map((m) => `${m}+1`).join(" ")}`
            : `${pyCmd(cwd, "dbt")} parse${dirFlag}`,
        );
      } else {
        const dbtParts = [`${pyCmd(cwd, "dbt")} parse${dirFlag}`];
        if (hasFluff) dbtParts.push(`${pyCmd(cwd, "sqlfluff")} lint ${modelsPrefix.replace(/\/$/, "")}`);
        cmds.push(dbtParts.join(" && "));
      }
    } else if (s === "go") {
      const hasLint = [".golangci.yml", ".golangci.yaml", ".golangci.toml", ".golangci.json"].some((f) => existsSync(join(cwd, f)));
      cmds.push(`${hasLint ? "golangci-lint run" : "go vet ./..."} && go test ./...`);
    } else if (s === "rust") {
      cmds.push("cargo clippy --all-targets -- -D warnings && cargo test");
    } else if (s === "node") {
      const pkg = readJson(join(cwd, "package.json")) ?? {};
      const pm = detected.nodePm;
      const nCmds = [];
      if (pkg.scripts?.lint) nCmds.push(`${pm} run -s lint`);
      if (pkg.scripts?.typecheck) nCmds.push(`${pm} run -s typecheck`);
      else if (existsSync(join(cwd, "tsconfig.json"))) nCmds.push("npx tsc --noEmit");
      if (pkg.scripts?.test && !pkg.scripts.test.includes("no test specified")) nCmds.push(`${pm} test`);
      if (nCmds.length) cmds.push(nCmds.join(" && "));
    }
  }
  return cmds.join(" && ") || "true";
}

const STACK_TOOLS = {
  node: ["Bash(npm run:*)", "Bash(npm i:*)", "Bash(npm install:*)", "Bash(npx:*)", "Bash(pnpm:*)", "Bash(bun:*)", "Bash(yarn:*)", "Bash(node:*)"],
  python: ["Bash(uv:*)", "Bash(.venv/bin/*:*)", "Bash(poetry:*)", "Bash(pytest:*)", "Bash(ruff:*)", "Bash(mypy:*)", "Bash(pyright:*)", "Bash(python:*)", "Bash(python3:*)"],
  dbt: ["Bash(dbt:*)", "Bash(sqlfluff:*)"],
  go: ["Bash(go:*)", "Bash(golangci-lint:*)"],
  rust: ["Bash(cargo:*)", "Bash(rustc:*)", "Bash(rustfmt:*)"],
};

export function resolveAllowedTools(detected, extra = []) {
  const base = [
    "Bash(mkdir:*)",
    "Bash(rg:*)",
    "Bash(ls:*)",
    "Bash(make:*)",
    "Bash(just:*)",
    "Bash(task:*)",
    "Bash(git status:*)",
    "Bash(git diff:*)",
    "Bash(git log:*)",
  ];
  const fromStacks = detected.stacks.flatMap((s) => STACK_TOOLS[s] ?? []);
  return [...new Set([...base, ...fromStacks, ...extra])];
}

const UNIVERSAL_PROTECT = [
  "shiploop.json",
  "END-GOAL.md",
  "AGENTS.md",
  "CLAUDE.md",
  "Makefile",
  "justfile",
  "Justfile",
  "Taskfile.yml",
  ".pre-commit-config.yaml",
  "scripts/check.mjs",
  "scripts/check.sh",
  "scripts/check.py",
  ".github/workflows/",
  ".claude/",
  "plugins/",
];

const STACK_PROTECT = {
  node: ["biome.json", "tsconfig.json", "knip.json", ".dependency-cruiser.cjs", "vitest.config.ts", "vitest.config.mts", "vitest.config.js"],
  python: ["ruff.toml", ".ruff.toml", "mypy.ini", ".mypy.ini", "pytest.ini", "pyrightconfig.json"],
  dbt: ["dbt_project.yml", "profiles.yml", "packages.yml", "dependencies.yml", ".sqlfluff"],
  go: [".golangci.yml", ".golangci.yaml", ".golangci.toml", ".golangci.json"],
  rust: ["clippy.toml", "rustfmt.toml", ".cargo/config.toml"],
};

export function resolveProtectList(detected, add = [], unprotect = []) {
  const list = [...UNIVERSAL_PROTECT];
  for (const s of detected.stacks) {
    if (s === "dbt" && detected.dbtDir && detected.dbtDir !== ".") {
      for (const f of STACK_PROTECT.dbt) list.push(`${detected.dbtDir}/${f}`);
    } else {
      list.push(...(STACK_PROTECT[s] ?? []));
    }
  }
  list.push(...add);
  const skip = new Set(unprotect);
  return [...new Set(list)].filter((p) => !skip.has(p));
}

export const isProtectedFile = (file, protectList) =>
  protectList.some((p) => file === p || (p.endsWith("/") && file.startsWith(p)));

const SUPPRESSIONS = [
  [/#\s*noqa\b/, "# noqa"],
  [/#\s*type:\s*ignore\b/, "# type: ignore"],
  [/@pytest\.mark\.skip\b/, "@pytest.mark.skip"],
  [/\/\/\s*nolint\b/, "//nolint"],
  [/#!?\[allow\(\s*(clippy::|warnings|unused|dead_code)/, "#[allow(...)]"],
  [/#\[ignore\b/, "#[ignore]"],
  [/\b(biome-ignore|eslint-disable)\b/, "lint-ignore"],
  [/@ts-(ignore|expect-error)\b/, "@ts-ignore"],
  [/^\+\s*severity:\s*['"]?warn\b/, "severity: warn"],
];

function diffTouchesTomlSection(diffText, sectionRe) {
  let section = "";
  const hit = [];
  for (const line of diffText.split("\n")) {
    if (line.startsWith("--- ") || line.startsWith("+++ ") || line.startsWith("@@")) continue;
    const body = line.slice(1);
    const sec = body.match(/^\s*\[+([^\]]+)\]+/);
    if (sec) section = sec[1].trim();
    if ((line.startsWith("+") || line.startsWith("-")) && sectionRe.test(section)) {
      hit.push(section);
    }
  }
  return [...new Set(hit)];
}

export function inspectProtectedChanges(gitFn, cfg) {
  const unprotect = new Set(cfg.unprotect ?? []);
  const staged = gitFn("diff", "--cached", "--name-only").split("\n").filter(Boolean);
  const reasons = [];

  for (const f of staged) {
    if (unprotect.has(f)) continue;
    if (isProtectedFile(f, cfg.protect ?? [])) reasons.push(f);
    if (f === "pyproject.toml" || f.endsWith("/pyproject.toml")) {
      const secs = diffTouchesTomlSection(
        gitFn("diff", "--cached", "-U9999", "--", f),
        /^tool\.(ruff|pytest|mypy|pyright|coverage|flake8)\b/i,
      );
      for (const s of secs) reasons.push(`${f} ([${s}])`);
    }
    if (f === "Cargo.toml" || f.endsWith("/Cargo.toml")) {
      const secs = diffTouchesTomlSection(
        gitFn("diff", "--cached", "-U9999", "--", f),
        /^(workspace\.)?lints(\.|$)/i,
      );
      for (const s of secs) reasons.push(`${f} ([${s}])`);
    }
    if (f === "package.json" || f.endsWith("/package.json")) {
      const d = gitFn("diff", "--cached", "-U0", "--", f);
      if (d.split("\n").some((l) => /^[+-][^+-]/.test(l) && /"(check|lint|test|typecheck)"\s*:/.test(l))) {
        reasons.push(`${f} (scripts gate)`);
      }
    }
  }

  let curFile = "";
  const supSeen = new Set();
  for (const line of gitFn("diff", "--cached", "-U0").split("\n")) {
    if (line.startsWith("+++ b/")) {
      curFile = line.slice(6);
      continue;
    }
    if (!curFile || curFile.startsWith(".loop/") || unprotect.has(curFile) || !line.startsWith("+") || line.startsWith("+++")) continue;
    for (const [re, label] of SUPPRESSIONS) {
      if (re.test(line)) {
        const key = `${curFile} (+${label})`;
        if (!supSeen.has(key)) {
          supSeen.add(key);
          reasons.push(key);
        }
      }
    }
  }
  return [...new Set(reasons)];
}

export function classifyTask(text, stacks = []) {
  const low = text.toLowerCase();
  if (/^\[?(fix|bug)\]?|\bfix(es|ed|ing)?\b|\bbug\b|\bregression\b/i.test(low)) return "fix";
  if (/^\[?refactor\]?|\brefactor\b|\bcleanup\b|\bsimplify\b|\bmigrate\b/i.test(low)) return "refactor";
  if (/^\[?(dbt|data|sql)\]?|\bdbt\b|\bmart\b|\bstg_|\bint_|\bfct_|\bdim_|\bsql\b/i.test(low) || (stacks.includes("dbt") && stacks.length === 1)) {
    return "data";
  }
  return "feat";
}

export function taskGuidance(type) {
  if (type === "fix") return "Task type [fix]: reproduce with a failing test first, make the minimal fix, and keep all tests green.";
  if (type === "refactor") return "Task type [refactor]: preserve public APIs and behavior parity; keep existing tests green and delete dead code.";
  if (type === "data") return "Task type [data/dbt]: use ref()/source() only, declare grain and schema/unit tests in YAML, keep is_incremental() safe, avoid full warehouse scans.";
  return "Task type [feat]: deliver the smallest working vertical slice with focused tests and a green gate.";
}

export function reviewChecklist(stacks = []) {
  const hints = [];
  if (stacks.includes("python")) hints.push("Python: check bare/broad except, mutable defaults, missing type hints, and unclosed resources.");
  if (stacks.includes("dbt")) hints.push("dbt: check fan-out joins, missing unique/not_null schema tests, hardcoded table names instead of ref()/source(), and incremental logic.");
  if (stacks.includes("go")) hints.push("Go: check ignored errors, context propagation, goroutine leaks, and race safety.");
  if (stacks.includes("rust")) hints.push("Rust: check production .unwrap()/.expect(), unnecessary .clone(), and unsafe blocks.");
  return hints.join("\n");
}
