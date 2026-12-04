// Goal board: project progress from TASKS.md, optional END-GOAL.md, plans, and the resolved gate.
// Usage: node <plugin>/scripts/goal.mjs [--no-check] [--no-open]   → .loop/goal.html
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { config, getCheckCommand } from "./config.mjs";
import { checkPlan, readOutcomes } from "./plan-check.mjs";

const flags = new Set(process.argv.slice(2));
const repoName = basename(process.cwd());
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function readTasks() {
  if (!existsSync(config.tasks)) return [];
  return readFileSync(config.tasks, "utf8")
    .split("\n")
    .map((l) => l.match(/^- \[( |x)\] (.+)$/))
    .filter(Boolean)
    .map((m) => ({
      done: m[1] === "x",
      text: m[2],
      outcomes: [...m[2].matchAll(/\bO([1-9])\b/g)].map((x) => x[1]),
    }));
}

function readPlans(requireOutcome) {
  if (!existsSync(".loop")) return [];
  return readdirSync(".loop", { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(`.loop/${d.name}/plan.md`))
    .map((d) => ({ name: d.name, ...checkPlan(readFileSync(`.loop/${d.name}/plan.md`, "utf8"), { requireOutcome }) }));
}

function gate() {
  const cmd = getCheckCommand();
  if (flags.has("--no-check")) return { state: "skipped", cmd, text: `${cmd} (not run: --no-check)` };
  const r = spawnSync("sh", ["-c", cmd], { encoding: "utf8" });
  const text = `${r.stdout}${r.stderr}`.trim().split("\n").slice(0, 6).join("\n");
  return { state: r.status === 0 ? "ok" : "fail", cmd, text };
}

function outcomeState(tasks) {
  if (tasks.length === 0) return "gap";
  const done = tasks.filter((t) => t.done).length;
  return done === tasks.length ? "ok" : done ? "part" : "todo";
}

const LABEL = { ok: "✓ done", part: "◐ in progress", todo: "○ planned", gap: "⚠ no task yet" };

function card(o, tasks) {
  const mine = tasks.filter((t) => t.outcomes.includes(o.n));
  const state = outcomeState(mine);
  const pct = mine.length ? Math.round((100 * mine.filter((t) => t.done).length) / mine.length) : 0;
  const list = mine
    .map((t) => `<li class="${t.done ? "d" : ""}">${t.done ? "✓" : "○"} ${esc(t.text)}</li>`)
    .join("");
  const hint = state === "gap" ? `<p class="hint">Add a task tagged O${o.n} to ${config.tasks}.</p>` : "";
  return `<section class="card ${state}"><header><b>O${o.n} · ${esc(o.title)}</b><span>${LABEL[state]}</span></header>
<div class="bar"><i style="width:${pct}%"></i></div><p class="mut">${esc(o.text).replace(/`([^`]+)`/g, "<code>$1</code>")}</p><ul>${list}</ul>${hint}</section>`;
}

function standaloneTasks(tasks) {
  if (!tasks.length) return `<p class="mut">No tasks found in ${esc(config.tasks)}.</p>`;
  const items = tasks.map((t) => `<li class="${t.done ? "d" : ""}">${t.done ? "✓" : "○"} ${esc(t.text)}</li>`).join("");
  return `<section class="card"><ul>${items}</ul></section>`;
}

function planRows(plans, hasGoal) {
  if (!plans.length)
    return "<p class='mut'>No loop plans yet. They appear after <code>/shiploop:run</code>.</p>";
  return plans
    .map((p) => {
      const why = p.ok ? (hasGoal && p.outcome ? `serves O${p.outcome}` : "valid plan") : `missing: ${p.missing.join(", ")}`;
      return `<li class="${p.ok ? "ok" : "bad"}">${p.ok ? "✓" : "✗"} ${esc(p.name)} <small>${esc(why)}</small></li>`;
    })
    .join("");
}

function page(outcomes, tasks, plans, g) {
  const hasGoal = outcomes.length > 0;
  const doneTasks = tasks.filter((t) => t.done).length;
  const untagged = hasGoal ? tasks.filter((t) => !t.outcomes.length) : [];
  const doneCount = outcomes.filter(
    (o) => outcomeState(tasks.filter((t) => t.outcomes.includes(o.n))) === "ok",
  ).length;
  const subtitle = hasGoal
    ? `${doneCount}/${outcomes.length} outcomes done · ${doneTasks}/${tasks.length} tasks done`
    : `${doneTasks}/${tasks.length} tasks done · standalone ${esc(config.tasks)}`;
  const warn = untagged.length
    ? `<div class="warn">⚠ ${untagged.length} task(s) in ${esc(config.tasks)} have no O&lt;n&gt; tag: ${untagged.map((t) => esc(t.text.slice(0, 50))).join(" · ")}</div>`
    : "";
  const body = hasGoal
    ? `<h2>Outcomes</h2><div class="grid">${outcomes.map((o) => card(o, tasks)).join("")}</div>`
    : `<h2>Tasks</h2>${standaloneTasks(tasks)}`;
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(repoName)} goal</title>
<style>:root{--bg:#fff;--fg:#111;--mut:#666;--card:#f4f6f8;--ok:#0a8a3a;--part:#0a6cff;--todo:#888;--gap:#b34d00;--bad:#c62839}
@media (prefers-color-scheme:dark){:root{--bg:#121417;--fg:#eee;--mut:#9aa;--card:#1c2026;--ok:#4cd07d;--part:#6aa9ff;--todo:#889;--gap:#ffa04d;--bad:#ff6b7a}}
body{font:17px/1.5 system-ui;background:var(--bg);color:var(--fg);max-width:820px;margin:32px auto;padding:0 16px}
h1{margin:0;font-size:26px}h2{font-size:19px;margin:28px 0 8px}.mut{color:var(--mut);font-size:14px;margin:6px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.card{background:var(--card);border-radius:12px;padding:12px 14px;border-top:6px solid var(--todo)}
.card header{display:flex;justify-content:space-between;gap:8px;font-size:15px}.card header span{white-space:nowrap}
.ok{border-color:var(--ok)}.part{border-color:var(--part)}.gap{border-color:var(--gap)}
.bar{height:8px;background:var(--bg);border-radius:4px;margin:8px 0}.bar i{display:block;height:100%;background:var(--ok);border-radius:4px}
ul{padding:0;list-style:none;margin:6px 0;font-size:14px}li.d{color:var(--mut)}.hint{color:var(--gap);font-size:14px;margin:4px 0}
.gate{border-left:6px solid var(--todo);background:var(--card);padding:10px 14px;border-radius:10px;white-space:pre-wrap;font:14px ui-monospace,monospace}
.gate.ok{border-color:var(--ok)}.gate.fail{border-color:var(--bad)}li.ok{color:var(--ok)}li.bad{color:var(--bad)}li small{color:var(--mut)}
.warn{border:3px solid var(--gap);border-radius:10px;padding:10px 14px;margin:12px 0;font-size:15px}</style>
<h1>${esc(repoName)} → ${hasGoal ? esc(config.goal) : esc(config.tasks)}</h1><p class="mut">${subtitle} · stacks: ${esc(config.detected.stacks.join(", ") || "generic")} · generated ${new Date().toLocaleString()}</p>
${warn}<h2>Green gate</h2><div class="gate ${g.state}">${esc(g.text || g.cmd)}</div>
${body}
<h2>Loop plans</h2><ul>${planRows(plans, hasGoal)}</ul>`;
}

const outcomes = readOutcomes(config.goal);
const tasks = readTasks();
mkdirSync(".loop", { recursive: true });
writeFileSync(".loop/goal.html", page(outcomes, tasks, readPlans(outcomes.length > 0), gate()));
const gaps = outcomes.filter((o) => !tasks.some((t) => t.outcomes.includes(o.n))).map((o) => `O${o.n}`);
const gapStr = outcomes.length ? ` · gaps: ${gaps.join(" ") || "none"}` : "";
console.log(
  `goal: ${tasks.filter((t) => t.done).length}/${tasks.length} tasks${gapStr} → .loop/goal.html`,
);
if (!flags.has("--no-open")) spawnSync("open", [".loop/goal.html"]);
