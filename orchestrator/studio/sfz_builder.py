"""SFZ Instrument Map Builder for CC0 VSCO-2 Community Edition Studio Samples.

Scans `orchestrator/samples/vsco2_ce` and generates verified, concert-pitch-accurate
standard `.sfz` files in `orchestrator/samples/sfz/` covering:
- Strings: Violin Section (Sustain, Spiccato, Tremolo), Solo Violin, Viola Section (Sustain, Spiccato),
           Cello Section (Sustain, Spiccato), Contrabass, Concert Harp
- Brass:   French Horn (Sustain, Staccato), Trumpet (Sustain, Staccato),
           Tenor Trombone (Sustain, Staccato), Bass Trombone / Tuba
- Winds:   Concert Flute (Expressive Vibrato)
- Perc:    Timpani (Multi-velocity Hits + Real Studio Rolls), Concert Bass Drum (Gran Cassa, 7 vel x 2 RR),
           Orchestral Cymbals (Suspended Swells Short/Med/Long, Piatti Crashes, Tam-Tam Gong)
"""

from __future__ import annotations

from pathlib import Path
import re
from typing import Dict, List, Optional, Tuple


NOTE_TO_SEMITONE = {
    "C": 0,
    "C#": 1,
    "DB": 1,
    "D": 2,
    "D#": 3,
    "EB": 3,
    "E": 4,
    "F": 5,
    "F#": 6,
    "GB": 6,
    "G": 7,
    "G#": 8,
    "AB": 8,
    "A": 9,
    "A#": 10,
    "BB": 10,
    "B": 11,
}

# Verified via acoustic FFT/autocorrelation pitch analysis of VSCO-2-CE WAVs:
# Most VSCO-2-CE folders use C3=60 (need +12), while Solo Violin & Harp use C4=60 (0 shift).
PITCH_REGEX = re.compile(r"(?:^|[_\-])([A-G][#b]?)(-?\d)(?:[_\-.]|$)", re.IGNORECASE)
VEL_NUM_REGEX = re.compile(r"[_\-]v(\d+)", re.IGNORECASE)
VEL_DYN_REGEX = re.compile(r"[_\-](ppp|pp|p|mp|mf|f|ff|fff)(?:[_\-.]|$)", re.IGNORECASE)
RR_REGEX = re.compile(r"[_\-]rr(\d+)", re.IGNORECASE)

DYN_RANK = {"ppp": 1, "pp": 2, "p": 3, "mp": 4, "mf": 5, "f": 6, "ff": 7, "fff": 8}


def _parse_sample_meta(filename: str, octave_shift: int) -> Optional[Tuple[int, int, int]]:
    """Return (concert_midi, vel_rank, rr_idx) from a VSCO-2-CE WAV filename."""
    m_p = PITCH_REGEX.search(filename)
    if not m_p:
        return None
    note_str = m_p.group(1).upper()
    octv = int(m_p.group(2))
    semitone = NOTE_TO_SEMITONE.get(note_str)
    if semitone is None:
        return None
    # Scientific C4 = 60 -> (octv + 1) * 12 + semitone; apply verified folder octave shift
    midi = (octv + 1) * 12 + semitone + octave_shift * 12

    m_v = VEL_NUM_REGEX.search(filename)
    if m_v:
        vel_rank = int(m_v.group(1))
    else:
        m_d = VEL_DYN_REGEX.search(filename)
        vel_rank = DYN_RANK.get(m_d.group(1).lower(), 2) if m_d else 2

    m_rr = RR_REGEX.search(filename)
    rr_idx = int(m_rr.group(1)) if m_rr else 1
    return midi, vel_rank, rr_idx


