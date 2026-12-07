// shiploop: pick > plan > implement > check > review > protect > ship, for the open tasks in TASKS.md.
// Usage: node <plugin>/scripts/loop.mjs [--all] [--approve-plan] [--dry-run] [--no-open]
// Pauses and pings you when an agent writes NEEDS_YOU, a stage fails, or protect flags gate edits/suppressions.
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { config, getCheckCommand } from "./config.mjs";
import { askUser, createStatus, finish, setStage, startTask } from "./loop-ui.mjs";
import { checkPlan, hasGoalFile, planFormat } from "./plan-check.mjs";
import { classifyTask, hasCmd, inspectProtectedChanges, reviewChecklist, taskGuidance } from "./stacks.mjs";
import { assignIds, ensureStore, logEvent, markDone, nextOpen, PATHS, readTasks, taskDir } from "./store.mjs";

const TASKS = config.tasks;
const flags = new Set(process.argv.slice(2));
const BUDGET = process.env.LOOP_BUDGET_USD ?? String(config.budgetUsd);
const MODELS = config.models;
const PROFILE = childProfile(process.env.LOOP_PROFILE ?? config.profile);
const STUDIO_SCRIPT = fileURLToPath(new URL("./plan-studio.mjs", import.meta.url));
const ASK_RULE =
  "\nIf you need a decision only the user can make, or you are truly blocked, stop and output one line: NEEDS_YOU: <short question>.";
// Reuse before reimplementing: checked in plan, build and review.
const LIB_RULE =
  "\nBefore writing new code, check whether a library already in the project (package.json, pyproject, go.mod, Cargo.toml; its docs or installed source) provides it; use that API instead of reimplementing. If you reimplement anyway, justify it in one line in your summary.";
const LIB_REVIEW =
  "Flag any reimplemented feature that a library already in the project provides (name the library API).";
let status;
let child;
let studioProc;
let answered = 0;

const git = (...a) => spawnSync("git", a, { encoding: "utf8" }).stdout?.trim() ?? "";
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const changedFiles = () =>
  git("status", "--porcelain")
    .split("\n")
    .map((l) => l.slice(3).trim().split(" -> ").pop()) // renames: keep the new path
    .filter(Boolean);

function existingDocs() {
  return ["AGENTS.md", "CLAUDE.md", config.goal].filter((f) => f && existsSync(f));
}

// Token-lean child sessions. thin: no MCP, no claude.ai connectors; project skills kept; uses ~/.claude-thin
// when present (keeps hooks + subagents). bare: `--bare` (needs ANTHROPIC_API_KEY, else falls back to thin).
function childProfile(name) {
  if (name === "full") return { name, flags: [], env: process.env };
  if (name === "bare" && process.env.ANTHROPIC_API_KEY) return { name, flags: ["--bare"], env: process.env };
  const env = { ...process.env, ENABLE_CLAUDEAI_MCP_SERVERS: "false", CLAUDE_CODE_SYNC_SKILLS: "0" };
  const thinDir = join(homedir(), ".claude-thin");
  if (!process.env.CLAUDE_CONFIG_DIR && existsSync(thinDir)) env.CLAUDE_CONFIG_DIR = thinDir;
  return { name: "thin", flags: ["--strict-mcp-config"], env };
}

function run(cmd, argv, env = process.env) {
  return new Promise((resolve) => {
    const p = spawn(cmd, argv, { stdio: ["ignore", "pipe", "pipe"], env });
    child = p;
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("close", (code) => resolve({ ok: code === 0, out: `${stdout}${stderr}`.trim(), stdout, cost: 0 }));
  });
}

const runCheck = () => run("sh", ["-c", getCheckCommand(changedFiles())]);

