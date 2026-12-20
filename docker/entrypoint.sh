#!/bin/sh
set -eu
cd /app/api
node migrate.mjs
nginx -t
PORT=3101 node src/index.js &
api=$!
nginx -g 'daemon off;' &
proxy=$!
trap 'kill "$api" "$proxy" 2>/dev/null || true' EXIT
trap 'exit 0' TERM INT
wait -n "$api" "$proxy" || exit 1
exit 1
