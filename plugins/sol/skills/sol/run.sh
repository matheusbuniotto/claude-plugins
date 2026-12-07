#!/usr/bin/env bash
# fail-open wrapper: a missing jq or a syntax error in hook.sh must never block tools
D="$(dirname "$0")"
note() { echo "sol: $1" >&2; [ -d .sol ] && printf '%s %s\n' "$(date -u +%FT%TZ)" "$1" >> .sol/hook-errors.log 2>/dev/null; return 0; }
command -v jq >/dev/null 2>&1 || { note "jq not found; sol hooks disabled (install jq)"; exit 0; }
bash -n "$D/hook.sh" 2>/dev/null || { note "hook.sh has a syntax error; hooks disabled until fixed"; exit 0; }
exec "$D/hook.sh" "$@"
