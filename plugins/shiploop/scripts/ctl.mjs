// Control a running shiploop from Claude or a shell: status | answer <text> | stop | hook
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { ICON } from "./loop-ui.mjs";

process.chdir(process.env.CLAUDE_PROJECT_DIR ?? process.cwd());
const [cmd, ...rest] = process.argv.slice(2);
const read = (f) => (existsSync(f) ? readFileSync(f, "utf8").trim() : "");
const question = read(".loop/QUESTION");

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function state() {
  const raw = read(".loop/state.json");
  if (!raw) return null;
  const s = JSON.parse(raw);
  return { ...s, running: !s.finished && alive(s.pid) };
}

function status() {
  const s = state();
  if (!s) return "shiploop: no run yet.";
  const stages = s.stages.map((st) => `${ICON[st.state]} ${st.name}`).join("  ");
  const where = s.running ? "running" : s.finished || "stopped";
  const ask = question ? `\n✋ Needs you: ${question}` : "";
  return `▶ ${s.task}\n${stages}\n$${s.costUsd.toFixed(2)} · ${s.branch} · ${where}${ask}`;
}

function answer() {
  if (!question) return "Nothing is waiting for an answer.";
  const text = rest.join(" ").trim();
  if (!text) return `Waiting on: ${question}`;
  writeFileSync(".loop/ANSWER", `${text}\n`);
  return text === "q" ? "Sent q: the loop stops." : "Sent. The loop continues.";
}

function stop() {
  if (question) {
    writeFileSync(".loop/ANSWER", "q\n");
    return "Sent q: the loop stops.";
  }
  const s = state();
  if (!s?.running) return "shiploop is not running.";
  process.kill(s.pid, "SIGTERM");
  return `Stopped. Branch ${s.branch} kept as is.`;
}

// SessionStart / UserPromptSubmit: stdout becomes context, so Claude sees a waiting question or plan verdict.
function hook() {
  const msgs = [];
  if (existsSync(".loop/PLAN_SUBMITTED")) {
    try {
      const p = JSON.parse(readFileSync(".loop/PLAN_SUBMITTED", "utf8"));
      rmSync(".loop/PLAN_SUBMITTED", { force: true });
      const act = p.status === "approved" ? "proceed to implement it" : "revise the plan";
      msgs.push(`Plan "${p.planId}" was ${p.status.toUpperCase()} in Plan Studio. Read ${p.feedbackPath} and ${act}.`);
    } catch {
      rmSync(".loop/PLAN_SUBMITTED", { force: true });
    }
  }
  if (question) {
    msgs.push(`shiploop is paused and needs the user: "${question}". Tell the user; they reply with /shiploop:answer <text>.`);
  }
  return msgs.join("\n");
}

const COMMANDS = { status, answer, stop, hook };
const out = (COMMANDS[cmd] ?? (() => "Usage: ctl.mjs status | answer <text> | stop | hook"))();
if (out) console.log(out);
