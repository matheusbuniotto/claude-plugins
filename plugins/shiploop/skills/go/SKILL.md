---
name: go
description: The single shiploop entry point. Reads the project state and does the next useful thing - answer a waiting question, show the running loop, create the END-GOAL.md goal, draft tasks for uncovered outcomes, or run the loop. Use when the user types /shiploop:go.
disable-model-invocation: true
argument-hint: "[reply | goal <intent> | status | board | all | approve]"
---

`${CLAUDE_SKILL_DIR}` is this skill's base directory. Run every command from the project root. `CTL` means `node "${CLAUDE_SKILL_DIR}/../../scripts/ctl.mjs"`, `LOOP` means `node "${CLAUDE_SKILL_DIR}/../../scripts/loop.mjs"`, `BOARD` means `node "${CLAUDE_SKILL_DIR}/../../scripts/goal.mjs"`.

Arguments: $ARGUMENTS

## 1. Pick the mode

Run `CTL mode`. It prints one JSON line with `mode` and context. Then:

- `answer` wins over everything: a paused loop is waiting. Any arguments are the reply; go to **Answer**.
- Otherwise, the first word of the arguments overrides the mode: `goal` → **Goal**, `status` → **Status**, `board` → **Board**. `all` / `approve` are run flags and keep the detected mode.
- Otherwise follow `mode`: `status` → **Status**, `goal` → **Goal**, `tasks` → **Tasks**, `run` → **Run**, `done` → **Board**.

Before acting, say the mode in one line, e.g. `▶ mode: run · next: Add login O1`, so a wrong guess is caught early.

## Answer

With no arguments, show the question word for word and wait for the reply. Send it with `CTL answer '<reply>'` (quote for the shell; `q` stops the loop) and show its output in one line. If this session started the loop, return to step 3 of **Run**.

## Status

Run `CTL status` and show its output as is.

## Board

Run `BOARD` and report its one summary line; the board opens in the browser. In `done` mode, add that every task is done and suggest `/shiploop:go goal` to set the next goal.

## Goal

Create or extend the goal file (`goalFile` from the JSON, default `END-GOAL.md`).

1. Take the intent from the arguments after `goal`. If there is none, ask one question: "What should be true when this project is done?" The intent is a starting point: always run the interview in step 3, even when an intent was given.
2. Read `README.md`, the existing goal file and the tasks file to ground the interview in the real project. Find facts yourself; never ask the user for what the files answer.
3. Interview the user until you share an understanding of the goal (adapted from Matt Pocock's grill-me, MIT, github.com/mattpocock/skills). Treat the goal as a design tree: each answer opens the questions under it. Work in rounds:
   - Ask the frontier: every question whose prerequisites are answered, numbered, at most 5 per round. Format each as `❓ **Q<n>** - **<title>**: <question>` followed by `➡️ <your recommended answer>`. Word each so "yes" accepts your recommendation.
   - Cover in order: what done looks like for the user, who it is for, what is out of scope, constraints (stack, deadline, what must not break), and how each outcome would be checked.
   - Wait for the answers, then recompute the frontier and ask the next round.
   - Stop when the frontier is empty or the user says it is enough. Name any assumption still open and continue to step 4.
4. Draft 2–6 outcomes, each observable and checkable, never a task. Write each as exactly one line: `<n>. **<Title>.** <what is true, and how you would check it>` (numbers 1–9; the period goes inside the bold). Keep existing outcomes and their numbers; add new ones after them.
5. Show the draft and wait for approval or edits. Then write the file and go on to **Tasks**.

## Tasks

Draft tasks for every outcome without one (`gaps` in the JSON, or all outcomes right after **Goal**).

1. Per outcome, write 1–4 tasks small enough for one loop run (one branch, one PR). Each is one line: `- [ ] <imperative task> O<n>`. Never add `#t` ids; the loop does that.
2. Show the tasks grouped by outcome and wait for approval or edits. Then append them to the tasks file (`tasksFile`), creating it with a `# Tasks` heading if it is missing.
3. Report the counts in one line and offer **Run**. Do not start it unasked.

## Run

1. Run `git status --porcelain --untracked-files=no` and `LOOP --dry-run`. If tracked files changed, stop and offer to commit them first. Tell the user the next task in one line.
2. Start `LOOP --no-open` as a background command. Add `--all` when the arguments include `all`, and `--approve-plan` when they include `approve`. Then run `open .loop/status.html`.
3. Wait with one background command: `until [ -f .loop/QUESTION ] || ! pgrep -f "shiploop/.*scripts/loop.mjs" >/dev/null; do sleep 30; done`. Read only the last 5 lines of the loop's output.
4. When `.loop/QUESTION` exists, show the question word for word and wait for the user's reply. Send it with `CTL answer '<reply>'` (`q` stops the loop), then go back to step 3.
5. When the loop exits, report in at most 3 lines: on success the branch, total cost and the merge command it printed; on failure the blocked stage and question from `CTL status`.