// Concurrency cap: child `claude -p` calls wait for a slot (config.concurrency, default 1 = sequential).
const slots = { free: Math.max(1, Number(config.concurrency) || 1), queue: [] };
async function withSlot(fn) {
  if (slots.free > 0) slots.free -= 1;
  else await new Promise((resolve) => slots.queue.push(resolve));
  try {
    return await fn();
  } finally {
    const next = slots.queue.shift();
    if (next) next();
    else slots.free += 1;
  }
}

// Rate limits: the child exits non-zero or returns is_error with a 429 / rate-limit message.
const RATE_LIMIT = /\b429\b|rate[ _-]?limit|too many requests|overloaded/i;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const backoffMs = (attempt, { baseMs, maxMs }) =>
  Math.min(maxMs, baseMs * 2 ** attempt) * (0.8 + Math.random() * 0.4); // +/-20% jitter

// Read-only calls (plan, review, note) get the conservative list; build gets the stack list.
const READ_ONLY_TOOLS = config.childAllowedTools;

async function claude(model, prompt, extra = [], tools = READ_ONLY_TOOLS) {
  const args = [
    "-p",
    ...PROFILE.flags,
    "--output-format",
    "json",
    "--model",
    model,
    "--max-budget-usd",
    BUDGET,
    "--max-turns",
    String(config.maxTurns),
    ...(tools.length ? ["--allowedTools", ...tools] : []),
    ...extra,
    "--",
    prompt,
  ];
  const { attempts } = config.retry;
  for (let attempt = 0; ; attempt += 1) {
    const r = await withSlot(() => run("claude", args, PROFILE.env));
    let parsed = null;
    try {
      parsed = JSON.parse(r.stdout);
    } catch {
      parsed = null;
    }
    const text = parsed ? String(parsed.result ?? "") : r.out;
    const limited = !r.ok && RATE_LIMIT.test(`${r.out} ${text}`);
    if (limited && attempt + 1 < attempts) {
      const wait = backoffMs(attempt, config.retry);
      logEvent({ kind: "rate_limit", model, attempt: attempt + 1, waitMs: Math.round(wait) });
      await sleep(wait);
      continue;
    }
    if (!parsed) return r;
    return { ok: r.ok && !parsed.is_error, out: text, cost: parsed.total_cost_usd ?? 0 };
  }
}

const build = (prompt) =>
  claude(
    MODELS.build,
    prompt + LIB_RULE + ASK_RULE,
    ["--permission-mode", "acceptEdits"],
    config.allowedTools,
  );

function pick() {
  const t = nextOpen(TASKS);
  if (!t) return null;
  return { ...t, type: classifyTask(t.text, config.detected.stacks), dir: taskDir(t.id ?? "new") };
}

function needsYou(r) {
  const m = r.out.match(/NEEDS_YOU:\s*(.+)/);
  if (m?.[1]) return m[1].trim();
  if (r.ok) return null;
  const tail = r.out.split("\n").slice(-3).join(" ").slice(0, 200);
  return `This stage failed: ${tail || "no output"}. Type guidance to retry.`;
}

// Runs a stage; on NEEDS_YOU or failure, pauses for the user and retries with their answer.
// Every stage and answer goes to .loop/events.jsonl: repeated answers should become a check, not a habit.
async function step(task, name, fn) {
  let guidance = "";
  for (;;) {
    setStage(status, name, "running");
    const r = await fn(guidance);
    appendFileSync(`${task.dir}/${name}.log`, `${r.out}\n---\n`);
    const question = needsYou(r);
    logEvent({ task: task.id, kind: "stage", stage: name, ok: !question, costUsd: r.cost ?? 0 });
    if (!question) {
      setStage(status, name, "ok", r.cost);
      return r.out;
    }
    setStage(status, name, "waiting", r.cost);
    const answer = await askUser(status, question);
    if (!answer || answer === "q") stop(task, name, question);
    logEvent({ task: task.id, kind: "answer", stage: name, question, answer });
    answered += 1;
    guidance = `\n\nYou asked: "${question}". The user answered: ${answer}`;
  }
}

