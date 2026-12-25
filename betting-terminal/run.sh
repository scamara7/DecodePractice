#!/usr/bin/env bash
# Sets up a private Python environment the first time, then starts the terminal.
set -e
cd "$(dirname "$0")"
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt
exec .venv/bin/python -m edge.server
