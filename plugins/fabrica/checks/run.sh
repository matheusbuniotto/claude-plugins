#!/usr/bin/env bash
# Seu Fiscal: atalho para run.mjs (os checks vêm de .fabrica/project.json).
#   bash "$FABRICA"/checks/run.sh [repo]
exec node "$(dirname "$0")/run.mjs" "$@"
