// The one place that knows how shiploop stores things. Every script reads and writes through here.
//
// TASKS.md (human-edited; config.tasks)
//   - [ ] <text, optional O<n> tags> #t<n>   open
//   - [x] <text> #t<n>                       done
//   ids are added once by the loop and never change, so renaming a task keeps its history.
//
// .loop/ (machine-written; gitignore it)
//   state                     live run snapshot (JSON, no extension so project linters skip it)
//   QUESTION ANSWER PLAN_SUBMITTED   inbox between the loop, Claude and Plan Studio
//   events.jsonl              append-only log: {at, task, kind, ...}; kind = stage | answer | blocked | stopped | shipped
//   tasks/<id>/               per task: plan.md plan.html <stage>.log diff.patch review-notes.md rejected.md
//   plans/<slug>/             ad-hoc /shiploop:plan stores
//   status.html goal.html     boards
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const ROOT = ".loop";
export const PATHS = {
  state: `${ROOT}/state`,
  question: `${ROOT}/QUESTION`,
  answer: `${ROOT}/ANSWER`,
  planSubmitted: `${ROOT}/PLAN_SUBMITTED`,
  events: `${ROOT}/events.jsonl`,
  tasks: `${ROOT}/tasks`,
  plans: `${ROOT}/plans`,
  status: `${ROOT}/status.html`,
  goal: `${ROOT}/goal.html`,
};

const read = (f) => (existsSync(f) ? readFileSync(f, "utf8") : "");

// ── TASKS.md ────────────────────────────────────────────────────────────────

const TASK_LINE = /^- \[( |x|X)\] (.+?)(?:\s+#(t\d+))?\s*$/;

export function parseTasks(text) {
  return text.split("\n").flatMap((line, i) => {
    const m = line.match(TASK_LINE);
    if (!m) return [];
    return [{ i, id: m[3] ?? null, done: m[1] !== " ", text: m[2].trim(), outcomes: [...m[2].matchAll(/\bO([1-9])\b/g)].map((x) => x[1]) }];
  });
}

export const readTasks = (file) => parseTasks(read(file));
export const nextOpen = (file) => readTasks(file).find((t) => !t.done) ?? null;

const formatTask = (t) => `- [${t.done ? "x" : " "}] ${t.text}${t.id ? ` #${t.id}` : ""}`;

function rewrite(file, fn) {
  const lines = read(file).split("\n");
  const tasks = parseTasks(lines.join("\n"));
  let changed = 0;
  for (const t of tasks) {
    const next = fn(t, tasks);
    if (next) {
      lines[t.i] = formatTask(next);
      changed += 1;
    }
  }
  if (changed) writeFileSync(file, lines.join("\n"));
  return changed;
}

// Gives every task without an id the next free #t<n>. Returns how many were added.
export function assignIds(file) {
  let n = Math.max(0, ...readTasks(file).map((t) => Number(t.id?.slice(1) ?? 0)));
  return rewrite(file, (t) => (t.id ? null : { ...t, id: `t${++n}` }));
}

export const markDone = (file, id) => rewrite(file, (t) => (t.id === id && !t.done ? { ...t, done: true } : null));

// ── .loop/ ──────────────────────────────────────────────────────────────────

export function ensureStore() {
  mkdirSync(PATHS.tasks, { recursive: true });
  mkdirSync(PATHS.plans, { recursive: true });
  migrateLegacyDirs();
}

// v0.2 kept stores at .loop/<slug>/; move them under .loop/plans/ once.
function migrateLegacyDirs() {
  for (const d of readdirSync(ROOT, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name === "tasks" || d.name === "plans") continue;
    const to = join(PATHS.plans, d.name);
    if (!existsSync(to)) renameSync(join(ROOT, d.name), to);
  }
}

export const taskDir = (id) => `${PATHS.tasks}/${id}`;

export function listPlans() {
  return ["tasks", "plans"].flatMap((kind) => {
    const base = PATHS[kind];
    if (!existsSync(base)) return [];
    return readdirSync(base, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(base, d.name, "plan.md")))
      .map((d) => ({ kind, name: d.name, dir: join(base, d.name), text: read(join(base, d.name, "plan.md")) }));
  });
}

// ── events.jsonl ────────────────────────────────────────────────────────────

export function logEvent(ev) {
  mkdirSync(ROOT, { recursive: true });
  appendFileSync(PATHS.events, `${JSON.stringify({ at: new Date().toISOString(), ...ev })}\n`);
}

export function readEvents() {
  return read(PATHS.events)
    .split("\n")
    .filter(Boolean)
    .flatMap((l) => {
      try {
        return [JSON.parse(l)];
      } catch {
        return [];
      }
    });
}

export const lessons = (events = readEvents()) => events.filter((e) => e.kind === "answer");

// Latest known state per task id: "blocked" | "stopped" | "running" | "shipped".
export function taskStates(events = readEvents()) {
  const out = {};
  for (const e of events) {
    if (!e.task) continue;
    if (e.kind === "stage") out[e.task] = { state: "running", stage: e.stage };
    else if (e.kind === "blocked" || e.kind === "stopped" || e.kind === "shipped")
      out[e.task] = { state: e.kind, stage: e.stage, question: e.question };
  }
  return out;
}

// ── live state + inbox ──────────────────────────────────────────────────────

export function readState() {
  const raw = read(PATHS.state).trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export const writeState = (s) => writeFileSync(PATHS.state, JSON.stringify(s));
export const readInbox = (name) => read(PATHS[name]).trim();
export function writeInbox(name, text) {
  mkdirSync(ROOT, { recursive: true });
  writeFileSync(PATHS[name], `${text}\n`);
}
