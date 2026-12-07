// Control a running shiploop from Claude or a shell: mode | status | answer <text> | stop | lessons | hook
import { existsSync, readFileSync, rmSync } from "node:fs";
import { ICON } from "./loop-ui.mjs";
import { lessons as readLessons, PATHS, readEvents, readInbox, readState, readTasks, writeInbox } from "./store.mjs";

process.chdir(process.env.CLAUDE_PROJECT_DIR ?? process.cwd());
const [cmd, ...rest] = process.argv.slice(2);
const question = readInbox("question");

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function state() {
  const s = readState();
  if (!s) return null;
  return { ...s, running: !s.finished && alive(s.pid) };
}

function status() {
  const s = state();
  if (!s) return "shiploop: no run yet.";
  const stages = s.stages.map((st) => `${ICON[st.state]} ${st.name}`).join("  ");
  const where = s.running ? "running" : s.finished || "stopped";
  const ask = question ? `\n✋ Needs you: ${question}` : "";
  const last = readEvents().findLast((e) => e.task === s.taskId && e.kind === "blocked");
  const blocked = !s.running && last ? `\n✗ Blocked at ${last.stage}: ${last.question}` : "";
  return `▶ ${s.task}${s.taskId ? ` #${s.taskId}` : ""}\n${stages}\n$${s.costUsd.toFixed(2)} · ${s.branch} · ${where}${ask}${blocked}`;
}

function answer() {
  if (!question) return "Nothing is waiting for an answer.";
  const text = rest.join(" ").trim();
  if (!text) return `Waiting on: ${question}`;
  writeInbox("answer", text);
  return text === "q" ? "Sent q: the loop stops." : "Sent. The loop continues.";
}

function stop() {
  if (question) {
    writeInbox("answer", "q");
    return "Sent q: the loop stops.";
  }
  const s = state();
  if (!s?.running) return "shiploop is not running.";
  process.kill(s.pid, "SIGTERM");
  return `Stopped. Branch ${s.branch} kept as is.`;
}

// What /shiploop:go should do next, as one JSON line. First match wins:
// answer (a question waits) > status (loop running) > goal (no goal, no open tasks)
// > tasks (an outcome has no task) > run (open tasks) > done.
// Imports config lazily: it resolves paths at import time (after the chdir) and the hook stays cheap.
async function mode() {
  if (question) return JSON.stringify({ mode: "answer", question });
  const s = state();
  if (s?.running) return JSON.stringify({ mode: "status", task: s.task, branch: s.branch });
  const [{ loadConfig }, { readOutcomes }] = await Promise.all([import("./config.mjs"), import("./plan-check.mjs")]);
  const cfg = loadConfig(".");
  const tasks = readTasks(cfg.tasks);
  const open = tasks.filter((t) => !t.done);
  const outcomes = readOutcomes(cfg.goal);
  const base = { goalFile: cfg.goal, tasksFile: cfg.tasks, outcomes: outcomes.length, open: open.length, done: tasks.length - open.length };
  if (!outcomes.length && !open.length) return JSON.stringify({ mode: "goal", ...base });
  const gaps = outcomes.filter((o) => !tasks.some((t) => t.outcomes.includes(o.n))).map((o) => `O${o.n} ${o.title}`);
  if (gaps.length) return JSON.stringify({ mode: "tasks", gaps, ...base });
  if (open.length) return JSON.stringify({ mode: "run", next: open[0].text, ...base });
  return JSON.stringify({ mode: "done", ...base });
}

// Every answer you gave a paused loop. Repeats are a sign the project needs a check or a doc line.
function lessons() {
  const all = readLessons();
  if (!all.length) return "No answers logged yet.";
  return all.map((e) => `- #${e.task} · ${e.stage}: ${e.question} → ${e.answer}`).join("\n");
}

// SessionStart / UserPromptSubmit: stdout becomes context, so Claude sees a waiting question or plan verdict.
// Hook entry: reads the hook event JSON on stdin and always prints valid JSON:
// {} when there is nothing to say, else hookSpecificOutput.additionalContext for that event.
function hookEventName() {
  if (process.stdin.isTTY) return "SessionStart";
  try {
    return JSON.parse(readFileSync(0, "utf8")).hook_event_name || "SessionStart";
  } catch {
    return "SessionStart";
  }
}

function hook() {
  const msgs = [];
  if (existsSync(PATHS.planSubmitted)) {
    try {
      const p = JSON.parse(readFileSync(PATHS.planSubmitted, "utf8"));
      rmSync(PATHS.planSubmitted, { force: true });
      const act = p.status === "approved" ? "proceed to implement it" : "revise the plan";
      msgs.push(`Plan "${p.planId}" was ${p.status.toUpperCase()} in Plan Studio. Read ${p.feedbackPath} and ${act}.`);
    } catch {
      rmSync(PATHS.planSubmitted, { force: true });
    }
  }
  if (question) {
    msgs.push(`shiploop is paused and needs the user: "${question}". Tell the user; they reply with /shiploop:go <text>.`);
  }
  if (!msgs.length) return "{}";
  return JSON.stringify({ hookSpecificOutput: { hookEventName: hookEventName(), additionalContext: msgs.join("\n") } });
}

const COMMANDS = { mode, status, answer, stop, lessons, hook };
const out = await (COMMANDS[cmd] ?? (() => "Usage: ctl.mjs mode | status | answer <text> | stop | lessons | hook"))();
if (out) console.log(out);
