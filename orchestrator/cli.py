#!/usr/bin/env python3
"""CLI for AI Christian Worship Orchestration Studio.

Examples:
  python3 cli.py arrange inputs/amazing_grace_pd.musicxml --style cinematic_epic --target-minutes 4.4 --output outputs/amazing_grace_orchestra
  python3 cli.py serve --port 8765
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

from studio.arranger import STYLE_PRESETS, orchestrate_piece
from studio.parser import parse_score_file
from studio.renderer import render_arrangement_full
from studio.verifier import verify_orchestration


def cmd_arrange(args: argparse.Namespace) -> int:
    piece = parse_score_file(args.input, copyright_status=args.copyright)
    print(f"[Phase 1] Parsed: {piece.title} ({piece.key_tonic} {piece.key_mode}, {piece.time_num}/{piece.time_den}, {len(piece.melody)} melody notes)")

    selected = [s.strip() for s in args.instruments.split(",") if s.strip()] if args.instruments else None
    arr = orchestrate_piece(
        piece,
        style_id=args.style,
        selected_instruments=selected,
        target_minutes=args.target_minutes,
    )
    print(f"[Phase 2-3] Orchestrated ({arr.style.name_en}): {len(arr.sections)} sections, {len(arr.tracks)} tracks, est {arr.estimated_duration_sec:.1f}s")

    out = render_arrangement_full(arr, output_dir=args.output, soundfont_path=args.soundfont)
    print(f"[Phase 4-5] Rendered with {out.soundfont_path.name} ({out.soundfont_license})")
    print(f"  WAV (44.1kHz/16-bit): {out.wav_path}")
    print(f"  MP3 (320kbps):        {out.mp3_path}")
    print(f"  MIDI:                 {out.midi_path}")
    print(f"  MusicXML:             {out.musicxml_path}")
    print(f"  Individual Stems:     {len(out.stem_paths)} tracks in {out.output_dir / 'stems'}")

    report = verify_orchestration(arr, out.wav_path, out.mp3_path)
    report_path = out.output_dir / "quality_report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n[Phase 8] Quality Verification Audit:")
    for chk in report["checks"]:
        mark = "PASS" if chk["passed"] else "FAIL"
        print(f"  [{mark}] {chk['label_ko']}")
    print(f"  Overall: {'ALL PASSED' if report['all_passed'] else 'NEEDS ATTENTION'} -> {report_path}")
    return 0 if report["all_passed"] else 1


def cmd_serve(args: argparse.Namespace) -> int:
    import uvicorn

    uvicorn.run("studio.server:app", host=args.host, port=args.port, reload=False)
    return 0


def main() -> int:
    p = argparse.ArgumentParser(description="AI Christian Worship Orchestration Studio CLI")
    sub = p.add_subparsers(dest="command", required=True)

    pa = sub.add_parser("arrange", help="Auto-orchestrate a MusicXML/MIDI worship score to WAV, MP3, stems, MIDI & MusicXML")
    pa.add_argument("input", help="Input .musicxml, .xml, or .mid file")
    pa.add_argument("--style", default="cinematic_epic", choices=list(STYLE_PRESETS.keys()))
    pa.add_argument("--instruments", default="", help="Comma-separated instrument IDs (optional)")
    pa.add_argument("--target-minutes", type=float, default=4.35, help="Target arrangement duration in minutes (default 4.35)")
    pa.add_argument("--output", default="outputs/arrangement", help="Output directory")
    pa.add_argument("--soundfont", default=None, help="Optional custom .sf2/.sf3 SoundFont path")
    pa.add_argument("--copyright", default="verified_public_domain")
    pa.set_defaults(func=cmd_arrange)

    ps = sub.add_parser("serve", help="Launch local Web Studio Dashboard")
    ps.add_argument("--host", default="127.0.0.1")
    ps.add_argument("--port", type=int, default=8765)
    ps.set_defaults(func=cmd_serve)

    args = p.parse_args()
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
