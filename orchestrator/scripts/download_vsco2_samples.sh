#!/usr/bin/env bash
set -euo pipefail

# Downloads the verified 100% CC0 Public Domain orchestral WAV samples from
# Versilian Studios Chamber Orchestra 2 Community Edition (VSCO-2-CE)
# into orchestrator/samples/vsco2_ce using git sparse-checkout.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_DIR="${SCRIPT_DIR}/../samples/vsco2_ce"

mkdir -p "$(dirname "$TARGET_DIR")"
rm -rf "$TARGET_DIR"

git clone --depth 1 --filter=blob:none --no-checkout \
  https://github.com/sgossner/VSCO-2-CE.git "$TARGET_DIR"

git -C "$TARGET_DIR" sparse-checkout init --no-cone
git -C "$TARGET_DIR" sparse-checkout set \
  "/LICENSE" \
  "/Strings/Violin Section/susVib/*" \
  "/Strings/Violin Section/Spic/*" \
  "/Strings/Violin Section/Trem/*" \
  "/Strings/Solo Violin/*" \
  "/Strings/Viola Section/susvib/*" \
  "/Strings/Viola Section/spic/*" \
  "/Strings/Cello Section/susvib/*" \
  "/Strings/Cello Section/spic/*" \
  "/Strings/Solo Contrabass/*" \
  "/Strings/Harp/*" \
  "/Brass/F Horn/sus/*" \
  "/Brass/F Horn/stac/*" \
  "/Brass/Trumpet/*" \
  "/Brass/Tenor Trombone/sus/*" \
  "/Brass/Tenor Trombone/stac/*" \
  "/Brass/Tuba/*" \
  "/Woodwinds/Flute/*" \
  "/Percussion/Timpani/*" \
  "/Percussion/BDrumNewhit*" \
  "/Percussion/cymbal-crash1*" \
  "/Percussion/susCymb1-cresc*" \
  "/Percussion/gongHit*"

git -C "$TARGET_DIR" checkout
echo "VSCO-2-CE CC0 samples downloaded to: $TARGET_DIR"
