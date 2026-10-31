#!/bin/sh
set -eu

if [ "$(uname -s)" != Darwin ]; then
  echo "Run this script on the Mac image-server host" >&2
  exit 1
fi
if ! command -v jq >/dev/null 2>&1; then
  echo "Install jq with brew install jq before downloading models" >&2
  exit 1
fi
repo=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P)
manifest="$repo/infra/prod/local-image-models.json"
models=${DOONIQ_MODEL_DIR:-"$HOME/DooniqModels/flux-schnell"}
mkdir -p "$models"

for role in diffusion t5 clip vae; do
  name=$(jq -er --arg role "$role" '.weights[$role].name' "$manifest")
  url=$(jq -er --arg role "$role" '.weights[$role].url' "$manifest")
  expected_bytes=$(jq -er --arg role "$role" '.weights[$role].bytes' "$manifest")
  checksum=$(jq -er --arg role "$role" '.weights[$role].sha256' "$manifest")
  case "$name" in */*|.*) echo "Invalid model filename" >&2; exit 1 ;; esac
  destination="$models/$name"
  if [ -f "$destination" ]; then
    if printf '%s  %s\n' "$checksum" "$destination" | shasum -a 256 -c -; then
      continue
    fi
    echo "Existing model has an unexpected checksum; move it aside before retrying: $destination" >&2
    exit 1
  fi
  partial="$destination.part"
  echo "Downloading $role: $name ($expected_bytes bytes)"
  curl --fail --location --retry 3 --continue-at - --output "$partial" "$url"
  actual_bytes=$(wc -c < "$partial" | tr -d ' ')
  if [ "$actual_bytes" != "$expected_bytes" ]; then
    echo "Model size mismatch: $name" >&2
    exit 1
  fi
  printf '%s  %s\n' "$checksum" "$partial" | shasum -a 256 -c -
  mv "$partial" "$destination"
done

echo "All local image-model files verified: $models"