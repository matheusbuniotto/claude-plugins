---
name: answer
description: Reply to the question a paused shiploop is waiting on. Use when the user types /shiploop:answer.
disable-model-invocation: true
argument-hint: "<reply, or q to stop>"
---

From the project root, run `node "${CLAUDE_SKILL_DIR}/../../scripts/ctl.mjs" answer '<the arguments>'` (`${CLAUDE_SKILL_DIR}` is this skill's base directory; quote the arguments for the shell). Show its output in one line.

Arguments: $ARGUMENTS
