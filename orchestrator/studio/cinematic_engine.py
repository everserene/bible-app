"""Cinematic Symphony Orchestration Engine (v2 — Multi-Articulation SFZ + Real Percussion).

Transforms a verified Public Domain worship hymn (MusicXML/MIDI/melody) into a dramatic,
6-stage Hollywood-scale symphonic arrangement while strictly preserving the original melody & meter:

  1. INTRO       (pp -> p)   : Intimate Solo Piano + tender Solo Violin + hushed Cello
  2. VERSE       (p -> mp)   : Piano + emotional Cello counter-melody + warm Violas + soft sustained Strings
  3. BUILD-UP    (mp -> mf)  : Rhythmic Spiccato Strings ignite + soaring Violin I + French Horn Ensemble + Harp + Cymbal Swell
  4. PRE-CLIMAX  (mf -> f)   : Wide divisi Strings + Violin Tremolo + driving Spiccato + Trombones/Bass Trombone + 4-Horn swells + Gran Cassa + Timpani Roll + Long Cymbal Swell
  5. CLIMAX      (ff -> fff) : Explosive downbeat (Gran Cassa + Piatti Crash + Tam-Tam + Timpani) + Divisi Octave Violin I + Full Brass (4 Horns, 3 Trumpets, Trombones, Bass Trombone/Tuba) + driving Spiccato + soaring Flute
  6. ENDING      (ff -> ppp) : 2-bar Majestic Orchestral Resolution -> ritardando decrescendo -> Harp + Solo Violin + Piano + natural 4s hall tail
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
import math
from pathlib import Path
import subprocess
import tempfile
from typing import Dict, List, Optional, Tuple

import mido
import numpy as np
from scipy.io import wavfile

from .arranger import (
    STYLE_PRESETS,
    StylePreset,
    TempoPoint,
    _beats_to_seconds_map,
    _choose_chord_tone_in_band,
    _choose_harmony_tone_below,
    _diatonic_chord,
    _nearest_pitch_of_pc,
)
from .instruments import INSTRUMENTS, clamp_pitch_to_range
from .parser import HarmonySpan, MelodyNote, ParsedPiece
from .renderer import SAMPLE_RATE, detect_soundfont
from .sfz_builder import build_all_vsco2_sfz
from .sfz_engine import SfzNoteEvent, render_sfz_track


# Exact measured peak-offset seconds of VSCO-2-CE suspended cymbal swells
CYMBAL_SWELL_PEAKS = {
    60: 1.35,  # Short swell
    62: 3.54,  # Median swell
    64: 7.16,  # Long swell
}


@dataclass
class CinematicSection:
    name: str          # 'INTRO' | 'VERSE' | 'BUILD-UP' | 'PRE-CLIMAX' | 'CLIMAX' | 'ENDING'
    stage: str         # 'intro' | 'verse' | 'buildup' | 'preclimax' | 'bridge' | 'climax' | 'ending'
    start_beat: float
    end_beat: float
    start_sec: float
    end_sec: float
    dynamic: str
    is_stanza: bool
    melody_carrier: str
    octave_lift: bool = False


@dataclass
class CinematicScore:
    piece: ParsedPiece
    style: StylePreset
    sections: List[CinematicSection]
    tempo_map: List[TempoPoint]
    total_beats: float
    total_sec: float
    # Per-articulation SFZ tracks (key = track_id)
    sfz_tracks: Dict[str, List[SfzNoteEvent]]
    # Piano MIDI events for Splendid Grand Piano FluidSynth render
    piano_notes: List[Tuple[float, float, int, int]]  # (onset_beat, dur_beat, midi, vel)
    piano_pedal: List[Tuple[float, int]]              # (onset_beat, cc64_val)
    stanza_spans: List[dict] = field(default_factory=list)


# Track render spec: maps each cinematic track_id -> SFZ file & ensemble spreading
CINEMATIC_SFZ_SPECS: Dict[str, dict] = {
    "solo_violin":         {"sfz": "solo_violin.sfz",        "voices": 1, "detune": 2.0, "spread_ms": 0.0,  "dyn_flt": True},
    "violin_1_legato":     {"sfz": "violin_section_sus.sfz", "voices": 2, "detune": 5.5, "spread_ms": 12.0, "dyn_flt": True},
    "violin_1_octave":     {"sfz": "violin_section_sus.sfz", "voices": 2, "detune": 6.5, "spread_ms": 14.0, "dyn_flt": True},
    "violin_1_trem":       {"sfz": "violin_section_trem.sfz","voices": 2, "detune": 6.0, "spread_ms": 16.0, "dyn_flt": True},
    "violin_2_sus":        {"sfz": "violin_section_sus.sfz", "voices": 2, "detune": 6.0, "spread_ms": 14.0, "dyn_flt": True},
    "strings_spiccato_hi": {"sfz": "violin_section_spic.sfz","voices": 2, "detune": 5.0, "spread_ms": 9.0,  "dyn_flt": True},
    "strings_spiccato_mid":{"sfz": "viola_section_spic.sfz", "voices": 2, "detune": 5.0, "spread_ms": 10.0, "dyn_flt": True},
    "strings_spiccato_lo": {"sfz": "cello_section_spic.sfz", "voices": 2, "detune": 4.5, "spread_ms": 10.0, "dyn_flt": True},
    "viola_sus":           {"sfz": "viola_section_sus.sfz",  "voices": 2, "detune": 6.0, "spread_ms": 15.0, "dyn_flt": True},
    "cello_sus":           {"sfz": "cello_section_sus.sfz",  "voices": 2, "detune": 5.5, "spread_ms": 14.0, "dyn_flt": True},
    "contrabass":          {"sfz": "contrabass_sus.sfz",     "voices": 2, "detune": 4.5, "spread_ms": 16.0, "dyn_flt": False},
    "harp":                {"sfz": "harp.sfz",               "voices": 1, "detune": 1.5, "spread_ms": 0.0,  "dyn_flt": False},
    "flute":               {"sfz": "flute_sus.sfz",          "voices": 1, "detune": 2.0, "spread_ms": 0.0,  "dyn_flt": True},
    "french_horn_ens":     {"sfz": "french_horn_sus.sfz",    "voices": 4, "detune": 7.0, "spread_ms": 16.0, "dyn_flt": True},
    "trumpet_ens":         {"sfz": "trumpet_sus.sfz",        "voices": 3, "detune": 6.0, "spread_ms": 13.0, "dyn_flt": True},
    "trumpet_stac":        {"sfz": "trumpet_stac.sfz",       "voices": 3, "detune": 5.0, "spread_ms": 9.0,  "dyn_flt": False},
    "trombone_ens":        {"sfz": "trombone_sus.sfz",       "voices": 3, "detune": 6.0, "spread_ms": 14.0, "dyn_flt": True},
    "bass_trombone_tuba":  {"sfz": "bass_trombone_tuba.sfz", "voices": 2, "detune": 5.0, "spread_ms": 14.0, "dyn_flt": False},
    "timpani_hits":        {"sfz": "timpani_hits.sfz",       "voices": 1, "detune": 1.0, "spread_ms": 0.0,  "dyn_flt": False},
    "timpani_rolls":       {"sfz": "timpani_rolls.sfz",      "voices": 1, "detune": 1.0, "spread_ms": 0.0,  "dyn_flt": False},
    "gran_cassa":          {"sfz": "gran_cassa.sfz",         "voices": 1, "detune": 0.0, "spread_ms": 0.0,  "dyn_flt": False},
    "cymbals":             {"sfz": "cymbals.sfz",            "voices": 1, "detune": 0.0, "spread_ms": 0.0,  "dyn_flt": False},
}


def _swell_curve(start: float = 0.65, peak: float = 1.0, end: float = 0.72) -> List[Tuple[float, float]]:
    return [(0.0, start), (0.25, (start + peak) * 0.55), (0.58, peak), (0.85, (peak + end) * 0.52), (1.0, end)]


def _crescendo_curve(start: float = 0.30, end: float = 1.0) -> List[Tuple[float, float]]:
    return [(0.0, start), (0.35, start + (end - start) * 0.28), (0.72, start + (end - start) * 0.68), (1.0, end)]


def _decrescendo_curve(start: float = 0.95, end: float = 0.25) -> List[Tuple[float, float]]:
    return [(0.0, start), (0.45, start * 0.72), (0.80, start * 0.42), (1.0, end)]


def _add_note(
    tracks: Dict[str, List[SfzNoteEvent]],
    track_id: str,
    tempo_map: List[TempoPoint],
    onset_beat: float,
    dur_beat: float,
    midi: int,
    velocity: int,
    cc11_curve: Optional[List[Tuple[float, float]]] = None,
) -> None:
    t0 = _beats_to_seconds_map(tempo_map, onset_beat)
    t1 = _beats_to_seconds_map(tempo_map, onset_beat + max(0.08, dur_beat))
    tracks[track_id].append(
        SfzNoteEvent(
            onset_sec=t0,
            duration_sec=max(0.06, t1 - t0),
            midi=int(midi),
            velocity=max(16, min(127, int(round(velocity)))),
            cc11_curve=cc11_curve,
        )
    )


def _add_cymbal_swell_to_target(
    tracks: Dict[str, List[SfzNoteEvent]],
    target_sec: float,
    swell_key: int = 62,
    velocity: int = 105,
) -> None:
    """Schedule a real studio Suspended Cymbal Swell so its crescendo climax hits `target_sec` to the ms!"""
    peak_off = CYMBAL_SWELL_PEAKS.get(swell_key, 3.54)
    start_s = max(0.0, target_sec - peak_off)
    tracks["cymbals"].append(
        SfzNoteEvent(
            onset_sec=start_s,
            duration_sec=peak_off + 2.5,
            midi=swell_key,
            velocity=velocity,
        )
    )


def _add_piano_bar(
    piano_notes: List[Tuple[float, float, int, int]],
    piano_pedal: List[Tuple[float, int]],
    bar_start: float,
    bar_dur: float,
    h: HarmonySpan,
    vel: int,
    ceiling_midi: int = 70,
    style_mode: str = "tender",  # 'tender' | 'flowing' | 'epic'
) -> None:
    """Write expressive acoustic Grand Piano accompaniment with crisp CC64 pedaling."""
    piano_pedal.append((max(0.0, bar_start - 0.05), 0))
    piano_pedal.append((bar_start + 0.04, 127))

    pcs = h.chord_pcs or [h.root_pc, (h.root_pc + 4) % 12, (h.root_pc + 7) % 12]
    lh_bass = _nearest_pitch_of_pc(h.bass_pc, 43, 33, 49)
    lh_5th = _nearest_pitch_of_pc(pcs[2] if len(pcs) >= 3 else (h.root_pc + 7) % 12, lh_bass + 7, lh_bass + 4, 59)
    lh_oct = lh_bass + 12 if lh_bass + 12 <= 62 else lh_5th

    rh_hi = min(ceiling_midi - 2, 70)
    rh_lo = max(52, rh_hi - 13)
    rh = sorted({_nearest_pitch_of_pc(pc, (rh_lo + rh_hi) // 2, rh_lo, rh_hi) for pc in pcs[:3]}) or [60]

    piano_notes.append((bar_start, bar_dur * 0.94, lh_bass, min(116, vel + 3)))
    if style_mode == "epic" and lh_bass - 12 >= 28:
        piano_notes.append((bar_start, bar_dur * 0.94, lh_bass - 12, min(114, vel + 4)))

    if bar_dur < 1.25:
        for i, p in enumerate(rh[:2]):
            piano_notes.append((bar_start + i * 0.04, max(0.3, bar_dur - 0.08), p, max(30, vel - 6)))
        return

    if style_mode == "tender":
        # Fragile, spacious arpeggio leaving plenty of air
        piano_notes.append((bar_start + 0.5, max(0.6, bar_dur - 0.6), lh_5th, max(28, vel - 8)))
        piano_notes.append((bar_start + 1.0, max(0.8, bar_dur - 1.1), rh[0], max(30, vel - 6)))
        if len(rh) > 1 and bar_dur >= 2.0:
            piano_notes.append((bar_start + 1.5, max(0.7, bar_dur - 1.6), rh[-1], max(28, vel - 9)))
        if bar_dur >= 2.5:
            piano_notes.append((bar_start + 2.0, max(0.5, bar_dur - 2.1), lh_oct, max(28, vel - 10)))
    else:
        # Sweeping 8th-note cinematic flowing piano arpeggio
        seq = [lh_5th, lh_oct] + rh + ([rh[-1] + 12] if style_mode == "epic" and rh[-1] + 12 <= ceiling_midi else [])
        t = 0.5
        idx = 0
        while t < bar_dur - 0.05:
            p = seq[idx % len(seq)]
            dv = -3 if idx % 2 == 0 else -8
            piano_notes.append((bar_start + t, min(1.3, bar_dur - t), p, max(32, min(115, vel + dv))))
            t += 0.5
            idx += 1


def _add_spiccato_ostinato_bar(
    tracks: Dict[str, List[SfzNoteEvent]],
    tempo_map: List[TempoPoint],
    bar_start: float,
    bar_dur: float,
    h: HarmonySpan,
    vel: int,
    intensity: str = "medium",  # 'medium' | 'intense' | 'epic'
) -> None:
    """Write driving Hollywood rhythmic spiccato string ostinato (Violin II + Viola + Cello Spiccato)."""
    pcs = h.chord_pcs or [h.root_pc, (h.root_pc + 4) % 12, (h.root_pc + 7) % 12]
    root_pc = h.root_pc
    third_pc = pcs[1] if len(pcs) > 1 else (root_pc + 4) % 12
    fifth_pc = pcs[2] if len(pcs) > 2 else (root_pc + 7) % 12

    # 3 distinct register bands so spiccato strings shimmer without mud:
    # Cello Spic: C2-E3 | Viola Spic: G3-E4 | Violin II Spic: D4-B4
    c_p1 = _nearest_pitch_of_pc(h.bass_pc, 43, 36, 50)
    c_p2 = _nearest_pitch_of_pc(fifth_pc, c_p1 + 7, 40, 55)
    va_p1 = _nearest_pitch_of_pc(third_pc, 57, 50, 64)
    va_p2 = _nearest_pitch_of_pc(fifth_pc, 60, 52, 67)
    v2_p1 = _nearest_pitch_of_pc(root_pc, 64, 59, 71)
    v2_p2 = _nearest_pitch_of_pc(third_pc, 67, 60, 74)

    # 8th-note driving pulse with strong beat-1 cinematic accent & subtle 16th pickup on epic climax
    step = 0.5
    t = 0.0
    step_i = 0
    while t < bar_dur - 0.04:
        is_strong = (step_i % 6 == 0)
        is_beat = (step_i % 2 == 0)
        accent = 14 if is_strong else (4 if is_beat else -8)
        v_hit = max(36, min(124, vel + accent))

        # Cello Spiccato: strong downbeat & rhythmic bounce
        cp = c_p1 if is_beat else c_p2
        _add_note(tracks, "strings_spiccato_lo", tempo_map, bar_start + t, 0.32, cp, v_hit)

        # Viola Spiccato: warm alternating chordal motion
        vap = va_p1 if (step_i % 2 == 0) else va_p2
        _add_note(tracks, "strings_spiccato_mid", tempo_map, bar_start + t, 0.30, vap, max(34, v_hit - 4))

        # Violin II Spiccato joins in intense & epic stages for sparkling high rhythmic drive!
        if intensity in ("intense", "epic"):
            v2p = v2_p1 if (step_i % 3 == 0) else v2_p2
            _add_note(tracks, "strings_spiccato_hi", tempo_map, bar_start + t, 0.28, v2p, max(36, v_hit - 6))

        # Subtle 16th-note double-bow anticipation right before next bar downbeat on epic!
        if intensity == "epic" and abs((bar_dur - t) - 0.5) < 0.08:
            _add_note(tracks, "strings_spiccato_lo", tempo_map, bar_start + t + 0.25, 0.20, c_p2, max(45, v_hit - 2))
            _add_note(tracks, "strings_spiccato_mid", tempo_map, bar_start + t + 0.25, 0.20, va_p2, max(42, v_hit - 5))

        t += step
        step_i += 1


def _add_harp_sweep(
    tracks: Dict[str, List[SfzNoteEvent]],
    tempo_map: List[TempoPoint],
    start_beat: float,
    span_beats: float,
    chord_pcs: List[int],
    low_midi: int,
    high_midi: int,
    vel: int,
    ascending: bool = True,
) -> None:
    """Write a sparkling concert harp arpeggio glissando sweeping across 2-3 octaves."""
    notes = []
    for m in range(low_midi, high_midi + 1):
        if (m % 12) in chord_pcs:
            notes.append(m)
    if not notes:
        return
    if not ascending:
        notes.reverse()
    n = len(notes)
    for i, m in enumerate(notes):
        frac = i / max(1, n - 1)
        on_b = start_beat + frac * span_beats
        v = int(round(vel * (0.72 + 0.28 * frac)))
        _add_note(tracks, "harp", tempo_map, on_b, 2.2, m, min(112, v))


def build_cinematic_score(
    piece: ParsedPiece,
    style_id: str = "cinematic_epic",
    target_minutes: float = 4.35,
) -> CinematicScore:
    """Compose the full 6-stage cinematic symphonic score preserving 100% of original melody & meter."""
    style = STYLE_PRESETS.get(style_id, STYLE_PRESETS["cinematic_epic"])
    bpb = piece.beats_per_bar
    stanza_b = piece.stanza_beats
    tonic = piece.key_tonic_pc
    mode = piece.key_mode
    scale_pcs = piece.scale_pcs()

    # Calibrate tempo cleanly so 4-stanza Amazing Grace lands right at ~4:20-4:30
    intro_bars = 8
    interlude_bars = 4
    bridge_bars = 4
    ending_bars = 10
    total_beats_est = (intro_bars + interlude_bars + bridge_bars + ending_bars) * bpb + 4 * stanza_b
    target_sec = max(180.0, min(330.0, target_minutes * 60.0))
    base_bpm = round(max(60.0, min(86.0, (total_beats_est * 60.0) / (target_sec / 1.05))), 1)

    tempo_map: List[TempoPoint] = []
    sections: List[CinematicSection] = []
    cur = 0.0

    # Stage 1: INTRO (8 bars, pp -> p)
    intro_bpm = round(base_bpm * 0.92, 1)
    tempo_map.append(TempoPoint(cur, intro_bpm))
    sections.append(CinematicSection("INTRO", "intro", cur, cur + intro_bars * bpb, 0, 0, "p", False, "solo_violin"))
    cur += intro_bars * bpb

    # Stage 2: VERSE (Stanza 1, p -> mp)
    v_bpm = round(base_bpm * 0.96, 1)
    tempo_map.append(TempoPoint(cur, v_bpm))
    sections.append(CinematicSection("VERSE", "verse", cur, cur + stanza_b, 0, 0, "mp", True, "grand_piano"))
    cur += stanza_b

    # Short 4-bar lyrical transition into BUILD-UP
    il_bpm = round(base_bpm * 0.99, 1)
    tempo_map.append(TempoPoint(cur, il_bpm))
    sections.append(CinematicSection("BUILD-UP INTRO", "interlude", cur, cur + interlude_bars * bpb, 0, 0, "mp", False, "violin_1_legato"))
    cur += interlude_bars * bpb

    # Stage 3: BUILD-UP (Stanza 2, mp -> mf — Spiccato Strings + Violin I + Cello counter + French Horns!)
    bu_bpm = round(base_bpm * 1.02, 1)
    tempo_map.append(TempoPoint(cur, bu_bpm))
    sections.append(CinematicSection("BUILD-UP", "buildup", cur, cur + stanza_b, 0, 0, "mf", True, "violin_1_legato"))
    cur += stanza_b

    # Stage 4: PRE-CLIMAX (Stanza 3, mf -> f — Divisi Strings + Tremolo + Trombones/Bass Trombone + 4 Horns + Gran Cassa!)
    pc_bpm = round(base_bpm * 1.05, 1)
    tempo_map.append(TempoPoint(cur, pc_bpm))
    sections.append(CinematicSection("PRE-CLIMAX", "preclimax", cur, cur + stanza_b, 0, 0, "f", True, "violin_1_legato"))
    cur += stanza_b

    # 4-bar Epic Orchestral Swell Bridge (Real Timpani Roll + Long Suspended Cymbal Swell + Harp Glissando!)
    br_bpm = round(base_bpm * 1.06, 1)
    tempo_map.append(TempoPoint(cur, br_bpm))
    sections.append(CinematicSection("CLIMAX BUILD", "bridge", cur, cur + bridge_bars * bpb, 0, 0, "ff", False, "violin_1_legato"))
    cur += bridge_bars * bpb

    # Stage 5: CLIMAX (Stanza 4, ff -> fff — FULL SYMPHONY + OCTAVE VIOLINS + FULL BRASS + FULL PERCUSSION!)
    cl_bpm = round(base_bpm * 1.03, 1)
    tempo_map.append(TempoPoint(cur, cl_bpm))
    sections.append(CinematicSection("CLIMAX", "climax", cur, cur + stanza_b, 0, 0, "ff", True, "violin_1_legato", octave_lift=True))
    cur += stanza_b

    # Stage 6: ENDING (10 bars: 2-bar Majestic Orchestral Resolution -> 8-bar Ritardando + Natural Hall Tail)
    end_bpm = round(base_bpm * 0.94, 1)
    tempo_map.append(TempoPoint(cur, end_bpm))
    for i, frac in enumerate([0.88, 0.82, 0.75, 0.68, 0.60, 0.54]):
        rb = cur + (3 + i) * bpb
        if rb < cur + ending_bars * bpb:
            tempo_map.append(TempoPoint(rb, round(base_bpm * frac, 1)))
    sections.append(CinematicSection("ENDING", "ending", cur, cur + ending_bars * bpb, 0, 0, "pp", False, "solo_violin"))
    cur += ending_bars * bpb

    for s in sections:
        s.start_sec = round(_beats_to_seconds_map(tempo_map, s.start_beat), 3)
        s.end_sec = round(_beats_to_seconds_map(tempo_map, s.end_beat), 3)

    tracks: Dict[str, List[SfzNoteEvent]] = {k: [] for k in CINEMATIC_SFZ_SPECS.keys()}
    piano_notes: List[Tuple[float, float, int, int]] = []
    piano_pedal: List[Tuple[float, int]] = []
    stanza_spans: List[dict] = []

    pitched_mel = [n for n in piece.melody if not n.is_rest]
    m0 = pitched_mel[0].midi if len(pitched_mel) >= 1 else 62
    m1 = pitched_mel[1].midi if len(pitched_mel) >= 2 else 67
    m2 = pitched_mel[2].midi if len(pitched_mel) >= 3 else 71

    def _melody_at(rel_t: float) -> int:
        best = m1
        for mn in piece.melody:
            if not mn.is_rest and mn.onset <= rel_t + 0.04:
                best = mn.midi
        return best

    # -------------------------------------------------------------------------
    # COMPOSE EACH DRAMATIC STAGE
    # -------------------------------------------------------------------------
    for sec in sections:
        t0 = sec.start_beat

        if sec.stage == "intro":
            # Fragile, reverent Solo Piano + expressive Solo Violin foreshadowing + hushed Cello breath
            prog = [(0, "", 0), (5, "", 0), (0, "", 0), (9, "m", 9), (5, "", 5), (0, "", 7), (7, "7", 7), (0, "", 0)]
            for bi, (deg, qual, bdeg) in enumerate(prog):
                bs = t0 + bi * bpb
                rpc, pcs = _diatonic_chord(tonic, mode, deg, qual)
                h = HarmonySpan(bs, bpb, rpc, (tonic + bdeg) % 12, pcs, "Intro")
                vel = 42 + min(12, bi * 2) if bi < 6 else 44 - (bi - 6) * 4
                _add_piano_bar(piano_notes, piano_pedal, bs, bpb, h, vel, ceiling_midi=67, style_mode="tender")
                if bi >= 2:
                    cp = _nearest_pitch_of_pc(h.bass_pc, 43, 36, 52)
                    _add_note(tracks, "cello_sus", tempo_map, bs, bpb * 0.96, cp, 38 + bi * 2, _swell_curve(0.55, 0.85, 0.55))
            # Tender Solo Violin prelude motif (bars 3..8)
            sv_motif = [
                (2 * bpb + (bpb - 1.0), 1.0, m0, 46),
                (3 * bpb, 2.0, m1, 56),
                (3 * bpb + 2.0, 1.0, m2, 54),
                (4 * bpb, bpb * 0.95, _nearest_pitch_of_pc((tonic + 9) % 12, m2, 60, 78), 58),
                (5 * bpb, 2.0, m1, 54),
                (5 * bpb + 2.0, 1.0, m0 + 2, 50),
                (6 * bpb, bpb * 0.94, _nearest_pitch_of_pc((tonic + 2) % 12, m1, 60, 76), 52),
                (7 * bpb, max(1.0, bpb - piece.pickup_beats - 0.12), m1, 44),
            ]
            for ro, d, mp, mv in sv_motif:
                _add_note(tracks, "solo_violin", tempo_map, t0 + ro, d, mp, mv, _swell_curve(0.55, 0.92, 0.58))

        elif sec.stage == "interlude":
            # 4-bar emotional lift from Verse into Build-Up (Harp sweep + Cymbal Swell into Build-Up!)
            prog = [(0, "", 0), (9, "m", 9), (5, "", 5), (7, "7", 7)]
            for bi, (deg, qual, bdeg) in enumerate(prog):
                bs = t0 + bi * bpb
                rpc, pcs = _diatonic_chord(tonic, mode, deg, qual)
                h = HarmonySpan(bs, bpb, rpc, (tonic + bdeg) % 12, pcs, "Trans")
                dur_play = bpb if bi < 3 else max(1.0, bpb - piece.pickup_beats)
                _add_piano_bar(piano_notes, piano_pedal, bs, dur_play, h, 58 + bi * 5, ceiling_midi=70, style_mode="flowing")
                _add_note(tracks, "cello_sus", tempo_map, bs, dur_play * 0.96, _nearest_pitch_of_pc(h.bass_pc, 45, 38, 55), 62 + bi * 5, _swell_curve(0.6, 0.95, 0.72))
                _add_note(tracks, "viola_sus", tempo_map, bs, dur_play * 0.96, _choose_chord_tone_in_band(pcs, 52, 65, INSTRUMENTS["viola"]), 58 + bi * 5, _swell_curve(0.6, 0.92, 0.70))
                _add_note(tracks, "violin_1_legato", tempo_map, bs, dur_play * 0.96, _nearest_pitch_of_pc(pcs[1], 69 + bi * 2, 62, 79), 64 + bi * 6, _crescendo_curve(0.55, 0.96))
                if bi == 3:
                    _add_harp_sweep(tracks, tempo_map, bs, dur_play * 0.9, pcs, 50, 79, vel=76, ascending=True)
            # Median Suspended Cymbal Swell peaking right on Build-Up Beat 1!
            _add_cymbal_swell_to_target(tracks, sec.end_sec, swell_key=62, velocity=78)

        elif sec.stage == "bridge":
            # 4-bar EPIC PRE-CLIMAX BUILD: Real Timpani Roll + Violin Tremolo + 4-Horn + Trombones + Long Cymbal Swell + Harp Gliss!
            prog = [(9, "m", 9), (5, "", 5), (2, "m", 2), (7, "7", 7)]
            for bi, (deg, qual, bdeg) in enumerate(prog):
                bs = t0 + bi * bpb
                rpc, pcs = _diatonic_chord(tonic, mode, deg, qual)
                h = HarmonySpan(bs, bpb, rpc, (tonic + bdeg) % 12, pcs, "Bridge")
                dur_play = bpb if bi < 3 else max(1.0, bpb - piece.pickup_beats)
                vel = 88 + bi * 9

                _add_piano_bar(piano_notes, piano_pedal, bs, dur_play, h, vel - 4, ceiling_midi=74, style_mode="epic")
                _add_spiccato_ostinato_bar(tracks, tempo_map, bs, dur_play, h, vel - 2, intensity="epic")

                top_p = _nearest_pitch_of_pc(pcs[1 if bi % 2 == 0 else 2], 76 + bi * 2, 67, 86)
                _add_note(tracks, "violin_1_legato", tempo_map, bs, dur_play * 0.96, top_p, vel, _crescendo_curve(0.65, 1.0))
                _add_note(tracks, "violin_1_trem", tempo_map, bs, dur_play * 0.96, top_p, vel - 6, _crescendo_curve(0.50, 1.0))
                _add_note(tracks, "violin_2_sus", tempo_map, bs, dur_play * 0.96, _choose_harmony_tone_below(pcs, top_p, 3, INSTRUMENTS["violin_2"]), vel - 8, _crescendo_curve(0.60, 1.0))
                _add_note(tracks, "viola_sus", tempo_map, bs, dur_play * 0.96, _choose_chord_tone_in_band(pcs, 52, 66, INSTRUMENTS["viola"]), vel - 8, _crescendo_curve(0.60, 1.0))
                _add_note(tracks, "cello_sus", tempo_map, bs, dur_play * 0.96, _nearest_pitch_of_pc(h.bass_pc, 46, 38, 56), vel, _crescendo_curve(0.65, 1.0))
                _add_note(tracks, "contrabass", tempo_map, bs, dur_play * 0.96, _nearest_pitch_of_pc(h.bass_pc, 35, 28, 44), vel, _crescendo_curve(0.70, 1.0))
                # 4-Horn & Trombone/Tuba heroic crescendo wall!
                hn_p = _choose_chord_tone_in_band(pcs, 55, 66, INSTRUMENTS["french_horn"])
                _add_note(tracks, "french_horn_ens", tempo_map, bs, dur_play * 0.96, hn_p, min(122, vel + 4), _crescendo_curve(0.60, 1.0))
                _add_note(tracks, "trombone_ens", tempo_map, bs, dur_play * 0.96, _choose_chord_tone_in_band(pcs, 45, 57, INSTRUMENTS["cello"]), min(120, vel), _crescendo_curve(0.60, 1.0))
                _add_note(tracks, "bass_trombone_tuba", tempo_map, bs, dur_play * 0.96, _nearest_pitch_of_pc(h.bass_pc, 36, 28, 45), min(122, vel + 2), _crescendo_curve(0.65, 1.0))

                if bi in (0, 2):
                    _add_note(tracks, "gran_cassa", tempo_map, bs, 1.5, 36, 92 + bi * 8)
                if bi == 3:
                    _add_harp_sweep(tracks, tempo_map, bs, dur_play * 0.92, pcs, 43, 86, vel=106, ascending=True)

            # REAL 2-bar Studio Timpani Crescendo Roll on Dominant pitch leading right into Climax Beat 1!
            dom_timp = _nearest_pitch_of_pc((tonic + 7) % 12, 48, 41, 53)
            _add_note(tracks, "timpani_rolls", tempo_map, t0 + 2 * bpb, 2 * bpb - piece.pickup_beats, dom_timp, 118, _crescendo_curve(0.28, 1.0))
            # REAL Long Suspended Cymbal Swell peaking to the millisecond on Climax Beat 1!
            _add_cymbal_swell_to_target(tracks, sec.end_sec, swell_key=64, velocity=120)

        elif sec.is_stanza:
            stage = sec.stage
            # True wide dynamic levels across stages!
            vel_map = {"verse": 58, "buildup": 78, "preclimax": 96, "climax": 116}
            base_vel = vel_map.get(stage, 84)
            is_climax = stage == "climax"
            is_pre = stage == "preclimax"
            is_buildup = stage == "buildup"
            is_verse = stage == "verse"

            # EXPLOSIVE CLIMAX DOWNBEAT IMPACT (on Beat 1 of bar 1 after pickup!)
            downbeat_1 = t0 + piece.pickup_beats
            if is_climax:
                _add_note(tracks, "gran_cassa", tempo_map, downbeat_1, 3.0, 36, 126)
                _add_note(tracks, "cymbals", tempo_map, downbeat_1, 4.0, 67, 124)       # Piatti Crash ff!
                _add_note(tracks, "cymbals", tempo_map, downbeat_1, 4.5, 69, 98)        # Deep Tam-Tam Gong!
                _add_note(tracks, "timpani_hits", tempo_map, downbeat_1, 2.0, _nearest_pitch_of_pc(tonic, 43, 41, 53), 124)
            elif is_pre:
                _add_note(tracks, "gran_cassa", tempo_map, downbeat_1, 2.5, 36, 98)
                _add_note(tracks, "cymbals", tempo_map, downbeat_1, 3.5, 67, 90)        # Piatti Crash mf!
                _add_note(tracks, "timpani_hits", tempo_map, downbeat_1, 1.8, _nearest_pitch_of_pc(tonic, 43, 41, 53), 96)

            # 1. PRIMARY MELODY — 100% Exact Pitch Classes & Rhythm Preserved!
            mel_emitted = 0
            for mn in piece.melody:
                if mn.is_rest:
                    continue
                abs_on = t0 + mn.onset
                is_db = abs((mn.onset - piece.pickup_beats) % bpb) < 0.08
                p_boost = (6 if is_db else 0) + (4 if mn.duration >= 1.5 else -3 if mn.duration <= 0.5 else 0)
                v_mel = max(46, min(124, base_vel + 6 + p_boost))

                if is_verse:
                    # Intimate Piano carries Verse 1 melody cleanly
                    piano_notes.append((abs_on, mn.duration * 0.96, mn.midi, v_mel))
                    # Soft Violin I joins tenderly on the second half (bars 9..16)
                    if mn.onset >= stanza_b * 0.48:
                        _add_note(tracks, "violin_1_legato", tempo_map, abs_on, mn.duration * 0.96, mn.midi, max(44, v_mel - 10), _swell_curve(0.55, 0.88, 0.62))
                else:
                    # Violin I carries the soaring orchestral melody!
                    main_p = clamp_pitch_to_range(mn.midi + (12 if is_climax else 0), INSTRUMENTS["violin_1"], prefer_sweet=False)
                    _add_note(tracks, "violin_1_legato", tempo_map, abs_on, mn.duration * 0.97, main_p, v_mel, _swell_curve(0.70, 1.0, 0.78))
                    # DIVISI OCTAVE DOUBLING in Pre-Climax (second half) and FULL Climax!
                    if is_climax:
                        # Massive Hollywood 2-octave divisi violins (original octave + soaring +12 octave!)
                        _add_note(tracks, "violin_1_octave", tempo_map, abs_on, mn.duration * 0.97, mn.midi, min(120, v_mel - 4), _swell_curve(0.72, 1.0, 0.78))
                    elif is_pre and mn.onset >= stanza_b * 0.45:
                        hi_p = clamp_pitch_to_range(mn.midi + 12, INSTRUMENTS["violin_1"], prefer_sweet=False)
                        _add_note(tracks, "violin_1_octave", tempo_map, abs_on, mn.duration * 0.97, hi_p, max(68, v_mel - 12), _swell_curve(0.62, 0.95, 0.72))
                mel_emitted += 1

            # 2. GRAND PIANO ACCOMPANIMENT
            p_mode = "tender" if is_verse else ("flowing" if is_buildup else "epic")
            for h in piece.harmonies:
                sub_c = h.onset
                sub_e = h.onset + h.duration
                while sub_c < sub_e - 0.04:
                    cd = min(bpb, sub_e - sub_c)
                    mp = _melody_at(sub_c)
                    ceil_p = (mp - 2) if is_verse else min(74, mp - 2)
                    _add_piano_bar(piano_notes, piano_pedal, t0 + sub_c, cd, h, max(40, base_vel - 8), ceiling_midi=max(56, ceil_p), style_mode=p_mode)
                    sub_c += cd

            # 3. RHYTHMIC SPICCATO STRING ENGINE (BUILD-UP, PRE-CLIMAX, CLIMAX!)
            if is_buildup or is_pre or is_climax:
                spic_int = "medium" if is_buildup else ("intense" if is_pre else "epic")
                for h in piece.harmonies:
                    if h.onset < piece.pickup_beats - 0.05:
                        continue
                    sub_c = h.onset
                    sub_e = h.onset + h.duration
                    while sub_c < sub_e - 0.04:
                        cd = min(bpb, sub_e - sub_c)
                        _add_spiccato_ostinato_bar(tracks, tempo_map, t0 + sub_c, cd, h, max(54, base_vel - 8), intensity=spic_int)
                        sub_c += cd

            # 4. VIOLIN II HARMONIC MOVEMENT (Strict 3rd/6th harmony below Violin I — 0% blind unison!)
            if not is_verse:
                prev_v2 = None
                for mn in piece.melody:
                    if mn.is_rest:
                        continue
                    mel_ref = mn.midi + (12 if is_climax else 0)
                    v2_p = _choose_harmony_tone_below(
                        mn.chord_pcs,
                        mel_ref - (3 if is_climax else 0),
                        3,
                        INSTRUMENTS["violin_2"],
                        prev_midi=prev_v2,
                        avoid_pcs=[mn.midi % 12] if len(mn.chord_pcs) >= 3 else None,
                    )
                    prev_v2 = v2_p
                    _add_note(tracks, "violin_2_sus", tempo_map, t0 + mn.onset, mn.duration * 0.96, v2_p, max(56, base_vel - 8), _swell_curve(0.65, 0.96, 0.72))

            # 5. VIOLIN TREMOLO CINEMATIC SHIMMER (Pre-Climax & Climax)
            if is_pre or is_climax:
                for h in piece.harmonies:
                    if h.duration < 1.0:
                        continue
                    tr_p = _choose_chord_tone_in_band(h.chord_pcs, 69, 81, INSTRUMENTS["violin_1"])
                    _add_note(tracks, "violin_1_trem", tempo_map, t0 + h.onset, h.duration * 0.97, tr_p, 64 if is_pre else 84, _swell_curve(0.50, 0.92, 0.60))

            # 6. VIOLA RICH INNER HARMONY (enters in Verse, blooms through Climax)
            prev_va = None
            for h in piece.harmonies:
                if is_verse and h.onset < stanza_b * 0.25:
                    continue
                mel_pc = _melody_at(h.onset) % 12
                va_p = _choose_chord_tone_in_band(h.chord_pcs, 52, 66, INSTRUMENTS["viola"], prev_midi=prev_va, avoid_pcs=[mel_pc])
                prev_va = va_p
                _add_note(tracks, "viola_sus", tempo_map, t0 + h.onset, h.duration * 0.96, va_p, max(48, base_vel - 6), _swell_curve(0.62, 0.95, 0.70))

            # 7. CELLO — EMOTIONAL SINGING COUNTER-MELODY & HARMONIC FOUNDATION!
            for hi, h in enumerate(piece.harmonies):
                abs_on = t0 + h.onset
                dur = h.duration
                # Sing in rich lyrical tenor register in Verse & Build-up when melody rests/holds; anchor warmly everywhere
                base_c = _nearest_pitch_of_pc(h.bass_pc, 48 if is_verse else 45, 36, 56)
                next_h = piece.harmonies[hi + 1] if hi + 1 < len(piece.harmonies) else None
                if dur >= 2.0 and next_h is not None:
                    # Singing counter-melody rising toward chord 3rd/5th then stepping into next harmony!
                    c_high = _choose_chord_tone_in_band(h.chord_pcs, 52, 62, INSTRUMENTS["cello"])
                    c_step = _nearest_pitch_of_pc(next_h.bass_pc, c_high, 40, 58)
                    mid_p = c_high + (1 if c_step > c_high else -1)
                    while (mid_p % 12) not in scale_pcs and abs(mid_p - c_high) < 4:
                        mid_p += (1 if c_step > c_high else -1)
                    mid_p = clamp_pitch_to_range(mid_p, INSTRUMENTS["cello"])

                    _add_note(tracks, "cello_sus", tempo_map, abs_on, dur * 0.55, base_c, min(118, base_vel + 2), _swell_curve(0.68, 0.98, 0.78))
                    _add_note(tracks, "cello_sus", tempo_map, abs_on + dur * 0.55, dur * 0.43, c_high if (hi % 2 == 0) else mid_p, min(116, base_vel), _swell_curve(0.72, 1.0, 0.75))
                else:
                    _add_note(tracks, "cello_sus", tempo_map, abs_on, dur * 0.96, base_c, min(118, base_vel + 2), _swell_curve(0.68, 0.98, 0.74))

            # 8. CONTRABASS DEEP ORCHESTRAL FOUNDATION (Build-up, Pre-Climax, Climax)
            if not is_verse:
                for h in piece.harmonies:
                    db_p = _nearest_pitch_of_pc(h.bass_pc, 35, 28, 44)
                    _add_note(tracks, "contrabass", tempo_map, t0 + h.onset, h.duration * 0.96, db_p, min(122, base_vel + 4), _swell_curve(0.72, 1.0, 0.78))

            # 9. FRENCH HORN ENSEMBLE (4-HORN WALL: Broad, heroic harmonies & soaring counter-lines!)
            if is_buildup or is_pre or is_climax:
                prev_hn = None
                for hi, h in enumerate(piece.harmonies):
                    if h.duration < 0.75:
                        continue
                    abs_on = t0 + h.onset
                    # In Build-up, Horns enter warmly on phrase 2 (bars 5+); full heroic power in Pre-Climax & Climax!
                    if is_buildup and h.onset < stanza_b * 0.22:
                        continue
                    h1 = _choose_chord_tone_in_band(h.chord_pcs, 55, 67, INSTRUMENTS["french_horn"], prev_midi=prev_hn)
                    prev_hn = h1
                    h2 = _choose_harmony_tone_below(h.chord_pcs, h1, 4, INSTRUMENTS["french_horn"], avoid_pcs=[h1 % 12])
                    hn_vel = 76 if is_buildup else (102 if is_pre else 120)
                    _add_note(tracks, "french_horn_ens", tempo_map, abs_on, h.duration * 0.95, h1, hn_vel, _swell_curve(0.62, 1.0, 0.76))
                    if is_pre or is_climax:
                        _add_note(tracks, "french_horn_ens", tempo_map, abs_on, h.duration * 0.95, h2, max(66, hn_vel - 8), _swell_curve(0.62, 1.0, 0.76))
                    # Heroic rising 5th/octave horn counter-call on long cadence bars!
                    if (is_pre or is_climax) and h.duration >= 2.8:
                        hero_hi = _nearest_pitch_of_pc((h.root_pc + 7) % 12, h1 + 5, 58, 70)
                        _add_note(tracks, "french_horn_ens", tempo_map, abs_on + h.duration * 0.5, h.duration * 0.48, hero_hi, min(124, hn_vel + 4), _crescendo_curve(0.68, 1.0))

            # 10. TROMBONES + BASS TROMBONE / TUBA (Massive Cinematic Low-Brass Wall in Pre-Climax & Climax!)
            if is_pre or is_climax:
                for h in piece.harmonies:
                    if h.duration < 0.75:
                        continue
                    abs_on = t0 + h.onset
                    tb_vel = 90 if is_pre else 118
                    # Tenor Trombones play rich open 5th/3rd chord pad (C3-A3)
                    t1 = _choose_chord_tone_in_band(h.chord_pcs, 48, 60, INSTRUMENTS["cello"])
                    t2 = _choose_harmony_tone_below(h.chord_pcs, t1, 4, INSTRUMENTS["cello"], avoid_pcs=[t1 % 12])
                    _add_note(tracks, "trombone_ens", tempo_map, abs_on, h.duration * 0.95, t1, tb_vel, _swell_curve(0.65, 1.0, 0.78))
                    if is_climax:
                        _add_note(tracks, "trombone_ens", tempo_map, abs_on, h.duration * 0.95, t2, tb_vel - 6, _swell_curve(0.65, 1.0, 0.78))
                    # Bass Trombone / Tuba deep resonant foundation (G1-E2)
                    bt_p = _nearest_pitch_of_pc(h.bass_pc, 36, 28, 46)
                    _add_note(tracks, "bass_trombone_tuba", tempo_map, abs_on, h.duration * 0.96, bt_p, min(124, tb_vel + 4), _swell_curve(0.72, 1.0, 0.80))

            # 11. TRUMPET ENSEMBLE (Heroic Melodic Accents & Climax Fanfare Peaks!)
            if is_climax:
                for mn in piece.melody:
                    if mn.is_rest:
                        continue
                    if mn.duration >= 1.4 or mn.onset >= stanza_b * 0.42:
                        tp_p = clamp_pitch_to_range(mn.midi, INSTRUMENTS["trumpet"])
                        _add_note(tracks, "trumpet_ens", tempo_map, t0 + mn.onset, mn.duration * 0.92, tp_p, 114, _swell_curve(0.75, 1.0, 0.82))
                        # Crisp staccato attack layer on strong long notes for heroic Hollywood brass bite!
                        if mn.duration >= 1.8:
                            _add_note(tracks, "trumpet_stac", tempo_map, t0 + mn.onset, 0.35, tp_p, 112)

            # 12. FLUTE AIRY DESCANT (Build-up, Pre-Climax, Climax)
            if is_buildup or is_pre or is_climax:
                for mn in piece.melody:
                    if not mn.is_rest and mn.duration >= 1.8:
                        mel_ref = mn.midi + (12 if is_climax else 0)
                        fl_p = _choose_chord_tone_in_band(mn.chord_pcs, max(76, mel_ref - 2), 91, INSTRUMENTS["flute"])
                        _add_note(tracks, "flute", tempo_map, t0 + mn.onset + 0.1, mn.duration * 0.86, fl_p, max(62, base_vel - 14), _swell_curve(0.55, 0.96, 0.60))

            # 13. HARP SHIMMERING TRANSITION SWEEPS
            if is_buildup or is_pre or is_climax:
                mid_h = piece.harmonies[len(piece.harmonies) // 2]
                _add_harp_sweep(tracks, tempo_map, t0 + mid_h.onset, min(2.5, mid_h.duration), mid_h.chord_pcs, 48, 84, vel=82 if is_buildup else 102, ascending=True)

            # 14. CINEMATIC PERCUSSION IMPACTS (Timpani Hits/Rolls + Gran Cassa + Cymbal Swells/Crashes!)
            if is_pre or is_climax:
                tonic_ti = _nearest_pitch_of_pc(tonic, 43, 41, 53)
                dom_ti = _nearest_pitch_of_pc((tonic + 7) % 12, 48, 41, 53)
                for hi, h in enumerate(piece.harmonies):
                    if hi == 0:
                        continue
                    abs_on = t0 + h.onset
                    is_mid_peak = (hi == len(piece.harmonies) // 2)
                    is_final_dom = (hi == len(piece.harmonies) - 2)
                    is_final_ton = (hi == len(piece.harmonies) - 1)

                    if is_final_dom and h.duration >= 1.0:
                        # Dramatic real Timpani roll + Short Cymbal Swell into the final cadence!
                        _add_note(tracks, "timpani_rolls", tempo_map, abs_on, h.duration, dom_ti, 110 if is_climax else 86, _crescendo_curve(0.45, 1.0))
                        if is_climax:
                            _add_cymbal_swell_to_target(tracks, _beats_to_seconds_map(tempo_map, abs_on + h.duration), swell_key=60, velocity=108)
                    elif is_mid_peak:
                        # Mid-stanza orchestral swell impact!
                        _add_note(tracks, "gran_cassa", tempo_map, abs_on, 2.2, 36, 114 if is_climax else 88)
                        _add_note(tracks, "timpani_hits", tempo_map, abs_on, 1.8, tonic_ti if h.root_pc == tonic else dom_ti, 112 if is_climax else 88)
                        if is_climax:
                            _add_note(tracks, "cymbals", tempo_map, abs_on, 3.5, 67, 108)
                    elif is_final_ton:
                        _add_note(tracks, "gran_cassa", tempo_map, abs_on, 2.8, 36, 122 if is_climax else 94)
                        _add_note(tracks, "timpani_hits", tempo_map, abs_on, 2.2, tonic_ti, 118 if is_climax else 92)
                        if is_climax:
                            _add_note(tracks, "cymbals", tempo_map, abs_on, 4.0, 67, 116)
                    elif is_climax and hi % 3 == 0 and h.duration >= 1.8:
                        # Controlled cinematic bass drum & timpani weight on key phrases
                        _add_note(tracks, "gran_cassa", tempo_map, abs_on, 1.8, 36, 92)
                        _add_note(tracks, "timpani_hits", tempo_map, abs_on, 1.5, tonic_ti if h.root_pc == tonic else dom_ti, 94)

            stanza_spans.append({
                "section": sec.name,
                "stage": stage,
                "start_beat": sec.start_beat,
                "end_beat": sec.end_beat,
                "start_sec": sec.start_sec,
                "end_sec": sec.end_sec,
                "melody_carrier": sec.melody_carrier,
                "octave_lift": sec.octave_lift,
                "note_count": mel_emitted,
            })

        elif sec.stage == "ending":
            # 10 bars: Bars 0..1 MAJESTIC ORCHESTRAL RESOLUTION (IV -> I with Full Brass + Crash + Gran Cassa + Timpani),
            # then Bars 2..9 smooth cinematic decrescendo + ritardando -> Harp + Solo Violin + Piano + 4s Hall Tail!
            prog = [
                (5, "", 5),   # Bar 0: Grand Plagal IV resolution peak
                (0, "", 0),   # Bar 1: Majestic Full Orchestra Tonic arrival!
                (9, "m", 9),
                (5, "", 0),   # Warm IV/I pedal
                (0, "", 0),
                (5, "", 0),   # Final tender Amen IV/I
                (0, "", 0),
                (0, "", 0),
                (0, "", 0),
                (0, "", 0),
            ]
            tonic_ti = _nearest_pitch_of_pc(tonic, 43, 41, 53)
            for bi, (deg, qual, bdeg) in enumerate(prog):
                bs = t0 + bi * bpb
                rpc, pcs = _diatonic_chord(tonic, mode, deg, qual)
                h = HarmonySpan(bs, bpb, rpc, (tonic + bdeg) % 12, pcs, "Ending")

                if bi <= 1:
                    # MAJESTIC FULL-ORCHESTRA RESOLUTION!
                    vel = 114 if bi == 0 else 118
                    _add_piano_bar(piano_notes, piano_pedal, bs, bpb, h, vel - 8, ceiling_midi=74, style_mode="epic")
                    v1_p = _nearest_pitch_of_pc(pcs[0], 79, 72, 86)
                    _add_note(tracks, "violin_1_legato", tempo_map, bs, bpb * 0.98, v1_p, vel, _decrescendo_curve(1.0, 0.72) if bi == 1 else _swell_curve(0.85, 1.0, 0.90))
                    _add_note(tracks, "violin_1_octave", tempo_map, bs, bpb * 0.98, v1_p - 12, vel - 4, _decrescendo_curve(1.0, 0.72) if bi == 1 else _swell_curve(0.85, 1.0, 0.90))
                    _add_note(tracks, "violin_2_sus", tempo_map, bs, bpb * 0.98, _choose_harmony_tone_below(pcs, v1_p - 12, 3, INSTRUMENTS["violin_2"]), vel - 8)
                    _add_note(tracks, "viola_sus", tempo_map, bs, bpb * 0.98, _choose_chord_tone_in_band(pcs, 54, 66, INSTRUMENTS["viola"]), vel - 8)
                    _add_note(tracks, "cello_sus", tempo_map, bs, bpb * 0.98, _nearest_pitch_of_pc(h.bass_pc, 45, 36, 54), vel)
                    _add_note(tracks, "contrabass", tempo_map, bs, bpb * 0.98, _nearest_pitch_of_pc(h.bass_pc, 35, 28, 43), vel)
                    _add_note(tracks, "french_horn_ens", tempo_map, bs, bpb * 0.98, _choose_chord_tone_in_band(pcs, 55, 66, INSTRUMENTS["french_horn"]), vel, _decrescendo_curve(1.0, 0.62) if bi == 1 else _swell_curve(0.85, 1.0, 0.9))
                    _add_note(tracks, "trombone_ens", tempo_map, bs, bpb * 0.98, _choose_chord_tone_in_band(pcs, 48, 59, INSTRUMENTS["cello"]), vel - 2, _decrescendo_curve(1.0, 0.60) if bi == 1 else _swell_curve(0.85, 1.0, 0.9))
                    _add_note(tracks, "bass_trombone_tuba", tempo_map, bs, bpb * 0.98, _nearest_pitch_of_pc(h.bass_pc, 36, 28, 45), vel, _decrescendo_curve(1.0, 0.60) if bi == 1 else _swell_curve(0.85, 1.0, 0.9))
                    _add_note(tracks, "trumpet_ens", tempo_map, bs, bpb * 0.92, _nearest_pitch_of_pc(pcs[0], 71, 64, 79), vel - 4, _decrescendo_curve(1.0, 0.55) if bi == 1 else _swell_curve(0.85, 1.0, 0.9))
                    if bi == 0:
                        _add_note(tracks, "timpani_rolls", tempo_map, bs, bpb, tonic_ti, 114, _crescendo_curve(0.65, 1.0))
                    if bi == 1:
                        _add_note(tracks, "gran_cassa", tempo_map, bs, 3.5, 36, 124)
                        _add_note(tracks, "cymbals", tempo_map, bs, 4.5, 67, 120)
                        _add_note(tracks, "cymbals", tempo_map, bs, 5.0, 69, 102)
                        _add_note(tracks, "timpani_hits", tempo_map, bs, 2.8, tonic_ti, 122)
                        _add_harp_sweep(tracks, tempo_map, bs, bpb * 0.95, pcs, 43, 86, vel=100, ascending=True)
                elif bi < 6:
                    # Graceful receding Strings + Piano + Warm Horn fading out
                    vel = max(44, 80 - (bi - 2) * 9)
                    _add_piano_bar(piano_notes, piano_pedal, bs, bpb, h, vel - 4, ceiling_midi=68, style_mode="tender")
                    v1_p = _nearest_pitch_of_pc(pcs[0 if bi in (4, 5) else 1], 72 - (bi - 2), 62, 78)
                    _add_note(tracks, "violin_1_legato", tempo_map, bs, bpb * 0.96, v1_p, vel, _decrescendo_curve(0.85, 0.55))
                    _add_note(tracks, "viola_sus", tempo_map, bs, bpb * 0.96, _choose_chord_tone_in_band(pcs, 52, 64, INSTRUMENTS["viola"]), vel - 6, _decrescendo_curve(0.80, 0.50))
                    _add_note(tracks, "cello_sus", tempo_map, bs, bpb * 0.96, _nearest_pitch_of_pc(h.bass_pc, 43, 36, 52), vel - 2, _decrescendo_curve(0.82, 0.52))
                    if bi == 2:
                        _add_note(tracks, "french_horn_ens", tempo_map, bs, bpb * 0.95, _choose_chord_tone_in_band(pcs, 54, 64, INSTRUMENTS["french_horn"]), 66, _decrescendo_curve(0.80, 0.35))
                    if bi == 5:
                        _add_note(tracks, "flute", tempo_map, bs, bpb * 0.92, _nearest_pitch_of_pc(pcs[0], 79, 72, 86), 54, _decrescendo_curve(0.75, 0.38))
                        _add_harp_sweep(tracks, tempo_map, bs, bpb * 0.9, pcs, 52, 84, vel=64, ascending=True)
                elif bi == 6:
                    # Final luminous 4-bar sustained Tonic Chord fading serenely into natural hall reverb!
                    hold_b = bpb * 3.8
                    piano_pedal.append((bs - 0.04, 0))
                    piano_pedal.append((bs + 0.04, 127))
                    chord_p = [
                        _nearest_pitch_of_pc(tonic, 43, 36, 48),
                        _nearest_pitch_of_pc((tonic + 7) % 12, 50, 45, 56),
                        _nearest_pitch_of_pc(tonic, 55, 50, 62),
                        _nearest_pitch_of_pc((tonic + 4) % 12, 62, 57, 68),
                        _nearest_pitch_of_pc((tonic + 7) % 12, 67, 62, 74),
                    ]
                    for ci, cp in enumerate(chord_p):
                        piano_notes.append((bs + ci * 0.11, hold_b - ci * 0.11, cp, max(34, 48 - ci * 2)))
                    _add_note(tracks, "solo_violin", tempo_map, bs, hold_b, _nearest_pitch_of_pc(tonic, 79, 67, 84), 48, _decrescendo_curve(0.85, 0.12))
                    _add_note(tracks, "violin_1_legato", tempo_map, bs, hold_b, _nearest_pitch_of_pc(tonic, 67, 60, 74), 44, _decrescendo_curve(0.80, 0.10))
                    _add_note(tracks, "viola_sus", tempo_map, bs, hold_b, _nearest_pitch_of_pc((tonic + 4) % 12, 59, 52, 64), 42, _decrescendo_curve(0.78, 0.10))
                    _add_note(tracks, "cello_sus", tempo_map, bs, hold_b, _nearest_pitch_of_pc(tonic, 43, 36, 50), 46, _decrescendo_curve(0.82, 0.10))
                    _add_note(tracks, "contrabass", tempo_map, bs, hold_b, _nearest_pitch_of_pc(tonic, 31, 28, 40), 44, _decrescendo_curve(0.80, 0.08))

    total_sec = _beats_to_seconds_map(tempo_map, cur) + 4.2
    return CinematicScore(
        piece=piece,
        style=style,
        sections=sections,
        tempo_map=tempo_map,
        total_beats=round(cur, 4),
        total_sec=round(total_sec, 3),
        sfz_tracks=tracks,
        piano_notes=piano_notes,
        piano_pedal=piano_pedal,
        stanza_spans=stanza_spans,
    )


def _render_grand_piano_stem(score: CinematicScore, total_sec: float) -> np.ndarray:
    """Render Splendid Grand Piano via FluidSynth into float32 stereo."""
    n_total = int(math.ceil((total_sec + 4.5) * SAMPLE_RATE))
    if not score.piano_notes:
        return np.zeros((n_total, 2), dtype=np.float32)

    sf_path, _ = detect_soundfont()
    ppq = 480
    mid = mido.MidiFile(ticks_per_beat=ppq, type=1)
    tr0 = mido.MidiTrack()
    mid.tracks.append(tr0)
    last_t = 0
    for tp in sorted(score.tempo_map, key=lambda x: x.onset):
        tk = max(last_t, int(round(tp.onset * ppq)))
        tr0.append(mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(tp.bpm), time=tk - last_t))
        last_t = tk
    tr0.append(mido.MetaMessage("end_of_track", time=ppq * 4))

    tr1 = mido.MidiTrack()
    mid.tracks.append(tr1)
    sched: List[Tuple[int, int, mido.Message]] = [
        (0, 0, mido.Message("program_change", channel=0, program=0, time=0)),
        (0, 1, mido.Message("control_change", channel=0, control=7, value=112, time=0)),
        (0, 1, mido.Message("control_change", channel=0, control=91, value=0, time=0)),
    ]
    # Prevent identical pitch overlap on piano
    sorted_pn = sorted(score.piano_notes, key=lambda x: (x[0], -x[2]))
    last_end_by_p: Dict[int, float] = {}
    cleaned_pn: List[Tuple[float, float, int, int]] = []
    for on_b, dur_b, m, vel in sorted_pn:
        prev_e = last_end_by_p.get(m, -1.0)
        if prev_e > on_b - 0.02:
            # Trim previous note if overlapping
            for idx in range(len(cleaned_pn) - 1, -1, -1):
                if cleaned_pn[idx][2] == m:
                    p_on, _, p_m, p_v = cleaned_pn[idx]
                    cleaned_pn[idx] = (p_on, max(0.06, on_b - p_on - 0.02), p_m, p_v)
                    break
        cleaned_pn.append((on_b, max(0.08, dur_b), m, max(24, min(122, vel))))
        last_end_by_p[m] = on_b + max(0.08, dur_b)

    for on_b, dur_b, m, vel in cleaned_pn:
        t_on = max(0, int(round(on_b * ppq)))
        t_off = max(t_on + 12, int(round((on_b + dur_b) * ppq)))
        sched.append((t_on, 3, mido.Message("note_on", channel=0, note=m, velocity=vel, time=0)))
        sched.append((t_off, 2, mido.Message("note_off", channel=0, note=m, velocity=0, time=0)))
    for ped_b, val in score.piano_pedal:
        sched.append((max(0, int(round(ped_b * ppq))), 1, mido.Message("control_change", channel=0, control=64, value=val, time=0)))
    sched.sort(key=lambda x: (x[0], x[1]))
    pt = 0
    for tk, _, msg in sched:
        msg.time = max(0, tk - pt)
        tr1.append(msg)
        pt = tk
    tr1.append(mido.Message("control_change", channel=0, control=64, value=0, time=0))
    tr1.append(mido.MetaMessage("end_of_track", time=ppq * 4))

    with tempfile.TemporaryDirectory(prefix="piano_stem_") as td:
        mp = Path(td) / "piano.mid"
        wp = Path(td) / "piano.wav"
        mid.save(str(mp))
        subprocess.run(
            ["fluidsynth", "-ni", "-g", "0.75", "-R", "0", "-C", "0", "-r", str(SAMPLE_RATE), "-T", "wav", "-O", "s16", "-F", str(wp), str(sf_path), str(mp)],
            capture_output=True,
            check=True,
        )
        sr, pcm = wavfile.read(str(wp))
        arr = pcm.astype(np.float32) / 32768.0
        if arr.ndim == 1:
            arr = np.stack([arr, arr], axis=1)
        out = np.zeros((n_total, 2), dtype=np.float32)
        take = min(n_total, arr.shape[0])
        out[:take] = arr[:take]
        return out


def render_all_cinematic_stems(
    score: CinematicScore,
    samples_root: str | Path,
    max_workers: int = 4,
) -> Dict[str, np.ndarray]:
    """Render all active SFZ multi-layer studio stems + Grand Piano in parallel."""
    root = Path(samples_root)
    sfz_dir = root / "sfz"
    if not sfz_dir.exists() or len(list(sfz_dir.glob("*.sfz"))) < 15:
        build_all_vsco2_sfz(root)

    active_ids = [tid for tid, evs in score.sfz_tracks.items() if evs]
    stems: Dict[str, np.ndarray] = {}

    def _run_one(tid: str) -> Tuple[str, np.ndarray]:
        cfg = CINEMATIC_SFZ_SPECS[tid]
        arr = render_sfz_track(
            sfz_dir / cfg["sfz"],
            score.sfz_tracks[tid],
            total_duration_sec=score.total_sec,
            ensemble_voices=cfg["voices"],
            ensemble_detune_cents=cfg["detune"],
            ensemble_spread_ms=cfg["spread_ms"],
            dynamic_filter_tracking=cfg["dyn_flt"],
        )
        return tid, arr

    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        futs = [pool.submit(_run_one, tid) for tid in active_ids]
        piano_fut = pool.submit(_render_grand_piano_stem, score, score.total_sec)
        for f in as_completed(futs):
            tid, audio = f.result()
            stems[tid] = audio
        stems["grand_piano"] = piano_fut.result()

    return stems