function stop(task, name, question) {
  studioProc?.kill("SIGTERM");
  logEvent({ task: task.id, kind: "blocked", stage: name, question });
  setStage(status, name, "fail");
  finish(status, `✗ Stopped at ${name}. Branch ${status.branch} kept as is.`);
  process.exit(1);
}

async function checkAndFix(guidance) {
  const checkCmd = getCheckCommand(changedFiles());
  const r = await run("sh", ["-c", checkCmd]);
  if (r.ok) return r;
  const fix = await build(
    `The gate (${checkCmd}) is red. Fix every error below in one pass, then rerun it.${guidance}\n\n${r.out}`,
  );
  if (fix.out.includes("NEEDS_YOU")) return fix;
  const again = await runCheck();
  return { ...again, cost: fix.cost };
}

function stageFiles(untrackedAtStart) {
  git("add", "-u");
  const mine = git("ls-files", "--others", "--exclude-standard")
    .split("\n")
    .filter((f) => f && !untrackedAtStart.has(f));
  if (mine.length) git("add", "--", ...mine);
}

function resolveReviewer() {
  const eng = config.review.engine;
  if (eng === "none") return { engine: "none", label: "none" };
  if (eng === "cursor-agent" || (eng === "auto" && hasCmd("cursor-agent"))) {
    return { engine: "cursor-agent", label: `cursor-agent (${config.review.model})` };
  }
  return { engine: "claude", label: `claude (${config.review.fallbackModel}, read-only)` };
}

async function review(task, untrackedAtStart, guidance) {
  const rev = resolveReviewer();
  if (rev.engine === "none") return { ok: true, out: "review skipped", cost: 0 };
  stageFiles(untrackedAtStart);
  writeFileSync(`${task.dir}/diff.patch`, git("diff", "--cached"));
  const docs = existingDocs().join(", ") || "project conventions";
  const checks = reviewChecklist(config.detected.stacks);
  const ask = `Review the diff in ${task.dir}/diff.patch for task "${task.text}" (${taskGuidance(task.type)}) against ${docs}.
${checks ? `${checks}\n` : ""}${LIB_REVIEW}\nStart your reply with one line: VERDICT: SHIP when there are no real problems, else VERDICT: FIX.
After FIX, list only real problems as file:line, why, fix (max 10). Work left for later tasks is not a problem.`;
  const r =
    rev.engine === "cursor-agent"
      ? await run("cursor-agent", ["-p", "--mode", "ask", "--model", config.review.model, "--trust", "--output-format", "text", ask])
      : await claude(config.review.fallbackModel, ask, ["--disallowedTools", "Edit", "Write", "NotebookEdit", "Bash"]);
  if (!r.ok || /VERDICT:\s*SHIP/.test(r.out)) return r;
  appendFileSync(`${task.dir}/review-notes.md`, `${r.out}\n`);
  const fix =
    await build(`A second engine reviewed this change. Fix the points you agree with. For each point you reject,
append one line with the reason to ${task.dir}/rejected.md. Then run the gate (${getCheckCommand(changedFiles())}).${guidance}\n\n${r.out}`);
  if (fix.out.includes("NEEDS_YOU")) return fix;
  const checked = await checkAndFix(guidance);
  return { ...checked, cost: fix.cost + checked.cost };
}

// Deterministic, $0: guards gate files, mixed-manifest lint sections, and new inline suppressions.
function protect(task, untrackedAtStart, guidance) {
  stageFiles(untrackedAtStart);
  const touched = inspectProtectedChanges(git, config);
  if (!touched.length) return { ok: true, out: "no gate files or suppressions touched", cost: 0 };
  if (guidance) return { ok: true, out: `kept: ${touched.join(", ")}`, cost: 0 };
  return {
    ok: false,
    out: `NEEDS_YOU: Gate check flagged: ${touched.join(", ")} (see ${task.dir}/diff.patch). Type y to keep them, or q to stop.`,
    cost: 0,
  };
}

