---
name: run
description: Start shiploop on the next TASKS.md task (plan > implement > check > review > protect > ship) and relay its questions. Use when the user types /shiploop:run.
disable-model-invocation: true
argument-hint: "[all] [approve]"
---

`${CLAUDE_SKILL_DIR}` is this skill's base directory. Run every command from the project root. `LOOP` means `node "${CLAUDE_SKILL_DIR}/../../scripts/loop.mjs"`.

1. Run `git status --porcelain --untracked-files=no` and `LOOP --dry-run`. If tracked files changed, stop and offer to commit them first. Tell the user the next task in one line.
2. Start `LOOP --no-open` as a background command. Add `--all` when the arguments include `all`, and `--approve-plan` when they include `approve`. Then run `open .loop/status.html`.
3. Wait with one background command: `until [ -f .loop/QUESTION ] || ! pgrep -f "shiploop/.*scripts/loop.mjs" >/dev/null; do sleep 30; done`. Read only the last 5 lines of the loop's output.
4. When `.loop/QUESTION` exists, show the question word for word and wait for the user's reply. Send it with `node "${CLAUDE_SKILL_DIR}/../../scripts/ctl.mjs" answer '<reply>'` (`q` stops the loop), then go back to step 3.
5. When the loop exits, report in at most 3 lines: on success the branch, total cost and the merge command it printed; on failure the blocked stage and question from `node "${CLAUDE_SKILL_DIR}/../../scripts/ctl.mjs" status`.
