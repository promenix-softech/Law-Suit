#!/usr/bin/env bash
# Brings the worker to the newest version of the checked-out branch:  sudo bash deploy/worker/update.sh
#   --no-pull   build what is there (after a settings change, or a rollback with git checkout)
# The running job finishes first, or goes back to the queue after a minute.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENV_FILE="${ENV_FILE:-/etc/civil-suits/worker.env}"
cd "$ROOT"
compose() { docker compose -f deploy/worker/compose.yml --env-file "$ENV_FILE" "$@"; }

if [ "${1:-}" != "--no-pull" ]; then git pull --ff-only; fi
# --pull: security fixes of the base image come in with every update.
compose build --pull
compose up -d --remove-orphans
docker image prune -f > /dev/null

echo "Waiting for the worker to reach the queue…"
for _ in $(seq 60); do
  state="$(docker inspect -f '{{.State.Health.Status}}' "$(compose ps -q worker)" 2>/dev/null || echo starting)"
  if [ "$state" = healthy ]; then
    compose ps
    echo "OK: the worker is running version $(git rev-parse --short HEAD)."
    exit 0
  fi
  sleep 3
done
echo "The worker is not healthy. Its last messages:" >&2
compose logs --tail 30 >&2
exit 1
