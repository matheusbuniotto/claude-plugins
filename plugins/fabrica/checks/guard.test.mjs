import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("./guard.mjs", import.meta.url));
const run = (command) =>
  spawnSync("node", [guard], { input: JSON.stringify({ tool_input: { command } }), encoding: "utf8", env: { ...process.env, FABRICA_PROJECT: new URL("../example-fabrica/project.json", import.meta.url).pathname } }).status;

const blocked = [
  "git push origin main",
  "git push --force origin feat",
  "git push -f",
  "railway up",
  "railway deploy",
  "git reset --hard HEAD~1",
  "gh pr merge 5",
  "cat web/.env",
  "cat .env.local",
  "echo oi && cat .env",
  "source .env",
  ". ./.env",
];
const allowed = [
  "git push -u origin claude/x",
  "npm test",
  "git status",
  "node -e \"process.env.X\"",
  "python3 - <<'EOF'\nimport os\nx = process.env.FOO\nEOF",
  "grep -r environment web/src",
  "cat package.json",
];

for (const c of blocked) test(`bloqueia: ${c.split("\n")[0]}`, () => assert.equal(run(c), 2));
for (const c of allowed) test(`libera: ${c.split("\n")[0]}`, () => assert.equal(run(c), 0));
test("entrada inválida falha fechando", () => {
  const r = spawnSync("node", [guard], { input: "lixo", encoding: "utf8", env: { ...process.env, FABRICA_PROJECT: new URL("../example-fabrica/project.json", import.meta.url).pathname } });
  assert.equal(r.status, 2);
});

// Papéis (factory/roles.json): agent_type vem do Claude Code quando é um subagente.
const as = (agent_type, command) =>
  spawnSync("node", [guard], { input: JSON.stringify({ agent_type, tool_input: { command } }), encoding: "utf8", env: { ...process.env, FABRICA_PROJECT: new URL("../example-fabrica/project.json", import.meta.url).pathname } }).status;

const roleCases = [
  // [papel, comando, esperado]
  ["martelo", "node factory/tools/web.mjs search \"termas\"", 2],
  ["martelo", "cd x && node ./factory/tools/web.mjs scrape https://a.com", 2],
  ["martelo", "echo oi | node factory/tools/jev.mjs", 2],
  ["general-purpose", "node factory/tools/web.mjs search x", 2],
  ["lupa", "node factory/tools/web.mjs search \"termas\"", 2],
  ["fonte", "node factory/tools/web.mjs scrape https://a.com", 0],
  ["fonte", "echo oi | node factory/tools/jev.mjs", 2],
  [undefined, "node factory/tools/web.mjs search x", 0],
  [undefined, "echo oi | node factory/tools/jev.mjs", 0],
  ["martelo", "bash factory/checks/run.sh", 0],
  ["martelo", "git add web/src/x.astro && git commit -m x", 0],
  ["lupa", "git commit -m x", 2],
  ["lupa", "sed -i '' s/a/b/ web/x", 2],
  ["bia", "echo x > web/src/a.astro", 2],
  ["fonte", "rm web/src/a.astro", 2],
  ["bia", "npm install left-pad", 2],
  ["lupa", "git diff main...HEAD", 0],
  ["bia", "npm --prefix web run build 2>&1 | tail -5", 0],
  ["bia", "grep -c '<h1>' web/dist/index.html", 0],
  ["lupa", "node -e \"[1].map(x => x)\"", 0],
  ["bia", "curl -s localhost:4321 > /tmp/p.html", 0],
];
for (const [r, c, want] of roleCases)
  test(`${r ?? "main"} ${want ? "bloqueado" : "liberado"}: ${c}`, () => assert.equal(as(r, c), want));

test("agente do plugin (fabrica:lupa) segue o papel lupa", () => assert.equal(as("fabrica:lupa", "git commit -m x"), 2));

test("fora de projeto com fábrica, o guard não age", () => {
  const env = { ...process.env, FABRICA_PROJECT: "", CLAUDE_PROJECT_DIR: "/tmp" };
  const r = spawnSync("node", [guard], { input: JSON.stringify({ tool_input: { command: "git reset --hard" } }), encoding: "utf8", env, cwd: "/tmp" });
  assert.equal(r.status, 0);
});
