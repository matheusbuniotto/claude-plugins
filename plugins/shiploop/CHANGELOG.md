# Changelog

## 0.6.0
- `/shiploop:go goal` interviews you before drafting `END-GOAL.md`, even when an intent is passed: grill-style rounds of numbered questions, each with a recommended answer. Adapted from Matt Pocock's `grill-me` (MIT); credited in the README. Approval step and outcome format unchanged.
- Goal-create eval split into `draft` (no draft before answers) and `interview` (question format). Test asserts the interview rule.

## 0.5.1
- Plan and build prompts tell the child to reuse a library already in the project before reimplementing (`LIB_RULE`); the review prompt flags reimplemented library features. Tests assert the rule text.

## 0.5.0
- Rate limits: child `claude -p` calls retry 429 / rate-limit errors with exponential backoff and jitter (`retry`).
- Concurrency cap for child calls (`concurrency`, default 1).
- Every child call gets `--max-turns` (`maxTurns`, default 40). Read-only calls get `childAllowedTools`; build keeps the stack `allowedTools`.
- `ctl.mjs hook` prints valid JSON (`hookSpecificOutput` or `{}`). Smoke test in `tests/test.sh`, wired into CI.
- Plugin manifest adds homepage, repository, license.
