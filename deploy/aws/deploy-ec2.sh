#!/usr/bin/env bash
set -euo pipefail

# Run from the repository root on your AWS Ubuntu EC2 instance.
# Installs only @cluelyclo/shared and @cluelyclo/server (skips Electron/Next.js binaries).
export ELECTRON_SKIP_BINARY_DOWNLOAD=1

echo "[1/4] Installing server & shared dependencies..."
npm install --workspace=@cluelyclo/shared --workspace=@cluelyclo/server --include-workspace-root

echo "[2/4] Building shared package and server..."
npm run build:shared
npm run build:server

echo "[3/4] Starting / reloading PM2 process..."
npx pm2 startOrReload deploy/aws/ecosystem.config.cjs --update-env
npx pm2 save

echo "[4/4] Checking local health endpoint..."
sleep 2
curl -fsS http://127.0.0.1:4000/health
echo ""
echo "Deploy complete."
