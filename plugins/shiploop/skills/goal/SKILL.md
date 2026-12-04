---
name: goal
description: Show how far the project is from END-GOAL.md, per outcome, and open the goal board. Use when the user types /shiploop:goal.
disable-model-invocation: true
---

From the project root, run `node "${CLAUDE_SKILL_DIR}/../../scripts/goal.mjs"` (`${CLAUDE_SKILL_DIR}` is this skill's base directory). Report its one summary line; the board opens in the browser.
