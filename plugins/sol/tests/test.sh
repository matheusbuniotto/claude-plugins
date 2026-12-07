#!/usr/bin/env bash
# Plain-bash tests for the sol hooks. usage: tests/test.sh
cd "$(dirname "$0")/.." || exit 1
H=skills/sol/hook.sh; RUN=skills/sol/run.sh; fail=0; HA=$PWD/$H
T=$(mktemp -d); export TMPDIR=$T; cd "$T" || exit 1; mkdir -p .sol; cd - >/dev/null
ok() { echo "ok   $1"; }; bad() { echo "FAIL $1"; fail=1; }
chk() { # name, expected-substring, actual
  case "$3" in *"$2"*) ok "$1";; *) bad "$1 (got: ${3:0:120})";; esac; }
j() { printf '{"cwd":"%s","session_id":"t","agent_id":"a"%s}' "$T" "${1:+,$1}"; }

chk "style injected at session start" "sol style" "$(j '"hook_event_name":"SessionStart"' | $H start)"
echo "custom style X" > "$T/.sol/STYLE"
chk "STYLE override" "custom style X" "$(j '' | $H start)"; rm "$T/.sol/STYLE"
chk "REVIEW directive" "sol REVIEW on" "$( echo mode=draft > "$T/.sol/REVIEW"; j '' | $H start)"
chk "reviewer cannot approve in draft" "deny" "$(j '"agent_type":"sol-reviewer","tool_name":"Bash","tool_input":{"command":"gh pr review 1 --approve"}' | $H guard)"
echo mode=post > "$T/.sol/REVIEW"
[ -z "$(j '"agent_type":"sol-reviewer","tool_name":"Bash","tool_input":{"command":"gh pr review 1 --comment"}' | $H guard)" ] && ok "post allowed (no deny)" || bad "post allowed"
chk "researcher write outside .sol denied" "deny" "$(j '"agent_type":"sol-researcher","tool_name":"Write","tool_input":{"file_path":"/x/y.md"}' | $H guard)"
[ -z "$(j '"agent_type":"sol-coder","tool_name":"Write","tool_input":{"file_path":"/x/y.md"}' | $H guard)" ] && ok "coder unrestricted" || bad "coder unrestricted"
for i in 1 2 3 4; do mkdir -p "$T/.sol/r$i"; j "\"tool_input\":{\"subagent_type\":\"sol-coder\",\"prompt\":\"use .sol/r$i\"}" | $H pre >/dev/null; done
chk "parallel cap" "already running" "$(mkdir -p $T/.sol/r5; j '"tool_input":{"subagent_type":"sol-coder","prompt":"use .sol/r5"}' | $H pre)"
echo 3 > "$T/.sol/PRO"; (cd "$T" && "$OLDPWD/skills/sol/stop.sh" >/dev/null); [ ! -f "$T/.sol/PRO" ] && ok "stop.sh ends pro mode" || bad "stop.sh"
[ -z "$(j '"tool_input":{"subagent_type":"sol-coder","prompt":"use .sol/r6"}' | $H pre)" ] && ok "slots freed by stop.sh" || bad "slots freed"

# empty agent_id / id must not reach rm or redirects on a directory (stderr stays empty)
E=$(printf '{"cwd":"%s","session_id":"t","hook_event_name":"SubagentStop"}' "$T")
err=$(echo "$E" | $H stop 2>&1 >/dev/null); [ -z "$err" ] && ok "stop with no agent_id: no stderr" || bad "stop with no agent_id: stderr (${err:0:120})"
err=$(printf '{"cwd":"%s","session_id":"t","agent_type":"sol-researcher","tool_name":"WebSearch"}' "$T" | $H web 2>&1 >/dev/null); [ -z "$err" ] && ok "web with no agent_id: no stderr" || bad "web with no agent_id: stderr (${err:0:120})"
err=$(printf '{"cwd":"%s","session_id":"t","tool_input":{"subagent_type":"sol-coder","prompt":"use .sol/r9"}}' "$T" | $H contract 2>&1 >/dev/null); [ -z "$err" ] && ok "contract with no agent_id: no stderr" || bad "contract with no agent_id: stderr (${err:0:120})"

# jq calls per hook call: stdin is parsed once, so a guard deny costs at most 2 jq runs (parse + deny)
SHIM=$(mktemp -d); CNT="$SHIM/count"; printf '#!/bin/sh\necho x >> "%s"\nexec %s "$@"\n' "$CNT" "$(command -v jq)" > "$SHIM/jq"; chmod +x "$SHIM/jq"
rm -f "$CNT"; (echo "$(j '"agent_type":"sol-researcher","tool_name":"Write","tool_input":{"file_path":"/x/y.md"}')" | PATH="$SHIM:$PATH" $H guard >/dev/null)
n=$(wc -l < "$CNT" 2>/dev/null || echo 0); [ "$n" -le 2 ] && ok "guard deny: $n jq calls (<=2)" || bad "guard deny: $n jq calls"
rm -f "$CNT"; (echo "$(j '"agent_type":"sol-coder","tool_name":"Write","tool_input":{"file_path":"/x/y.md"}')" | PATH="$SHIM:$PATH" $H guard >/dev/null)
n=$(wc -l < "$CNT" 2>/dev/null || echo 0); [ "$n" -le 1 ] && ok "guard allow: $n jq call (<=1)" || bad "guard allow: $n jq calls"

# errors: a short stderr line, also appended to .sol/hook-errors.log when the store exists
err=$(echo "not json" | (cd "$T" && $HA guard 2>&1 >/dev/null)); chk "bad JSON: stderr line" "sol hook: hook input is not JSON" "$err"
chk "bad JSON: logged to .sol/hook-errors.log" "hook input is not JSON" "$(cat "$T/.sol/hook-errors.log" 2>/dev/null)"
N=$(mktemp -d); echo "not json" | (cd "$N" && "$HA" guard >/dev/null 2>&1); [ ! -e "$N/.sol" ] && ok "no .sol: no log created" || bad "no .sol: log created"
rm -rf "$SHIM" "$N"
rm -f "$T/.sol/hook-errors.log"

# eval layout (plugins/shiploop/evals/goal-create style): prompt frontmatter and graders for each sol eval
for d in evals/*/; do
  [ -f "$d/prompt.md" ] && grep -q '^max_turns:' "$d/prompt.md" && ls "$d"graders/*.md >/dev/null 2>&1 \
    && ok "eval layout $(basename "$d")" || bad "eval layout $(basename "$d")"
done

# reuse-library rule present in coder and reviewer prompts
for f in agents/sol-coder.md agents/sol-coder-hi.md; do
  grep -q "check if a library already in the project" "$f" && ok "lib rule: $f" || bad "lib rule missing: $f"
done
grep -q "Reimplemented library features" agents/sol-reviewer.md && ok "lib rule: reviewer" || bad "lib rule missing: reviewer"

# fail-open on a broken hook
B=$(mktemp -d); cp skills/sol/*.sh "$B"; echo "(((" >> "$B/hook.sh"
out=$(echo '{}' | "$B/run.sh" guard 2>&1); rc=$?
[ $rc -eq 0 ] && chk "fail-open message" "syntax error" "$out" || bad "fail-open exit code $rc"
rm -rf "$T" "$B"; exit $fail
