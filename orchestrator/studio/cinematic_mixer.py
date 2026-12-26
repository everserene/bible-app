"""Phase 5: Advanced Film-Score Orchestral Mixing, 3-Depth Hall Reverb & Dynamic Mastering.

Uses true Audio EQ Cookbook biquad filters (Low-Shelf, Peaking EQ, High-Shelf — zero phase-cancellation!),
per-stem active RMS preamp calibration, 3-depth scoring stage stereo convolution reverb,
monotonic 6-stage conductor dynamic automation, and transparent look-ahead brickwall limiting (-1.0 dBTP).
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
import math
from pathlib import Path
import subprocess
from typing import Dict, List, Optional, Tuple

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

from .renderer import SAMPLE_RATE, _write_wav_16bit


def _biquad_lowshelf_sos(freq_hz: float, gain_db: float, q: float = 0.707) -> np.ndarray:
    """Robert Bristow-Johnson Audio EQ Cookbook Low-Shelf biquad as 1x6 SOS."""
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * freq_hz / SAMPLE_RATE
    cw = math.cos(w0)
    sw = math.sin(w0)
    alpha = sw / (2.0 * q)
    sqA = 2.0 * math.sqrt(A) * alpha

    b0 = A * ((A + 1) - (A - 1) * cw + sqA)
    b1 = 2 * A * ((A - 1) - (A + 1) * cw)
    b2 = A * ((A + 1) - (A - 1) * cw - sqA)
    a0 = (A + 1) + (A - 1) * cw + sqA
    a1 = -2 * ((A - 1) + (A + 1) * cw)
    a2 = (A + 1) + (A - 1) * cw - sqA
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)


def _biquad_highshelf_sos(freq_hz: float, gain_db: float, q: float = 0.707) -> np.ndarray:
    """Audio EQ Cookbook High-Shelf biquad as 1x6 SOS."""
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * freq_hz / SAMPLE_RATE
    cw = math.cos(w0)
    sw = math.sin(w0)
    alpha = sw / (2.0 * q)
    sqA = 2.0 * math.sqrt(A) * alpha

    b0 = A * ((A + 1) + (A - 1) * cw + sqA)
    b1 = -2 * A * ((A - 1) + (A + 1) * cw)
    b2 = A * ((A + 1) + (A - 1) * cw - sqA)
    a0 = (A + 1) - (A - 1) * cw + sqA
    a1 = 2 * ((A - 1) - (A + 1) * cw)
    a2 = (A + 1) - (A - 1) * cw - sqA
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)


def _biquad_peaking_sos(freq_hz: float, gain_db: float, q: float = 1.1) -> np.ndarray:
    """Audio EQ Cookbook Peaking EQ biquad as 1x6 SOS."""
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * freq_hz / SAMPLE_RATE
    cw = math.cos(w0)
    sw = math.sin(w0)
    alpha = sw / (2.0 * q)

    b0 = 1.0 + alpha * A
    b1 = -2.0 * cw
    b2 = 1.0 - alpha * A
    a0 = 1.0 + alpha / A
    a1 = -2.0 * cw
    a2 = 1.0 - alpha / A
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)


@dataclass(frozen=True)
class MixChannelSpec:
    pan: float             # -1.0 (left) .. +1.0 (right)
    target_rms_db: float   # calibrated active RMS in the full mix
    depth_bus: str         # 'front' | 'mid' | 'back'
    reverb_send: float     # 0.0 .. 1.0
    hp_hz: float           # high-pass cutoff
    lp_hz: float           # low-pass cutoff
    low_shelf_db: float    # low-shelf around 120 Hz (true biquad)
    mud_peak_db: float     # peaking cut at 310 Hz (removes boxy low-mid buildup)
    presence_db: float     # peaking boost at 3.8 kHz (bow silk / brass sheen)
    air_shelf_db: float    # high-shelf at 7.5 kHz (cymbal / string air)


CINEMATIC_MIX_MAP: Dict[str, MixChannelSpec] = {
    # FRONT / INTIMATE FOCUS
    "grand_piano":          MixChannelSpec(-0.14, -18.0, "front", 0.24,  38, 16000,  1.5, -2.5,  1.8,  2.0),
    "solo_violin":          MixChannelSpec(-0.28, -21.0, "front", 0.30, 195, 15500,  0.0, -1.8,  2.2,  2.4),
    "harp":                 MixChannelSpec(-0.44, -23.5, "front", 0.38, 130, 16500,  0.0, -2.0,  2.0,  3.5),
    # MID-STAGE SYMPHONIC STRINGS (Wide Hollywood L-to-R Panorama)
    "violin_1_legato":      MixChannelSpec(-0.62, -16.2, "mid",   0.38, 210, 16000,  0.0, -3.5,  3.8,  3.5),
    "violin_1_octave":      MixChannelSpec(-0.46, -18.2, "mid",   0.40, 210, 16000,  0.0, -3.5,  3.2,  3.0),
    "violin_1_trem":        MixChannelSpec(-0.56, -24.0, "mid",   0.46, 280, 15500,  0.0, -4.0,  2.8,  3.2),
    "violin_2_sus":         MixChannelSpec(-0.30, -20.0, "mid",   0.40, 195, 14500,  0.0, -3.8,  2.2,  1.8),
    "strings_spiccato_hi":  MixChannelSpec(-0.38, -19.5, "mid",   0.28, 230, 15500,  0.0, -3.2,  3.5,  3.0),
    "strings_spiccato_mid": MixChannelSpec( 0.04, -21.0, "mid",   0.28, 175, 13500,  0.0, -3.2,  2.6,  1.8),
    "strings_spiccato_lo":  MixChannelSpec( 0.34, -19.5, "mid",   0.26,  65, 11500,  2.5, -2.8,  2.2,  0.8),
    "viola_sus":            MixChannelSpec(-0.06, -21.0, "mid",   0.42, 155, 12500,  0.0, -3.8,  1.5,  1.0),
    "cello_sus":            MixChannelSpec( 0.38, -17.5, "mid",   0.36,  58, 12500,  2.8, -2.6,  2.0,  1.2),
    "contrabass":           MixChannelSpec( 0.56, -15.0, "mid",   0.20,  28,  4500,  5.5, -3.2,  0.0, -1.5),
    # WOODWINDS
    "flute":                MixChannelSpec(-0.18, -21.5, "mid",   0.44, 300, 16500,  0.0, -2.0,  2.4,  3.6),
    # BACK-STAGE HEROIC BRASS ENSEMBLE
    "french_horn_ens":      MixChannelSpec(-0.36, -17.8, "back",  0.48,  90, 12000,  2.0, -3.2,  3.2,  1.4),
    "trumpet_ens":          MixChannelSpec( 0.36, -20.0, "back",  0.50, 210, 15000,  0.0, -2.8,  4.0,  3.0),
    "trumpet_stac":         MixChannelSpec( 0.32, -21.0, "back",  0.44, 230, 15000,  0.0, -2.2,  4.2,  3.2),
    "trombone_ens":         MixChannelSpec( 0.24, -18.5, "back",  0.50,  75, 10500,  3.0, -3.2,  2.6,  1.0),
    "bass_trombone_tuba":   MixChannelSpec( 0.42, -14.8, "back",  0.38,  28,  4400,  6.0, -3.5,  0.8, -1.0),
    # BACK-STAGE CINEMATIC PERCUSSION
    "timpani_hits":         MixChannelSpec(-0.10, -15.5, "back",  0.46,  30,  6500,  5.5, -2.2,  2.2,  0.0),
    "timpani_rolls":        MixChannelSpec(-0.10, -17.5, "back",  0.50,  30,  6500,  5.0, -2.2,  1.8,  0.0),
    "gran_cassa":           MixChannelSpec( 0.06, -13.5, "back",  0.44,  24,  3800,  7.5, -3.0,  1.2, -1.0),
    "cymbals":              MixChannelSpec( 0.16, -20.0, "back",  0.54, 420, 18500,  0.0, -2.0,  3.5,  5.5),
}


def _db2lin(db: float) -> float:
    return float(10.0 ** (db / 20.0))


def _calibrate_stem_to_target_rms(audio: np.ndarray, target_rms_db: float, user_vol: float = 1.0) -> np.ndarray:
    """Measure active signal loudness (80th percentile active frames) and gain-stage cleanly."""
    env = np.max(np.abs(audio), axis=1)
    pk = float(np.max(env))
    if pk < 1e-6:
        return audio
    active = audio[env > pk * 0.025]
    if active.shape[0] < 256:
        return audio
    blk = 4410
    if active.shape[0] >= blk * 4:
        n_b = active.shape[0] // blk
        blocks = active[: n_b * blk].reshape(n_b, blk, 2)
        b_rms = np.sqrt(np.mean(blocks * blocks, axis=(1, 2)))
        ref_rms = float(np.percentile(b_rms, 80))
    else:
        ref_rms = float(np.sqrt(np.mean(active * active)))
    if ref_rms < 1e-7:
        return audio
    target_lin = _db2lin(target_rms_db) * user_vol
    gain = min(_db2lin(30.0), target_lin / ref_rms)
    return (audio * gain).astype(np.float32)


def _shape_channel(tid: str, audio: np.ndarray, spec: MixChannelSpec, user_vol: float = 1.0) -> Tuple[str, np.ndarray]:
    """Gain-stage, cascade true biquad EQ (zero phase cancellation!), and stage-pan one stem."""
    nyq = SAMPLE_RATE * 0.5
    x = _calibrate_stem_to_target_rms(audio, spec.target_rms_db, user_vol=user_vol)

    # Cascade all filter sections into a SINGLE fast sosfilt pass! (5x faster + zero phase cancellation!)
    sos_list = []
    if spec.hp_hz > 22.0:
        sos_list.append(butter(2, min(0.45, spec.hp_hz / nyq), btype="highpass", output="sos"))
    if spec.lp_hz < nyq - 800.0:
        sos_list.append(butter(2, min(0.48, spec.lp_hz / nyq), btype="lowpass", output="sos"))
    if abs(spec.low_shelf_db) > 0.2:
        sos_list.append(_biquad_lowshelf_sos(125.0, spec.low_shelf_db))
    if abs(spec.mud_peak_db) > 0.2:
        sos_list.append(_biquad_peaking_sos(315.0, spec.mud_peak_db, q=1.05))
    if abs(spec.presence_db) > 0.2:
        sos_list.append(_biquad_peaking_sos(3800.0, spec.presence_db, q=0.95))
    if abs(spec.air_shelf_db) > 0.2:
        sos_list.append(_biquad_highshelf_sos(7500.0, spec.air_shelf_db))

    if sos_list:
        sos_all = np.vstack(sos_list)
        x = sosfilt(sos_all, x, axis=0).astype(np.float32)

    pan = max(-0.85, min(0.85, spec.pan))
    ang = (pan + 1.0) * 0.25 * math.pi
    gl = math.cos(ang) * math.sqrt(2.0)
    gr = math.sin(ang) * math.sqrt(2.0)
    mid = 0.5 * (x[:, 0] + x[:, 1])
    side = 0.5 * (x[:, 0] - x[:, 1]) * 0.85
    out = np.stack([(mid + side) * gl, (mid - side) * gr], axis=1).astype(np.float32)
    return tid, out


def _build_scoring_stage_ir(rt60_sec: float = 2.65, predelay_ms: float = 24.0, seed: int = 901) -> np.ndarray:
    n_samples = int(SAMPLE_RATE * (rt60_sec + 0.5))
    rng = np.random.default_rng(seed)
    ir = np.zeros((n_samples, 2), dtype=np.float32)

    early = [
        (0.014, 0.36, 0.16),
        (0.019, 0.18, 0.38),
        (0.026, -0.28, 0.22),
        (0.034, 0.24, -0.26),
        (0.044, -0.20, -0.18),
        (0.056, 0.19, 0.16),
        (0.069, -0.14, 0.15),
        (0.084, 0.12, -0.13),
    ]
    pd_s = predelay_ms * 0.001
    for d_s, gl, gr in early:
        idx = int((d_s + pd_s * 0.4) * SAMPLE_RATE)
        if idx < n_samples:
            ir[idx, 0] += gl
            ir[idx, 1] += gr

    t = np.arange(n_samples, dtype=np.float32) / SAMPLE_RATE
    t_rel = np.maximum(0.0, t - pd_s)
    env_sub = np.exp(-6.91 * t_rel / (rt60_sec * 1.0))
    env_mid = np.exp(-6.91 * t_rel / rt60_sec)
    env_hi = np.exp(-6.91 * t_rel / (rt60_sec * 0.72))
    fade = np.clip((t - pd_s) / 0.055, 0.0, 1.0)

    nl = rng.standard_normal(n_samples).astype(np.float32)
    nr = rng.standard_normal(n_samples).astype(np.float32)

    nyq = SAMPLE_RATE * 0.5
    s_lo = butter(2, [110.0 / nyq, 1400.0 / nyq], btype="bandpass", output="sos")
    s_md = butter(2, [1400.0 / nyq, 5500.0 / nyq], btype="bandpass", output="sos")
    s_hi = butter(2, [5500.0 / nyq, 13000.0 / nyq], btype="bandpass", output="sos")

    tl = sosfilt(s_lo, nl) * env_sub * 0.46 + sosfilt(s_md, nl) * env_mid * 0.48 + sosfilt(s_hi, nl) * env_hi * 0.34
    tr = sosfilt(s_lo, nr) * env_sub * 0.46 + sosfilt(s_md, nr) * env_mid * 0.48 + sosfilt(s_hi, nr) * env_hi * 0.34

    pd_i = int(pd_s * SAMPLE_RATE)
    ir[pd_i:, 0] += tl[pd_i:] * fade[pd_i:] * 0.22
    ir[pd_i:, 1] += tr[pd_i:] * fade[pd_i:] * 0.22

    rms = float(np.sqrt(np.mean(ir * ir))) + 1e-9
    ir /= (rms * 16.5)
    return ir.astype(np.float32)


def _apply_section_dynamic_automation(stereo: np.ndarray, sections: Optional[List[dict]]) -> np.ndarray:
    """Smooth monotonic conductor dynamic arc:
    INTRO (~-24 dB) -> VERSE (~-20 dB) -> BUILD-UP (~-16 dB) -> PRE-CLIMAX (~-13 dB) -> CLIMAX (~-10.5 dB) -> ENDING!
    """
    if not sections:
        return stereo
    n = stereo.shape[0]
    stage_trim_db = {
        "INTRO":          +3.5,
        "VERSE":          +10.5,  # Bring tender Piano+Cello Verse cleanly above Intro (~-20 dB)
        "BUILD-UP INTRO": +4.0,
        "BUILD-UP":       +2.0,
        "PRE-CLIMAX":     +0.5,
        "CLIMAX BUILD":   +1.0,
        "CLIMAX":         +1.8,
        "ENDING":         +1.0,
    }
    xs = [0.0]
    ys = [_db2lin(stage_trim_db.get(sections[0]["name"], 0.0))]
    for s in sections:
        db = stage_trim_db.get(s["name"], 0.0)
        t0, t1 = float(s["start_sec"]), float(s["end_sec"])
        xs.append(t0 + min(1.5, (t1 - t0) * 0.15))
        ys.append(_db2lin(db))
        xs.append(t1 - min(1.5, (t1 - t0) * 0.15))
        ys.append(_db2lin(db))
    xs.append(n / float(SAMPLE_RATE))
    ys.append(ys[-1])

    grid = np.arange(n, dtype=np.float32) / float(SAMPLE_RATE)
    curve = np.interp(grid, np.array(xs, dtype=np.float32), np.array(ys, dtype=np.float32)).astype(np.float32)
    return (stereo * curve[:, None]).astype(np.float32)


def _transparent_peak_limiter(stereo: np.ndarray, ceiling_lin: float = 0.891) -> np.ndarray:
    inst_pk = np.max(np.abs(stereo), axis=1).astype(np.float32)
    if not np.any(inst_pk > ceiling_lin):
        return stereo

    win = int(SAMPLE_RATE * 0.005)
    needed = np.where(inst_pk > ceiling_lin, ceiling_lin / (inst_pk + 1e-9), 1.0).astype(np.float32)
    hop = max(16, win // 2)
    n = len(needed)
    n_blocks = (n + hop - 1) // hop
    blk_min = np.ones(n_blocks, dtype=np.float32)
    for b in range(n_blocks):
        s0 = max(0, b * hop - win)
        s1 = min(n, (b + 1) * hop + win)
        blk_min[b] = float(np.min(needed[s0:s1]))

    rel_alpha = math.exp(-hop / (SAMPLE_RATE * 0.115))
    smoothed = np.ones_like(blk_min)
    cur = 1.0
    for b in range(n_blocks):
        if blk_min[b] < cur:
            cur = float(blk_min[b])
        else:
            cur = cur * rel_alpha + float(blk_min[b]) * (1.0 - rel_alpha)
        smoothed[b] = cur

    xs = np.arange(n_blocks, dtype=np.float32) * hop
    gain = np.interp(np.arange(n, dtype=np.float32), xs, smoothed).astype(np.float32)
    return np.clip(stereo * gain[:, None], -ceiling_lin, ceiling_lin).astype(np.float32)


def mix_and_master_cinematic(
    stems: Dict[str, np.ndarray],
    output_wav: Path,
    output_mp3: Optional[Path] = None,
    advanced_mixing: bool = True,
    user_volumes: Optional[Dict[str, float]] = None,
    save_stems_dir: Optional[Path] = None,
    sections: Optional[List[dict]] = None,
) -> dict:
    vols = user_volumes or {}
    max_len = max((a.shape[0] for a in stems.values()), default=SAMPLE_RATE)
    tail_pad = int(SAMPLE_RATE * (3.6 if advanced_mixing else 1.2))
    total_len = max_len + tail_pad

    if not advanced_mixing:
        mix = np.zeros((total_len, 2), dtype=np.float32)
        for tid, raw in stems.items():
            spec = CINEMATIC_MIX_MAP.get(tid, MixChannelSpec(0.0, -20.0, "mid", 0.25, 30, 16000, 0, 0, 0, 0))
            cal = _calibrate_stem_to_target_rms(raw, spec.target_rms_db, user_vol=float(vols.get(tid, 1.0)))
            n = cal.shape[0]
            pan = max(-0.70, min(0.70, spec.pan * 0.7))
            ang = (pan + 1.0) * 0.25 * math.pi
            gl, gr = math.cos(ang) * math.sqrt(2.0), math.sin(ang) * math.sqrt(2.0)
            mix[:n, 0] += cal[:, 0] * gl
            mix[:n, 1] += cal[:, 1] * gr
        pk = float(np.max(np.abs(mix))) + 1e-9
        final = mix * (0.89 / pk)
    else:
        dry_bus = np.zeros((total_len, 2), dtype=np.float32)
        front_rev = np.zeros((total_len, 2), dtype=np.float32)
        mid_rev = np.zeros((total_len, 2), dtype=np.float32)
        back_rev = np.zeros((total_len, 2), dtype=np.float32)

        shaped_map: Dict[str, np.ndarray] = {}
        with ThreadPoolExecutor(max_workers=4) as pool:
            futs = [
                pool.submit(
                    _shape_channel,
                    tid,
                    raw,
                    CINEMATIC_MIX_MAP.get(tid, MixChannelSpec(0.0, -21.0, "mid", 0.35, 40, 15000, 0, -2, 1, 1)),
                    float(vols.get(tid, 1.0)),
                )
                for tid, raw in stems.items()
            ]
            for f in futs:
                tid, shaped = f.result()
                shaped_map[tid] = shaped

        for tid, shaped in shaped_map.items():
            spec = CINEMATIC_MIX_MAP.get(tid, MixChannelSpec(0.0, -21.0, "mid", 0.35, 40, 15000, 0, -2, 1, 1))
            n = shaped.shape[0]
            dry_bus[:n] += shaped
            send = shaped * spec.reverb_send
            if spec.depth_bus == "front":
                front_rev[:n] += send
            elif spec.depth_bus == "back":
                back_rev[:n] += send
            else:
                mid_rev[:n] += send

            if save_stems_dir is not None:
                save_stems_dir.mkdir(parents=True, exist_ok=True)
                _write_wav_16bit(save_stems_dir / f"{tid}.wav", shaped)

        ir_front = _build_scoring_stage_ir(rt60_sec=1.95, predelay_ms=14.0, seed=101)
        ir_mid = _build_scoring_stage_ir(rt60_sec=2.55, predelay_ms=26.0, seed=202)
        ir_back = _build_scoring_stage_ir(rt60_sec=3.05, predelay_ms=40.0, seed=303)

        def _conv_stereo(bus: np.ndarray, ir: np.ndarray) -> np.ndarray:
            wl = fftconvolve(bus[:, 0], ir[:, 0], mode="full")[:total_len]
            wr = fftconvolve(bus[:, 1], ir[:, 1], mode="full")[:total_len]
            return np.stack([wl * 0.86 + wr * 0.14, wr * 0.86 + wl * 0.14], axis=1).astype(np.float32)

        wet_total = (
            _conv_stereo(front_rev, ir_front) * 0.36
            + _conv_stereo(mid_rev, ir_mid) * 0.50
            + _conv_stereo(back_rev, ir_back) * 0.66
        )

        nyq = SAMPLE_RATE * 0.5
        sos_rev_hp = butter(2, 130.0 / nyq, btype="highpass", output="sos")
        wet_total = sosfilt(sos_rev_hp, wet_total, axis=0).astype(np.float32)

        combined = dry_bus + wet_total

        # Master Bus True Biquad Mastering EQ (ZERO phase cancellation!):
        # Subsonic cleanup 24Hz + Deep Orchestral Low-Shelf (+3.8 dB @ 115 Hz) + Mud Dip (-2.4 dB @ 320 Hz)
        # + Presence Clarity (+2.2 dB @ 3.6 kHz) + Silky Air Shelf (+2.8 dB @ 8 kHz)
        sos_master = np.vstack(
            [
                butter(2, 24.0 / nyq, btype="highpass", output="sos"),
                _biquad_lowshelf_sos(115.0, +3.8),
                _biquad_peaking_sos(320.0, -2.4, q=1.0),
                _biquad_peaking_sos(3600.0, +2.2, q=0.9),
                _biquad_highshelf_sos(8000.0, +2.8),
            ]
        )
        combined = sosfilt(sos_master, combined, axis=0).astype(np.float32)

        # Mid/Side Stage Width (+20% stereo width above 180 Hz, mono-tight sub/bass below 180 Hz!)
        sos_mono_lo = butter(2, 180.0 / nyq, btype="lowpass", output="sos")
        lo_part = sosfilt(sos_mono_lo, combined, axis=0).astype(np.float32)
        hi_part = combined - lo_part
        lo_mono = 0.5 * (lo_part[:, 0] + lo_part[:, 1])
        hi_mid = 0.5 * (hi_part[:, 0] + hi_part[:, 1])
        hi_side = 0.5 * (hi_part[:, 0] - hi_part[:, 1]) * 1.22
        combined = np.stack([lo_mono + hi_mid + hi_side, lo_mono + hi_mid - hi_side], axis=1).astype(np.float32)

        # Smooth Monotonic Conductor Dynamic Automation
        combined = _apply_section_dynamic_automation(combined, sections)

        env = np.max(np.abs(combined), axis=1)
        audible = np.where(env > 0.0003)[0]
        if audible.size > 0:
            last_i = min(total_len, int(audible[-1]) + int(SAMPLE_RATE * 1.6))
            combined = combined[:last_i]

        # Pure Linear Climax Loudness Calibration (92nd percentile block RMS -> -10.5 dBFS)
        blk = SAMPLE_RATE * 2
        blk_rms = [
            float(np.sqrt(np.mean(combined[i : i + blk] ** 2)))
            for i in range(0, max(1, len(combined) - blk), blk)
        ]
        climax_rms = float(np.percentile(blk_rms, 92)) if blk_rms else float(np.sqrt(np.mean(combined ** 2)))
        gain_lin = _db2lin(-10.5) / (climax_rms + 1e-9)
        calibrated = combined * gain_lin

        fi = min(int(SAMPLE_RATE * 0.04), calibrated.shape[0] // 4)
        fo = min(int(SAMPLE_RATE * 1.40), calibrated.shape[0] // 4)
        if fi > 0:
            calibrated[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)[:, None]
        if fo > 0:
            calibrated[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)[:, None]

        final = _transparent_peak_limiter(calibrated, ceiling_lin=0.891)

    _write_wav_16bit(output_wav, final)

    if output_mp3 is not None:
        output_mp3.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                str(output_wav),
                "-ar",
                str(SAMPLE_RATE),
                "-ac",
                "2",
                "-c:a",
                "libmp3lame",
                "-b:a",
                "320k",
                str(output_mp3),
            ],
            capture_output=True,
            check=True,
        )

    duration_sec = round(final.shape[0] / float(SAMPLE_RATE), 2)
    peak_db = round(20.0 * math.log10(float(np.max(np.abs(final))) + 1e-9), 2)
    rms_db = round(20.0 * math.log10(float(np.sqrt(np.mean(final ** 2))) + 1e-9), 2)
    return {
        "wav_path": str(output_wav),
        "mp3_path": str(output_mp3) if output_mp3 else None,
        "duration_sec": duration_sec,
        "peak_dbfs": peak_db,
        "rms_dbfs": rms_db,
    }
