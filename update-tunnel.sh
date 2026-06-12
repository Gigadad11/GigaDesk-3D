#!/bin/bash
# Run this after a Pi restart to re-sync the new tunnel URL to Vercel.
# Usage: ./update-tunnel.sh

set -e

VERCEL_TOKEN=$(grep VERCEL_TOKEN ~/.config/entitle/.env | cut -d= -f2)
VERCEL_PROJECT="gigadesk-3d"
VERCEL_SCOPE="torgen-s-projects"

echo "Waiting for tunnel URL..."
sleep 5

TUNNEL_URL=$(journalctl -u gigadesk-tunnel --since "2 minutes ago" -o cat 2>/dev/null \
  | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' \
  | head -1)

if [ -z "$TUNNEL_URL" ]; then
  echo "ERROR: Could not find tunnel URL. Is gigadesk-tunnel running?"
  echo "  sudo systemctl status gigadesk-tunnel"
  exit 1
fi

echo "Tunnel URL: $TUNNEL_URL"

# Update vercel.json
sed -i "s|https://[a-z0-9-]*\.trycloudflare\.com|$TUNNEL_URL|g" \
  /home/gigadad/GigaDesk-3D/frontend/vercel.json

echo "Updated vercel.json"

# Commit and push
cd /home/gigadad/GigaDesk-3D
git add frontend/vercel.json
git commit -m "Update tunnel URL to $TUNNEL_URL" || true
git push origin main

# Redeploy Vercel frontend
cd /home/gigadad/GigaDesk-3D/frontend
npx vercel --token "$VERCEL_TOKEN" --scope "$VERCEL_SCOPE" --prod --yes 2>&1 | grep -E "Production|Aliased|ready|error"

echo ""
echo "Done. hesiodholdings.com/gigadesk3d is live."
