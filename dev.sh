#!/bin/sh
# Start the Express API (port 5001) and the Vite client (port 5173) together.
# Ctrl-C stops both. Run: ./dev.sh  (or: npm run dev from the repo root)
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

trap 'kill 0' INT TERM EXIT

(cd "$DIR/server" && node index.js) &
(cd "$DIR/client" && npm run dev) &

wait
