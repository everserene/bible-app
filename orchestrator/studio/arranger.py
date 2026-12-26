"""Phase 2 & 3: AI Christian Worship Orchestral Arrangement Engine.

Implements:
- 5 distinct orchestral style presets
- Multi-section symphonic form analysis & dynamic arc (Introduction -> Verse -> Development -> Climax -> Ending)
- Idiomatic per-instrument part generation for all 10 orchestral instruments with strict range & anti-collision rules
- Original melody & time-signature fidelity (never mutates original melody intervals or meter)
- Expressive CC11 bow/breath phrasing, CC64 piano sustain pedaling, and natural tempo rubato / ending ritardando
- Full multi-track MIDI (per-instrument channels) + MusicXML 4.0 orchestral score generation
"""

from __future__ import annotations

from dataclasses import dataclass, field
import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import mido
import music21
from music21 import clef as m21_clef
from music21 import dynamics as m21_dyn
from music21 import expressions as m21_expr
from music21 import instrument as m21_inst
from music21 import key as m21_key
from music21 import meter as m21_meter
from music21 import note as m21_note
from music21 import tempo as m21_tempo

from .instruments import INSTRUMENT_ORDER, INSTRUMENTS, InstrumentSpec, clamp_pitch_to_range
from .parser import HarmonySpan, MelodyNote, ParsedPiece


@dataclass(frozen=True)
class StylePreset:
    id: str
    name_en: str
    name_ko: str
    description_ko: str
    tempo_scale: float
    climax_octave_lift: bool
    use_trumpet_in_climax: bool
    use_timpani_in_climax: bool
    use_horn_in_dev: bool
    piano_pattern: str         # 'arpeggio' | 'alberti' | 'broken_warm' | 'chordal_pulse'
    string_richness: float     # 0.7 .. 1.25
    reverb_room: float         # 0.5 .. 0.92
    reverb_wet_scale: float    # 0.7 .. 1.25
    default_instruments: Tuple[str, ...]


STYLE_PRESETS: Dict[str, StylePreset] = {
    "cinematic_epic": StylePreset(
        id="cinematic_epic",
        name_en="Cinematic Epic Orchestra",
        name_ko="시네마틱 웅장한 오케스트라",
        description_ko="잔잔한 피아노·솔로 바이올린 인트로에서 풀 오케스트라·호른·트럼펫·팀파니 클라이맥스로 웅장하게 펼쳐지는 예배 편곡",
        tempo_scale=0.88,
        climax_octave_lift=True,
        use_trumpet_in_climax=True,
        use_timpani_in_climax=True,
        use_horn_in_dev=True,
        piano_pattern="arpeggio",
        string_richness=1.18,
        reverb_room=0.84,
        reverb_wet_scale=1.15,
        default_instruments=(
            "grand_piano",
            "violin_1",
            "violin_2",
            "viola",
            "cello",
            "double_bass",
            "flute",
            "french_horn",
            "trumpet",
            "timpani",
        ),
    ),
    "traditional_worship": StylePreset(
        id="traditional_worship",
        name_en="Traditional Worship Orchestra",
        name_ko="전통 예배 오케스트라",
        description_ko="교회 오케스트라의 품격 있고 따뜻한 사운드 — 피아노·스트링·플루트·프렌치 호른 중심의 정통 찬양 편곡",
        tempo_scale=0.92,
        climax_octave_lift=True,
        use_trumpet_in_climax=True,
        use_timpani_in_climax=True,
        use_horn_in_dev=True,
        piano_pattern="broken_warm",
        string_richness=1.05,
        reverb_room=0.76,
        reverb_wet_scale=1.0,
        default_instruments=(
            "grand_piano",
            "violin_1",
            "violin_2",
            "viola",
            "cello",
            "double_bass",
            "flute",
            "french_horn",
            "trumpet",
            "timpani",
        ),
    ),
    "classical": StylePreset(
        id="classical",
        name_en="Classical Orchestra",
        name_ko="클래식 심포니 오케스트라",
        description_ko="명료한 대위법과 투명한 목관·현악 밸런스의 정통 클래식 관현악 편곡",
        tempo_scale=0.96,
        climax_octave_lift=False,
        use_trumpet_in_climax=True,
        use_timpani_in_climax=True,
        use_horn_in_dev=True,
        piano_pattern="alberti",
        string_richness=0.95,
        reverb_room=0.68,
        reverb_wet_scale=0.88,
        default_instruments=(
            "grand_piano",
            "violin_1",
            "violin_2",
            "viola",
            "cello",
            "double_bass",
            "flute",
            "french_horn",
            "trumpet",
            "timpani",
        ),
    ),
    "gentle_prayer": StylePreset(
        id="gentle_prayer",
        name_en="Gentle Prayer Orchestra",
        name_ko="고요한 기도 · 묵상 오케스트라",
        description_ko="새벽 기도와 깊은 말씀 묵상을 위한 부드러운 피아노, 솔로 바이올린, 첼로, 비올라, 플루트, 온화한 호른 편곡",
        tempo_scale=0.82,
        climax_octave_lift=False,
        use_trumpet_in_climax=False,
        use_timpani_in_climax=False,
        use_horn_in_dev=True,
        piano_pattern="broken_warm",
        string_richness=0.86,
        reverb_room=0.80,
        reverb_wet_scale=1.08,
        default_instruments=(
            "grand_piano",
            "violin_1",
            "violin_2",
            "viola",
            "cello",
            "flute",
            "french_horn",
        ),
    ),
    "emotional_strings": StylePreset(
        id="emotional_strings",
        name_en="Emotional Strings Orchestra",
        name_ko="감성 스트링 오케스트라",
        description_ko="풍성하고 서정적인 현악 5부(바이올린·비올라·첼로·더블베이스)와 피아노가 이끄는 깊은 감동 편곡",
        tempo_scale=0.86,
        climax_octave_lift=True,
        use_trumpet_in_climax=False,
        use_timpani_in_climax=False,
        use_horn_in_dev=True,
        piano_pattern="arpeggio",
        string_richness=1.22,
        reverb_room=0.82,
        reverb_wet_scale=1.12,
        default_instruments=(
            "grand_piano",
            "violin_1",
            "violin_2",
            "viola",
            "cello",
            "double_bass",
            "flute",
            "french_horn",
        ),
    ),
}


def serialize_style_presets() -> List[dict]:
    return [
        {
            "id": p.id,
            "name_en": p.name_en,
            "name_ko": p.name_ko,
            "description_ko": p.description_ko,
            "default_instruments": list(p.default_instruments),
        }
        for p in STYLE_PRESETS.values()
    ]


@dataclass
class NoteEvent:
    onset: float           # Absolute beats from start of full arrangement
    duration: float        # Beats
    midi: int
    velocity: int
    section: str = ""
    use_solo: bool = False


@dataclass
class CCMessage:
    onset: float           # Absolute beats
    control: int           # 7=vol, 11=expr, 64=sustain
    value: int             # 0..127


@dataclass
class TempoPoint:
    onset: float           # Absolute beats
    bpm: float


@dataclass
class SectionBlock:
    name: str              # 'Introduction' | 'Verse' | 'Interlude' | 'Development' | 'Development II' | 'Build' | 'Climax' | 'Ending'
    role: str              # 'intro' | 'verse' | 'interlude' | 'development' | 'build' | 'climax' | 'ending'
    start_beat: float
    end_beat: float
    base_bpm: float
    dynamic: str           # 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff'
    active_instruments: List[str]
    melody_carrier: str
    is_stanza: bool = False
    octave_lift: bool = False
    start_sec: float = 0.0
    end_sec: float = 0.0


@dataclass
class OrchestralArrangement:
    piece: ParsedPiece
    style: StylePreset
    selected_instruments: List[str]
    sections: List[SectionBlock]
    tracks: Dict[str, List[NoteEvent]]
    cc_events: Dict[str, List[CCMessage]]
    tempo_map: List[TempoPoint]
    total_beats: float
    estimated_duration_sec: float
    stanza_spans: List[Dict[str, object]] = field(default_factory=list)


def _nearest_pitch_of_pc(pc: int, target_midi: int, min_midi: int, max_midi: int) -> int:
    """Return the MIDI note with pitch class `pc` closest to `target_midi` inside [min_midi, max_midi]."""
    candidates = []
    for octave in range(-1, 10):
        m = (octave + 1) * 12 + (pc % 12)
        if min_midi <= m <= max_midi:
            candidates.append(m)
    if not candidates:
        return max(min_midi, min(max_midi, target_midi))
    return min(candidates, key=lambda m: abs(m - target_midi))


