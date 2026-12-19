#!/usr/bin/env bash
# Deixa $FABRICA (raiz do plugin) disponível para todo comando Bash da sessão e dos subagentes.
[ -n "$CLAUDE_ENV_FILE" ] && echo "export FABRICA=\"${CLAUDE_PLUGIN_ROOT}\"" >> "$CLAUDE_ENV_FILE"
exit 0
