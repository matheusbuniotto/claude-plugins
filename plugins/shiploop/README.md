# shiploop

Unattended multi-stack task loop for Claude Code (`pick > plan > implement > check > review > protect > ship`) over `TASKS.md` (with optional `END-GOAL.md`).

- **Auto-detected stacks:** Python (`uv`/`poetry`/`.venv`, `ruff`, `mypy`/`pyright`, `pytest`), `dbt` (root or subdir: `dbt parse` + `sqlfluff`, opt-in `dbt build --select <model>+1`), Go (`golangci-lint`/`go vet` + `go test`), Rust (`cargo clippy` + `cargo test`), Node/TS, and `Makefile`/`justfile`/`Taskfile.yml` `check` targets.
- **$0 diff-aware protect:** Guards dedicated gate files, linter sections inside `pyproject.toml` / `Cargo.toml` / `package.json`, and newly added inline suppressions (`# noqa`, `# type: ignore`, `//nolint`, `#[allow(...)]`).
- **Visual Plan Studio:** Serves `visual-explainer` plans with Figma pins, inline PR comments/suggestions, interactive open-question decision cards, live SSE sync, and approval handoff (`--wait` / `--approve-plan`).
- **Second-engine review:** Uses `cursor-agent` (`composer-2.5`) when present, or falls back to read-only `claude`.

Commands: `/shiploop:run [all] [approve]`, `/shiploop:plan <topic>`, `/shiploop:status`, `/shiploop:answer <reply>`, `/shiploop:stop`, `/shiploop:goal`.

Settings: optional `shiploop.json` at the project root overrides `tasks`, `goal`, `check`, `stacks`, `dbtMode`, `visualPlan`, `budgetUsd`, `profile`, `models`, `review`, `protect`, `unprotect`, and `allowedTools` (see `scripts/config.mjs`).

Child sessions: `profile` (or `LOOP_PROFILE`) picks how each `claude -p` runs. `thin` (default) drops MCP and claude.ai connectors (project skills stay), and uses `~/.claude-thin` when it exists. `bare` uses `--bare` and needs `ANTHROPIC_API_KEY`; without one it falls back to `thin`. `full` uses your normal config.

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
