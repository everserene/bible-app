"""24-bit / 44.1kHz Multi-Layer SFZ Sampler Engine with Articulation Switching,
Round-Robins, Ensemble Section Spreading, and Continuous MIDI CC1/CC11 Dynamics.

Reads standard `.sfz` files and renders studio-recorded uncompressed 16/24-bit WAV samples
directly into float32 stereo orchestral stems without General MIDI synthesis artifacts.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from pathlib import Path
import re
import subprocess
from typing import Dict, List, Optional, Tuple

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt


SAMPLE_RATE = 44100


@dataclass
class SfzRegion:
    sample_path: Path
    pitch_keycenter: int = 60
    lokey: int = 0
    hikey: int = 127
    lovel: int = 1
    hivel: int = 127
    seq_length: int = 1
    seq_position: int = 1
    ampeg_attack: float = 0.04
    ampeg_release: float = 0.35
    loop_mode: str = "no_loop"
    volume_db: float = 0.0
    tune_cents: float = 0.0


@dataclass
class SfzNoteEvent:
    onset_sec: float
    duration_sec: float
    midi: int
    velocity: int
    cc11_curve: Optional[List[Tuple[float, float]]] = None  # [(rel_frac 0..1, gain 0.15..1.0)]
    detune_cents: float = 0.0
    pan_offset: float = 0.0


class SfzInstrument:
    """Loaded SFZ definition with fast pitch/velocity/round-robin lookup and WAV caching."""

    def __init__(self, sfz_path: Path) -> None:
        self.sfz_path = sfz_path.resolve()
        self.regions: List[SfzRegion] = []
        self._rr_counters: Dict[Tuple[int, int], int] = {}
        self._wav_cache: Dict[Path, np.ndarray] = {}
        self._parse_sfz()

    def _parse_sfz(self) -> None:
        text = self.sfz_path.read_text(encoding="utf-8", errors="ignore")
        group_ops: Dict[str, str] = {}
        cur_region: Optional[Dict[str, str]] = None

        def _flush_region() -> None:
            if not cur_region or "sample" not in cur_region:
                return
            merged = {**group_ops, **cur_region}
            sample_rel = merged["sample"].replace("\\", "/").strip()
            sample_abs = (self.sfz_path.parent / sample_rel).resolve()
            if not sample_abs.exists():
                return
            self.regions.append(
                SfzRegion(
                    sample_path=sample_abs,
                    pitch_keycenter=int(merged.get("pitch_keycenter", 60)),
                    lokey=int(merged.get("lokey", 0)),
                    hikey=int(merged.get("hikey", 127)),
                    lovel=int(merged.get("lovel", 1)),
                    hivel=int(merged.get("hivel", 127)),
                    seq_length=int(merged.get("seq_length", 1)),
                    seq_position=int(merged.get("seq_position", 1)),
                    ampeg_attack=float(merged.get("ampeg_attack", 0.04)),
                    ampeg_release=float(merged.get("ampeg_release", 0.35)),
                    loop_mode=merged.get("loop_mode", "no_loop"),
                    volume_db=float(merged.get("volume", 0.0)),
                    tune_cents=float(merged.get("tune", 0.0)),
                )
            )

        token_re = re.compile(r"(<group>|<region>|[a-zA-Z0-9_]+=(?:[^\s<]+))")
        section = ""
        for line in text.splitlines():
            line = line.split("//", 1)[0].strip()
            if not line:
                continue
            # Handle sample paths that contain spaces cleanly
            if "sample=" in line:
                m_s = re.search(r"sample=(.+?\.wav)\b", line, re.IGNORECASE)
                sample_val = m_s.group(1).strip() if m_s else None
                if sample_val:
                    line = line.replace(f"sample={sample_val}", "sample=__SAMPLE_PLACEHOLDER__")
            else:
                sample_val = None

            for tok in token_re.findall(line):
                if tok == "<group>":
                    _flush_region()
                    cur_region = None
                    group_ops = {}
                    section = "group"
                elif tok == "<region>":
                    _flush_region()
                    cur_region = {}
                    section = "region"
                elif "=" in tok:
                    k, v = tok.split("=", 1)
                    if v == "__SAMPLE_PLACEHOLDER__" and sample_val:
                        v = sample_val
                    if section == "group":
                        group_ops[k] = v
                    elif section == "region" and cur_region is not None:
                        cur_region[k] = v
        _flush_region()

    def _load_wav(self, path: Path) -> np.ndarray:
        """Load 16-bit or 24-bit WAV into normalized float32 stereo (N, 2) at 44.1kHz."""
        cached = self._wav_cache.get(path)
        if cached is not None:
            return cached

        audio: Optional[np.ndarray] = None
        try:
            sr, data = wavfile.read(str(path))
            if sr == SAMPLE_RATE and data.dtype == np.int16:
                audio = data.astype(np.float32) / 32768.0
            elif sr == SAMPLE_RATE and data.dtype == np.int32:
                audio = data.astype(np.float32) / 2147483648.0
        except Exception:
            audio = None

        if audio is None:
            # Handles 24-bit PCM (`pcm_s24le`) and any non-44.1kHz sample cleanly via ffmpeg
            raw = subprocess.check_output(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-i",
                    str(path),
                    "-f",
                    "f32le",
                    "-ac",
                    "2",
                    "-ar",
                    str(SAMPLE_RATE),
                    "pipe:1",
                ]
            )
            audio = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).copy()

        if audio.ndim == 1:
            audio = np.stack([audio, audio], axis=1)

        # Trim leading dead silence (> -65 dBFS) so rhythmic spiccato/brass attacks are tight and musical!
        peak_env = np.max(np.abs(audio), axis=1)
        first_audible = np.where(peak_env > 0.0008)[0]
        if first_audible.size > 0 and first_audible[0] > 64:
            trim_start = max(0, int(first_audible[0]) - 48)
            audio = audio[trim_start:]

        self._wav_cache[path] = audio
        return audio

    def select_region(self, midi: int, velocity: int, rr_offset: int = 0) -> Optional[SfzRegion]:
        """Match key range, velocity layer, and round-robin slot."""
        cands = [
            r
            for r in self.regions
            if r.lokey <= midi <= r.hikey and r.lovel <= velocity <= r.hivel
        ]
        if not cands:
            cands = [r for r in self.regions if r.lokey <= midi <= r.hikey]
        if not cands:
            # Nearest key center fallback
            if not self.regions:
                return None
            return min(self.regions, key=lambda r: abs(r.pitch_keycenter - midi))

        # Round-robin cycling
        seq_len = max(r.seq_length for r in cands)
        if seq_len > 1:
            key = (midi, cands[0].lovel)
            cnt = self._rr_counters.get(key, 0)
            self._rr_counters[key] = cnt + 1
            desired_pos = ((cnt + rr_offset) % seq_len) + 1
            rr_hits = [r for r in cands if r.seq_position == desired_pos]
            if rr_hits:
                return rr_hits[0]
        return cands[0]

    def clear_cache(self) -> None:
        self._wav_cache.clear()


def _resample_stereo(audio: np.ndarray, pitch_ratio: float, target_samples: int) -> np.ndarray:
    """Fast high-precision linear-interpolated stereo pitch resampling."""
    if abs(pitch_ratio - 1.0) < 1e-4:
        return audio[:target_samples].copy()
    src_len = audio.shape[0]
    max_out = int((src_len - 2) / pitch_ratio)
    n_out = min(target_samples, max(1, max_out))
    pos = np.arange(n_out, dtype=np.float64) * pitch_ratio
    idx0 = np.floor(pos).astype(np.int64)
    frac = (pos - idx0).astype(np.float32)[:, None]
    out = audio[idx0] * (1.0 - frac) + audio[idx0 + 1] * frac
    return out.astype(np.float32)


def _extend_with_crossfade_loop(audio: np.ndarray, needed_samples: int) -> np.ndarray:
    """If a sustained note outlasts a studio sample, smoothly crossfade-loop its steady body."""
    if audio.shape[0] >= needed_samples:
        return audio[:needed_samples]
    n = audio.shape[0]
    if n < SAMPLE_RATE:
        out = np.zeros((needed_samples, 2), dtype=np.float32)
        out[:n] = audio
        return out

    # Loop between 28% and 78% of the sample with a 0.35s equal-power crossfade
    l_start = int(n * 0.28)
    l_end = int(n * 0.78)
    xfade = min(int(SAMPLE_RATE * 0.35), (l_end - l_start) // 3)
    body = audio[l_start:l_end]
    stride = body.shape[0] - xfade
    if stride <= 1024:
        out = np.zeros((needed_samples, 2), dtype=np.float32)
        out[:n] = audio
        return out

    out = np.zeros((needed_samples, 2), dtype=np.float32)
    head = min(l_end, needed_samples)
    out[:head] = audio[:head]
    cursor = l_end - xfade
    fade_in = np.sqrt(np.linspace(0.0, 1.0, xfade, dtype=np.float32))[:, None]
    fade_out = np.sqrt(np.linspace(1.0, 0.0, xfade, dtype=np.float32))[:, None]

    while cursor < needed_samples:
        rem = needed_samples - cursor
        take = min(body.shape[0], rem)
        xf = min(xfade, take)
        out[cursor : cursor + xf] = out[cursor : cursor + xf] * fade_out[:xf] + body[:xf] * fade_in[:xf]
        if take > xf:
            out[cursor + xf : cursor + take] = body[xf:take]
        cursor += stride
    return out


def render_sfz_track(
    sfz_path: Path,
    events: List[SfzNoteEvent],
    total_duration_sec: float,
    ensemble_voices: int = 1,
    ensemble_detune_cents: float = 6.0,
    ensemble_spread_ms: float = 14.0,
    dynamic_filter_tracking: bool = True,
) -> np.ndarray:
    """Render a list of SfzNoteEvents through a real SFZ instrument into stereo float32 audio.

    Supports:
    - Multi-velocity & round-robin WAV selection
    - True one-shot natural decay (percussion/harp/spiccato) vs expressive CC11 sustained envelopes
    - Multi-player ensemble doubling (e.g. 3-4 French Horns or Divisi Strings with subtle pitch/time/stereo spread)
    - Acoustic velocity-linked timbre brightness (softer notes sound warmer; ff brass/strings ring out!)
    """
    n_total = int(math.ceil((total_duration_sec + 4.5) * SAMPLE_RATE))
    buf = np.zeros((n_total, 2), dtype=np.float32)
    if not events or not sfz_path.exists():
        return buf

    inst = SfzInstrument(sfz_path)
    rng = np.random.default_rng(1042)
    nyq = SAMPLE_RATE * 0.5

    # Precompute gentle warm lowpass filter for soft dynamic layers (simulates acoustic bow/embouchure warmth)
    sos_soft_warm = butter(2, 2600.0 / nyq, btype="lowpass", output="sos")

    for ev in events:
        if ev.velocity <= 0 or ev.duration_sec <= 0.01:
            continue

        voices = max(1, ensemble_voices)
        voice_gain_scale = 1.0 / math.sqrt(voices)

        for v_idx in range(voices):
            reg = inst.select_region(ev.midi, ev.velocity, rr_offset=v_idx)
            if reg is None:
                continue

            raw = inst._load_wav(reg.sample_path)
            if raw.shape[0] < 32:
                continue

            # Subtle ensemble micro-detune, micro-timing, and stereo seat offset for multi-player sections
            if voices > 1:
                slot = (v_idx / (voices - 1)) * 2.0 - 1.0  # -1..+1
                v_detune = slot * ensemble_detune_cents + float(rng.uniform(-2.0, 2.0))
                v_time_off = (abs(slot) * ensemble_spread_ms * 0.001) + float(rng.uniform(0.0, 0.006))
                v_pan = max(-0.55, min(0.55, ev.pan_offset + slot * 0.24))
            else:
                v_detune = float(rng.uniform(-1.2, 1.2))
                v_time_off = 0.0
                v_pan = ev.pan_offset

            total_cents = (ev.midi - reg.pitch_keycenter) * 100.0 + reg.tune_cents + ev.detune_cents + v_detune
            ratio = 2.0 ** (total_cents / 1200.0)

            is_oneshot = reg.loop_mode == "one_shot"
            if is_oneshot:
                # Let percussion / harp / spiccato ring naturally to full sample decay!
                needed = int(min(raw.shape[0] / ratio, max(ev.duration_sec + reg.ampeg_release, 0.6) * SAMPLE_RATE))
                needed = max(needed, min(int(raw.shape[0] / ratio), int(SAMPLE_RATE * 6.0)))
                pitched = _resample_stereo(raw, ratio, needed)
                # Fast click-free attack only
                atk_n = min(int(reg.ampeg_attack * SAMPLE_RATE), pitched.shape[0] // 4)
                if atk_n > 4:
                    pitched[:atk_n] *= np.linspace(0.0, 1.0, atk_n, dtype=np.float32)[:, None]
                # Clean tail fade at very end
                tail_n = min(int(0.08 * SAMPLE_RATE), pitched.shape[0] // 4)
                if tail_n > 4:
                    pitched[-tail_n:] *= np.linspace(1.0, 0.0, tail_n, dtype=np.float32)[:, None]
            else:
                # Sustained instrument: duration + smooth release tail
                hold_n = int(ev.duration_sec * SAMPLE_RATE)
                rel_n = int(reg.ampeg_release * SAMPLE_RATE)
                needed = hold_n + rel_n
                pitched_raw = _resample_stereo(raw, ratio, needed)
                pitched = _extend_with_crossfade_loop(pitched_raw, needed)

                # Smooth attack & release envelope
                env = np.ones(needed, dtype=np.float32)
                atk_n = min(int(reg.ampeg_attack * SAMPLE_RATE), hold_n)
                if atk_n > 4:
                    env[:atk_n] = np.sin(np.linspace(0.0, math.pi * 0.5, atk_n, dtype=np.float32))
                if rel_n > 4 and hold_n < needed:
                    actual_rel = needed - hold_n
                    env[hold_n:] = np.cos(np.linspace(0.0, math.pi * 0.5, actual_rel, dtype=np.float32))

                # Apply continuous CC11 musical phrase expression curve across held duration
                if ev.cc11_curve and hold_n > 64:
                    xs = np.array([pt[0] for pt in ev.cc11_curve], dtype=np.float32)
                    ys = np.array([pt[1] for pt in ev.cc11_curve], dtype=np.float32)
                    grid = np.linspace(0.0, 1.0, hold_n, dtype=np.float32)
                    cc_env = np.interp(grid, xs, ys).astype(np.float32)
                    env[:hold_n] *= cc_env
                    env[hold_n:] *= float(ys[-1])

                pitched *= env[:, None]

            # Dynamic velocity scaling (wide cinematic dynamic range: vel 35 -> ~0.16, vel 120 -> ~0.95)
            vel_norm = max(0.05, min(1.0, ev.velocity / 127.0))
            dyn_gain = (vel_norm ** 1.45) * voice_gain_scale * (10.0 ** (reg.volume_db / 20.0))

            # Acoustic timbre warmth for softer velocities (real strings/brass are mellower at pp/mp and brighter at ff!)
            if dynamic_filter_tracking and not is_oneshot and vel_norm < 0.72:
                warm_amt = (0.72 - vel_norm) / 0.72
                warmed = sosfilt(sos_soft_warm, pitched, axis=0).astype(np.float32)
                pitched = pitched * (1.0 - warm_amt * 0.55) + warmed * (warm_amt * 0.55)

            # Subtle per-voice stereo spread inside the section
            if abs(v_pan) > 0.01:
                ang = (v_pan + 1.0) * 0.25 * math.pi
                gl = math.cos(ang) * math.sqrt(2.0)
                gr = math.sin(ang) * math.sqrt(2.0)
                pitched[:, 0] *= gl
                pitched[:, 1] *= gr

            start_idx = max(0, int(round((ev.onset_sec + v_time_off) * SAMPLE_RATE)))
            end_idx = min(n_total, start_idx + pitched.shape[0])
            if end_idx > start_idx:
                buf[start_idx:end_idx] += pitched[: end_idx - start_idx] * dyn_gain

    inst.clear_cache()
    return buf
