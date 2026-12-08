# shiploop

Unattended multi-stack task loop for Claude Code (`pick > plan > implement > check > review > protect > ship`) over `TASKS.md` (with optional `END-GOAL.md`).

- **Auto-detected stacks:** Python (`uv`/`poetry`/`.venv`, `ruff`, `mypy`/`pyright`, `pytest`), `dbt` (root or subdir: `dbt parse` + `sqlfluff`, opt-in `dbt build --select <model>+1`), Go (`golangci-lint`/`go vet` + `go test`), Rust (`cargo clippy` + `cargo test`), Node/TS, and `Makefile`/`justfile`/`Taskfile.yml` `check` targets.
- **$0 diff-aware protect:** Guards dedicated gate files, linter sections inside `pyproject.toml` / `Cargo.toml` / `package.json`, and newly added inline suppressions (`# noqa`, `# type: ignore`, `//nolint`, `#[allow(...)]`).
- **Visual Plan Studio:** Serves `visual-explainer` plans with Figma pins, inline PR comments/suggestions, interactive open-question decision cards, live SSE sync, and approval handoff (`--wait` / `--approve-plan`).
- **Second-engine review:** Uses `cursor-agent` (`composer-2.5`) when present, or falls back to read-only `claude`.

Commands:

- `/shiploop:go [reply | goal <intent> | status | board | all | approve]` reads the project state and does the next useful thing:
  - a paused loop: sends your args as the answer
  - a running loop: shows status
  - no goal and no open tasks: interviews you (grill-style questions with a recommended answer each), then drafts `END-GOAL.md`
  - outcomes with no task: drafts `O<n>`-tagged tasks
  - open tasks: runs the loop
  - everything done: opens the goal board
- `/shiploop:plan <topic>` opens a visual plan in Plan Studio.
- `/shiploop:stop` stops the loop and keeps its branch.

v0.4 folded `run`, `status`, `answer` and `goal` into `go`. `node scripts/ctl.mjs mode` prints the detected mode as JSON.

Settings: optional `shiploop.json` at the project root overrides `tasks`, `goal`, `check`, `stacks`, `dbtMode`, `visualPlan`, `budgetUsd`, `maxTurns`, `concurrency`, `retry`, `childAllowedTools`, `profile`, `models`, `review`, `protect`, `unprotect`, and `allowedTools` (see `scripts/config.mjs`).

Child sessions: `profile` (or `LOOP_PROFILE`) picks how each `claude -p` runs. `thin` (default) drops MCP and claude.ai connectors (project skills stay), and uses `~/.claude-thin` when it exists. A custom `~/.claude-thin/settings.json` hooks entry must call plugin scripts by their plugin path, not `~/.claude/skills/...`. `bare` uses `--bare` and needs `ANTHROPIC_API_KEY`; without one it falls back to `thin`. `full` uses your normal config.

## Storage

`TASKS.md` is yours; `.loop/` is the loop's (gitignore it). `scripts/store.mjs` is the only code that knows this layout.

```
TASKS.md          - [ ] Add login form O2 #t3     open (O<n> tags optional)
                  - [x] Fix CSV export #t1        done
                  ids are added once on the first run and never change, so renaming a task keeps its history

.loop/
  state                         live run snapshot
  QUESTION ANSWER PLAN_SUBMITTED   inbox between the loop, Claude and Plan Studio
  events.jsonl                  one line per stage, answer, block, stop and ship
  tasks/<id>/                   plan.md, plan.html, <stage>.log, diff.patch, review notes
  plans/<slug>/                 /shiploop:plan stores
  status.html goal.html         boards
```

`node scripts/ctl.mjs lessons` lists every answer you gave a paused loop: repeats should become a check.

## Credit

The goal interview in `/shiploop:go goal` adapts the `grill-me` / `grilling` skill by Matt Pocock (MIT, https://github.com/mattpocock/skills). The interview is self-contained; no other skill is needed.