def _choose_harmony_tone_below(
    chord_pcs: List[int],
    ceiling_midi: int,
    min_gap: int,
    spec: InstrumentSpec,
    prev_midi: Optional[int] = None,
    avoid_pcs: Optional[List[int]] = None,
) -> int:
    """Pick an idiomatic chord tone strictly below `ceiling_midi - min_gap` with smooth voice leading."""
    avoid_set = set(avoid_pcs or [])
    upper_bound = min(spec.sweet_max, ceiling_midi - min_gap)
    lower_bound = spec.sweet_min
    if upper_bound < lower_bound:
        upper_bound = min(spec.max_midi, ceiling_midi - 1)
        lower_bound = spec.min_midi

    preferred_pcs = [pc % 12 for pc in chord_pcs if (pc % 12) not in avoid_set]
    pool_pcs = preferred_pcs if preferred_pcs else [pc % 12 for pc in chord_pcs]

    cands: List[int] = []
    for pc in pool_pcs:
        for octv in range(1, 9):
            m = (octv + 1) * 12 + pc
            if lower_bound <= m <= upper_bound:
                cands.append(m)

    if not cands:
        # Broaden to full playable range
        for pc in [p % 12 for p in chord_pcs]:
            for octv in range(1, 9):
                m = (octv + 1) * 12 + pc
                if spec.min_midi <= m <= min(spec.max_midi, ceiling_midi - 1):
                    cands.append(m)

    if not cands:
        return clamp_pitch_to_range(ceiling_midi - max(3, min_gap), spec, prefer_sweet=False)

    target = prev_midi if prev_midi is not None else int(round((lower_bound + upper_bound) * 0.6))
    return min(cands, key=lambda m: (abs(m - target), abs((ceiling_midi - m) - 5)))


def _choose_chord_tone_in_band(
    chord_pcs: List[int],
    low_midi: int,
    high_midi: int,
    spec: InstrumentSpec,
    prev_midi: Optional[int] = None,
    avoid_pcs: Optional[List[int]] = None,
) -> int:
    lo = max(spec.min_midi, low_midi)
    hi = min(spec.max_midi, high_midi)
    if lo > hi:
        lo, hi = spec.sweet_min, spec.sweet_max

    avoid_set = set(avoid_pcs or [])
    pref = [pc % 12 for pc in chord_pcs if (pc % 12) not in avoid_set]
    pool = pref if pref else [pc % 12 for pc in chord_pcs]

    cands = []
    for pc in pool:
        for octv in range(1, 9):
            m = (octv + 1) * 12 + pc
            if lo <= m <= hi:
                cands.append(m)

    if not cands:
        for pc in [p % 12 for p in chord_pcs]:
            for octv in range(1, 9):
                m = (octv + 1) * 12 + pc
                if spec.min_midi <= m <= spec.max_midi:
                    cands.append(m)

    if not cands:
        return (spec.sweet_min + spec.sweet_max) // 2

    target = prev_midi if prev_midi is not None else (lo + hi) // 2
    return min(cands, key=lambda m: abs(m - target))


def _beats_to_seconds_map(tempo_map: List[TempoPoint], beat: float) -> float:
    """Integrate piecewise-constant tempo map up to `beat`."""
    if not tempo_map:
        return beat * (60.0 / 72.0)
    pts = sorted(tempo_map, key=lambda t: t.onset)
    sec = 0.0
    cur_beat = 0.0
    cur_bpm = pts[0].bpm
    for tp in pts:
        if tp.onset >= beat:
            break
        if tp.onset > cur_beat:
            sec += (tp.onset - cur_beat) * (60.0 / cur_bpm)
            cur_beat = tp.onset
        cur_bpm = tp.bpm
    if beat > cur_beat:
        sec += (beat - cur_beat) * (60.0 / cur_bpm)
    return sec


def _build_section_plan(
    piece: ParsedPiece,
    style: StylePreset,
    enabled: List[str],
    target_minutes: float,
) -> Tuple[List[SectionBlock], List[TempoPoint]]:
    """Design a musical symphonic arc (Introduction -> Verse -> Development -> Climax -> Ending)
    calibrated to reach ~target_minutes (default ~4.35 min for 4-5 min symphonic worship pieces).
    """
    enabled_set = set(enabled)
    bpb = piece.beats_per_bar
    stanza_b = piece.stanza_beats
    base_bpm = max(56.0, min(92.0, piece.tempo_bpm * style.tempo_scale))

    # Choose number of stanzas based on target duration & single-stanza length
    est_stanza_sec = stanza_b * (60.0 / base_bpm)
    target_sec = max(75.0, min(360.0, target_minutes * 60.0))

    # For typical 16-bar hymns (~38-45s per stanza), 4 stanzas + Intro(8) + Interludes(4+4) + Ending(10) = ~4:20-4:35!
    if est_stanza_sec * 4 + 72.0 <= target_sec + 35.0:
        num_stanzas = 4
    elif est_stanza_sec * 3 + 55.0 <= target_sec + 25.0:
        num_stanzas = 3
    else:
        num_stanzas = 2

    # Fine-tune base_bpm gently within musical bounds (+-10%) so 4-stanza Amazing Grace lands squarely in 4:15..4:45
    intro_bars = 8
    interlude1_bars = 4
    build_bars = 4
    ending_bars = 10
    total_planned_beats = (
        intro_bars * bpb
        + num_stanzas * stanza_b
        + (interlude1_bars * bpb if num_stanzas >= 3 else 0.0)
        + (build_bars * bpb if num_stanzas >= 4 else 0.0)
        + ending_bars * bpb
    )
    # Account for ~6% extra duration from ending ritardando & final fermata hold
    ideal_bpm = (total_planned_beats * 60.0) / (target_sec / 1.06)
    base_bpm = max(base_bpm * 0.86, min(base_bpm * 1.12, ideal_bpm))
    base_bpm = round(max(58.0, min(96.0, base_bpm)), 1)

    def _filter_insts(names: List[str]) -> List[str]:
        out = [n for n in names if n in enabled_set]
        if not out and enabled:
            out = [enabled[0]]
        return out

    sections: List[SectionBlock] = []
    tempo_map: List[TempoPoint] = []
    cursor = 0.0

    # 1. INTRODUCTION (8 bars): Grand Piano + Solo Violin I + soft Cello pedal
    intro_beats = intro_bars * bpb
    intro_bpm = round(base_bpm * 0.94, 1)
    tempo_map.append(TempoPoint(cursor, intro_bpm))
    sections.append(
        SectionBlock(
            name="Introduction",
            role="intro",
            start_beat=cursor,
            end_beat=cursor + intro_beats,
            base_bpm=intro_bpm,
            dynamic="p",
            active_instruments=_filter_insts(["grand_piano", "violin_1", "cello"]),
            melody_carrier="violin_1" if "violin_1" in enabled_set else ("grand_piano" if "grand_piano" in enabled_set else enabled[0]),
            is_stanza=False,
        )
    )
    cursor += intro_beats

    # 2. VERSE 1 (Stanza 1): Intimate Piano + singing Cello + tender Viola entering half-way
    #    (If Piano is disabled, Violin I carries the verse melody.)
    v1_bpm = round(base_bpm * 0.97, 1)
    tempo_map.append(TempoPoint(cursor, v1_bpm))
    v1_carrier = "grand_piano" if "grand_piano" in enabled_set else ("violin_1" if "violin_1" in enabled_set else enabled[0])
    v1_insts = ["grand_piano", "cello", "viola"]
    if v1_carrier != "grand_piano":
        v1_insts.insert(0, v1_carrier)
    sections.append(
        SectionBlock(
            name="Verse",
            role="verse",
            start_beat=cursor,
            end_beat=cursor + stanza_b,
            base_bpm=v1_bpm,
            dynamic="mp",
            active_instruments=_filter_insts(v1_insts),
            melody_carrier=v1_carrier,
            is_stanza=True,
        )
    )
    cursor += stanza_b

    # 3. INTERLUDE 1 (4 bars) when >= 3 stanzas
    if num_stanzas >= 3:
        il_beats = interlude1_bars * bpb
        il_bpm = round(base_bpm * 0.99, 1)
        tempo_map.append(TempoPoint(cursor, il_bpm))
        sections.append(
            SectionBlock(
                name="Interlude",
                role="interlude",
                start_beat=cursor,
                end_beat=cursor + il_beats,
                base_bpm=il_bpm,
                dynamic="mp",
                active_instruments=_filter_insts(["grand_piano", "violin_1", "viola", "cello", "flute"]),
                melody_carrier="violin_1" if "violin_1" in enabled_set else enabled[0],
                is_stanza=False,
            )
        )
        cursor += il_beats

    # 4. DEVELOPMENT I (Stanza 2): Lush String Ensemble + Piano + Flute obbligato + Double Bass
    if num_stanzas >= 3:
        d1_bpm = round(base_bpm * 1.01, 1)
        tempo_map.append(TempoPoint(cursor, d1_bpm))
        d1_insts = ["grand_piano", "violin_1", "violin_2", "viola", "cello", "double_bass", "flute"]
        d1_carrier = "violin_1" if "violin_1" in enabled_set else ("flute" if "flute" in enabled_set else enabled[0])
        sections.append(
            SectionBlock(
                name="Development",
                role="development",
                start_beat=cursor,
                end_beat=cursor + stanza_b,
                base_bpm=d1_bpm,
                dynamic="mf",
                active_instruments=_filter_insts(d1_insts),
                melody_carrier=d1_carrier,
                is_stanza=True,
            )
        )
        cursor += stanza_b

    # 5. DEVELOPMENT II (Stanza 3, when 4 stanzas): French Horn joins Strings + Flute + Piano
    if num_stanzas >= 4:
        d2_bpm = round(base_bpm * 1.04, 1)
        tempo_map.append(TempoPoint(cursor, d2_bpm))
        d2_insts = ["grand_piano", "violin_1", "violin_2", "viola", "cello", "double_bass", "flute"]
        if style.use_horn_in_dev:
            d2_insts.append("french_horn")
        d2_carrier = "violin_1" if "violin_1" in enabled_set else enabled[0]
        sections.append(
            SectionBlock(
                name="Development II",
                role="development2",
                start_beat=cursor,
                end_beat=cursor + stanza_b,
                base_bpm=d2_bpm,
                dynamic="f",
                active_instruments=_filter_insts(d2_insts),
                melody_carrier=d2_carrier,
                is_stanza=True,
            )
        )
        cursor += stanza_b

        # 4-bar Symphonic Build into Climax with Timpani crescendo roll
        bld_beats = build_bars * bpb
        bld_bpm = round(base_bpm * 1.05, 1)
        tempo_map.append(TempoPoint(cursor, bld_bpm))
        bld_insts = ["grand_piano", "violin_1", "violin_2", "viola", "cello", "double_bass", "flute", "french_horn"]
        if style.use_timpani_in_climax:
            bld_insts.append("timpani")
        sections.append(
            SectionBlock(
                name="Orchestral Build",
                role="build",
                start_beat=cursor,
                end_beat=cursor + bld_beats,
                base_bpm=bld_bpm,
                dynamic="f",
                active_instruments=_filter_insts(bld_insts),
                melody_carrier="violin_1" if "violin_1" in enabled_set else enabled[0],
                is_stanza=False,
            )
        )
        cursor += bld_beats

    # 6. CLIMAX (Final Stanza): Full Orchestra + Brass + Timpani + Violin I Octave Soar
    clx_bpm = round(base_bpm * 1.03, 1)
    tempo_map.append(TempoPoint(cursor, clx_bpm))
    clx_insts = ["grand_piano", "violin_1", "violin_2", "viola", "cello", "double_bass", "flute", "french_horn"]
    if style.use_trumpet_in_climax:
        clx_insts.append("trumpet")
    if style.use_timpani_in_climax:
        clx_insts.append("timpani")
    clx_carrier = "violin_1" if "violin_1" in enabled_set else enabled[0]
    sections.append(
        SectionBlock(
            name="Climax",
            role="climax",
            start_beat=cursor,
            end_beat=cursor + stanza_b,
            base_bpm=clx_bpm,
            dynamic="ff" if style.use_trumpet_in_climax else "f",
            active_instruments=_filter_insts(clx_insts),
            melody_carrier=clx_carrier,
            is_stanza=True,
            octave_lift=style.climax_octave_lift,
        )
    )
    cursor += stanza_b

    # 7. ENDING (10 bars): Smooth Decrescendo + Ritardando -> Piano + Strings + Solo Violin I
    end_beats = ending_bars * bpb
    end_bpm = round(base_bpm * 0.92, 1)
    tempo_map.append(TempoPoint(cursor, end_bpm))
    # Gradual ritardando over the last 6 bars of Ending
    for step_idx, frac in enumerate([0.87, 0.81, 0.75, 0.68, 0.60]):
        rit_beat = cursor + (4 + step_idx) * bpb
        if rit_beat < cursor + end_beats:
            tempo_map.append(TempoPoint(rit_beat, round(base_bpm * frac, 1)))

    end_insts = ["grand_piano", "violin_1", "violin_2", "viola", "cello", "double_bass", "flute", "french_horn"]
    sections.append(
        SectionBlock(
            name="Ending",
            role="ending",
            start_beat=cursor,
            end_beat=cursor + end_beats,
            base_bpm=end_bpm,
            dynamic="pp",
            active_instruments=_filter_insts(end_insts),
            melody_carrier="violin_1" if "violin_1" in enabled_set else enabled[0],
            is_stanza=False,
        )
    )
    cursor += end_beats

    for sec in sections:
        sec.start_sec = round(_beats_to_seconds_map(tempo_map, sec.start_beat), 3)
        sec.end_sec = round(_beats_to_seconds_map(tempo_map, sec.end_beat), 3)

    return sections, tempo_map