def _write_pitched_sfz(
    sfz_path: Path,
    sample_dir: Path,
    sfz_base: Path,
    octave_shift: int,
    attack_sec: float,
    release_sec: float,
    min_key: int,
    max_key: int,
    loop_mode: str = "no_loop",
    extra_group_opcodes: Optional[Dict[str, str]] = None,
    filename_filter: Optional[str] = None,
) -> int:
    """Build a multi-velocity, round-robin pitched SFZ file from a folder of WAVs."""
    wavs = sorted(sample_dir.glob("*.wav"))
    if filename_filter:
        wavs = [w for w in wavs if filename_filter.lower() in w.name.lower()]

    # Group by (midi -> vel_rank -> [wav_paths])
    by_pitch: Dict[int, Dict[int, List[Path]]] = {}
    for w in wavs:
        meta = _parse_sample_meta(w.name, octave_shift)
        if not meta:
            continue
        midi, vrank, _ = meta
        if midi < 12 or midi > 115:
            continue
        by_pitch.setdefault(midi, {}).setdefault(vrank, []).append(w)

    sorted_pitches = sorted(by_pitch.keys())
    if not sorted_pitches:
        return 0

    lines = [
        f"// Auto-generated SFZ for {sfz_path.stem} (VSCO-2-CE CC0 Public Domain)",
        "<group>",
        f"ampeg_attack={attack_sec:.4f}",
        f"ampeg_release={release_sec:.4f}",
        f"loop_mode={loop_mode}",
    ]
    if extra_group_opcodes:
        for k, v in extra_group_opcodes.items():
            lines.append(f"{k}={v}")
    lines.append("")

    region_count = 0
    for idx, p in enumerate(sorted_pitches):
        lo = min_key if idx == 0 else (sorted_pitches[idx - 1] + p) // 2 + 1
        hi = max_key if idx == len(sorted_pitches) - 1 else (p + sorted_pitches[idx + 1]) // 2
        lo = max(min_key, min(lo, p))
        hi = min(max_key, max(hi, p))

        vel_map = by_pitch[p]
        vranks = sorted(vel_map.keys())
        n_v = len(vranks)

        for vi, vr in enumerate(vranks):
            lovel = 1 if vi == 0 else int(round((vi / n_v) * 127)) + 1
            hivel = 127 if vi == n_v - 1 else int(round(((vi + 1) / n_v) * 127))
            rr_files = sorted(vel_map[vr])
            n_rr = len(rr_files)
            for ri, wf in enumerate(rr_files):
                rel = wf.relative_to(sfz_base).as_posix()
                seq_ops = f" seq_length={n_rr} seq_position={ri + 1}" if n_rr > 1 else ""
                lines.append(
                    f"<region> sample=../{rel} pitch_keycenter={p} lokey={lo} hikey={hi} lovel={lovel} hivel={hivel}{seq_ops}"
                )
                region_count += 1

    sfz_path.parent.mkdir(parents=True, exist_ok=True)
    sfz_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return region_count


