#!/usr/bin/env python3
"""CLI for AI Christian Worship Orchestration Studio v2.

Examples:
  python3 cli.py arrange inputs/amazing_grace_pd.musicxml --style cinematic_epic --target-minutes 4.35 --output outputs/amazing_grace_pro
  python3 cli.py render-musescore4 outputs/abc_benchmark/amazing_grace_musescore4.musicxml --output outputs/musesounds_out
  python3 cli.py master-external my_bbc_so_render.wav --output outputs/mastered_bbc
  python3 cli.py serve --port 8765
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

from studio.arranger import STYLE_PRESETS, orchestrate_piece
from studio.cinematic_engine import build_cinematic_score, render_all_cinematic_stems
from studio.cinematic_exporter import (
    export_cinematic_daw_midi,
    export_musescore4_musicxml,
    export_reaper_project_template,
)
from studio.cinematic_mixer import mix_and_master_cinematic
from studio.external_engines import master_external_wav, render_with_musescore4
from studio.parser import parse_score_file
from studio.renderer import render_arrangement_full
from studio.verifier import verify_orchestration


def cmd_arrange(args: argparse.Namespace) -> int:
    piece = parse_score_file(args.input, copyright_status=args.copyright)
    out_dir = Path(args.output)
    out_dir.mkdir(parents=True, exist_ok=True)
    samples_root = Path(__file__).resolve().parent / "samples"

    if args.engine == "cinematic" and (samples_root / "vsco2_ce").exists():
        print(f"[Phase 1] Parsed: {piece.title} ({piece.key_tonic} {piece.key_mode}, {piece.time_num}/{piece.time_den})")
        score = build_cinematic_score(piece, style_id=args.style, target_minutes=args.target_minutes)
        xml_p = export_musescore4_musicxml(score, out_dir / "cinematic_musescore4.musicxml")
        mid_p = export_cinematic_daw_midi(score, out_dir / "cinematic_daw_bbcsod.mid")
        rpp_p = export_reaper_project_template(score, mid_p.name, out_dir / "reaper_bbcsod_template.rpp")
        print(f"[Pro Exports] MuseScore 4 XML: {xml_p}")
        print(f"[Pro Exports] BBC SO DAW MIDI: {mid_p}")
        print(f"[Pro Exports] REAPER Project:  {rpp_p}")

        if not args.export_only:
            stems = render_all_cinematic_stems(score, samples_root, max_workers=4)
            c_sections = [{"name": s.name, "start_sec": s.start_sec, "end_sec": s.end_sec, "dynamic": s.dynamic} for s in score.sections]
            mix = mix_and_master_cinematic(
                stems,
                out_dir / "full_mix.wav",
                output_mp3=out_dir / "full_mix.mp3",
                advanced_mixing=True,
                sections=c_sections,
            )
            print(f"[Mastered] WAV: {mix['wav_path']} | MP3: {mix['mp3_path']} | Dur: {mix['duration_sec']}s | Peak: {mix['peak_dbfs']} dBFS")
        return 0

    selected = [s.strip() for s in args.instruments.split(",") if s.strip()] if args.instruments else None
    arr = orchestrate_piece(piece, style_id=args.style, selected_instruments=selected, target_minutes=args.target_minutes)
    out = render_arrangement_full(arr, output_dir=out_dir, soundfont_path=args.soundfont)
    report = verify_orchestration(arr, out.wav_path, out.mp3_path)
    (out.output_dir / "quality_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Rendered GM fallback -> {out.wav_path} / {out.mp3_path}")
    return 0 if report["all_passed"] else 1


def cmd_render_ms4(args: argparse.Namespace) -> int:
    res = render_with_musescore4(args.musicxml, args.output)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0


def cmd_master_ext(args: argparse.Namespace) -> int:
    out_dir = Path(args.output)
    res = master_external_wav(args.input_audio, out_dir / "mastered.wav", out_dir / "mastered.mp3")
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0


def cmd_serve(args: argparse.Namespace) -> int:
    import uvicorn

    uvicorn.run("studio.server:app", host=args.host, port=args.port, reload=False)
    return 0


def main() -> int:
    p = argparse.ArgumentParser(description="AI Christian Worship Orchestration Studio v2 CLI")
    sub = p.add_subparsers(dest="command", required=True)

    pa = sub.add_parser("arrange", help="Auto-orchestrate to 24-bit SFZ WAV/MP3 + MuseScore 4 XML + BBC SO Discover MIDI + REAPER .rpp")
    pa.add_argument("input", help="Input .musicxml, .xml, or .mid file")
    pa.add_argument("--engine", default="cinematic", choices=["cinematic", "gm"])
    pa.add_argument("--style", default="cinematic_epic", choices=list(STYLE_PRESETS.keys()))
    pa.add_argument("--instruments", default="")
    pa.add_argument("--target-minutes", type=float, default=4.35)
    pa.add_argument("--output", default="outputs/arrangement")
    pa.add_argument("--soundfont", default=None)
    pa.add_argument("--export-only", action="store_true", help="Export MuseScore 4 XML, BBC SO MIDI & REAPER .rpp without re-rendering SFZ audio")
    pa.add_argument("--copyright", default="verified_public_domain")
    pa.set_defaults(func=cmd_arrange)

    pm = sub.add_parser("render-musescore4", help="Render generated MusicXML locally with MuseScore Studio 4 + MuseSounds and master")
    pm.add_argument("musicxml")
    pm.add_argument("--output", default="outputs/musesounds")
    pm.set_defaults(func=cmd_render_ms4)

    pe = sub.add_parser("master-external", help="Master any externally rendered WAV (MuseSounds / BBC SO Discover / Berlin Free) to WAV + 320k MP3")
    pe.add_argument("input_audio")
    pe.add_argument("--output", default="outputs/external_master")
    pe.set_defaults(func=cmd_master_ext)

    ps = sub.add_parser("serve", help="Launch local Web Studio Dashboard")
    ps.add_argument("--host", default="127.0.0.1")
    ps.add_argument("--port", type=int, default=8765)
    ps.set_defaults(func=cmd_serve)

    args = p.parse_args()
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