def _diatonic_chord(tonic_pc: int, mode: str, degree_semitones: int, quality: str = "") -> Tuple[int, List[int]]:
    root = (tonic_pc + degree_semitones) % 12
    if quality == "m":
        ivs = [0, 3, 7]
    elif quality == "7":
        ivs = [0, 4, 7, 10]
    elif quality == "maj7":
        ivs = [0, 4, 7, 11]
    elif quality == "sus4":
        ivs = [0, 5, 7]
    elif quality == "":
        ivs = [0, 4, 7] if mode == "major" else [0, 3, 7]
    else:
        ivs = [0, 4, 7]
    return root, [(root + iv) % 12 for iv in ivs]


def _add_expression_arc(
    cc_list: List[CCMessage],
    onset: float,
    duration: float,
    start_val: int,
    peak_val: int,
    end_val: int,
) -> None:
    """Write a smooth musical CC11 expression swell across a held note or phrase."""
    if duration < 0.75:
        cc_list.append(CCMessage(onset, 11, max(35, min(127, peak_val))))
        return
    steps = max(3, min(10, int(duration * 3)))
    for i in range(steps + 1):
        t = i / steps
        # Bell-shaped musical swell peaking around 55% of duration
        if t <= 0.55:
            u = t / 0.55
            val = start_val + (peak_val - start_val) * math.sin(u * math.pi * 0.5)
        else:
            u = (t - 0.55) / 0.45
            val = peak_val + (end_val - peak_val) * (1.0 - math.cos(u * math.pi * 0.5))
        cc_list.append(CCMessage(onset + t * duration, 11, int(round(max(30, min(127, val))))))


