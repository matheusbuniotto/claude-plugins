# Changelog

## 0.5.0
- Rate limits: child `claude -p` calls retry 429 / rate-limit errors with exponential backoff and jitter (`retry`).
- Concurrency cap for child calls (`concurrency`, default 1).
- Every child call gets `--max-turns` (`maxTurns`, default 40). Read-only calls get `childAllowedTools`; build keeps the stack `allowedTools`.
- `ctl.mjs hook` prints valid JSON (`hookSpecificOutput` or `{}`). Smoke test in `tests/test.sh`, wired into CI.
- Plugin manifest adds homepage, repository, license.
