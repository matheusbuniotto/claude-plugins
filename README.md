# matheus-plugins

Personal Claude Code plugin marketplace.

| plugin | what |
|---|---|
| [sol](plugins/sol) | Delegate non-trivial work to subagents; durable `.sol/` store, terse output, opt-in PR reviewer (`/sol:review`), proactive mode (`/sol:pro`), stuck-loop kill switch (`/sol:stop`) |
| [sol-status](plugins/sol-status) | Status-line entry for sol: running and stuck agents, pro and review mode |
| [shiploop](plugins/shiploop) | Unattended multi-stack task loop over `TASKS.md`: plan, build, check, review, commit; `/shiploop:go` does the next step (goal, tasks, run, answer), `/shiploop:plan` opens the Visual Plan Studio |
| [ambition-check](plugins/ambition-check) | Challenge a plan for under-ambition and propose a bolder version that still ships |

## Install
```
/plugin marketplace add matheusbuniotto/claude-plugins
/plugin install sol@matheus-plugins
```

## Add a plugin
Create `plugins/<name>/.claude-plugin/plugin.json`, then list it in `.claude-plugin/marketplace.json`.
