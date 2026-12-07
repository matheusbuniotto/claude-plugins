// Project settings for shiploop. Auto-detects stacks and deep-merges overrides from shiploop.json.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { detectStacks, isProtectedFile, resolveAllowedTools, resolveCheck, resolveProtectList } from "./stacks.mjs";

const DEFAULTS = {
  tasks: "TASKS.md",
  goal: "END-GOAL.md",
  check: "",
  budgetUsd: 3, // per claude call; LOOP_BUDGET_USD overrides
  maxTurns: 40, // per claude call: child `claude -p --max-turns`
  concurrency: 1, // child claude calls in flight at once; 1 keeps the loop sequential
  retry: { attempts: 4, baseMs: 20000, maxMs: 300000 }, // 429 / rate-limit: exponential backoff with jitter
  childAllowedTools: ["Read", "Grep", "Glob", "WebSearch", "WebFetch", "Bash(git status:*)", "Bash(git diff:*)", "Bash(git log:*)", "Bash(rg:*)", "Bash(ls:*)"], // read-only child calls (plan, review, note)
  profile: "thin", // child `claude -p`: "thin" | "bare" | "full"; LOOP_PROFILE overrides
  dbtMode: "parse", // "parse" (offline-safe) | "build" (scoped <model>+1)
  visualPlan: true, // open Visual Plan Studio during --approve-plan
  stacks: ["auto"],
  models: { plan: "opus", build: "sonnet", note: "haiku", review: "composer-2.5" },
  review: { engine: "auto", model: "composer-2.5", fallbackModel: "opus" },
  protect: [],
  unprotect: [],
  allowedTools: [],
};

export function loadConfig(cwd = ".") {
  const file = join(cwd, "shiploop.json");
  const user = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const models = { ...DEFAULTS.models, ...(user.models ?? {}) };
  const review = { ...DEFAULTS.review, model: models.review, fallbackModel: models.plan, ...(user.review ?? {}) };
  const detected = detectStacks(cwd, user.stacks ?? DEFAULTS.stacks);
  const unprotect = user.unprotect ?? DEFAULTS.unprotect;
  const retry = { ...DEFAULTS.retry, ...(user.retry ?? {}) };
  return {
    ...DEFAULTS,
    ...user,
    models,
    review,
    retry,
    detected,
    unprotect,
    protect: resolveProtectList(detected, user.protect ?? [], unprotect),
    allowedTools: resolveAllowedTools(detected, user.allowedTools ?? []),
  };
}

export const config = loadConfig(".");

export const isProtected = (file, cfg = config) =>
  !(cfg.unprotect ?? []).includes(file) && isProtectedFile(file, cfg.protect);

export const getCheckCommand = (changedFiles = [], cwd = ".", cfg = config) =>
  resolveCheck(cwd, cfg.detected, cfg, changedFiles);
