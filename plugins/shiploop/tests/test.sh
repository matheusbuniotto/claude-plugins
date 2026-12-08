#!/usr/bin/env bash
# Smoke tests for the shiploop control hook. usage: tests/test.sh
cd "$(dirname "$0")/.." || exit 1
CTL="$PWD/scripts/ctl.mjs"; fail=0
ok() { echo "ok   $1"; }; bad() { echo "FAIL $1"; fail=1; }
P=$(mktemp -d); trap 'rm -rf "$P"' EXIT

run_hook() { # event name -> stdout in $OUT, exit code in $RC
  OUT=$(printf '{"hook_event_name":"%s","session_id":"t","cwd":"%s"}' "$1" "$P" | CLAUDE_PROJECT_DIR="$P" node "$CTL" hook); RC=$?
}
for ev in SessionStart UserPromptSubmit; do
  run_hook "$ev"
  [ "$RC" -eq 0 ] && ok "$ev: exit 0" || bad "$ev: exit $RC"
  echo "$OUT" | jq -e . >/dev/null 2>&1 && ok "$ev: valid JSON output" || bad "$ev: output is not JSON (${OUT:0:120})"
done
run_hook SessionStart
[ "$OUT" = "{}" ] && ok "SessionStart with nothing pending: {}" || bad "SessionStart idle output (${OUT:0:120})"

# reuse-library rule reaches build/plan (LIB_RULE) and review (LIB_REVIEW) prompts
L=scripts/loop.mjs
grep -q "check whether a library already in the project" "$L" && grep -q "prompt + LIB_RULE" "$L" && grep -q '${LIB_RULE}${ASK_RULE}' "$L" \
  && ok "lib rule in build and plan prompts" || bad "lib rule missing from build/plan prompts"
grep -q '${LIB_REVIEW}' "$L" && ok "lib rule in review prompt" || bad "lib rule missing from review prompt"

# goal interview runs before drafting, even when an intent is passed
S=skills/go/SKILL.md
grep -q 'always run the interview in step 3, even when an intent was given' "$S" && grep -q '❓ \*\*Q<n>\*\*' "$S" \
  && ok "goal interview rule in go skill" || bad "goal interview rule missing from go skill"

exit $fail
