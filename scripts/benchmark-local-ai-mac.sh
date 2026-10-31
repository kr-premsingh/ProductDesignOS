#!/bin/sh
set -eu
umask 077

repo=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P)
output=${DOONIQ_BENCHMARK_DIR:-"$HOME/DooniqBenchmarks/$(date -u +%Y%m%dT%H%M%SZ)"}
mkdir -p "$output"
swiftc "$repo/scripts/image-metrics.swift" -o "$output/image-metrics"
printf '[]\n' > "$output/results.json"

for number in 1 2 3; do
  case "$number" in
    1) prompt="A minimal travel poster with a sunlit blue ocean, a yellow geometric sun and crisp print-ready composition, no lettering" ;;
    2) prompt="A detailed botanical illustration of green leaves and small white flowers on a pale background, elegant art print, no lettering" ;;
    3) prompt="A premium charcoal stationery mockup with a small teal geometric mark, studio photography, clean composition, no lettering" ;;
  esac
  jq -n --arg prompt "$prompt" '{prompt:$prompt,n:1,size:"512x512",output_format:"png"}' > "$output/request-$number.json"
  duration=$(curl --fail --silent --show-error --connect-timeout 5 --max-time 180 \
    -H 'Content-Type: application/json' --data-binary "@$output/request-$number.json" \
    --output "$output/response-$number.json" --write-out '%{time_total}' \
    http://127.0.0.1:1234/v1/images/generations)
  jq -er '.data[0].b64_json' "$output/response-$number.json" | base64 -D > "$output/image-$number.png"
  "$output/image-metrics" "$output/image-$number.png" > "$output/metrics-$number.json"
  jq -e '.width == 512 and .height == 512' "$output/metrics-$number.json" >/dev/null
  jq --argjson seconds "$duration" --argjson number "$number" --slurpfile metrics "$output/metrics-$number.json" \
    '. + [{number:$number,seconds:$seconds,metrics:$metrics[0]}]' "$output/results.json" > "$output/results.pending.json"
  mv "$output/results.pending.json" "$output/results.json"
  printf 'Image %s: %s seconds, nonblank 512x512 PNG\n' "$number" "$duration"
done
jq '{images:.,totalSeconds:(map(.seconds)|add),averageSeconds:((map(.seconds)|add)/length)}' "$output/results.json"
printf 'Private benchmark artifacts: %s\n' "$output"