// Models sometimes wrap the message in ``` fences or add their own trailer; keep only the message.
const cleanMessage = (text) =>
  text
    .replace(/^```\w*\n?|\n?```$/g, "")
    .replace(/\n*Co-Authored-By:.*$/gim, "")
    .trim();

async function ship(task, untrackedAtStart) {
  markDone(TASKS, task.id);
  stageFiles(untrackedAtStart);
  const goalHint = hasGoalFile(config.goal) ? `the ${config.goal} outcome it serves and ` : "";
  const msgPrompt = `Write a conventional commit message for task "${task.text}". Subject max 72 chars.
Body: ${goalHint}what changed and why. Output only the message.\n\n${git("diff", "--cached", "--stat")}`;
  const note = await claude(MODELS.note, msgPrompt);
  const msg = cleanMessage(note.ok ? note.out : "") || `${task.type === "fix" ? "fix" : "feat"}: ${task.text.slice(0, 60)}`;
  const r = spawnSync(
    "git",
    ["commit", "-q", "-m", `${msg}\n\nCo-Authored-By: Claude <noreply@anthropic.com>`],
    { encoding: "utf8" },
  );
  if (r.status === 0) logEvent({ task: task.id, kind: "shipped", branch: status.branch, commit: git("rev-parse", "--short", "HEAD") });
  return { ok: r.status === 0, out: `${r.stdout}${r.stderr}`, cost: note.cost ?? 0 };
}

// Plan, then validate it deterministically; one automatic replan, then ask the user.
async function planChecked(prompt, requireOutcome) {
  const ask = (p) => claude(MODELS.plan, p, ["--disallowedTools", "Edit", "Write", "NotebookEdit"]);
  let r = await ask(prompt);
  if (!r.ok || r.out.includes("NEEDS_YOU")) return r;
  let v = checkPlan(r.out, { requireOutcome });
  if (!v.ok) {
    const again = await ask(
      `${prompt}\n\nYour last plan is missing: ${v.missing.join(", ")}. Rewrite it in the format.`,
    );
    r = { ...again, cost: (r.cost ?? 0) + (again.cost ?? 0) };
    v = checkPlan(r.out, { requireOutcome });
  }
  if (v.ok) return r;
  return {
    ...r,
    out: `${r.out}\nNEEDS_YOU: The plan is still missing ${v.missing.join(", ")}. Give guidance to replan.`,
  };
}

