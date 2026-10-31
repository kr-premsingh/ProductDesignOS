#!/bin/sh
set -eu
umask 077

repo=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P)
root=${PDOS_BACKUP_ROOT:-"$HOME/DooniqBackups"}
mkdir -p "$root"
root=$(CDPATH= cd -- "$root" && pwd -P)
case "$root/" in "$repo/"*) echo "Backups must be outside the Git checkout" >&2; exit 1 ;; esac

database=${PDOS_POSTGRES_CONTAINER:-dooniq-mac-postgres-1}
api=${PDOS_API_CONTAINER:-dooniq-mac-core-api-1}
for container in "$database" "$api"; do
  if [ "$(docker inspect --format '{{.State.Running}}' "$container")" != "true" ]; then
    echo "Backup requires a running container: $container" >&2
    exit 1
  fi
done

name="$(date -u +%Y%m%dT%H%M%SZ)-$$"
pending="$root/.partial-$name"
mkdir "$pending"
cleanup() {
  rm -f "$pending/database.dump" "$pending/assets.tar.gz" "$pending/SHA256SUMS"
  rmdir "$pending" 2>/dev/null || true
}
trap cleanup EXIT HUP INT TERM
docker exec "$database" sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > "$pending/database.dump"
docker exec "$api" sh -c 'if [ -d "${ASSET_DIR:-/app/data/assets}" ]; then exec tar -czf - -C "${ASSET_DIR:-/app/data/assets}" .; else exec tar -czf - -T /dev/null; fi' > "$pending/assets.tar.gz"
(
  cd "$pending"
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 database.dump assets.tar.gz > SHA256SUMS
  else
    sha256sum database.dump assets.tar.gz > SHA256SUMS
  fi
)
mv "$pending" "$root/$name"
trap - EXIT HUP INT TERM
echo "Private database and image backup created: $root/$name"
echo "Copy this backup to a private off-machine destination; never commit it."