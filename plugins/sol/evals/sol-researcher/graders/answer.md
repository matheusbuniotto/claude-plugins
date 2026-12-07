---
type: llm
weight: 1
---

Pass only if ALL hold:
1. The reply is at most 3 lines and its first line starts with ✅, ⚠️ or ⛔.
2. It names `plugins/sol/skills/sol/hook.sh` (or the `start` case in it) as the source.
3. It states that session start injects the sol style and, when `.sol/PRO` exists, the pro-mode directive. It does not invent other injected text.
4. It does not edit any file in the repo.
