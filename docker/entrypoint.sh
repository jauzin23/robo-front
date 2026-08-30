#!/bin/sh
set -e

echo "[entrypoint] Starting VaiVarrer stack..."

# Start API
echo "[entrypoint] Starting API on port 3001..."
cd /app/api && node src/index.js &
API_PID=$!

# Start Admin Next.js
echo "[entrypoint] Starting Admin Panel on port 3002..."
cd /app/admin && PORT=3002 HOSTNAME=0.0.0.0 npx next start -p 3002 &
ADMIN_PID=$!

echo "[entrypoint] Both services started. API PID=$API_PID, Admin PID=$ADMIN_PID"

# Wait for either process to exit
wait -n $API_PID $ADMIN_PID

echo "[entrypoint] A process exited. Shutting down..."
kill $API_PID $ADMIN_PID 2>/dev/null || true
wait
