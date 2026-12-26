#!/usr/bin/env python3
"""Mandatory A/B/C Objective Benchmark for AI Christian Worship Orchestration Studio.

Generates and compares 3 WAV versions of verified Public Domain Amazing Grace:
  A. Current GM SoundFont implementation (Version A)
  B. Improved 6-stage orchestration rendered with real 24-bit CC0 VSCO-2-CE SFZ multi-articulation samples (basic mix)
  C. Full Cinematic Orchestration with Advanced 3-Depth Hall Mixing, Frequency Separation & Dynamic Mastering
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import shutil
import sys
import time
from typing import Dict, List

import numpy as np
from scipy.io import wavfile

sys.path.insert(0, str(Path(__file__).resolve().parent))

from studio.cinematic_engine import build_cinematic_score, render_all_cinematic_stems
from studio.cinematic_mixer import mix_and_master_cinematic
from studio.parser import parse_score_file


def analyze_wav(wav_path: Path, sections: List[dict]) -> dict:
    sr, pcm = wavfile.read(str(wav_path))
    x = pcm.astype(np.float32) / 32768.0
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)

    dur = len(x) / float(sr)
    peak = float(np.max(np.abs(x)))
    rms = float(np.sqrt(np.mean(x * x)))
    peak_db = round(20.0 * math.log10(peak + 1e-9), 2)
    rms_db = round(20.0 * math.log10(rms + 1e-9), 2)
    crest_db = round(peak_db - rms_db, 2)
    clipped = int(np.sum(np.abs(pcm) >= 32766))
    side_rms = float(np.sqrt(np.mean((x[:, 0] - x[:, 1]) ** 2)))
    stereo_width = round(side_rms / (rms + 1e-9), 3)

    sec_stats = []
    intro_rms = None
    climax_rms = None
    climax_bands = {}

    for s in sections:
        i0 = max(0, int(s["start_sec"] * sr))
        i1 = min(len(x), int(s["end_sec"] * sr))
        seg = x[i0:i1]
        if len(seg) < 1024:
            continue
        s_rms = round(20.0 * math.log10(float(np.sqrt(np.mean(seg * seg))) + 1e-9), 2)
        s_pk = round(20.0 * math.log10(float(np.max(np.abs(seg))) + 1e-9), 2)
        m = 0.5 * (seg[:, 0] + seg[:, 1])
        freqs = np.fft.rfftfreq(len(m), 1.0 / sr)
        mag2 = np.abs(np.fft.rfft(m)) ** 2
        tot = float(np.sum(mag2)) + 1e-12

        def pct(f0: float, f1: float) -> float:
            return round(100.0 * float(np.sum(mag2[(freqs >= f0) & (freqs < f1)])) / tot, 2)

        bands = {
            "sub_20_60": pct(20, 60),
            "bass_60_180": pct(60, 180),
            "lowmid_180_500": pct(180, 500),
            "mid_500_2k": pct(500, 2000),
            "presence_2k_6k": pct(2000, 6000),
            "air_6k_20k": pct(6000, 20000),
        }
        sec_stats.append(
            {
                "name": s["name"],
                "start_sec": s["start_sec"],
                "end_sec": s["end_sec"],
                "rms_db": s_rms,
                "peak_db": s_pk,
                "bands": bands,
            }
        )
        nm_low = s["name"].lower()
        if "intro" in nm_low and intro_rms is None:
            intro_rms = s_rms
        if nm_low == "climax":
            climax_rms = s_rms
            climax_bands = bands

    dynamic_contrast_db = (
        round(climax_rms - intro_rms, 2) if (climax_rms is not None and intro_rms is not None) else 0.0
    )

    return {
        "file": wav_path.name,
        "size_mb": round(wav_path.stat().st_size / (1024 * 1024), 2),
        "sample_rate": sr,
        "duration_sec": round(dur, 2),
        "overall_rms_db": rms_db,
        "overall_peak_db": peak_db,
        "crest_factor_db": crest_db,
        "clipped_samples": clipped,
        "stereo_width": stereo_width,
        "intro_rms_db": intro_rms,
        "climax_rms_db": climax_rms,
        "intro_to_climax_contrast_db": dynamic_contrast_db,
        "climax_spectrum_pct": climax_bands,
        "sections": sec_stats,
    }


def main() -> int:
    base = Path(__file__).resolve().parent
    bench_dir = base / "outputs" / "abc_benchmark"
    bench_dir.mkdir(parents=True, exist_ok=True)

    # Version A: copy existing GM baseline WAV + sections
    ver_a_src = base / "outputs" / "amazing_grace_orchestra" / "full_mix.wav"
    ver_a_rep = json.loads((base / "outputs" / "amazing_grace_orchestra" / "quality_report.json").read_text())
    ver_a_wav = bench_dir / "A_current_gm.wav"
    shutil.copy2(ver_a_src, ver_a_wav)
    print(f"[A] Copied baseline Version A -> {ver_a_wav}")

    # Parse verified PD Amazing Grace MusicXML
    piece = parse_score_file(base / "inputs" / "amazing_grace_pd.musicxml", copyright_status="verified_public_domain")

    t_start = time.time()
    print("[B & C] Composing 6-stage Cinematic Symphony Score (22 SFZ articulations + Grand Piano)...")
    score = build_cinematic_score(piece, style_id="cinematic_epic", target_minutes=4.35)
    active_tracks = {k: len(v) for k, v in score.sfz_tracks.items() if v}
    print(f"  Active SFZ tracks ({len(active_tracks)}): {active_tracks}")

    print("[B & C] Rendering real 24-bit CC0 VSCO-2-CE SFZ orchestral stems...")
    stems = render_all_cinematic_stems(score, base / "samples", max_workers=4)
    print(f"  Rendered {len(stems)} stems in {time.time() - t_start:.1f}s")

    # Version B: Real SFZ samples + basic stereo mix
    ver_b_wav = bench_dir / "B_improved_sfz_samples.wav"
    print("[B] Mixing Version B (Real SFZ samples, basic linear mix)...")
    mix_and_master_cinematic(stems, ver_b_wav, output_mp3=None, advanced_mixing=False)

    c_sections = [
        {"name": s.name, "start_sec": s.start_sec, "end_sec": s.end_sec, "dynamic": s.dynamic}
        for s in score.sections
    ]

    # Version C: Full Cinematic Orchestration + Advanced 3-Depth Hall Mixing & Dynamic Mastering
    ver_c_wav = bench_dir / "C_epic_cinematic_master.wav"
    ver_c_mp3 = bench_dir / "C_epic_cinematic_master.mp3"
    print("[C] Mixing & Mastering Version C (3-Depth Scoring Stage Hall, Frequency Separation EQ, Dynamic Master)...")
    mix_and_master_cinematic(
        stems,
        ver_c_wav,
        output_mp3=ver_c_mp3,
        advanced_mixing=True,
        save_stems_dir=None,
        sections=c_sections,
    )

    # Objective A/B/C comparison
    res_a = analyze_wav(ver_a_wav, ver_a_rep["sections"])
    res_b = analyze_wav(ver_b_wav, c_sections)
    res_c = analyze_wav(ver_c_wav, c_sections)

    comparison = {
        "piece": piece.summary_dict(),
        "stanza_spans": score.stanza_spans,
        "sections_c": c_sections,
        "active_sfz_note_counts": active_tracks,
        "A_current_gm": res_a,
        "B_improved_sfz": res_b,
        "C_epic_cinematic": res_c,
    }
    report_file = bench_dir / "abc_comparison_report.json"
    report_file.write_text(json.dumps(comparison, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n================ OBJECTIVE A / B / C COMPARISON ================")
    for label, r in [("A (Current GM)", res_a), ("B (SFZ Basic)", res_b), ("C (Epic Master)", res_c)]:
        cb = r["climax_spectrum_pct"]
        sub_bass = round(cb.get("sub_20_60", 0) + cb.get("bass_60_180", 0), 1)
        pres_air = round(cb.get("presence_2k_6k", 0) + cb.get("air_6k_20k", 0), 1)
        print(
            f"{label:16s} | Dur {r['duration_sec']:5.1f}s | Intro {r['intro_rms_db']:6.2f} dB -> Climax {r['climax_rms_db']:6.2f} dB "
            f"(Contrast +{r['intro_to_climax_contrast_db']:5.2f} dB) | Climax Sub+Bass {sub_bass:4.1f}% | LowMidMud {cb.get('lowmid_180_500',0):4.1f}% "
            f"| Pres+Air {pres_air:4.1f}% | Stereo {r['stereo_width']:.3f} | Clips {r['clipped_samples']}"
        )
    print(f"Report saved -> {report_file}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
