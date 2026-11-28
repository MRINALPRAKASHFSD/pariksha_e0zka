#!/bin/sh
set -eu

mkdir -p /run/clamav /var/lib/clamav
chown -R clamav:clamav /run/clamav /var/lib/clamav

# Initialize ClamAV signature database on first boot
if [ ! -f /var/lib/clamav/main.cvd ] && [ ! -f /var/lib/clamav/main.cld ]; then
  echo "[pariksha-clamav] Downloading initial ClamAV signature database via freshclam..."
  su -s /bin/sh clamav -c "freshclam --stdout"
fi

# Keep virus signatures updated in background
su -s /bin/sh clamav -c "freshclam -d --checks=12"

echo "[pariksha-clamav] Starting clamd on TCP 3310 and local socket..."
exec clamd --config-file=/etc/clamav/clamd.conf