def _write_timpani_sfzs(vsco_root: Path, sfz_dir: Path, samples_root: Path) -> Tuple[int, int]:
    """Build tuned Timpani Hits SFZ and Real Studio Timpani Rolls SFZ."""
    # Measured VSCO-2-CE Timpani 1..5 pitches (kettle fundamentals):
    # Timpani1 (~F2, 41), Timpani2 (~A2, 45), Timpani3 (~C3, 48), Timpani4 (~D3, 50), Timpani5 (~F3, 53)
    kettle_pitches = {1: 41, 2: 45, 3: 48, 4: 50, 5: 53}
    timp_dir = vsco_root / "Percussion" / "Timpani"

    # 1. Timpani Hits
    hit_lines = [
        "// VSCO-2-CE CC0 Orchestral Timpani Hits",
        "<group>",
        "ampeg_attack=0.0020",
        "ampeg_release=2.6000",
        "loop_mode=one_shot",
        "",
    ]
    hit_count = 0
    k_keys = sorted(kettle_pitches.keys())
    for idx, k in enumerate(k_keys):
        p = kettle_pitches[k]
        lo = 34 if idx == 0 else (kettle_pitches[k_keys[idx - 1]] + p) // 2 + 1
        hi = 60 if idx == len(k_keys) - 1 else (p + kettle_pitches[k_keys[idx + 1]]) // 2
        files = sorted(timp_dir.glob(f"Timpani{k}_Hit_*.wav"))
        by_v: Dict[int, List[Path]] = {}
        for f in files:
            m_v = VEL_NUM_REGEX.search(f.name)
            vr = int(m_v.group(1)) if m_v else 2
            by_v.setdefault(vr, []).append(f)
        vranks = sorted(by_v.keys())
        for vi, vr in enumerate(vranks):
            lovel = 1 if vi == 0 else int(round((vi / len(vranks)) * 127)) + 1
            hivel = 127 if vi == len(vranks) - 1 else int(round(((vi + 1) / len(vranks)) * 127))
            rrs = sorted(by_v[vr])
            for ri, wf in enumerate(rrs):
                rel = wf.relative_to(samples_root).as_posix()
                seq = f" seq_length={len(rrs)} seq_position={ri + 1}" if len(rrs) > 1 else ""
                hit_lines.append(
                    f"<region> sample=../{rel} pitch_keycenter={p} lokey={lo} hikey={hi} lovel={lovel} hivel={hivel}{seq}"
                )
                hit_count += 1
    (sfz_dir / "timpani_hits.sfz").write_text("\n".join(hit_lines) + "\n", encoding="utf-8")

    # 2. Timpani Real Rolls
    roll_dir = timp_dir / "Rolls"
    roll_lines = [
        "// VSCO-2-CE CC0 Real Studio Timpani Rolls",
        "<group>",
        "ampeg_attack=0.0600",
        "ampeg_release=0.8500",
        "loop_mode=no_loop",
        "",
    ]
    roll_count = 0
    for idx, k in enumerate(k_keys):
        p = kettle_pitches[k]
        lo = 34 if idx == 0 else (kettle_pitches[k_keys[idx - 1]] + p) // 2 + 1
        hi = 60 if idx == len(k_keys) - 1 else (p + kettle_pitches[k_keys[idx + 1]]) // 2
        files = sorted(roll_dir.glob(f"Timpani{k}_Roll_*.wav"))
        if not files:
            continue
        by_v: Dict[int, List[Path]] = {}
        for f in files:
            m_v = VEL_NUM_REGEX.search(f.name)
            vr = int(m_v.group(1)) if m_v else 3
            by_v.setdefault(vr, []).append(f)
        vranks = sorted(by_v.keys())
        for vi, vr in enumerate(vranks):
            lovel = 1 if vi == 0 else int(round((vi / len(vranks)) * 127)) + 1
            hivel = 127 if vi == len(vranks) - 1 else int(round(((vi + 1) / len(vranks)) * 127))
            for wf in by_v[vr]:
                rel = wf.relative_to(samples_root).as_posix()
                roll_lines.append(
                    f"<region> sample=../{rel} pitch_keycenter={p} lokey={lo} hikey={hi} lovel={lovel} hivel={hivel}"
                )
                roll_count += 1
    (sfz_dir / "timpani_rolls.sfz").write_text("\n".join(roll_lines) + "\n", encoding="utf-8")
    return hit_count, roll_count


