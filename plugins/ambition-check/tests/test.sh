#!/usr/bin/env bash
# Plain-bash checks for the ambition-check plugin. usage: plugins/ambition-check/tests/test.sh
P=$(cd "$(dirname "$0")/.." && pwd); ROOT=$(cd "$P/../.." && pwd); fail=0
ok() { echo "ok   $1"; }; bad() { echo "FAIL $1"; fail=1; }
t() { local name=$1; shift; if "$@" >/dev/null 2>&1; then ok "$name"; else bad "$name"; fi; }

PJ=$P/.claude-plugin/plugin.json; MJ=$ROOT/.claude-plugin/marketplace.json
SK=$P/skills/ambition-check/SKILL.md; RD=$P/README.md
URL=https://felixrieseberg.com/how-to-be-more-ambitious-a-tutorial-for-humans-with-models/

t "plugin.json parses" jq empty "$PJ"
t "marketplace.json parses" jq empty "$MJ"
t "plugin.json version 0.1.0" jq -e '.name == "ambition-check" and .version == "0.1.0"' "$PJ"
t "marketplace entry at 0.1.0" jq -e '.plugins[] | select(.name == "ambition-check") | .version == "0.1.0"' "$MJ"
src=$(jq -r '.plugins[] | select(.name == "ambition-check") | .source' "$MJ")
t "marketplace source exists" test -n "$src" -a -d "$ROOT/$src"

fm=$(awk 'NR==1 && $0=="---"{f=1; next} f && $0=="---"{exit} f' "$SK")
t "frontmatter name" grep -qx 'name: ambition-check' <<<"$fm"
desc=$(sed -n 's/^description: *//p' <<<"$fm")
t "description non-empty and < 1024 chars" test -n "$desc" -a "${#desc}" -lt 1024
t "SKILL.md cites essay URL" grep -qF "$URL" "$SK"
t "SKILL.md has numbered steps" sh -c 'grep -q "^## Steps" "$1" && grep -q "^1\. " "$1" && grep -q "^5\. " "$1"' _ "$SK"
t "SKILL.md has checklist" sh -c 'grep -q "^## Checklist" "$1" && [ "$(grep -c "^- \[ \]" "$1")" -ge 10 ]' _ "$SK"
t "README credits source" sh -c 'grep -qF "$2" "$1" && grep -q "Felix Rieseberg" "$1"' _ "$RD" "$URL"

exit $fail
