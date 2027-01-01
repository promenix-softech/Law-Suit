#!/usr/bin/env bash
# Prepares a fresh Ubuntu 24.04 server for the document worker. Run once, as root, from the
# repository folder:  sudo bash deploy/worker/setup-host.sh
# Safe to run again. It asks for the Supabase address and key and stores them outside the repo.
set -euo pipefail

[ "$(id -u)" = 0 ] || { echo "Run with sudo." >&2; exit 1; }
# shellcheck disable=SC1091
. /etc/os-release
[ "$ID" = ubuntu ] || { echo "This script is for Ubuntu." >&2; exit 1; }

CONF=/etc/civil-suits
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

echo "== Packages (Docker, firewall, automatic security updates)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q docker.io docker-compose-v2 docker-buildx ufw unattended-upgrades git
systemctl enable --now docker
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades

echo "== Firewall: nothing comes in except SSH (the worker only makes outgoing calls)"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw --force enable

echo "== Settings in $CONF"
install -d -m 0750 "$CONF"
if [ ! -s "$CONF/worker.env" ]; then
  read -rp "Supabase project URL (https://….supabase.co): " url
  [[ "$url" =~ ^https://[a-z0-9.-]+$ ]] || { echo "That is not a project URL." >&2; exit 1; }
  # Sizes that fit the server: 3 parts converter, the rest worker, system and job files.
  mem_gb=$(awk '/MemTotal/ {printf "%d", $2 / 1000000}' /proc/meminfo)
  if [ "$mem_gb" -ge 7 ]; then conv=5g jobs=2g; else conv=2500m jobs=1g; fi
  umask 077
  printf 'SUPABASE_URL=%s\nCONVERTER_MEMORY=%s\nJOB_DIR_SIZE=%s\n' "$url" "$conv" "$jobs" > "$CONF/worker.env"
fi
if [ ! -s "$CONF/service-role.key" ]; then
  read -rsp "Supabase secret key made for this worker (not shown while you paste): " key
  echo
  [ ${#key} -ge 30 ] || { echo "That key looks too short." >&2; exit 1; }
  (umask 077; printf '%s' "$key" > "$CONF/service-role.key")
fi
# Only the worker's user inside its container reads the key.
chown 10001:10000 "$CONF/service-role.key"
chmod 0400 "$CONF/service-role.key"

echo "== Build and start"
bash "$ROOT/deploy/worker/update.sh" --no-pull