def _write_percussion_impact_sfzs(vsco_root: Path, sfz_dir: Path, samples_root: Path) -> Tuple[int, int]:
    """Build Gran Cassa (Concert Bass Drum, 7 vel x 2 RR) and Cymbals (Swells, Crashes, Tam-Tam) SFZs."""
    perc_dir = vsco_root / "Percussion"

    # 1. Concert Bass Drum / Gran Cassa (all keys map to unpitched cinematic bass drum, 7 velocity layers x 2 RR)
    bd_files = sorted(perc_dir.glob("BDrumNewhit_v*_Sum.wav"))
    by_v: Dict[int, List[Path]] = {}
    for f in bd_files:
        m_v = VEL_NUM_REGEX.search(f.name)
        vr = int(m_v.group(1)) if m_v else 4
        by_v.setdefault(vr, []).append(f)

    bd_lines = [
        "// VSCO-2-CE CC0 Concert Bass Drum (Gran Cassa) - 7 Velocity Layers x 2 Round-Robins",
        "<group>",
        "ampeg_attack=0.0010",
        "ampeg_release=3.5000",
        "loop_mode=one_shot",
        "",
    ]
    bd_count = 0
    vranks = sorted(by_v.keys())
    for vi, vr in enumerate(vranks):
        lovel = 1 if vi == 0 else int(round((vi / len(vranks)) * 127)) + 1
        hivel = 127 if vi == len(vranks) - 1 else int(round(((vi + 1) / len(vranks)) * 127))
        rrs = sorted(by_v[vr])
        for ri, wf in enumerate(rrs):
            rel = wf.relative_to(samples_root).as_posix()
            seq = f" seq_length={len(rrs)} seq_position={ri + 1}" if len(rrs) > 1 else ""
            bd_lines.append(
                f"<region> sample=../{rel} pitch_keycenter=36 lokey=24 hikey=60 lovel={lovel} hivel={hivel}{seq}"
            )
            bd_count += 1
    (sfz_dir / "gran_cassa.sfz").write_text("\n".join(bd_lines) + "\n", encoding="utf-8")

    # 2. Cymbals & Gong:
    #    MIDI 60 = Suspended Cymbal Swell (Short)
    #    MIDI 62 = Suspended Cymbal Swell (Median)
    #    MIDI 64 = Suspended Cymbal Swell (Long)
    #    MIDI 67 = Piatti Crash Cymbal (pp/mp/mf/ff x 2 RR)
    #    MIDI 69 = Tam-Tam / Gong (p/mf/f/fff)
    cym_lines = [
        "// VSCO-2-CE CC0 Suspended Cymbal Swells, Piatti Crash Cymbals & Tam-Tam Gong",
        "<group>",
        "ampeg_attack=0.0020",
        "ampeg_release=5.0000",
        "loop_mode=one_shot",
        "",
    ]
    cym_count = 0
    swell_map = [
        (60, "susCymb1-cresc-Short_v1.wav"),
        (62, "susCymb1-cresc-Median_v1.wav"),
        (64, "susCymb1-cresc-Long_v1.wav"),
    ]
    for key_num, fname in swell_map:
        wf = perc_dir / fname
        if wf.exists():
            rel = wf.relative_to(samples_root).as_posix()
            cym_lines.append(f"<region> sample=../{rel} pitch_keycenter={key_num} lokey={key_num} hikey={key_num} lovel=1 hivel=127")
            cym_count += 1

    # Piatti Crashes on MIDI 67
    crash_layers = [
        ("pp", 1, 45),
        ("mp", 46, 76),
        ("mf", 77, 102),
        ("ff", 103, 127),
    ]
    for dyn, lo_v, hi_v in crash_layers:
        rrs = sorted(perc_dir.glob(f"cymbal-crash1_{dyn}_rr*.wav"))
        for ri, wf in enumerate(rrs):
            rel = wf.relative_to(samples_root).as_posix()
            seq = f" seq_length={len(rrs)} seq_position={ri + 1}" if len(rrs) > 1 else ""
            cym_lines.append(
                f"<region> sample=../{rel} pitch_keycenter=67 lokey=67 hikey=67 lovel={lo_v} hivel={hi_v}{seq}"
            )
            cym_count += 1

    # Tam-Tam / Gong on MIDI 69
    gong_layers = [("p", 1, 50), ("mf", 51, 84), ("f", 85, 110), ("fff", 111, 127)]
    for dyn, lo_v, hi_v in gong_layers:
        wf = perc_dir / f"gongHit_{dyn}.wav"
        if wf.exists():
            rel = wf.relative_to(samples_root).as_posix()
            cym_lines.append(f"<region> sample=../{rel} pitch_keycenter=69 lokey=69 hikey=69 lovel={lo_v} hivel={hi_v}")
            cym_count += 1

    (sfz_dir / "cymbals.sfz").write_text("\n".join(cym_lines) + "\n", encoding="utf-8")
    return bd_count, cym_count