function renderTaskPlanHtml(task, plan) {
  const field = (name) => (plan.match(new RegExp(`^${name}:\\s*(.+)$`, "im"))?.[1] ?? "").trim();
  const rows = [
    ["Goal", field("Goal")],
    ["Approach", field("Approach")],
    ["Tests", field("Tests?")],
    ["Done when", field("Done when")],
  ]
    .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v || "See plan.md")}</td></tr>`)
    .join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Plan: ${esc(task.text)}</title>
<style>:root{--bg:#fff;--fg:#111;--mut:#555;--card:#f5f7fb;--line:#2b2b2b;--a:#0a6cff;--b:#d95f00;--ok:#0a8a3a;--bad:#d62839;--bd:#c9d1dc}
@media (prefers-color-scheme:dark){:root{--bg:#111418;--fg:#f4f4f4;--mut:#aab2bd;--card:#1b2027;--line:#d8dde4;--a:#6aa9ff;--b:#ffa04d;--ok:#4cd07d;--bad:#ff6b7a;--bd:#38414d}}
*{box-sizing:border-box}body{margin:0 auto;max-width:1100px;padding:16px;background:var(--bg);color:var(--fg);font:18px/1.5 system-ui,sans-serif}
h1{font-size:clamp(24px,4vw,34px);margin:.3em 0}header{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.badge{display:inline-block;padding:2px 10px;border-radius:999px;font:600 14px/1.6 system-ui;background:var(--a);color:var(--bg)}
.box{border:3px solid var(--b);border-radius:12px;padding:12px 16px;background:var(--card);margin:14px 0}
svg{display:block;width:100%;height:auto;margin:8px 0}svg text{font-size:24px;fill:var(--fg);font-family:inherit}
.node{fill:var(--card);stroke:var(--a);stroke-width:3}.edge{stroke:var(--line);stroke-width:3;fill:none;marker-end:url(#arr)}
.scroll{overflow-x:auto}.scroll svg{min-width:640px}table{border-collapse:collapse;width:100%;margin:12px 0;font-size:16px}
th,td{border:2px solid var(--bd);padding:8px 10px;text-align:left;vertical-align:top}th{background:var(--card);width:140px}
pre{background:var(--card);border:2px solid var(--bd);border-radius:8px;padding:12px;overflow-x:auto;font:14px/1.5 ui-monospace,Menlo,monospace}</style>
<header><h1>${esc(task.text)}</h1><span class="badge">Draft</span></header>
<div class="box"><b>Stacks:</b> ${esc(config.detected.stacks.join(", ") || "generic")} · <b>Type:</b> ${esc(task.type)} · <b>Gate:</b> <code>${esc(getCheckCommand())}</code></div>
<div class="scroll"><svg viewBox="0 0 1000 120" role="img" aria-label="shiploop stages">
<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--line)"/></marker></defs>
<g><rect class="node" x="15" y="24" width="130" height="64" rx="12"/><text x="80" y="64" text-anchor="middle">plan</text></g><path class="edge" d="M145 56H181"/>
<g><rect class="node" x="181" y="24" width="142" height="64" rx="12"/><text x="252" y="64" text-anchor="middle">build</text></g><path class="edge" d="M323 56H359"/>
<g><rect class="node" x="359" y="24" width="136" height="64" rx="12"/><text x="427" y="64" text-anchor="middle">check</text></g><path class="edge" d="M495 56H531"/>
<g><rect class="node" x="531" y="24" width="136" height="64" rx="12"/><text x="599" y="64" text-anchor="middle">review</text></g><path class="edge" d="M667 56H703"/>
<g><rect class="node" x="703" y="24" width="136" height="64" rx="12"/><text x="771" y="64" text-anchor="middle">protect</text></g><path class="edge" d="M839 56H875"/>
<g><rect class="node" x="875" y="24" width="110" height="64" rx="12"/><text x="930" y="64" text-anchor="middle">ship</text></g>
</svg></div>
<table>${rows}</table>
<pre><code>${esc(plan)}</code></pre></html>`;
}

// Autonomy slider: with --approve-plan you review each plan (in Plan Studio by default) before code is written.
async function approvedPlan(task, planPrompt, requireOutcome, first) {
  let plan = first;
  for (;;) {
    writeFileSync(`${task.dir}/plan.md`, plan);
    if (!flags.has("--approve-plan")) return plan;
    if (config.visualPlan !== false) {
      writeFileSync(`${task.dir}/plan.html`, renderTaskPlanHtml(task, plan));
      if (!studioProc) {
        const sArgs = [STUDIO_SCRIPT, "serve", task.dir, "--no-notify"];
        if (flags.has("--no-open")) sArgs.push("--no-open");
        studioProc = spawn("node", sArgs, { stdio: "ignore" });
      }
    }
    setStage(status, "plan", "waiting");
    const a = await askUser(
      status,
      `Plan ready in ${task.dir}/plan.md. Approve in Plan Studio or type y to build, or changes to replan.`,
    );
    if (!a || a === "q") stop(task, "plan", "plan not approved");
    if (/^y(es)?$/i.test(a)) {
      studioProc?.kill("SIGTERM");
      studioProc = null;
      setStage(status, "plan", "ok");
      return plan;
    }
    plan = await step(task, "plan", (g) =>
      planChecked(`${planPrompt}\n\nYour previous plan:\n${plan}\n\nThe user wants these changes: ${a}${g}`, requireOutcome),
    );
  }
}