def _add_piano_accompaniment_bar(
    piano_notes: List[NoteEvent],
    piano_cc: List[CCMessage],
    bar_start: float,
    bar_dur: float,
    bpb: float,
    chord: HarmonySpan,
    pattern: str,
    base_vel: int,
    section_name: str,
    ceiling_midi: int = 72,
    rich_octave_bass: bool = False,
) -> None:
    """Write idiomatic Grand Piano broken-chord / arpeggiated accompaniment with clean CC64 pedaling."""
    spec = INSTRUMENTS["grand_piano"]
    # Clean sustain pedal lift right before chord change, press right after attack
    piano_cc.append(CCMessage(max(0.0, bar_start - 0.04), 64, 0))
    piano_cc.append(CCMessage(bar_start + 0.04, 64, 127))

    bass_pc = chord.bass_pc
    root_pc = chord.root_pc
    pcs = chord.chord_pcs or [root_pc, (root_pc + 4) % 12, (root_pc + 7) % 12]

    lh_bass = _nearest_pitch_of_pc(bass_pc, 43, 33, 50)
    lh_fifth = _nearest_pitch_of_pc(pcs[2] if len(pcs) >= 3 else (root_pc + 7) % 12, lh_bass + 7, lh_bass + 4, 59)
    lh_oct = lh_bass + 12 if lh_bass + 12 <= 62 else lh_fifth

    # Right-hand warm inner voicing strictly below melody ceiling
    rh_hi = min(ceiling_midi - 2, 70)
    rh_lo = max(52, rh_hi - 14)
    rh_tones = []
    for pc in pcs[:3]:
        p = _nearest_pitch_of_pc(pc, (rh_lo + rh_hi) // 2, rh_lo, rh_hi)
        if p not in rh_tones:
            rh_tones.append(p)
    rh_tones.sort()
    if not rh_tones:
        rh_tones = [clamp_pitch_to_range(60, spec)]

    # Downbeat warm bass (plus deep octave in Climax)
    piano_notes.append(NoteEvent(bar_start, min(bar_dur, bpb) * 0.94, lh_bass, min(115, base_vel + 4), section_name))
    if rich_octave_bass and lh_bass - 12 >= 28:
        piano_notes.append(NoteEvent(bar_start, min(bar_dur, bpb) * 0.94, lh_bass - 12, min(112, base_vel + 2), section_name))

    if bar_dur < 1.25:
        # Short pickup or partial bar: gentle rolled chord
        for idx, p in enumerate(rh_tones[:2]):
            piano_notes.append(
                NoteEvent(bar_start + idx * 0.04, max(0.3, bar_dur - 0.08), p, max(34, base_vel - 6), section_name)
            )
        return

    if pattern == "alberti":
        # Classical transparent 8th-note broken chord
        seq = [lh_fifth, rh_tones[0], rh_tones[-1], rh_tones[0]]
        step = 0.5
        t = 0.5
        idx = 0
        while t < bar_dur - 0.05:
            dur = min(step * 0.92, bar_dur - t)
            v = max(32, base_vel - (8 if idx % 2 == 1 else 4))
            piano_notes.append(NoteEvent(bar_start + t, dur, seq[idx % len(seq)], v, section_name))
            t += step
            idx += 1
    elif pattern == "arpeggio":
        # Sweeping cinematic worship 8th-note rising arpeggio across bar
        arp_seq = [lh_fifth, lh_oct] + rh_tones
        step = 0.5
        t = 0.5
        idx = 0
        while t < bar_dur - 0.05:
            p = arp_seq[idx % len(arp_seq)]
            dur = min(max(0.7, bar_dur - t), 1.4)
            # Gentle phrase contour: slightly warmer on beat 1.5/2, softer on beat 3.5
            v_delta = -4 if (idx % 2 == 0) else -9
            piano_notes.append(NoteEvent(bar_start + t, dur, p, max(32, min(112, base_vel + v_delta)), section_name))
            t += step
            idx += 1
    else:
        # Warm broken-chord worship pulse (quarter / half flow — never cluttered)
        piano_notes.append(NoteEvent(bar_start + 0.5, max(0.5, bar_dur - 0.6), lh_fifth, max(32, base_vel - 7), section_name))
        if bar_dur >= 1.5:
            for j, p in enumerate(rh_tones):
                piano_notes.append(
                    NoteEvent(
                        bar_start + 1.0 + j * 0.03,
                        max(0.5, bar_dur - 1.1),
                        p,
                        max(34, base_vel - 5),
                        section_name,
                    )
                )
        if bar_dur >= 2.5:
            top_echo = rh_tones[-1]
            piano_notes.append(
                NoteEvent(bar_start + 2.0, max(0.45, bar_dur - 2.1), lh_oct, max(30, base_vel - 9), section_name)
            )
            piano_notes.append(
                NoteEvent(bar_start + 2.5, max(0.35, bar_dur - 2.55), top_echo, max(30, base_vel - 11), section_name)
            )


def _generate_intro(
    piece: ParsedPiece,
    sec: SectionBlock,
    style: StylePreset,
    tracks: Dict[str, List[NoteEvent]],
    cc_events: Dict[str, List[CCMessage]],
) -> None:
    """8-bar tender Introduction: Piano broken chords + lyrical Solo Violin I foreshadowing + warm Cello pedal."""
    bpb = piece.beats_per_bar
    t0 = sec.start_beat
    tonic = piece.key_tonic_pc
    mode = piece.key_mode

    # Classic serene worship prelude chord progression (8 bars): I -> IV/I -> I -> vi -> IV -> I/V -> V7 -> I
    prog_defs = [
        (0, "", 0),
        (5, "", 0),
        (0, "", 0),
        (9 if mode == "major" else 8, "m" if mode == "major" else "", 9 if mode == "major" else 8),
        (5, "" if mode == "major" else "m", 5),
        (0, "", 7),
        (7, "7", 7),
        (0, "", 0),
    ]

    # Sample first 3 pitched intervals from the real melody to foreshadow the hymn motif gently!
    pitched = [n for n in piece.melody if not n.is_rest]
    m0 = pitched[0].midi if len(pitched) >= 1 else 62
    m1 = pitched[1].midi if len(pitched) >= 2 else m0 + 5
    m2 = pitched[2].midi if len(pitched) >= 3 else m1 + 4

    for bar_i, (deg, qual, bass_deg) in enumerate(prog_defs):
        bar_start = t0 + bar_i * bpb
        root_pc, pcs = _diatonic_chord(tonic, mode, deg, qual)
        bass_pc = (tonic + bass_deg) % 12
        h = HarmonySpan(bar_start, bpb, root_pc, bass_pc, pcs, "Intro")

        vel = 48 + min(14, bar_i * 2) if bar_i < 6 else 52 - (bar_i - 6) * 4

        if "grand_piano" in sec.active_instruments:
            _add_piano_accompaniment_bar(
                tracks["grand_piano"],
                cc_events["grand_piano"],
                bar_start,
                bpb,
                bpb,
                h,
                style.piano_pattern if style.piano_pattern != "alberti" else "broken_warm",
                vel,
                sec.name,
                ceiling_midi=68,
            )

        if "cello" in sec.active_instruments and bar_i >= 1:
            c_spec = INSTRUMENTS["cello"]
            c_pitch = _nearest_pitch_of_pc(bass_pc, 43, c_spec.sweet_min, 52)
            tracks["cello"].append(NoteEvent(bar_start, bpb * 0.95, c_pitch, max(38, vel - 4), sec.name))
            _add_expression_arc(cc_events["cello"], bar_start, bpb, 56, 74, 58)

    # Lyrical Solo Violin I enters on bars 3..8 foreshadowing the melody's opening sigh
    if "violin_1" in sec.active_instruments:
        v1_spec = INSTRUMENTS["violin_1"]
        motif_notes = [
            (2 * bpb + (bpb - 1.0), 1.0, m0, 50),
            (3 * bpb, min(2.0, bpb * 0.67), m1, 58),
            (3 * bpb + min(2.0, bpb * 0.67), max(0.5, bpb - min(2.0, bpb * 0.67)), m2, 56),
            (4 * bpb, bpb * 0.96, _nearest_pitch_of_pc((tonic + 9) % 12 if mode == "major" else (tonic + 8) % 12, m2, v1_spec.sweet_min, v1_spec.sweet_max), 60),
            (5 * bpb, bpb * 0.67, m1, 56),
            (5 * bpb + bpb * 0.67, bpb * 0.33, m0 + 2, 52),
            (6 * bpb, bpb * 0.94, _nearest_pitch_of_pc((tonic + 2) % 12, m1, v1_spec.sweet_min, v1_spec.sweet_max), 54),
            (7 * bpb, max(1.0, bpb - piece.pickup_beats - 0.15), m1, 48),
        ]
        for rel_o, dur, p_raw, v in motif_notes:
            p = clamp_pitch_to_range(p_raw, v1_spec)
            tracks["violin_1"].append(NoteEvent(t0 + rel_o, max(0.35, dur), p, v, sec.name, use_solo=True))
            _add_expression_arc(cc_events["violin_1"], t0 + rel_o, max(0.35, dur), 58, 82, 60)


def _generate_interlude_or_build(
    piece: ParsedPiece,
    sec: SectionBlock,
    style: StylePreset,
    tracks: Dict[str, List[NoteEvent]],
    cc_events: Dict[str, List[CCMessage]],
    is_build: bool,
) -> None:
    """4-bar lyrical Interlude or dramatic Orchestral Build (with Timpani crescendo roll into Climax)."""
    bpb = piece.beats_per_bar
    t0 = sec.start_beat
    tonic = piece.key_tonic_pc
    mode = piece.key_mode

    prog = (
        [(9 if mode == "major" else 8, "m" if mode == "major" else "", 9 if mode == "major" else 8), (5, "", 5), (2, "m", 2), (7, "7", 7)]
        if is_build
        else [(0, "", 0), (5, "", 5), (9 if mode == "major" else 8, "m" if mode == "major" else "", 9 if mode == "major" else 8), (7, "sus4", 7)]
    )

    for bar_i, (deg, qual, bass_deg) in enumerate(prog):
        bar_start = t0 + bar_i * bpb
        root_pc, pcs = _diatonic_chord(tonic, mode, deg, qual)
        bass_pc = (tonic + bass_deg) % 12
        h = HarmonySpan(bar_start, bpb, root_pc, bass_pc, pcs, "Build" if is_build else "Interlude")

        vel = (72 + bar_i * 8) if is_build else (56 + bar_i * 3)
        bar_play_dur = bpb if bar_i < 3 else max(1.0, bpb - piece.pickup_beats)

        if "grand_piano" in sec.active_instruments:
            _add_piano_accompaniment_bar(
                tracks["grand_piano"],
                cc_events["grand_piano"],
                bar_start,
                bar_play_dur,
                bpb,
                h,
                style.piano_pattern,
                vel,
                sec.name,
                ceiling_midi=74 if is_build else 70,
                rich_octave_bass=is_build,
            )

        # Rising melodic bridge line in Violin I
        top_p = _nearest_pitch_of_pc(pcs[1 if bar_i % 2 == 0 else 2], 74 + bar_i * 2 if is_build else 69 + bar_i, 62, 84)
        if "violin_1" in sec.active_instruments:
            p1 = clamp_pitch_to_range(top_p, INSTRUMENTS["violin_1"])
            tracks["violin_1"].append(NoteEvent(bar_start, bar_play_dur * 0.96, p1, min(110, vel + 4), sec.name))
            _add_expression_arc(cc_events["violin_1"], bar_start, bar_play_dur, 72 if is_build else 64, 112 if is_build else 84, 96 if is_build else 72)

        if "violin_2" in sec.active_instruments:
            p2 = _choose_harmony_tone_below(pcs, top_p, 3, INSTRUMENTS["violin_2"])
            tracks["violin_2"].append(NoteEvent(bar_start, bar_play_dur * 0.96, p2, max(45, vel - 6), sec.name))
            _add_expression_arc(cc_events["violin_2"], bar_start, bar_play_dur, 68, 102 if is_build else 78, 88 if is_build else 68)

        if "viola" in sec.active_instruments:
            pv = _choose_chord_tone_in_band(pcs, 52, 66, INSTRUMENTS["viola"])
            tracks["viola"].append(NoteEvent(bar_start, bar_play_dur * 0.96, pv, max(46, vel - 5), sec.name))
            _add_expression_arc(cc_events["viola"], bar_start, bar_play_dur, 66, 98 if is_build else 76, 86 if is_build else 66)

        if "cello" in sec.active_instruments:
            pc_cello = _nearest_pitch_of_pc(bass_pc, 45, 38, 55)
            tracks["cello"].append(NoteEvent(bar_start, bar_play_dur * 0.96, pc_cello, min(105, vel), sec.name))
            _add_expression_arc(cc_events["cello"], bar_start, bar_play_dur, 70, 104 if is_build else 80, 92 if is_build else 70)

        if "double_bass" in sec.active_instruments:
            pdb = _nearest_pitch_of_pc(bass_pc, 35, 28, 43)
            tracks["double_bass"].append(NoteEvent(bar_start, bar_play_dur * 0.95, pdb, min(100, vel - 2), sec.name))

        if "french_horn" in sec.active_instruments:
            ph = _choose_chord_tone_in_band(pcs, 53, 65, INSTRUMENTS["french_horn"])
            tracks["french_horn"].append(NoteEvent(bar_start, bar_play_dur * 0.95, ph, min(106, vel + 2), sec.name))
            _add_expression_arc(cc_events["french_horn"], bar_start, bar_play_dur, 68, 114 if is_build else 82, 104 if is_build else 72)

        if "flute" in sec.active_instruments and bar_i >= 2:
            pf = _nearest_pitch_of_pc(pcs[0], 81 + bar_i, 74, 90)
            tracks["flute"].append(NoteEvent(bar_start, bar_play_dur * 0.92, pf, min(98, vel - 2), sec.name))
            _add_expression_arc(cc_events["flute"], bar_start, bar_play_dur, 64, 102 if is_build else 80, 88 if is_build else 68)

        # Dramatic Timpani crescendo roll on the final 2 bars of Orchestral Build (Dominant pitch)
        if is_build and "timpani" in sec.active_instruments and bar_i >= 2:
            timp_spec = INSTRUMENTS["timpani"]
            dom_timp = _nearest_pitch_of_pc((tonic + 7) % 12, 46, timp_spec.sweet_min, timp_spec.sweet_max)
            step = 0.25
            n_hits = int(bar_play_dur / step)
            for k in range(n_hits):
                frac = ((bar_i - 2) * (bpb / step) + k) / max(1.0, (2 * bpb / step))
                v_roll = int(round(36 + frac * 68))
                tracks["timpani"].append(
                    NoteEvent(bar_start + k * step, step * 0.88, dom_timp, min(112, v_roll), sec.name)
                )


def _generate_stanza(
    piece: ParsedPiece,
    sec: SectionBlock,
    style: StylePreset,
    tracks: Dict[str, List[NoteEvent]],
    cc_events: Dict[str, List[CCMessage]],
) -> Dict[str, object]:
    """Orchestrate one complete stanza while STRICTLY preserving the original melody & meter."""
    t0 = sec.start_beat
    bpb = piece.beats_per_bar
    role = sec.role
    active = set(sec.active_instruments)

    dyn_vel = {
        "pp": 46,
        "p": 54,
        "mp": 64,
        "mf": 76,
        "f": 88,
        "ff": 100,
    }.get(sec.dynamic, 74)

    expr_peak = {
        "pp": 66,
        "p": 76,
        "mp": 86,
        "mf": 98,
        "f": 112,
        "ff": 124,
    }.get(sec.dynamic, 96)

    # 1. PRIMARY MELODY (Exact original rhythm & pitch classes!)
    #    - In Verse 1: Grand Piano carries tender singing melody (+ optional soft Solo Violin on 2nd half if desired)
    #    - In Development / Climax: Violin I carries soaring orchestral melody (lifted +12 in Climax if style allows)
    melody_shift = 12 if (sec.octave_lift and sec.melody_carrier == "violin_1") else 0
    carrier_spec = INSTRUMENTS[sec.melody_carrier]

    melody_notes_emitted: List[Tuple[float, float, int]] = []
    for idx, mn in enumerate(piece.melody):
        if mn.is_rest:
            continue
        abs_on = t0 + mn.onset
        dur = mn.duration
        target_p = mn.midi + melody_shift
        p = clamp_pitch_to_range(target_p, carrier_spec, prefer_sweet=False)

        # Natural musical phrasing (slight emphasis on longer notes & bar downbeats)
        is_downbeat = abs((mn.onset - piece.pickup_beats) % bpb) < 0.08
        phrase_boost = (5 if is_downbeat else 0) + (4 if dur >= 1.5 else -3 if dur <= 0.5 else 0)
        vel = max(44, min(116, dyn_vel + 6 + phrase_boost))

        tracks[sec.melody_carrier].append(
            NoteEvent(abs_on, dur * 0.96, p, vel, sec.name, use_solo=(role == "verse" and sec.melody_carrier == "violin_1"))
        )
        melody_notes_emitted.append((abs_on, dur, p))

        if sec.melody_carrier != "grand_piano":
            _add_expression_arc(
                cc_events[sec.melody_carrier],
                abs_on,
                dur,
                max(45, expr_peak - 22),
                expr_peak,
                max(48, expr_peak - 14),
            )

    # Helper to find the melody pitch at any stanza-relative beat
    def _melody_at(rel_t: float) -> int:
        best = piece.melody[0].midi if piece.melody else 67
        for mn in piece.melody:
            if mn.is_rest:
                continue
            if mn.onset <= rel_t + 0.04:
                best = mn.midi + melody_shift
            else:
                break
        return best

    # 2. GRAND PIANO ACCOMPANIMENT (Arpeggiated / broken chords synced cleanly to harmony spans)
    if "grand_piano" in active:
        piano_vel = max(42, dyn_vel - (6 if role == "verse" else 8))
        # Walk harmony spans, subdividing spans longer than 1 bar into 1-bar piano figures
        for h in piece.harmonies:
            sub_cur = h.onset
            sub_end = h.onset + h.duration
            while sub_cur < sub_end - 0.04:
                chunk_dur = min(bpb, sub_end - sub_cur)
                mel_p = _melody_at(sub_cur)
                # Keep piano accompaniment clearly below the melody when Piano itself is carrying the melody!
                ceil_p = (mel_p - 2) if sec.melody_carrier == "grand_piano" else min(74, mel_p - 2)
                _add_piano_accompaniment_bar(
                    tracks["grand_piano"],
                    cc_events["grand_piano"],
                    t0 + sub_cur,
                    chunk_dur,
                    bpb,
                    h,
                    style.piano_pattern,
                    piano_vel,
                    sec.name,
                    ceiling_midi=max(58, ceil_p),
                    rich_octave_bass=(role in ("development2", "climax")),
                )
                sub_cur += chunk_dur

    # 3. VIOLIN II (Rich 3rd/6th inner harmony strictly below Violin I; in Climax anchors original octave)
    if "violin_2" in active and role in ("development", "development2", "climax"):
        v2_spec = INSTRUMENTS["violin_2"]
        prev_v2: Optional[int] = None
        for mn in piece.melody:
            if mn.is_rest:
                continue
            abs_on = t0 + mn.onset
            mel_actual = mn.midi + melody_shift
            if role == "climax" and melody_shift == 12:
                # In Climax with Violin I soaring an octave up, Violin II harmonizes warmly in the lower/original band
                v2_p = _choose_harmony_tone_below(
                    mn.chord_pcs,
                    mel_actual - 3,
                    3,
                    v2_spec,
                    prev_midi=prev_v2,
                    avoid_pcs=[mn.midi % 12] if len(mn.chord_pcs) >= 3 else None,
                )
            else:
                v2_p = _choose_harmony_tone_below(
                    mn.chord_pcs,
                    mel_actual,
                    3,
                    v2_spec,
                    prev_midi=prev_v2,
                    avoid_pcs=[mn.midi % 12],
                )
            prev_v2 = v2_p
            v2_vel = max(46, min(106, int(round((dyn_vel - 8) * style.string_richness))))
            tracks["violin_2"].append(NoteEvent(abs_on, mn.duration * 0.96, v2_p, v2_vel, sec.name))
            _add_expression_arc(
                cc_events["violin_2"],
                abs_on,
                mn.duration,
                max(42, expr_peak - 24),
                max(55, expr_peak - 8),
                max(45, expr_peak - 18),
            )

    # 4. VIOLA (Warm middle-register sustained harmonic glue — enters 2nd half of Verse, full thereafter)
    if "viola" in active:
        va_spec = INSTRUMENTS["viola"]
        prev_va: Optional[int] = None
        half_point = piece.stanza_beats * 0.48
        for h in piece.harmonies:
            if role == "verse" and h.onset < half_point - 0.1:
                continue
            abs_on = t0 + h.onset
            mel_pc = _melody_at(h.onset) % 12
            va_p = _choose_chord_tone_in_band(
                h.chord_pcs,
                52,
                66,
                va_spec,
                prev_midi=prev_va,
                avoid_pcs=[mel_pc] if len(h.chord_pcs) >= 3 else None,
            )
            prev_va = va_p
            va_vel = max(44, min(102, int(round((dyn_vel - 9) * style.string_richness))))
            tracks["viola"].append(NoteEvent(abs_on, h.duration * 0.96, va_p, va_vel, sec.name))
            _add_expression_arc(
                cc_events["viola"],
                abs_on,
                h.duration,
                max(42, expr_peak - 26),
                max(56, expr_peak - 10),
                max(46, expr_peak - 20),
            )

    # 5. CELLO (Rich bassline + expressive passing-tone / singing tenor counter-motion)
    if "cello" in active:
        ce_spec = INSTRUMENTS["cello"]
        scale_pcs = piece.scale_pcs()
        for h_idx, h in enumerate(piece.harmonies):
            abs_on = t0 + h.onset
            dur = h.duration
            # In Verse 1, Cello sits slightly warmer in tenor/baritone; in Climax anchors rich bass/tenor
            target_mid = 47 if role == "verse" else 44
            c_root = _nearest_pitch_of_pc(h.bass_pc, target_mid, ce_spec.sweet_min, 56)
            ce_vel = max(48, min(108, int(round((dyn_vel - 2) * style.string_richness))))

            next_h = piece.harmonies[h_idx + 1] if h_idx + 1 < len(piece.harmonies) else None
            if dur >= 2.5 and next_h is not None and next_h.bass_pc != h.bass_pc:
                # Singing passing-tone counter-motion on the final beat leading smoothly into the next chord!
                c_next = _nearest_pitch_of_pc(next_h.bass_pc, c_root, ce_spec.sweet_min, 58)
                step_dir = 1 if c_next > c_root else -1
                passing = c_root + step_dir
                while (passing % 12) not in scale_pcs and abs(passing - c_root) < 4:
                    passing += step_dir
                passing = clamp_pitch_to_range(passing, ce_spec)

                main_d = dur - 1.0
                tracks["cello"].append(NoteEvent(abs_on, main_d * 0.96, c_root, ce_vel, sec.name))
                _add_expression_arc(cc_events["cello"], abs_on, main_d, max(48, expr_peak - 20), expr_peak - 4, max(52, expr_peak - 12))
                tracks["cello"].append(NoteEvent(abs_on + main_d, 0.94, passing, max(44, ce_vel - 5), sec.name))
                _add_expression_arc(cc_events["cello"], abs_on + main_d, 0.94, max(50, expr_peak - 16), expr_peak - 6, max(50, expr_peak - 14))
            else:
                tracks["cello"].append(NoteEvent(abs_on, dur * 0.96, c_root, ce_vel, sec.name))
                _add_expression_arc(cc_events["cello"], abs_on, dur, max(48, expr_peak - 20), expr_peak - 4, max(50, expr_peak - 14))

    # 6. DOUBLE BASS (Deep foundational octave-below anchor in Development & Climax)
    if "double_bass" in active and role in ("development", "development2", "climax"):
        db_spec = INSTRUMENTS["double_bass"]
        for h in piece.harmonies:
            abs_on = t0 + h.onset
            db_p = _nearest_pitch_of_pc(h.bass_pc, 35, db_spec.min_midi, 45)
            db_vel = max(46, min(104, dyn_vel - (6 if role == "development" else 2)))
            tracks["double_bass"].append(NoteEvent(abs_on, h.duration * 0.94, db_p, db_vel, sec.name))
            _add_expression_arc(
                cc_events["double_bass"],
                abs_on,
                h.duration,
                max(50, expr_peak - 18),
                max(62, expr_peak - 4),
                max(48, expr_peak - 18),
            )

    # 7. FLUTE (Lyrical upper obbligato / airy descant blooming on long held melody notes!)
    if "flute" in active and role in ("development", "development2", "climax"):
        fl_spec = INSTRUMENTS["flute"]
        scale_pcs = piece.scale_pcs()
        for mn in piece.melody:
            if mn.is_rest:
                continue
            # Genuine orchestral rule: Flute breathes during short busy notes and shines on long holds (>= 2 beats)
            if mn.duration >= 1.9:
                abs_on = t0 + mn.onset
                mel_actual = mn.midi + melody_shift
                # Choose an airy harmony tone a 3rd/6th/octave above melody (or soaring 5th in Climax)
                target_fl = max(76, mel_actual + (4 if role != "climax" else 3))
                fl_p1 = _choose_chord_tone_in_band(
                    mn.chord_pcs,
                    max(fl_spec.sweet_min, target_fl - 4),
                    min(fl_spec.sweet_max, target_fl + 7),
                    fl_spec,
                )
                # Gentle 2-note lyrical sighing motion on 2+ beat holds
                fl_p2 = fl_p1 + 2
                while (fl_p2 % 12) not in scale_pcs and fl_p2 < fl_spec.sweet_max:
                    fl_p2 += 1
                fl_p2 = clamp_pitch_to_range(fl_p2, fl_spec)

                fl_vel = max(46, min(98, dyn_vel - 8))
                half_d = mn.duration * 0.55
                tracks["flute"].append(NoteEvent(abs_on + 0.12, max(0.5, half_d - 0.14), fl_p1, fl_vel, sec.name))
                _add_expression_arc(cc_events["flute"], abs_on + 0.12, max(0.5, half_d - 0.14), 56, expr_peak - 6, 72)
                if mn.duration >= 2.5:
                    tracks["flute"].append(
                        NoteEvent(abs_on + half_d, max(0.5, mn.duration - half_d - 0.1), fl_p2, max(44, fl_vel - 4), sec.name)
                    )
                    _add_expression_arc(cc_events["flute"], abs_on + half_d, max(0.5, mn.duration - half_d - 0.1), 64, expr_peak - 8, 56)

    # 8. FRENCH HORN (Noble warm sustained harmonies in Development II & Climax)
    if "french_horn" in active and role in ("development2", "climax"):
        hn_spec = INSTRUMENTS["french_horn"]
        prev_h1: Optional[int] = None
        for h in piece.harmonies:
            if h.duration < 0.75:
                continue
            abs_on = t0 + h.onset
            # Warm horn 2-note voicing (open 5th / 3rd in C3-G4 golden horn register)
            h1 = _choose_chord_tone_in_band(h.chord_pcs, 55, 66, hn_spec, prev_midi=prev_h1)
            prev_h1 = h1
            h2 = _choose_harmony_tone_below(h.chord_pcs, h1, 4, hn_spec, avoid_pcs=[h1 % 12])
            hn_vel = max(56, min(108, dyn_vel - (6 if role == "development2" else 0)))

            tracks["french_horn"].append(NoteEvent(abs_on, h.duration * 0.94, h1, hn_vel, sec.name))
            if role == "climax" and h1 - h2 >= 4:
                tracks["french_horn"].append(NoteEvent(abs_on, h.duration * 0.94, h2, max(50, hn_vel - 6), sec.name))
            _add_expression_arc(
                cc_events["french_horn"],
                abs_on,
                h.duration,
                max(52, expr_peak - 24),
                expr_peak,
                max(56, expr_peak - 16),
            )

    # 9. TRUMPET (Majestic Climax punctuation ONLY — peaks & triumphant final phrase!)
    if "trumpet" in active and role == "climax":
        tp_spec = INSTRUMENTS["trumpet"]
        half_stanza = piece.stanza_beats * 0.45
        for mn in piece.melody:
            if mn.is_rest:
                continue
            # Trumpet enters heroically on strong long notes (>= 1.5 beats) and the triumphant second half
            if mn.duration >= 1.4 or mn.onset >= half_stanza:
                abs_on = t0 + mn.onset
                tp_p = clamp_pitch_to_range(mn.midi, tp_spec)
                tp_vel = max(68, min(110, dyn_vel - 4))
                tracks["trumpet"].append(NoteEvent(abs_on, mn.duration * 0.90, tp_p, tp_vel, sec.name))
                _add_expression_arc(cc_events["trumpet"], abs_on, mn.duration, 74, 114, 86)

    # 10. TIMPANI (Dramatic tonic/dominant downbeat accents & cadence rolls in Climax ONLY)
    if "timpani" in active and role == "climax":
        ti_spec = INSTRUMENTS["timpani"]
        tonic_ti = _nearest_pitch_of_pc(piece.key_tonic_pc, 43, ti_spec.sweet_min, ti_spec.sweet_max)
        dom_ti = _nearest_pitch_of_pc((piece.key_tonic_pc + 7) % 12, 46, ti_spec.sweet_min, ti_spec.sweet_max)
        for h_idx, h in enumerate(piece.harmonies):
            abs_on = t0 + h.onset
            is_tonic = h.root_pc == piece.key_tonic_pc
            is_dom = h.root_pc == (piece.key_tonic_pc + 7) % 12
            is_final_two = h_idx >= len(piece.harmonies) - 2
            if is_dom and h.duration >= 1.5:
                # Exciting crescendo roll on dominant cadences
                step = 0.25
                hits = max(4, int(h.duration / step))
                for k in range(hits):
                    v = int(round(52 + (k / max(1, hits - 1)) * 46))
                    tracks["timpani"].append(NoteEvent(abs_on + k * step, step * 0.85, dom_ti, min(106, v), sec.name))
            elif is_tonic and (h_idx == 0 or h.duration >= 1.8 or is_final_two):
                tracks["timpani"].append(NoteEvent(abs_on, 1.2, tonic_ti, 94 if is_final_two else 84, sec.name))

    return {
        "section": sec.name,
        "role": sec.role,
        "start_beat": sec.start_beat,
        "end_beat": sec.end_beat,
        "melody_carrier": sec.melody_carrier,
        "octave_lift": sec.octave_lift,
        "note_count": len(melody_notes_emitted),
    }


def _generate_ending(
    piece: ParsedPiece,
    sec: SectionBlock,
    style: StylePreset,
    tracks: Dict[str, List[NoteEvent]],
    cc_events: Dict[str, List[CCMessage]],
) -> None:
    """10-bar serene Ending with Amen Plagal cadence (IV -> I) and smooth ritardando."""
    bpb = piece.beats_per_bar
    t0 = sec.start_beat
    tonic = piece.key_tonic_pc
    mode = piece.key_mode

    # 10 bars: I -> vi -> IV -> I/V -> V7 -> I -> IV(Plagal Amen) -> I(hold) -> I(hold) -> I(fermata)
    prog = [
        (0, "", 0),
        (9 if mode == "major" else 8, "m" if mode == "major" else "", 9 if mode == "major" else 8),
        (5, "", 5),
        (0, "", 7),
        (7, "7", 7),
        (0, "", 0),
        (5, "", 0),   # Plagal IV over Tonic pedal!
        (0, "", 0),
        (0, "", 0),
        (0, "", 0),
    ]

    for bar_i, (deg, qual, bass_deg) in enumerate(prog):
        bar_start = t0 + bar_i * bpb
        root_pc, pcs = _diatonic_chord(tonic, mode, deg, qual)
        bass_pc = (tonic + bass_deg) % 12
        h = HarmonySpan(bar_start, bpb, root_pc, bass_pc, pcs, "Ending")

        # Smooth decrescendo from mf(72) down to pp(38)
        vel = max(36, 72 - bar_i * 4)

        if "grand_piano" in sec.active_instruments:
            if bar_i < 7:
                _add_piano_accompaniment_bar(
                    tracks["grand_piano"],
                    cc_events["grand_piano"],
                    bar_start,
                    bpb,
                    bpb,
                    h,
                    "broken_warm",
                    vel,
                    sec.name,
                    ceiling_midi=69,
                )
            elif bar_i == 7:
                # Luminous final rolled Tonic chord held across the last 3 bars
                cc_events["grand_piano"].append(CCMessage(bar_start - 0.04, 64, 0))
                cc_events["grand_piano"].append(CCMessage(bar_start + 0.04, 64, 127))
                hold_d = bpb * 2.85
                chord_pitches = [
                    _nearest_pitch_of_pc(tonic, 43, 36, 48),
                    _nearest_pitch_of_pc((tonic + 7) % 12, 50, 45, 56),
                    _nearest_pitch_of_pc(tonic, 55, 50, 62),
                    _nearest_pitch_of_pc((tonic + (4 if mode == "major" else 3)) % 12, 62, 57, 68),
                    _nearest_pitch_of_pc((tonic + 7) % 12, 67, 62, 74),
                ]
                for idx, cp in enumerate(chord_pitches):
                    tracks["grand_piano"].append(
                        NoteEvent(bar_start + idx * 0.09, hold_d - idx * 0.09, cp, max(36, 48 - idx * 2), sec.name)
                    )

        # Warm strings carry decrescendo through bar 7, then sustain luminous final chord bars 7..10
        if bar_i < 7:
            v1_p = _nearest_pitch_of_pc(pcs[0 if bar_i in (0, 5, 6) else 1], 74 - bar_i, 62, 81)
            if "violin_1" in sec.active_instruments:
                tracks["violin_1"].append(
                    NoteEvent(bar_start, bpb * 0.96, v1_p, max(42, vel), sec.name, use_solo=(bar_i >= 5))
                )
                _add_expression_arc(cc_events["violin_1"], bar_start, bpb, max(42, 82 - bar_i * 5), max(48, 92 - bar_i * 6), max(38, 70 - bar_i * 5))
            if "violin_2" in sec.active_instruments and bar_i < 6:
                v2_p = _choose_harmony_tone_below(pcs, v1_p, 3, INSTRUMENTS["violin_2"])
                tracks["violin_2"].append(NoteEvent(bar_start, bpb * 0.96, v2_p, max(38, vel - 6), sec.name))
                _add_expression_arc(cc_events["violin_2"], bar_start, bpb, 56, max(46, 80 - bar_i * 6), 44)
            if "viola" in sec.active_instruments and bar_i < 7:
                va_p = _choose_chord_tone_in_band(pcs, 52, 65, INSTRUMENTS["viola"])
                tracks["viola"].append(NoteEvent(bar_start, bpb * 0.96, va_p, max(38, vel - 6), sec.name))
                _add_expression_arc(cc_events["viola"], bar_start, bpb, 54, max(46, 78 - bar_i * 5), 42)
            if "cello" in sec.active_instruments:
                ce_p = _nearest_pitch_of_pc(bass_pc, 43, 38, 52)
                tracks["cello"].append(NoteEvent(bar_start, bpb * 0.96, ce_p, max(40, vel - 2), sec.name))
                _add_expression_arc(cc_events["cello"], bar_start, bpb, 58, max(48, 84 - bar_i * 5), 44)
            if "double_bass" in sec.active_instruments and bar_i < 5:
                db_p = _nearest_pitch_of_pc(bass_pc, 35, 28, 43)
                tracks["double_bass"].append(NoteEvent(bar_start, bpb * 0.95, db_p, max(38, vel - 4), sec.name))
            if "french_horn" in sec.active_instruments and bar_i < 4:
                hn_p = _choose_chord_tone_in_band(pcs, 55, 65, INSTRUMENTS["french_horn"])
                tracks["french_horn"].append(NoteEvent(bar_start, bpb * 0.95, hn_p, max(42, vel - 4), sec.name))
                _add_expression_arc(cc_events["french_horn"], bar_start, bpb, 58, max(50, 82 - bar_i * 8), 44)
            if "flute" in sec.active_instruments and bar_i in (5, 6):
                fl_p = _nearest_pitch_of_pc(pcs[2] if bar_i == 5 else pcs[0], 81, 74, 88)
                tracks["flute"].append(NoteEvent(bar_start, bpb * 0.92, fl_p, 50 - (bar_i - 5) * 6, sec.name))
                _add_expression_arc(cc_events["flute"], bar_start, bpb, 48, 72, 42)
        elif bar_i == 7:
            # Final sustained orchestral fade-out chord (bars 7..10)
            hold_d = bpb * 2.85
            if "violin_1" in sec.active_instruments:
                p = _nearest_pitch_of_pc(tonic, 71, 64, 79)
                tracks["violin_1"].append(NoteEvent(bar_start, hold_d, p, 44, sec.name, use_solo=True))
                _add_expression_arc(cc_events["violin_1"], bar_start, hold_d, 64, 68, 30)
            if "viola" in sec.active_instruments:
                p = _nearest_pitch_of_pc((tonic + (4 if mode == "major" else 3)) % 12, 59, 52, 64)
                tracks["viola"].append(NoteEvent(bar_start, hold_d, p, 40, sec.name))
                _add_expression_arc(cc_events["viola"], bar_start, hold_d, 58, 60, 28)
            if "cello" in sec.active_instruments:
                p = _nearest_pitch_of_pc(tonic, 43, 36, 50)
                tracks["cello"].append(NoteEvent(bar_start, hold_d, p, 42, sec.name))
                _add_expression_arc(cc_events["cello"], bar_start, hold_d, 60, 62, 28)


def _sanitize_instrument_track(inst_id: str, events: List[NoteEvent]) -> List[NoteEvent]:
    """Guarantee strict range compliance and zero overlapping/truncated notes per instrument."""
    spec = INSTRUMENTS[inst_id]
    if not events:
        return []

    is_polyphonic = inst_id in ("grand_piano", "french_horn")
    sorted_ev = sorted(events, key=lambda e: (round(e.onset, 4), -e.midi))

    cleaned: List[NoteEvent] = []
    for ev in sorted_ev:
        p = clamp_pitch_to_range(ev.midi, spec, prefer_sweet=False)
        dur = max(0.08, float(ev.duration))
        vel = max(24, min(122, int(round(ev.velocity))))
        cleaned.append(NoteEvent(round(ev.onset, 4), round(dur, 4), p, vel, ev.section, ev.use_solo))

    if not is_polyphonic:
        # Strictly monophonic: trim previous note before next onset (clean 0.02 beat articulation gap)
        for i in range(len(cleaned) - 1):
            cur = cleaned[i]
            nxt = cleaned[i + 1]
            if nxt.onset <= cur.onset + 0.01:
                # Same onset collision on a monophonic instrument: keep the first (higher) note
                cleaned[i + 1].duration = 0.0
                continue
            max_dur = max(0.06, nxt.onset - cur.onset - 0.02)
            if cur.duration > max_dur:
                cur.duration = round(max_dur, 4)
        cleaned = [e for e in cleaned if e.duration >= 0.05]
    else:
        # Polyphonic: prevent identical MIDI pitch overlap on same channel
        last_by_pitch: Dict[int, NoteEvent] = {}
        final_poly: List[NoteEvent] = []
        for ev in cleaned:
            prev = last_by_pitch.get(ev.midi)
            if prev is not None and prev.onset + prev.duration > ev.onset - 0.02:
                if abs(ev.onset - prev.onset) < 0.02:
                    continue
                prev.duration = round(max(0.06, ev.onset - prev.onset - 0.02), 4)
            last_by_pitch[ev.midi] = ev
            final_poly.append(ev)
        cleaned = [e for e in final_poly if e.duration >= 0.05]

    return cleaned


def orchestrate_piece(
    piece: ParsedPiece,
    style_id: str = "cinematic_epic",
    selected_instruments: Optional[List[str]] = None,
    target_minutes: float = 4.35,
) -> OrchestralArrangement:
    """Run Phase 2 + Phase 3 full orchestral arrangement on a ParsedPiece."""
    style = STYLE_PRESETS.get(style_id, STYLE_PRESETS["cinematic_epic"])
    chosen = [
        inst for inst in (selected_instruments or list(style.default_instruments)) if inst in INSTRUMENTS
    ]
    if not chosen:
        chosen = list(style.default_instruments)

    sections, tempo_map = _build_section_plan(piece, style, chosen, target_minutes)

    tracks: Dict[str, List[NoteEvent]] = {inst_id: [] for inst_id in chosen}
    cc_events: Dict[str, List[CCMessage]] = {inst_id: [] for inst_id in chosen}
    stanza_spans: List[Dict[str, object]] = []

    for sec in sections:
        if sec.role == "intro":
            _generate_intro(piece, sec, style, tracks, cc_events)
        elif sec.role == "interlude":
            _generate_interlude_or_build(piece, sec, style, tracks, cc_events, is_build=False)
        elif sec.role == "build":
            _generate_interlude_or_build(piece, sec, style, tracks, cc_events, is_build=True)
        elif sec.is_stanza:
            span_info = _generate_stanza(piece, sec, style, tracks, cc_events)
            stanza_spans.append(span_info)
        elif sec.role == "ending":
            _generate_ending(piece, sec, style, tracks, cc_events)

    # Phase 2 strict sanitization pass on every track
    for inst_id in list(tracks.keys()):
        tracks[inst_id] = _sanitize_instrument_track(inst_id, tracks[inst_id])

    total_beats = sections[-1].end_beat if sections else piece.stanza_beats
    est_sec = _beats_to_seconds_map(tempo_map, total_beats) + 2.8  # + hall decay tail

    return OrchestralArrangement(
        piece=piece,
        style=style,
        selected_instruments=chosen,
        sections=sections,
        tracks=tracks,
        cc_events=cc_events,
        tempo_map=tempo_map,
        total_beats=round(total_beats, 4),
        estimated_duration_sec=round(est_sec, 3),
        stanza_spans=stanza_spans,
    )


def export_arrangement_midi(
    arr: OrchestralArrangement,
    output_path: str | Path,
    only_instrument: Optional[str] = None,
) -> Path:
    """Export either the full multi-track orchestral MIDI or a single-instrument stem MIDI."""
    ppq = 480
    mid = mido.MidiFile(ticks_per_beat=ppq, type=1)

    # Track 0: Conductor (Time Signature, Key Signature, Tempo Curve)
    meta_tr = mido.MidiTrack()
    mid.tracks.append(meta_tr)
    ascii_title = arr.piece.title.encode("ascii", "ignore").decode("ascii").strip() or "Worship Orchestra"
    meta_tr.append(mido.MetaMessage("track_name", name=ascii_title, time=0))
    meta_tr.append(
        mido.MetaMessage(
            "time_signature",
            numerator=arr.piece.time_num,
            denominator=arr.piece.time_den,
            clocks_per_click=24,
            notated_32nd_notes_per_beat=8,
            time=0,
        )
    )

    tempo_pts = sorted(arr.tempo_map, key=lambda t: t.onset)
    last_tick = 0
    for tp in tempo_pts:
        tick = max(last_tick, int(round(tp.onset * ppq)))
        meta_tr.append(mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(tp.bpm), time=tick - last_tick))
        last_tick = tick
    end_tick = max(last_tick, int(round((arr.total_beats + 4.0) * ppq)))
    meta_tr.append(mido.MetaMessage("end_of_track", time=end_tick - last_tick))

    inst_list = [only_instrument] if only_instrument else [i for i in INSTRUMENT_ORDER if i in arr.tracks]

    for inst_id in inst_list:
        notes = arr.tracks.get(inst_id, [])
        if not notes:
            continue
        spec = INSTRUMENTS[inst_id]
        ch = 0 if only_instrument else spec.midi_channel
        tr = mido.MidiTrack()
        mid.tracks.append(tr)
        tr.append(mido.MetaMessage("track_name", name=spec.name_en, time=0))

        # Schedule program changes, CC, and note on/off events with absolute ticks
        # Priority order at same tick: program_change (0) -> control_change (1) -> note_off (2) -> note_on (3)
        scheduled: List[Tuple[int, int, mido.Message]] = []

        # Set default volume (CC7=106), centered pan on stem (stage pan applied in DSP mixer), initial program
        pan_val = 64 if only_instrument else int(round(64 + spec.pan * 52))
        scheduled.append((0, 0, mido.Message("program_change", channel=ch, program=spec.gm_program, time=0)))
        scheduled.append((0, 1, mido.Message("control_change", channel=ch, control=7, value=106, time=0)))
        scheduled.append((0, 1, mido.Message("control_change", channel=ch, control=10, value=max(1, min(127, pan_val)), time=0)))
        scheduled.append((0, 1, mido.Message("control_change", channel=ch, control=11, value=92, time=0)))
        # Keep built-in FluidSynth synth reverb dry on stem render because we apply concert-hall reverb in Phase 5!
        scheduled.append((0, 1, mido.Message("control_change", channel=ch, control=91, value=0 if only_instrument else 48, time=0)))

        current_prog = spec.gm_program
        for ev in notes:
            on_tick = max(0, int(round(ev.onset * ppq)))
            off_tick = max(on_tick + 12, int(round((ev.onset + ev.duration) * ppq)))
            desired_prog = spec.solo_program if ev.use_solo else spec.gm_program
            if desired_prog != current_prog:
                scheduled.append((max(0, on_tick - 4), 0, mido.Message("program_change", channel=ch, program=desired_prog, time=0)))
                current_prog = desired_prog
            scheduled.append((on_tick, 3, mido.Message("note_on", channel=ch, note=ev.midi, velocity=ev.velocity, time=0)))
            scheduled.append((off_tick, 2, mido.Message("note_off", channel=ch, note=ev.midi, velocity=0, time=0)))

        for cc in arr.cc_events.get(inst_id, []):
            cc_tick = max(0, int(round(cc.onset * ppq)))
            scheduled.append(
                (cc_tick, 1, mido.Message("control_change", channel=ch, control=cc.control, value=max(0, min(127, cc.value)), time=0))
            )

        scheduled.sort(key=lambda item: (item[0], item[1]))
        prev_t = 0
        for tick, _, msg in scheduled:
            msg.time = max(0, tick - prev_t)
            tr.append(msg)
            prev_t = tick

        # Lift sustain pedal cleanly at end
        tr.append(mido.Message("control_change", channel=ch, control=64, value=0, time=0))
        final_pad = max(0, end_tick - prev_t)
        tr.append(mido.MetaMessage("end_of_track", time=final_pad))

    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    mid.save(str(out))
    return out


