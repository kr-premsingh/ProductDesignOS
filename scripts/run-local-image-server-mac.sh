#!/bin/sh
set -eu

repo=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P)
manifest="$repo/infra/prod/local-image-models.json"
models=${DOONIQ_MODEL_DIR:-"$HOME/DooniqModels/flux-schnell"}
server_root=${DOONIQ_IMAGE_SERVER_ROOT:-"$HOME/stable-diffusion.cpp"}
expected=$(jq -er '.server_revision' "$manifest")
if [ "$(git -C "$server_root" rev-parse HEAD)" != "$expected" ]; then
  echo "Image-server checkout does not match the pinned revision" >&2
  exit 1
fi
for role in diffusion t5 clip vae; do
  name=$(jq -er --arg role "$role" '.weights[$role].name' "$manifest")
  test -f "$models/$name"
done
cd "$server_root"
exec "$server_root/build/bin/sd-server" \
  --diffusion-model "$models/$(jq -er '.weights.diffusion.name' "$manifest")" \
  --t5xxl "$models/$(jq -er '.weights.t5.name' "$manifest")" \
  --clip_l "$models/$(jq -er '.weights.clip.name' "$manifest")" \
  --vae "$models/$(jq -er '.weights.vae.name' "$manifest")" \
  --listen-ip 127.0.0.1 --listen-port 1234 \
  --backend "${DOONIQ_IMAGE_BACKEND:-te=cpu,vae=cpu}" \
  --mmap --vae-tiling --threads 6 --steps 4 --cfg-scale 1.0 --sampling-method euler