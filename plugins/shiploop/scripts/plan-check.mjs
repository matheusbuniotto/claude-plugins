// Deterministic plan validator: pins the goal, approach, proof, and done criteria.
// Supports both END-GOAL.md repos (Outcome: O1-9) and standalone TASKS.md repos (Type: feat|fix|refactor|data).
import { existsSync, readFileSync } from "node:fs";
import { config } from "./config.mjs";

export const hasGoalFile = (file = config.goal) => existsSync(file);

export function planFormat(hasGoal = true) {
  const first = hasGoal
    ? "Outcome: O<n> (the END-GOAL.md outcome number, 1-9)"
    : "Type: feat | fix | refactor | data";
  return `Use exactly these headings, one per line:
${first}
Goal: what the user can do after this task, in one or two sentences
Approach: the shape of the solution and key decisions; name starting-point files if you know them
Tests: the tests or evals that prove it works
Done when: observable conditions, including a green gate`;
}

export const PLAN_FORMAT = planFormat(true);

const BASE_RULES = [
  ["goal", /^Goal:\s*\S/im],
  ["approach", /^Approach:\s*\S/im],
  ["tests", /^Tests?:\s*\S/im],
  ["done when", /^Done when:\s*\S/im],
];

export function checkPlan(text, { requireOutcome = hasGoalFile() } = {}) {
  const rules = requireOutcome ? [["outcome", /^Outcome:\s*O[1-9]\b/im], ...BASE_RULES] : BASE_RULES;
  const missing = rules.filter(([, re]) => !re.test(text)).map(([name]) => name);
  const outcome = text.match(/^Outcome:\s*O([1-9])/im)?.[1] ?? null;
  return { ok: missing.length === 0, missing, outcome };
}

export function readOutcomes(file = config.goal) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .map((l) => l.match(/^([1-9])\. \*\*(.+?)\.\*\* (.+)$/))
    .filter(Boolean)
    .slice(0, 9)
    .map((m) => ({ n: m[1], title: m[2], text: m[3] }));
}
