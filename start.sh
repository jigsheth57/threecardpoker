#!/usr/bin/env bash
# Start the Three Card Poker game: installs dependencies if needed, builds the UI, runs the server.
# Usage: ./start.sh [port]      (default 8080; PORT and PUBLIC_URL env vars also work)
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required (20.19 or newer): https://nodejs.org" >&2
  exit 1
fi
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>20||(a===20&&b>=19)?0:1)' || {
  echo "Node $(node -v) is too old; Vite needs 20.19 or newer." >&2
  exit 1
}

[ -n "${1:-}" ] && export PORT="$1"
[ -d node_modules ] || npm install

exec npm start   # prestart builds the front end, then starts the server
