// shiploop: pick > plan > implement > check > review > protect > ship, for the open tasks in TASKS.md.
// Usage: node <plugin>/scripts/loop.mjs [--all] [--approve-plan] [--dry-run] [--no-open]
// Pauses and pings you when an agent writes NEEDS_YOU, a stage fails, or an agent edits a gate file.
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { config, isProtected } from "./config.mjs";
import { askUser, createStatus, finish, setStage, startTask } from "./loop-ui.mjs";
import { checkPlan, PLAN_FORMAT } from "./plan-check.mjs";

const TASKS = config.tasks;
const flags = new Set(process.argv.slice(2));
const BUDGET = process.env.LOOP_BUDGET_USD ?? String(config.budgetUsd);
const MODELS = config.models;
const BUILD_TOOLS = ["Bash(npm run:*)", "Bash(npm i:*)", "Bash(npm install:*)", "Bash(npx:*)"].concat([
  "Bash(mkdir:*)",
  "Bash(rg:*)",
  "Bash(git status:*)",
  "Bash(git diff:*)",
]);
const ASK_RULE =
  "\nIf you need a decision only the user can make, or you are truly blocked, stop and output one line: NEEDS_YOU: <short question>.";
let status;
let child;
let answered = 0;

const git = (...a) => spawnSync("git", a, { encoding: "utf8" }).stdout?.trim() ?? "";

function run(cmd, argv) {
  return new Promise((resolve) => {
    const p = spawn(cmd, argv, { stdio: ["ignore", "pipe", "pipe"] });
    child = p;
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("close", (code) => resolve({ ok: code === 0, out: `${stdout}${stderr}`.trim(), stdout, cost: 0 }));
  });
}

const runCheck = () => run("sh", ["-c", config.check]);

async function claude(model, prompt, extra = []) {
  const r = await run("claude", [
    "-p",
    "--output-format",
    "json",
    "--model",
    model,
    "--max-budget-usd",
    BUDGET,
    ...extra,
    "--",
    prompt,
  ]);
  try {
    const j = JSON.parse(r.stdout);
    return { ok: r.ok && !j.is_error, out: String(j.result ?? ""), cost: j.total_cost_usd ?? 0 };
  } catch {
    return r;
  }
}

const build = (prompt) =>
  claude(MODELS.build, prompt + ASK_RULE, [
    "--permission-mode",
    "acceptEdits",
    "--allowedTools",
    ...BUILD_TOOLS,
  ]);

function pick() {
  const lines = readFileSync(TASKS, "utf8").split("\n");
  const i = lines.findIndex((l) => l.startsWith("- [ ] "));
  if (i < 0) return null;
  const text = lines[i].slice(6).trim();
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-|-$/g, "");
  return { i, text, slug, dir: `.loop/${slug}` };
}

function needsYou(r) {
  const m = r.out.match(/NEEDS_YOU:\s*(.+)/);
  if (m?.[1]) return m[1].trim();
  if (r.ok) return null;
  const tail = r.out.split("\n").slice(-3).join(" ").slice(0, 200);
  return `This stage failed: ${tail || "no output"}. Type guidance to retry.`;
}

// Runs a stage; on NEEDS_YOU or failure, pauses for the user and retries with their answer.
// Every answer is kept in .loop/lessons.md: repeats should become a check, not a habit.
async function step(task, name, fn) {
  let guidance = "";
  for (;;) {
    setStage(status, name, "running");
    const r = await fn(guidance);
    appendFileSync(`${task.dir}/${name}.log`, `${r.out}\n---\n`);
    const question = needsYou(r);
    if (!question) {
      setStage(status, name, "ok", r.cost);
      return r.out;
    }
    setStage(status, name, "waiting", r.cost);
    const answer = await askUser(status, question);
    if (!answer || answer === "q") stop(task, name, question);
    appendFileSync(".loop/lessons.md", `- ${task.slug} · ${name}: ${question} → ${answer}\n`);
    answered += 1;
    guidance = `\n\nYou asked: "${question}". The user answered: ${answer}`;
  }
}