def build_all_vsco2_sfz(samples_root: str | Path) -> Dict[str, int]:
    """Generate all verified orchestral `.sfz` files from `samples/vsco2_ce` into `samples/sfz`."""
    root = Path(samples_root)
    vsco = root / "vsco2_ce"
    sfz_dir = root / "sfz"
    if not vsco.exists():
        raise FileNotFoundError(
            f"VSCO-2-CE samples not found at {vsco}. Run orchestrator/scripts/download_vsco2_samples.sh first."
        )
    sfz_dir.mkdir(parents=True, exist_ok=True)

    counts: Dict[str, int] = {}
    specs = [
        ("violin_section_sus.sfz", vsco / "Strings/Violin Section/susVib", 1, 0.085, 0.42, 52, 98, "no_loop"),
        ("violin_section_spic.sfz", vsco / "Strings/Violin Section/Spic", 1, 0.004, 0.30, 52, 96, "one_shot"),
        ("violin_section_trem.sfz", vsco / "Strings/Violin Section/Trem", 1, 0.080, 0.45, 52, 96, "no_loop"),
        ("solo_violin.sfz", vsco / "Strings/Solo Violin/Arco Vib", 0, 0.055, 0.35, 55, 96, "no_loop"),
        ("viola_section_sus.sfz", vsco / "Strings/Viola Section/susvib", 1, 0.095, 0.45, 46, 84, "no_loop"),
        ("viola_section_spic.sfz", vsco / "Strings/Viola Section/spic", 1, 0.004, 0.32, 46, 84, "one_shot"),
        ("cello_section_sus.sfz", vsco / "Strings/Cello Section/susvib", 1, 0.090, 0.48, 34, 74, "no_loop"),
        ("cello_section_spic.sfz", vsco / "Strings/Cello Section/spic", 1, 0.005, 0.35, 34, 72, "one_shot"),
        ("contrabass_sus.sfz", vsco / "Strings/Solo Contrabass/SusVib", 1, 0.110, 0.55, 26, 58, "no_loop"),
        ("harp.sfz", vsco / "Strings/Harp", 0, 0.002, 2.80, 28, 96, "one_shot"),
        ("french_horn_sus.sfz", vsco / "Brass/F Horn/sus", 1, 0.075, 0.42, 38, 79, "no_loop"),
        ("french_horn_stac.sfz", vsco / "Brass/F Horn/stac", 1, 0.005, 0.30, 38, 79, "one_shot"),
        ("trumpet_sus.sfz", vsco / "Brass/Trumpet/sus", 1, 0.045, 0.32, 52, 86, "no_loop"),
        ("trumpet_stac.sfz", vsco / "Brass/Trumpet/stac", 1, 0.004, 0.25, 52, 86, "one_shot"),
        ("trombone_sus.sfz", vsco / "Brass/Tenor Trombone/sus", 1, 0.065, 0.38, 34, 72, "no_loop"),
        ("trombone_stac.sfz", vsco / "Brass/Tenor Trombone/stac", 1, 0.005, 0.28, 34, 72, "one_shot"),
        ("bass_trombone_tuba.sfz", vsco / "Brass/Tuba/sus", 1, 0.090, 0.45, 26, 60, "no_loop"),
        ("flute_sus.sfz", vsco / "Woodwinds/Flute/expvib", 1, 0.055, 0.34, 58, 96, "no_loop"),
    ]

    for fname, folder, oct_shift, atk, rel, lo, hi, lmode in specs:
        counts[fname] = _write_pitched_sfz(
            sfz_dir / fname,
            folder,
            root,
            octave_shift=oct_shift,
            attack_sec=atk,
            release_sec=rel,
            min_key=lo,
            max_key=hi,
            loop_mode=lmode,
        )

    th, tr = _write_timpani_sfzs(vsco, sfz_dir, root)
    counts["timpani_hits.sfz"] = th
    counts["timpani_rolls.sfz"] = tr

    bd, cym = _write_percussion_impact_sfzs(vsco, sfz_dir, root)
    counts["gran_cassa.sfz"] = bd
    counts["cymbals.sfz"] = cym
    return counts


if __name__ == "__main__":
    base = Path(__file__).resolve().parent.parent / "samples"
    res = build_all_vsco2_sfz(base)
    for k, v in res.items():
        print(f"  {k:28s}: {v:3d} regions")
    print(f"Total SFZ instruments built: {len(res)} ({sum(res.values())} regions)")
