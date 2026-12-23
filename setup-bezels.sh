#!/usr/bin/env bash
# Copies more phone pictures into bezels/. Run again after adding files.
# Usage: ./setup-bezels.sh <folder>   PNGs are copied; portrait PNGs are taken out of Apple's .dmg packs.
set -euo pipefail
from="${1:?Usage: ./setup-bezels.sh <folder of pictures>}"
cd "$(dirname "$0")"
mkdir -p bezels
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
shopt -s nullglob
for dmg in "$from"/Bezel-iP*.dmg; do 7zz x -y -bd -o"$tmp" "$dmg" -ir'!*ortrait.png' >/dev/null; done
find "$tmp" -name '*.png' -not -name '._*' -exec cp -t bezels {} +
for png in "$from"/*.png; do cp "$png" bezels/; done
echo "$(find bezels -name '*.png' | wc -l) pictures ready"
