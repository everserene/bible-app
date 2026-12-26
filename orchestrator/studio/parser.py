"""Phase 1: MusicXML, MIDI, and Direct Melody Parser + Harmonic Analyzer.

Extracts:
- Exact original melody (pitch, onset, duration, phrase boundaries) without altering notes or meter
- Key signature, time signature, pickup (anacrusis) length, tempo
- Per-event harmonic progression (from MusicXML <harmony>, multi-voice SATB chords, or auto-harmonization)
- Copyright metadata audit status
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
import re
from typing import Dict, List, Optional, Tuple

import music21
from music21 import chord as m21_chord
from music21 import harmony as m21_harmony
from music21 import key as m21_key
from music21 import meter as m21_meter
from music21 import note as m21_note
from music21 import pitch as m21_pitch
from music21 import tempo as m21_tempo


NOTE_PC_MAP = {
    "C": 0,
    "C#": 1,
    "Db": 1,
    "D": 2,
    "D#": 3,
    "Eb": 3,
    "E": 4,
    "F": 5,
    "F#": 6,
    "Gb": 6,
    "G": 7,
    "G#": 8,
    "Ab": 8,
    "A": 9,
    "A#": 10,
    "Bb": 10,
    "B": 11,
}

PC_NAME_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
PC_NAME_FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]

MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11]
MINOR_SCALE_INTERVALS = [0, 2, 3, 5, 7, 8, 10]


@dataclass
class MelodyNote:
    onset: float           # Quarter-note beats from stanza start
    duration: float        # Quarter-note beats
    midi: int              # MIDI pitch (0 = rest)
    is_rest: bool = False
    chord_root_pc: int = 0
    chord_bass_pc: int = 0
    chord_pcs: List[int] = field(default_factory=list)
    chord_label: str = ""
    measure_num: int = 1


@dataclass
class HarmonySpan:
    onset: float
    duration: float
    root_pc: int
    bass_pc: int
    chord_pcs: List[int]
    label: str


@dataclass
class ParsedPiece:
    title: str
    composer: str
    copyright_status: str
    source_format: str
    key_tonic: str
    key_tonic_pc: int
    key_mode: str           # 'major' | 'minor'
    key_fifths: int
    time_num: int
    time_den: int
    beats_per_bar: float    # In quarter notes
    pickup_beats: float     # Anacrusis beats (0 if full measure)
    tempo_bpm: float
    stanza_beats: float     # Total quarter-note duration of one complete stanza
    melody: List[MelodyNote]
    harmonies: List[HarmonySpan]
    raw_musicxml: Optional[str] = None

    def scale_pcs(self) -> List[int]:
        intervals = MAJOR_SCALE_INTERVALS if self.key_mode == "major" else MINOR_SCALE_INTERVALS
        return [(self.key_tonic_pc + iv) % 12 for iv in intervals]

    def summary_dict(self) -> dict:
        pitched = [n for n in self.melody if not n.is_rest]
        pitches = [n.midi for n in pitched] or [60]
        return {
            "title": self.title,
            "composer": self.composer,
            "copyright_status": self.copyright_status,
            "source_format": self.source_format,
            "key": f"{self.key_tonic} {self.key_mode}",
            "time_signature": f"{self.time_num}/{self.time_den}",
            "tempo_bpm": round(self.tempo_bpm, 1),
            "pickup_beats": round(self.pickup_beats, 3),
            "stanza_beats": round(self.stanza_beats, 3),
            "stanza_bars": round(self.stanza_beats / max(0.5, self.beats_per_bar), 2),
            "melody_note_count": len(pitched),
            "melody_range": {
                "min_midi": min(pitches),
                "max_midi": max(pitches),
            },
            "chord_count": len(self.harmonies),
        }


def _parse_chord_symbol_text(symbol: str, default_root_pc: int) -> Tuple[int, int, List[int], str]:
    """Parse chord labels like 'G', 'D7', 'Em', 'G/D', 'Cmaj7', 'F#m7' into pitch classes."""
    clean = str(symbol or "").strip()
    m = re.match(r"^([A-G])([#b]?)(.*?)(?:/([A-G][#b]?))?$", clean)
    if not m:
        return default_root_pc, default_root_pc, [
            default_root_pc,
            (default_root_pc + 4) % 12,
            (default_root_pc + 7) % 12,
        ], clean or "I"
    root_name = m.group(1) + m.group(2)
    qual = (m.group(3) or "").lower()
    slash = m.group(4)

    root_pc = NOTE_PC_MAP.get(root_name, default_root_pc)
    bass_pc = NOTE_PC_MAP.get(slash, root_pc) if slash else root_pc

    if "dim" in qual:
        intervals = [0, 3, 6]
    elif "aug" in qual or "+" in qual:
        intervals = [0, 4, 8]
    elif "sus4" in qual:
        intervals = [0, 5, 7]
    elif "sus2" in qual:
        intervals = [0, 2, 7]
    elif qual.startswith("m") and not qual.startswith("maj"):
        intervals = [0, 3, 7]
    else:
        intervals = [0, 4, 7]

    if "maj7" in qual:
        intervals.append(11)
    elif "7" in qual:
        intervals.append(10)
    elif "add9" in qual or "9" in qual:
        intervals.append(2)

    pcs = [(root_pc + iv) % 12 for iv in intervals]
    return root_pc, bass_pc, pcs, clean


def _diatonic_harmonize_pitch(
    melody_pc: int,
    tonic_pc: int,
    mode: str,
    prev_root_pc: Optional[int],
    is_final_cadence: bool = False,
) -> Tuple[int, int, List[int], str]:
    """Infer warm traditional worship diatonic chord for a melody pitch class."""
    rel = (melody_pc - tonic_pc) % 12
    pc_names = PC_NAME_SHARP

    if is_final_cadence and rel in (0, 4, 7):
        root = tonic_pc
        pcs = [root, (root + 4 if mode == "major" else root + 3) % 12, (root + 7) % 12]
        return root, root, pcs, pc_names[root] + ("" if mode == "major" else "m")

    if mode == "major":
        # Degree-based traditional hymn harmonization (I, IV, V, vi, ii)
        candidates = {
            0: [(0, [0, 4, 7], ""), (5, [5, 9, 0], "")],           # I or IV
            2: [(7, [7, 11, 2], ""), (2, [2, 5, 9], "m")],        # V or ii
            4: [(0, [0, 4, 7], ""), (9, [9, 0, 4], "m")],         # I or vi
            5: [(5, [5, 9, 0], ""), (2, [2, 5, 9], "m")],         # IV or ii
            7: [(0, [0, 4, 7], ""), (7, [7, 11, 2], "")],         # I or V
            9: [(5, [5, 9, 0], ""), (9, [9, 0, 4], "m")],         # IV or vi
            11: [(7, [7, 11, 2], ""), (4, [4, 7, 11], "m")],      # V or iii
        }
    else:
        candidates = {
            0: [(0, [0, 3, 7], "m"), (5, [5, 8, 0], "m")],
            2: [(7, [7, 11, 2], ""), (10, [10, 2, 5], "")],
            3: [(0, [0, 3, 7], "m"), (3, [3, 7, 10], "")],
            5: [(5, [5, 8, 0], "m"), (10, [10, 2, 5], "")],
            7: [(0, [0, 3, 7], "m"), (7, [7, 11, 2], "")],
            8: [(5, [5, 8, 0], "m"), (8, [8, 0, 3], "")],
            10: [(10, [10, 2, 5], ""), (3, [3, 7, 10], "")],
            11: [(7, [7, 11, 2], ""), (7, [7, 11, 2], "")],
        }

    opts = candidates.get(rel, [(0, [0, 4, 7], "")])
    chosen = opts[0]
    if prev_root_pc is not None and len(opts) > 1:
        # Prefer smooth harmonic continuity when reasonable
        for opt in opts:
            if (tonic_pc + opt[0]) % 12 == prev_root_pc:
                chosen = opt
                break

    root = (tonic_pc + chosen[0]) % 12
    pcs = [(tonic_pc + iv) % 12 for iv in chosen[1]]
    label = f"{pc_names[root]}{chosen[2]}"
    return root, root, pcs, label


def _merge_tied_melody_events(raw_events: List[Tuple[float, float, int, bool, bool]]) -> List[Tuple[float, float, int, bool]]:
    """Merge tied notes cleanly so long sustained notes remain intact and never re-attack."""
    merged: List[Tuple[float, float, int, bool]] = []
    for onset, dur, midi, is_rest, tie_cont in raw_events:
        if dur <= 1e-4:
            continue
        if (
            tie_cont
            and merged
            and not is_rest
            and not merged[-1][3]
            and merged[-1][2] == midi
            and abs((merged[-1][0] + merged[-1][1]) - onset) < 0.08
        ):
            prev_onset, prev_dur, prev_midi, _ = merged[-1]
            merged[-1] = (prev_onset, prev_dur + dur, prev_midi, False)
        else:
            merged.append((onset, dur, midi, is_rest))
    return merged


def _extract_top_melody_from_score(score: music21.stream.Score) -> Tuple[List[Tuple[float, float, int, bool]], List[Tuple[float, float, List[int]]]]:
    """Extract the highest melodic line and all simultaneous chordal pitches across all parts."""
    parts = list(score.parts) if score.parts else [score]

    # Collect all pitched notes across all parts for harmonic context
    all_notes_by_onset: Dict[int, List[int]] = {}
    for part in parts:
        for elem in part.flatten().notes:
            q_onset = int(round(float(elem.offset) * 16))
            pitches = [p.midi for p in elem.pitches] if isinstance(elem, m21_chord.Chord) else [elem.pitch.midi]
            all_notes_by_onset.setdefault(q_onset, []).extend(pitches)

    harmonic_slices: List[Tuple[float, float, List[int]]] = []
    sorted_q = sorted(all_notes_by_onset.keys())
    for idx, q in enumerate(sorted_q):
        onset = q / 16.0
        next_onset = (sorted_q[idx + 1] / 16.0) if idx + 1 < len(sorted_q) else onset + 1.0
        harmonic_slices.append((onset, max(0.25, next_onset - onset), sorted(set(all_notes_by_onset[q]))))

    # Choose the primary melody part: highest average pitch among parts with sufficient notes
    best_part = parts[0]
    best_score = -1e9
    for part in parts:
        pitches = []
        for elem in part.flatten().notes:
            if isinstance(elem, m21_chord.Chord):
                pitches.append(max(p.midi for p in elem.pitches))
            else:
                pitches.append(elem.pitch.midi)
        if not pitches:
            continue
        avg_p = sum(pitches) / len(pitches)
        if avg_p > best_score:
            best_score = avg_p
            best_part = part

    # Prefer Voice 1 (soprano) if the top part has multiple voices
    flat_part = best_part.flatten()
    voices = list(best_part.recurse().getElementsByClass(music21.stream.Voice))
    voice_1_notes: List[Tuple[float, float, int, bool, bool]] = []

    if voices:
        # Group notes by voice id; pick voice with highest average pitch
        voice_buckets: Dict[str, List[Tuple[float, float, int, bool, bool]]] = {}
        for m in best_part.getElementsByClass(music21.stream.Measure):
            m_offset = float(m.offset)
            m_voices = list(m.voices)
            if m_voices:
                for v in m_voices:
                    vid = str(v.id or "1")
                    for el in v.notesAndRests:
                        onset = m_offset + float(el.offset)
                        dur = float(el.quarterLength)
                        if isinstance(el, m21_note.Rest):
                            voice_buckets.setdefault(vid, []).append((onset, dur, 0, True, False))
                        elif isinstance(el, m21_chord.Chord):
                            top_midi = max(p.midi for p in el.pitches)
                            t_cont = el.tie is not None and el.tie.type in ("stop", "continue")
                            voice_buckets.setdefault(vid, []).append((onset, dur, top_midi, False, t_cont))
                        else:
                            t_cont = el.tie is not None and el.tie.type in ("stop", "continue")
                            voice_buckets.setdefault(vid, []).append((onset, dur, el.pitch.midi, False, t_cont))
            else:
                for el in m.notesAndRests:
                    onset = m_offset + float(el.offset)
                    dur = float(el.quarterLength)
                    if isinstance(el, m21_note.Rest):
                        voice_buckets.setdefault("1", []).append((onset, dur, 0, True, False))
                    elif isinstance(el, m21_chord.Chord):
                        top_midi = max(p.midi for p in el.pitches)
                        t_cont = el.tie is not None and el.tie.type in ("stop", "continue")
                        voice_buckets.setdefault("1", []).append((onset, dur, top_midi, False, t_cont))
                    else:
                        t_cont = el.tie is not None and el.tie.type in ("stop", "continue")
                        voice_buckets.setdefault("1", []).append((onset, dur, el.pitch.midi, False, t_cont))

        if voice_buckets:
            def _bucket_avg(items):
                ps = [it[2] for it in items if not it[3]]
                return (sum(ps) / len(ps)) if ps else -1.0

            best_vid = max(voice_buckets.keys(), key=lambda k: (_bucket_avg(voice_buckets[k]), len(voice_buckets[k])))
            voice_1_notes = sorted(voice_buckets[best_vid], key=lambda x: x[0])

    if not voice_1_notes:
        # Flatten top notes by onset (resolving simultaneous chord notes to top pitch)
        by_onset: Dict[int, Tuple[float, float, int, bool, bool]] = {}
        for el in flat_part.notesAndRests:
            onset = float(el.offset)
            dur = float(el.quarterLength)
            if dur <= 1e-4:
                continue
            q = int(round(onset * 16))
            if isinstance(el, m21_note.Rest):
                if q not in by_onset:
                    by_onset[q] = (onset, dur, 0, True, False)
            elif isinstance(el, m21_chord.Chord):
                top_midi = max(p.midi for p in el.pitches)
                t_cont = el.tie is not None and el.tie.type in ("stop", "continue")
                if q not in by_onset or by_onset[q][3] or top_midi > by_onset[q][2]:
                    by_onset[q] = (onset, dur, top_midi, False, t_cont)
            else:
                t_cont = el.tie is not None and el.tie.type in ("stop", "continue")
                if q not in by_onset or by_onset[q][3] or el.pitch.midi > by_onset[q][2]:
                    by_onset[q] = (onset, dur, el.pitch.midi, False, t_cont)
        voice_1_notes = [by_onset[k] for k in sorted(by_onset.keys())]

    return _merge_tied_melody_events(voice_1_notes), harmonic_slices


def parse_score_file(file_path: str | Path, copyright_status: str = "verified_user_input") -> ParsedPiece:
    """Parse a MusicXML (.musicxml, .xml, .mxl) or MIDI (.mid, .midi) file into a ParsedPiece."""
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"Score file not found: {path}")

    ext = path.suffix.lower()
    raw_xml = path.read_text(encoding="utf-8", errors="ignore") if ext in (".xml", ".musicxml") else None

    score = music21.converter.parse(str(path))
    if not isinstance(score, music21.stream.Score):
        wrapper = music21.stream.Score()
        wrapper.insert(0, score)
        score = wrapper

    # Metadata
    title = (score.metadata.title if score.metadata and score.metadata.title else path.stem).strip()
    composer = (
        score.metadata.composer
        if score.metadata and score.metadata.composer
        else "Public Domain / User Input"
    ).strip()

    # Time signature
    ts_elems = list(score.flatten().getElementsByClass(m21_meter.TimeSignature))
    if ts_elems:
        time_num = int(ts_elems[0].numerator)
        time_den = int(ts_elems[0].denominator)
        beats_per_bar = float(ts_elems[0].barDuration.quarterLength)
    else:
        time_num, time_den, beats_per_bar = 4, 4, 4.0

    # Key signature & mode
    ks_elems = list(score.flatten().getElementsByClass(m21_key.KeySignature))
    analyzed_key = None
    try:
        analyzed_key = score.analyze("key")
    except Exception:
        analyzed_key = None

    if ks_elems:
        ks = ks_elems[0]
        key_fifths = int(ks.sharps)
        if analyzed_key is not None and analyzed_key.sharps == key_fifths:
            key_tonic = analyzed_key.tonic.name.replace("-", "b")
            key_mode = analyzed_key.mode
        else:
            k_obj = ks.asKey("major")
            key_tonic = k_obj.tonic.name.replace("-", "b")
            key_mode = "major"
    elif analyzed_key is not None:
        key_tonic = analyzed_key.tonic.name.replace("-", "b")
        key_mode = analyzed_key.mode
        key_fifths = int(analyzed_key.sharps)
    else:
        key_tonic, key_mode, key_fifths = "C", "major", 0

    key_tonic_pc = NOTE_PC_MAP.get(key_tonic, 0)

    # Tempo
    mm_elems = list(score.flatten().getElementsByClass(m21_tempo.MetronomeMark))
    tempo_bpm = 76.0
    for mm in mm_elems:
        if mm.number:
            tempo_bpm = float(mm.number)
            break
    tempo_bpm = max(48.0, min(144.0, tempo_bpm))

    # Detect pickup (anacrusis) from first measure duration
    pickup_beats = 0.0
    first_measures = list(score.parts[0].getElementsByClass(music21.stream.Measure)) if score.parts else []
    if first_measures:
        m0_dur = float(first_measures[0].barDurationProportion() * beats_per_bar)
        if 0.25 <= m0_dur < beats_per_bar - 0.1:
            pickup_beats = round(m0_dur, 3)

    # Extract top melody + vertical slices
    raw_melody, harmonic_slices = _extract_top_melody_from_score(score)
    if not raw_melody:
        raise ValueError("No melodic notes could be extracted from the input file.")

    # Normalize start offset to 0.0
    min_onset = min(ev[0] for ev in raw_melody)
    if min_onset > 0:
        raw_melody = [(o - min_onset, d, m, r) for (o, d, m, r) in raw_melody]
        harmonic_slices = [(max(0.0, o - min_onset), d, ps) for (o, d, ps) in harmonic_slices]

    # Compute exact stanza length (round up to complete bar boundary including pickup)
    last_end = max(o + d for (o, d, _, _) in raw_melody)
    bars_after_pickup = max(1, round((last_end - pickup_beats) / beats_per_bar))
    stanza_beats = pickup_beats + bars_after_pickup * beats_per_bar
    if stanza_beats < last_end - 0.05:
        stanza_beats += beats_per_bar

    # Extract explicit MusicXML <harmony> chord symbols if available
    explicit_chords: List[Tuple[float, int, int, List[int], str]] = []
    for cs in score.flatten().getElementsByClass(m21_harmony.ChordSymbol):
        onset = max(0.0, float(cs.offset) - min_onset)
        fig = str(cs.figure or "").strip()
        if not fig:
            continue
        root_pc, bass_pc, pcs, lbl = _parse_chord_symbol_text(fig, key_tonic_pc)
        explicit_chords.append((onset, root_pc, bass_pc, pcs, lbl))
    explicit_chords.sort(key=lambda x: x[0])

    # Build continuous HarmonySpan timeline across stanza
    harmonies: List[HarmonySpan] = []
    if explicit_chords:
        for idx, (onset, root_pc, bass_pc, pcs, lbl) in enumerate(explicit_chords):
            next_o = explicit_chords[idx + 1][0] if idx + 1 < len(explicit_chords) else stanza_beats
            dur = max(0.25, next_o - onset)
            harmonies.append(
                HarmonySpan(
                    onset=onset,
                    duration=dur,
                    root_pc=root_pc,
                    bass_pc=bass_pc,
                    chord_pcs=pcs,
                    label=lbl,
                )
            )
    else:
        # Infer chords per bar or half-bar from vertical slices + melody
        prev_root: Optional[int] = None
        step_beats = beats_per_bar
        cursor = 0.0
        if pickup_beats > 0:
            # Pickup bar uses tonic harmony
            p_root = key_tonic_pc
            p_pcs = [p_root, (p_root + (4 if key_mode == "major" else 3)) % 12, (p_root + 7) % 12]
            harmonies.append(
                HarmonySpan(
                    onset=0.0,
                    duration=pickup_beats,
                    root_pc=p_root,
                    bass_pc=p_root,
                    chord_pcs=p_pcs,
                    label=PC_NAME_SHARP[p_root] + ("" if key_mode == "major" else "m"),
                )
            )
            cursor = pickup_beats
            prev_root = p_root

        while cursor < stanza_beats - 1e-4:
            span_end = min(stanza_beats, cursor + step_beats)
            is_last = span_end >= stanza_beats - 0.1

            # Check simultaneous notes inside this bar from SATB/piano parts
            bar_pitches: List[int] = []
            for so, sd, ps in harmonic_slices:
                if so >= cursor - 0.05 and so < span_end - 0.05:
                    bar_pitches.extend(ps)

            if len(set(p % 12 for p in bar_pitches)) >= 3:
                bass_midi = min(bar_pitches)
                c_obj = m21_chord.Chord(sorted(set(bar_pitches))[:6])
                root_pc = int(c_obj.root().pitchClass)
                bass_pc = bass_midi % 12
                unique_pcs = []
                for p in [root_pc] + [n % 12 for n in sorted(set(bar_pitches))]:
                    if p not in unique_pcs:
                        unique_pcs.append(p)
                harmonies.append(
                    HarmonySpan(
                        onset=cursor,
                        duration=span_end - cursor,
                        root_pc=root_pc,
                        bass_pc=bass_pc,
                        chord_pcs=unique_pcs[:4],
                        label=PC_NAME_SHARP[root_pc],
                    )
                )
                prev_root = root_pc
            else:
                # Harmonize from melody note on downbeat of bar
                mel_in_bar = [ev for ev in raw_melody if not ev[3] and ev[0] >= cursor - 0.05 and ev[0] < span_end - 0.05]
                mel_pc = (mel_in_bar[0][2] % 12) if mel_in_bar else key_tonic_pc
                root_pc, bass_pc, pcs, lbl = _diatonic_harmonize_pitch(
                    mel_pc, key_tonic_pc, key_mode, prev_root, is_final_cadence=is_last
                )
                harmonies.append(
                    HarmonySpan(
                        onset=cursor,
                        duration=span_end - cursor,
                        root_pc=root_pc,
                        bass_pc=bass_pc,
                        chord_pcs=pcs,
                        label=lbl,
                    )
                )
                prev_root = root_pc
            cursor = span_end

    # Attach active harmony to each melody note
    def _lookup_harmony(t: float) -> HarmonySpan:
        active = harmonies[0]
        for h in harmonies:
            if h.onset <= t + 0.03:
                active = h
            else:
                break
        return active

    melody_notes: List[MelodyNote] = []
    for onset, dur, midi, is_rest in raw_melody:
        h = _lookup_harmony(onset)
        measure_num = 0 if (pickup_beats > 0 and onset < pickup_beats - 0.02) else (
            int((max(0.0, onset - pickup_beats) + 1e-4) // beats_per_bar) + 1
        )
        melody_notes.append(
            MelodyNote(
                onset=round(onset, 4),
                duration=round(dur, 4),
                midi=midi,
                is_rest=is_rest,
                chord_root_pc=h.root_pc,
                chord_bass_pc=h.bass_pc,
                chord_pcs=list(h.chord_pcs),
                chord_label=h.label,
                measure_num=measure_num,
            )
        )

    return ParsedPiece(
        title=title,
        composer=composer,
        copyright_status=copyright_status,
        source_format="musicxml" if ext in (".xml", ".musicxml", ".mxl") else "midi",
        key_tonic=key_tonic,
        key_tonic_pc=key_tonic_pc,
        key_mode=key_mode,
        key_fifths=key_fifths,
        time_num=time_num,
        time_den=time_den,
        beats_per_bar=beats_per_bar,
        pickup_beats=pickup_beats,
        tempo_bpm=tempo_bpm,
        stanza_beats=round(stanza_beats, 4),
        melody=melody_notes,
        harmonies=harmonies,
        raw_musicxml=raw_xml,
    )


def parse_direct_melody_text(
    melody_text: str,
    title: str = "Direct Melody Worship",
    key_name: str = "G",
    time_sig: str = "3/4",
    tempo_bpm: float = 74.0,
) -> ParsedPiece:
    """Parse user-entered direct melody notation into a ParsedPiece.

    Format example:
      D4:1 G4:2 B4:0.5 G4:0.5 B4:2 A4:1 G4:2 E4:1 D4:2
      (Use R:1 for a 1-beat rest; optional | barlines are ignored.)
    """
    m_ts = re.match(r"^(\d+)\s*/\s*(\d+)$", str(time_sig).strip())
    time_num = int(m_ts.group(1)) if m_ts else 4
    time_den = int(m_ts.group(2)) if m_ts else 4
    beats_per_bar = time_num * (4.0 / time_den)

    clean_key = str(key_name or "G").strip()
    key_mode = "minor" if clean_key.lower().endswith("m") else "major"
    key_tonic = clean_key[:-1] if key_mode == "minor" else clean_key
    key_tonic_pc = NOTE_PC_MAP.get(key_tonic, 7)

    try:
        k_obj = m21_key.Key(key_tonic.replace("b", "-"), key_mode)
        key_fifths = int(k_obj.sharps)
    except Exception:
        key_fifths = 0

    tokens = re.findall(r"([A-Ga-g][#b]?\d|R)\s*(?::\s*(\d+(?:\.\d+)?))?", melody_text)
    if not tokens:
        raise ValueError("직접 입력 멜로디에서 유효한 음표를 찾지 못했습니다. 예: D4:1 G4:2 B4:0.5 G4:0.5")

    cursor = 0.0
    raw_melody: List[Tuple[float, float, int, bool]] = []
    for pitch_tok, dur_str in tokens:
        dur = max(0.25, float(dur_str)) if dur_str else 1.0
        if pitch_tok.upper() == "R":
            raw_melody.append((cursor, dur, 0, True))
        else:
            p = m21_pitch.Pitch(pitch_tok.replace("b", "-"))
            raw_melody.append((cursor, dur, int(p.midi), False))
        cursor += dur

    total_bars = max(1, int((cursor + beats_per_bar - 0.01) // beats_per_bar))
    stanza_beats = total_bars * beats_per_bar

    # Auto-harmonize bar by bar
    harmonies: List[HarmonySpan] = []
    prev_root: Optional[int] = None
    bar_cursor = 0.0
    while bar_cursor < stanza_beats - 1e-4:
        bar_end = min(stanza_beats, bar_cursor + beats_per_bar)
        is_last = bar_end >= stanza_beats - 0.1
        mel_in_bar = [ev for ev in raw_melody if not ev[3] and ev[0] >= bar_cursor - 0.05 and ev[0] < bar_end - 0.05]
        mel_pc = (mel_in_bar[0][2] % 12) if mel_in_bar else key_tonic_pc
        root_pc, bass_pc, pcs, lbl = _diatonic_harmonize_pitch(
            mel_pc, key_tonic_pc, key_mode, prev_root, is_final_cadence=is_last
        )
        harmonies.append(
            HarmonySpan(
                onset=bar_cursor,
                duration=bar_end - bar_cursor,
                root_pc=root_pc,
                bass_pc=bass_pc,
                chord_pcs=pcs,
                label=lbl,
            )
        )
        prev_root = root_pc
        bar_cursor = bar_end

    def _lookup(t: float) -> HarmonySpan:
        active = harmonies[0]
        for h in harmonies:
            if h.onset <= t + 0.03:
                active = h
            else:
                break
        return active

    melody_notes: List[MelodyNote] = []
    for onset, dur, midi, is_rest in raw_melody:
        h = _lookup(onset)
        measure_num = int((onset + 1e-4) // beats_per_bar) + 1
        melody_notes.append(
            MelodyNote(
                onset=round(onset, 4),
                duration=round(dur, 4),
                midi=midi,
                is_rest=is_rest,
                chord_root_pc=h.root_pc,
                chord_bass_pc=h.bass_pc,
                chord_pcs=list(h.chord_pcs),
                chord_label=h.label,
                measure_num=measure_num,
            )
        )

    return ParsedPiece(
        title=title,
        composer="User Direct Melody",
        copyright_status="user_original_or_verified_pd",
        source_format="direct_melody",
        key_tonic=key_tonic,
        key_tonic_pc=key_tonic_pc,
        key_mode=key_mode,
        key_fifths=key_fifths,
        time_num=time_num,
        time_den=time_den,
        beats_per_bar=beats_per_bar,
        pickup_beats=0.0,
        tempo_bpm=float(tempo_bpm),
        stanza_beats=round(stanza_beats, 4),
        melody=melody_notes,
        harmonies=harmonies,
        raw_musicxml=None,
    )
