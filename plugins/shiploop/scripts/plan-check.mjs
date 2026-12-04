// Deterministic plan validator: a plan pins the goal, the approach, the proof and what done means.
// It leaves the how (which files, in what order) to the builder. Used by the loop (before implementing) and by goal.mjs.
import { readFileSync } from "node:fs";

export const PLAN_FORMAT = `Use exactly these headings, one per line:
Outcome: O<n> (the END-GOAL.md outcome number, 1-9)
Goal: what the user can do after this task, in one or two sentences
Approach: the shape of the solution and key decisions; name starting-point files if you know them
Tests: the tests or evals that prove it works
Done when: observable conditions, including a green gate`;

const RULES = [
  ["outcome", /^Outcome:\s*O[1-9]\b/im],
  ["goal", /^Goal:\s*\S/im],
  ["approach", /^Approach:\s*\S/im],
  ["tests", /^Tests?:\s*\S/im],
  ["done when", /^Done when:\s*\S/im],
];

export function checkPlan(text) {
  const missing = RULES.filter(([, re]) => !re.test(text)).map(([name]) => name);
  const outcome = text.match(/^Outcome:\s*O([1-9])/im)?.[1] ?? null;
  return { ok: missing.length === 0, missing, outcome };
}

export function readOutcomes(file = "END-GOAL.md") {
  return readFileSync(file, "utf8")
    .split("\n")
    .map((l) => l.match(/^([1-9])\. \*\*(.+?)\.\*\* (.+)$/))
    .filter(Boolean)
    .slice(0, 9)
    .map((m) => ({ n: m[1], title: m[2], text: m[3] }));
}
