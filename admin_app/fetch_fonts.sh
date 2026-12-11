#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
mkdir -p assets/fonts

dl() {
  local out="$1"; shift
  local url
  for url in "$@"; do
    curl -fsSL --retry 3 "$url" -o "$out" || continue
    if [ "$(wc -c < "$out")" -gt 20000 ]; then return 0; fi
  done
  rm -f "$out"
  return 1
}

for w in Light Regular Medium SemiBold Bold; do
  dl "assets/fonts/Vazirmatn-$w.ttf" \
    "https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/fonts/ttf/Vazirmatn-$w.ttf" \
    "https://raw.githubusercontent.com/rastikerdar/vazirmatn/v33.003/fonts/ttf/Vazirmatn-$w.ttf" \
    "https://raw.githubusercontent.com/rastikerdar/vazirmatn/master/fonts/ttf/Vazirmatn-$w.ttf" \
    || { echo "font download failed: Vazirmatn $w"; exit 1; }
done

sahel() {
  local w="$1" remote="$2" fb="$3"
  if ! dl "assets/fonts/Sahel-$w.ttf" \
    "https://cdn.jsdelivr.net/gh/rastikerdar/sahel-font@master/dist/$remote.ttf" \
    "https://raw.githubusercontent.com/rastikerdar/sahel-font/master/dist/$remote.ttf"; then
    echo "WARNING: Sahel $w not downloaded, using Vazirmatn instead"
    cp "assets/fonts/Vazirmatn-$fb.ttf" "assets/fonts/Sahel-$w.ttf"
  fi
}
sahel Light Sahel-Light Light
sahel Regular Sahel Regular
sahel SemiBold Sahel-SemiBold SemiBold
sahel Bold Sahel-Bold Bold

ls -l assets/fonts