function stop(task, name, question) {
  writeFileSync(`${task.dir}/BLOCKED`, `${name}: ${question}\n`);
  setStage(status, name, "fail");
  finish(status, `✗ Stopped at ${name}. Branch ${status.branch} kept as is.`);
  process.exit(1);
}

async function checkAndFix(guidance) {
  const r = await runCheck();
  if (r.ok) return r;
  const fix = await build(
    `The gate (${config.check}) is red. Fix every error below in one pass, then rerun it.${guidance}\n\n${r.out}`,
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

async function review(task, untrackedAtStart, guidance) {
  stageFiles(untrackedAtStart);
  writeFileSync(`${task.dir}/diff.patch`, git("diff", "--cached"));
  const ask = `Review the diff in ${task.dir}/diff.patch for task "${task.text}" against ${config.goal} and AGENTS.md.
Start your reply with one line: VERDICT: SHIP when there are no real problems, else VERDICT: FIX.
After FIX, list only real problems as file:line, why, fix (max 10). Work left for later tasks is not a problem.`;
  const r = await run("cursor-agent", [
    "-p",
    "--mode",
    "ask",
    "--model",
    MODELS.review,
    "--trust",
    "--output-format",
    "text",
    ask,
  ]);
  if (!r.ok || /VERDICT:\s*SHIP/.test(r.out)) return r;
  appendFileSync(`${task.dir}/review-notes.md`, `${r.out}\n`);
  const fix =
    await build(`A second engine reviewed this change. Fix the points you agree with. For each point you reject,
append one line with the reason to ${task.dir}/rejected.md. Then run the gate.${guidance}\n\n${r.out}`);
  if (fix.out.includes("NEEDS_YOU")) return fix;
  const checked = await checkAndFix(guidance);
  return { ...checked, cost: fix.cost + checked.cost };
}

// Deterministic, $0: an agent loosening its own checks needs your yes.
function protect(task, untrackedAtStart, guidance) {
  stageFiles(untrackedAtStart);
  const touched = git("diff", "--cached", "--name-only").split("\n").filter(isProtected);
  if (!touched.length) return { ok: true, out: "no gate files touched", cost: 0 };
  if (guidance) return { ok: true, out: `kept: ${touched.join(", ")}`, cost: 0 };
  return {
    ok: false,
    out: `NEEDS_YOU: The agent edited gate files: ${touched.join(", ")} (see ${task.dir}/diff.patch). Type y to keep them, or q to stop.`,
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
  const lines = readFileSync(TASKS, "utf8").split("\n");
  lines[task.i] = `- [x] ${task.text}`;
  writeFileSync(TASKS, lines.join("\n"));
  stageFiles(untrackedAtStart);
  const msgPrompt = `Write a conventional commit message for task "${task.text}". Subject max 72 chars.
Body: the ${config.goal} outcome it serves and the hours or worry it removes. Output only the message.\n\n${git("diff", "--cached", "--stat")}`;
  const note = await claude(MODELS.note, msgPrompt);
  const msg = cleanMessage(note.ok ? note.out : "") || `feat: ${task.text.slice(0, 60)}`;
  const r = spawnSync(
    "git",
    ["commit", "-q", "-m", `${msg}\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`],
    { encoding: "utf8" },
  );
  return { ok: r.status === 0, out: `${r.stdout}${r.stderr}`, cost: note.cost ?? 0 };
}

// Plan, then validate it deterministically; one automatic replan, then ask the user.
async function planChecked(prompt) {
  const ask = (p) => claude(MODELS.plan, p, ["--disallowedTools", "Edit", "Write", "NotebookEdit"]);
  let r = await ask(prompt);
  if (!r.ok || r.out.includes("NEEDS_YOU")) return r;
  let v = checkPlan(r.out);
  if (!v.ok) {
    const again = await ask(
      `${prompt}\n\nYour last plan is missing: ${v.missing.join(", ")}. Rewrite it in the format.`,
    );
    r = { ...again, cost: (r.cost ?? 0) + (again.cost ?? 0) };
    v = checkPlan(r.out);
  }
  if (v.ok) return r;
  return {
    ...r,
    out: `${r.out}\nNEEDS_YOU: The plan is still missing ${v.missing.join(", ")}. Give guidance to replan.`,
  };
}

// Autonomy slider: with --approve-plan you read each plan before any code is written.
async function approvedPlan(task, planPrompt, first) {
  let plan = first;
  for (;;) {
    writeFileSync(`${task.dir}/plan.md`, plan);
    if (!flags.has("--approve-plan")) return plan;
    setStage(status, "plan", "waiting");
    const a = await askUser(
      status,
      `Plan ready in ${task.dir}/plan.md. Type y to build it, or changes to replan.`,
    );
    if (!a || a === "q") stop(task, "plan", "plan not approved");
    if (/^y(es)?$/i.test(a)) {
      setStage(status, "plan", "ok");
      return plan;
    }
    plan = await step(task, "plan", (g) =>
      planChecked(`${planPrompt}\n\nYour previous plan:\n${plan}\n\nThe user wants these changes: ${a}${g}`),
    );
  }
}

async function runTask(task, untrackedAtStart) {
  mkdirSync(task.dir, { recursive: true });
  startTask(status, task);
  const planPrompt = `Task: ${task.text}\nRead AGENTS.md and ${config.goal}. Output only the plan, no code edits:
${PLAN_FORMAT}${ASK_RULE}`;
  const plan = await approvedPlan(
    task,
    planPrompt,
    await step(task, "plan", (g) => planChecked(planPrompt + g)),
  );
  await step(task, "implement", (g) =>
    build(`Implement task "${task.text}" with this plan. Reach the goal your way. Follow AGENTS.md: map first, read all then edit all, test once.
Finish when \`${config.check}\` is green.${g}\n\n${plan}`),
  );
  await step(task, "check", checkAndFix);
  await step(task, "review", (g) => review(task, untrackedAtStart, g));
  await step(task, "protect", (g) => protect(task, untrackedAtStart, g));
  await step(task, "ship", () => ship(task, untrackedAtStart));
  status.done += 1;
}

process.on("SIGTERM", () => {
  child?.kill("SIGTERM");
  if (status) finish(status, `✗ Stopped by you. Branch ${status.branch} kept as is.`);
  process.exit(1);
});

async function main() {
  if (git("status", "--porcelain", "--untracked-files=no")) {
    console.error("Commit or stash tracked changes first.");
    process.exit(1);
  }
  const first = pick();
  if (!first) return console.log(`No open tasks in ${TASKS}.`);
  if (flags.has("--dry-run")) return console.log(`Next: ${first.text}`);
  mkdirSync(".loop", { recursive: true });
  const untrackedAtStart = new Set(git("ls-files", "--others", "--exclude-standard").split("\n"));
  const branch = `loop/${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
  spawnSync("git", ["switch", "-q", "-c", branch]);
  const open = readFileSync(TASKS, "utf8").match(/^- \[ \] /gm)?.length ?? 1;
  status = createStatus(branch, flags.has("--all") ? open : 1);
  startTask(status, first);
  if (!flags.has("--no-open")) spawnSync("open", [".loop/status.html"]);
  for (let task = first; task; task = flags.has("--all") ? pick() : null)
    await runTask(task, untrackedAtStart);
  const lessons = answered ? ` · ${answered} answer(s) in .loop/lessons.md: turn repeats into checks` : "";
  finish(
    status,
    `✓ Done on ${branch} (${status.done} task)${lessons}. Merge: git switch - && git merge --ff-only ${branch}`,
  );
}

main();
