# shiploop

Unattended multi-stack task loop for Claude Code (`pick > plan > implement > check > review > protect > ship`) over `TASKS.md` (with optional `END-GOAL.md`).

- **Auto-detected stacks:** Python (`uv`/`poetry`/`.venv`, `ruff`, `mypy`/`pyright`, `pytest`), `dbt` (root or subdir: `dbt parse` + `sqlfluff`, opt-in `dbt build --select <model>+1`), Go (`golangci-lint`/`go vet` + `go test`), Rust (`cargo clippy` + `cargo test`), Node/TS, and `Makefile`/`justfile`/`Taskfile.yml` `check` targets.
- **$0 diff-aware protect:** Guards dedicated gate files, linter sections inside `pyproject.toml` / `Cargo.toml` / `package.json`, and newly added inline suppressions (`# noqa`, `# type: ignore`, `//nolint`, `#[allow(...)]`).
- **Visual Plan Studio:** Serves `visual-explainer` plans with Figma pins, inline PR comments/suggestions, interactive open-question decision cards, live SSE sync, and approval handoff (`--wait` / `--approve-plan`).
- **Second-engine review:** Uses `cursor-agent` (`composer-2.5`) when present, or falls back to read-only `claude`.

Commands: `/shiploop:run [all] [approve]`, `/shiploop:plan <topic>`, `/shiploop:status`, `/shiploop:answer <reply>`, `/shiploop:stop`, `/shiploop:goal`.

Settings: optional `shiploop.json` at the project root overrides `tasks`, `goal`, `check`, `stacks`, `dbtMode`, `visualPlan`, `budgetUsd`, `models`, `review`, `protect`, `unprotect`, and `allowedTools` (see `scripts/config.mjs`).
