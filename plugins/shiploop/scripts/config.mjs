// Project settings for shiploop. Override any key in shiploop.json at the project root.
import { existsSync, readFileSync } from "node:fs";

const DEFAULTS = {
  tasks: "TASKS.md",
  goal: "END-GOAL.md",
  check: "npm run -s check",
  budgetUsd: 3, // per claude call; LOOP_BUDGET_USD overrides
  models: { plan: "opus", build: "sonnet", note: "haiku", review: "composer-2.5" },
  // Gate files: an agent that edits these can weaken the checks, so the loop asks you before shipping.
  protect: [
    "biome.json",
    "tsconfig.json",
    "knip.json",
    ".dependency-cruiser.cjs",
    "vitest.config.ts",
    "scripts/check.mjs",
    "END-GOAL.md",
    "AGENTS.md",
    ".claude/",
    "plugins/",
  ],
};

const FILE = "shiploop.json";
export const config = { ...DEFAULTS, ...(existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {}) };

export const isProtected = (file) =>
  config.protect.some((p) => file === p || (p.endsWith("/") && file.startsWith(p)));