async function runTask(task, untrackedAtStart) {
  mkdirSync(task.dir, { recursive: true });
  startTask(status, task);
  const requireOutcome = hasGoalFile(config.goal);
  const docs = existingDocs().join(" and ");
  const docsNote = docs ? `Read ${docs}. ` : "";
  const planPrompt = `Task: ${task.text}\nStacks: ${config.detected.stacks.join(", ") || "generic"}. ${taskGuidance(task.type)}\n${docsNote}Output only the plan, no code edits:
${planFormat(requireOutcome)}${LIB_RULE}${ASK_RULE}`;
  const plan = await approvedPlan(
    task,
    planPrompt,
    requireOutcome,
    await step(task, "plan", (g) => planChecked(planPrompt + g, requireOutcome)),
  );
  const gateCmd = getCheckCommand();
  await step(task, "implement", (g) =>
    build(`Implement task "${task.text}" with this plan. ${taskGuidance(task.type)}
${docsNote}Map first, read all then edit all, test once. Finish when \`${gateCmd}\` is green.${g}\n\n${plan}`),
  );
  await step(task, "check", checkAndFix);
  await step(task, "review", (g) => review(task, untrackedAtStart, g));
  await step(task, "protect", (g) => protect(task, untrackedAtStart, g));
  await step(task, "ship", () => ship(task, untrackedAtStart));
  status.done += 1;
}

let current;
process.on("SIGTERM", () => {
  child?.kill("SIGTERM");
  if (current) logEvent({ task: current.id, kind: "stopped", stage: status?.stages.find((s) => s.state === "running" || s.state === "waiting")?.name });
  studioProc?.kill("SIGTERM");
  if (status) finish(status, `✗ Stopped by you. Branch ${status.branch} kept as is.`);
  process.exit(1);
});

// Stable ids go in once, as their own commit, so a stopped run never leaves TASKS.md dirty.
function commitTaskIds() {
  if (!assignIds(TASKS)) return;
  const tracked = spawnSync("git", ["ls-files", "--error-unmatch", TASKS]).status === 0;
  if (tracked) git("commit", "-q", "-m", "chore: assign shiploop task ids", "--", TASKS);
}

async function main() {
  if (git("status", "--porcelain", "--untracked-files=no")) {
    console.error("Commit or stash tracked changes first.");
    process.exit(1);
  }
  const first = pick();
  if (!first) return console.log(`No open tasks in ${TASKS}.`);
  if (flags.has("--dry-run")) {
    const rev = resolveReviewer();
    console.log(`Next: [${first.type}] ${first.text} #${first.id ?? "(id on first run)"}`);
    console.log(`Stacks: ${config.detected.stacks.join(", ") || "generic"}${config.detected.dbtDir ? ` (dbt: ${config.detected.dbtDir})` : ""}`);
    console.log(`Gate: ${getCheckCommand()}`);
    console.log(`Review: ${rev.label} · Protect: ${config.protect.length} gate paths + diff checks`);
    return;
  }
  ensureStore();
  const untrackedAtStart = new Set(git("ls-files", "--others", "--exclude-standard").split("\n"));
  const branch = `loop/${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
  spawnSync("git", ["switch", "-q", "-c", branch]);
  commitTaskIds();
  const open = readTasks(TASKS).filter((t) => !t.done).length || 1;
  status = createStatus(branch, flags.has("--all") ? open : 1);
  const firstTask = pick();
  startTask(status, firstTask);
  if (!flags.has("--no-open")) spawnSync("open", [PATHS.status]);
  for (let task = firstTask; task; task = flags.has("--all") ? pick() : null) {
    current = task;
    await runTask(task, untrackedAtStart);
  }
  const lessons = answered ? ` · ${answered} answer(s) logged: run ctl.mjs lessons and turn repeats into checks` : "";
  finish(
    status,
    `✓ Done on ${branch} (${status.done} task)${lessons}. Merge: git switch - && git merge --ff-only ${branch}`,
  );
}

main();