def export_arrangement_musicxml(arr: OrchestralArrangement, output_path: str | Path) -> Path:
    """Export the full orchestral score as a valid MusicXML 4.0 document via music21."""
    score = music21.stream.Score()
    score.metadata = music21.metadata.Metadata()
    score.metadata.title = f"{arr.piece.title} — {arr.style.name_en}"
    score.metadata.composer = f"{arr.piece.composer} / Arr. AI Worship Orchestration Studio"

    inst_class_map = {
        "grand_piano": m21_inst.Piano,
        "violin_1": m21_inst.Violin,
        "violin_2": m21_inst.Violin,
        "viola": m21_inst.Viola,
        "cello": m21_inst.Violoncello,
        "double_bass": m21_inst.Contrabass,
        "flute": m21_inst.Flute,
        "french_horn": m21_inst.Horn,
        "trumpet": m21_inst.Trumpet,
        "timpani": m21_inst.Timpani,
    }

    for part_idx, inst_id in enumerate(i for i in INSTRUMENT_ORDER if i in arr.tracks and arr.tracks[i]):
        spec = INSTRUMENTS[inst_id]
        part = music21.stream.Part()
        part.id = inst_id
        part.partName = spec.name_en

        m_inst = inst_class_map.get(inst_id, m21_inst.Piano)()
        m_inst.partName = spec.name_en
        part.insert(0.0, m_inst)

        if spec.clef == "bass":
            part.insert(0.0, m21_clef.BassClef())
        elif spec.clef == "alto":
            part.insert(0.0, m21_clef.AltoClef())
        else:
            part.insert(0.0, m21_clef.TrebleClef())

        part.insert(0.0, m21_key.KeySignature(arr.piece.key_fifths))
        part.insert(0.0, m21_meter.TimeSignature(f"{arr.piece.time_num}/{arr.piece.time_den}"))

        if part_idx == 0:
            for tp in arr.tempo_map[:6]:
                part.insert(round(tp.onset * 4) / 4.0, m21_tempo.MetronomeMark(number=round(tp.bpm)))
            for sec in arr.sections:
                part.insert(round(sec.start_beat * 4) / 4.0, m21_expr.RehearsalMark(sec.name))

        # Quantize note events cleanly to 16th-note grid for readable MusicXML notation
        for sec in arr.sections:
            if inst_id in sec.active_instruments:
                part.insert(round(sec.start_beat * 4) / 4.0, m21_dyn.Dynamic(sec.dynamic))

        # Group simultaneous onsets for polyphonic tracks into Chords so MusicXML stays clean
        by_onset: Dict[float, List[Tuple[int, float]]] = {}
        for ev in arr.tracks[inst_id]:
            q_on = round(ev.onset * 4) / 4.0
            q_dur = max(0.25, round(ev.duration * 4) / 4.0)
            by_onset.setdefault(q_on, []).append((ev.midi, q_dur))

        sorted_onsets = sorted(by_onset.keys())
        for idx, on in enumerate(sorted_onsets):
            items = by_onset[on]
            next_on = sorted_onsets[idx + 1] if idx + 1 < len(sorted_onsets) else arr.total_beats
            max_dur = max(0.25, next_on - on)
            d = min(items[0][1], max_dur)
            pitches = sorted(set(it[0] for it in items))
            if len(pitches) == 1:
                n = m21_note.Note(pitches[0], quarterLength=d)
                part.insert(on, n)
            else:
                c = music21.chord.Chord(pitches, quarterLength=d)
                part.insert(on, c)

        part.makeMeasures(inPlace=True)
        score.insert(0.0, part)

    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    score.write("musicxml", fp=str(out))
    return out
