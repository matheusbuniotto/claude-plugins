// What the user sees while shiploop works: a live terminal board,
// .loop/status.html (auto-refreshing page), and a macOS ping when it needs them.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { PATHS, writeInbox, writeState } from "./store.mjs";

const STAGES = ["plan", "implement", "check", "review", "protect", "ship"];
export const ICON = { pending: "·", running: "◐", ok: "✓", fail: "✗", waiting: "✋" };
const COLOR = { pending: 90, running: 36, ok: 32, fail: 31, waiting: 33 };
const tty = process.stdout.isTTY;
let paused = false;

export function createStatus(branch, total) {
  const s = { branch, total, done: 0, costUsd: 0, startedAt: Date.now(), task: "", dir: "", stages: [] };
  s.question = "";
  s.finished = "";
  if (tty) setInterval(() => !paused && renderTerminal(s), 1000).unref();
  return s;
}

export function startTask(s, task) {
  s.task = task.text;
  s.taskId = task.id;
  s.dir = task.dir;
  s.stages = STAGES.map((name) => ({ name, state: "pending", t0: 0, ms: 0, costUsd: 0 }));
  render(s);
}

export function setStage(s, name, state, costUsd = 0) {
  const st = s.stages.find((x) => x.name === name);
  if (!st) return;
  if (state === "running" && !st.t0) st.t0 = Date.now();
  if (state === "ok" || state === "fail") st.ms = Date.now() - st.t0;
  st.state = state;
  st.costUsd += costUsd;
  s.costUsd += costUsd;
  render(s);
}

export function finish(s, text) {
  s.finished = text;
  render(s);
  notify(text);
}

// Asks once, answered from whichever comes first: the terminal, /shiploop:go, or a .loop/ANSWER file.
export async function askUser(s, question) {
  s.question = question;
  render(s);
  notify(`Needs you: ${question}`);
  paused = true;
  writeInbox("question", question);
  if (!tty) console.log(`NEEDS_YOU ${question} (reply with /shiploop:go <reply> or write .loop/ANSWER)`);
  const ac = new AbortController();
  const answers = [waitForFile(ac.signal)];
  if (process.stdin.isTTY) answers.push(askTerminal(ac.signal));
  const answer = await Promise.race(answers);
  ac.abort();
  rmSync(PATHS.question, { force: true });
  rmSync(PATHS.answer, { force: true });
  paused = false;
  s.question = "";
  render(s);
  return answer;
}

async function askTerminal(signal) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question("\n✋ Your answer (or q to stop): ", { signal })).trim();
  } catch {
    return "";
  } finally {
    rl.close();
  }
}

async function waitForFile(signal) {
  while (!signal.aborted) {
    if (existsSync(PATHS.answer)) return readFileSync(PATHS.answer, "utf8").trim();
    await new Promise((r) => setTimeout(r, 1000));
  }
  return "";
}

const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms / 1000) % 60)).padStart(2, "0")}`;
const elapsed = (st) => (st.state === "running" || st.state === "waiting" ? Date.now() - st.t0 : st.ms);
const money = (n) => (n ? `$${n.toFixed(2)}` : "");
const esc = (t) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function render(s) {
  writeFileSync(PATHS.status, html(s));
  writeState({ ...s, pid: process.pid });
  if (tty && !paused) renderTerminal(s);
  else if (!tty) console.log(s.stages.map((st) => `${ICON[st.state]} ${st.name}`).join("  "));
}

function renderTerminal(s) {
  const head = `shiploop · ${s.branch} · task ${Math.min(s.done + 1, s.total)}/${s.total} · ${money(s.costUsd) || "$0.00"} · ${clock(Date.now() - s.startedAt)}`;
  const rows = s.stages.map((st) => {
    const t = st.state === "pending" ? "" : clock(elapsed(st));
    return `  \x1b[${COLOR[st.state]}m${ICON[st.state]} ${st.name.padEnd(10)}\x1b[0m ${t.padStart(5)}  ${money(st.costUsd)}`;
  });
  const ask = s.question ? `\n\x1b[33m✋ Needs you:\x1b[0m ${s.question}` : "";
  const end = s.finished ? `\n${s.finished}` : "";
  process.stdout.write(
    `\x1b[H\x1b[J\x1b[1m${head}\x1b[0m\n▶ ${s.task}\n${rows.join("\n")}${ask}${end}\n\nlogs: ${s.dir}/  ·  board: ${PATHS.status}\n`,
  );
}

function notify(text) {
  const safe = text.replace(/["\\]/g, "'").slice(0, 180);
  spawnSync("osascript", ["-e", `display notification "${safe}" with title "shiploop" sound name "Glass"`]);
}

function html(s) {
  const chips = s.stages
    .map((st) => {
      const t = st.state === "pending" ? "" : clock(elapsed(st));
      return `<li class="${st.state}"><b>${ICON[st.state]}</b> ${st.name}<small>${t} ${money(st.costUsd)}</small></li>`;
    })
    .join("");
  const ask = s.question
    ? `<div class="ask">✋ <b>Needs you</b><br>${esc(s.question)}<br><small>Answer in the terminal, or /shiploop:go &lt;reply&gt; in Claude.</small></div>`
    : "";
  const end = s.finished ? `<div class="end">${esc(s.finished)}</div>` : "";
  const refresh = s.finished ? "" : '<meta http-equiv="refresh" content="2">';
  return `<!doctype html><meta charset="utf-8">${refresh}<title>${s.question ? "✋ " : ""}shiploop</title>
<style>:root{--bg:#fff;--fg:#111;--mut:#666;--card:#f4f6f8;--run:#0a6cff;--ok:#0a8a3a;--bad:#c62839;--wait:#b34d00}
@media (prefers-color-scheme:dark){:root{--bg:#121417;--fg:#eee;--mut:#9aa;--card:#1c2026;--run:#6aa9ff;--ok:#4cd07d;--bad:#ff6b7a;--wait:#ffa04d}}
body{font:18px/1.5 system-ui;background:var(--bg);color:var(--fg);max-width:620px;margin:40px auto;padding:0 16px}
h1{font-size:20px;margin:0}p{color:var(--mut);margin:4px 0 20px}ol{list-style:none;padding:0;display:grid;gap:8px}
li{background:var(--card);border-left:6px solid var(--mut);border-radius:10px;padding:10px 14px;display:flex;gap:10px}
li small{margin-left:auto;color:var(--mut)}.running{border-color:var(--run)}.ok{border-color:var(--ok)}
.fail{border-color:var(--bad)}.waiting{border-color:var(--wait)}.pending{opacity:.55}
.ask{border:3px solid var(--wait);border-radius:12px;padding:12px 16px;margin-top:16px}.end{margin-top:16px;font-weight:600}</style>
<h1>▶ ${esc(s.task)}</h1><p>${s.branch} · task ${Math.min(s.done + 1, s.total)}/${s.total} · ${money(s.costUsd) || "$0.00"} · ${clock(Date.now() - s.startedAt)} · logs ${esc(s.dir)}/</p>
<ol>${chips}</ol>${ask}${end}`;
}
