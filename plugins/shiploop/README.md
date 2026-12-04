# shiploop

Unattended task loop for Claude Code. It takes the next open `- [ ] task` in `TASKS.md` through plan (Opus, validated against a fixed format), implement (Sonnet), the project's check command, a second-engine review (Cursor `composer-2.5`), a protect step that asks you before shipping edits to gate files, and a commit on a `loop/*` branch.

It pauses with a macOS ping whenever it needs you. Reply from the terminal, with `/shiploop:answer`, or by writing `.loop/ANSWER`.

Commands: `/shiploop:run [all] [approve]`, `/shiploop:status`, `/shiploop:answer <reply>`, `/shiploop:stop`, `/shiploop:goal`.

Settings: optional `shiploop.json` at the project root overrides `tasks`, `goal`, `check`, `budgetUsd`, `models` and `protect` (see `scripts/config.mjs`).
