#!/usr/bin/env bash
set -euo pipefail

# One-click macOS / Linux script to render any generated `cinematic_musescore4.musicxml`
# using locally installed MuseScore Studio 4 + MuseSounds (True Legato Orchestra),
# then master to 44.1kHz/16-bit WAV + 320kbps MP3!
#
# Usage:
#   ./orchestrator/scripts/render_with_musescore4.sh orchestrator/outputs/abc_benchmark/amazing_grace_musescore4.musicxml

INPUT_XML="${1:-orchestrator/outputs/abc_benchmark/amazing_grace_musescore4.musicxml}"
OUT_DIR="$(dirname "$INPUT_XML")/musesounds_render"

python3 -c "
import sys
sys.path.insert(0, 'orchestrator')
from studio.external_engines import render_with_musescore4
res = render_with_musescore4('$INPUT_XML', '$OUT_DIR')
print('MuseSounds render complete:', res)
"
