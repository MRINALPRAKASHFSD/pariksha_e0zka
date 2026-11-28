#!/bin/sh
set -eu

# Pariksha upload virus screening wrapper invoking ClamAV daemon (`clamdscan --stream`).
# Connects over TCP to the private `clamav` container using `/etc/clamav/pariksha-clamd.conf`
# unless overridden via `CLAMD_CONFIG_FILE`.
CONFIG_FILE="${CLAMD_CONFIG_FILE:-/etc/clamav/pariksha-clamd.conf}"
exec clamdscan --config-file="$CONFIG_FILE" --no-summary --stream "$1"
