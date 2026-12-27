"""External Free High-End Orchestral Engine Bridge:
- Auto-detects MuseScore Studio 4 (MuseSounds) on Windows / macOS / Linux PCs.
- Supports 1-click CLI rendering from `cinematic_musescore4.musicxml` -> mastered 44.1kHz/16-bit WAV + 320kbps MP3.
- Supports mastering any externally rendered WAV (MuseSounds, Spitfire BBC SO Discover, Berlin Free Orchestra)
  through our transparent peak-preserving mastering chain ready for the Bible App!
"""

from __future__ import annotations

import math
import os
from pathlib import Path
import platform
import shutil
import subprocess
from typing import Optional, Tuple

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

from .cinematic_mixer import _biquad_highshelf_sos, _biquad_lowshelf_sos, _transparent_peak_limiter
from .renderer import SAMPLE_RATE, _write_wav_16bit


def detect_musescore4_binary() -> Tuple[Optional[str], str]:
    """Locate MuseScore Studio 4 CLI executable across Windows, macOS, and Linux."""
    candidates = []
    env_bin = os.environ.get("MUSESCORE4_BIN")
    if env_bin:
        candidates.append(env_bin)

    sys_name = platform.system().lower()
    if sys_name == "windows":
        candidates.extend(
            [
                r"C:\Program Files\MuseScore 4\bin\MuseScore4.exe",
                r"C:\Program Files (x86)\MuseScore 4\bin\MuseScore4.exe",
            ]
        )
    elif sys_name == "darwin":
        candidates.extend(
            [
                "/Applications/MuseScore 4.app/Contents/MacOS/mscore",
                "/Applications/MuseScore Studio.app/Contents/MacOS/mscore",
            ]
        )
    else:
        candidates.extend(["mscore4", "musescore4", "mscore-portable", "/usr/bin/mscore4"])

    for c in candidates:
        found = shutil.which(c) if not Path(c).is_absolute() else (c if Path(c).exists() else None)
        if found:
            return found, f"MuseScore Studio 4 ({found})"

    return None, "Not installed on this machine (download free from musescore.org + Muse Hub for MuseSounds)"


def master_external_wav(
    input_audio_path: str | Path,
    output_wav: str | Path,
    output_mp3: str | Path,
) -> dict:
    """Master any externally rendered orchestral audio (MuseSounds / BBC SO Discover / Berlin Free Orchestra)
    to clean 44.1kHz/16-bit WAV + 320kbps MP3 without AGC dynamic crushing!
    """
    in_p = Path(input_audio_path)
    out_wav = Path(output_wav)
    out_mp3 = Path(output_mp3)
    if not in_p.exists():
        raise FileNotFoundError(f"External render file not found: {in_p}")

    # Decode any WAV/FLAC/MP3/AIFF/M4A cleanly to 44.1kHz stereo float32
    raw = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            str(in_p),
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
    if audio.shape[0] < 1024:
        raise ValueError("Uploaded audio file is too short or silent.")

    # Gentle subsonic cleanup (24 Hz) + subtle mastering polish (preserves 100% of external library's tone!)
    nyq = SAMPLE_RATE * 0.5
    sos = np.vstack(
        [
            butter(2, 24.0 / nyq, btype="highpass", output="sos"),
            _biquad_lowshelf_sos(95.0, +0.8),
            _biquad_highshelf_sos(9000.0, +0.8),
        ]
    )
    polished = sosfilt(sos, audio, axis=0).astype(np.float32)

    # Dynamic-preserving linear calibration (92nd percentile block RMS -> -11.0 dBFS)
    blk = SAMPLE_RATE * 2
    if polished.shape[0] >= blk * 3:
        b_rms = [
            float(np.sqrt(np.mean(polished[i : i + blk] ** 2)))
            for i in range(0, polished.shape[0] - blk, blk)
        ]
        ref_rms = float(np.percentile(b_rms, 92))
    else:
        ref_rms = float(np.sqrt(np.mean(polished ** 2)))

    target_lin = 10.0 ** (-11.0 / 20.0)
    gain = min(10.0 ** (18.0 / 20.0), target_lin / (ref_rms + 1e-9))
    calibrated = polished * gain

    # Transparent look-ahead true-peak limiter (-1.0 dBTP, 0 clips, zero quiet pumping!)
    final = _transparent_peak_limiter(calibrated, ceiling_lin=0.891)

    _write_wav_16bit(out_wav, final)
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(out_wav),
            "-ar",
            str(SAMPLE_RATE),
            "-ac",
            "2",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "320k",
            str(out_mp3),
        ],
        capture_output=True,
        check=True,
    )

    dur = round(final.shape[0] / float(SAMPLE_RATE), 2)
    pk_db = round(20.0 * math.log10(float(np.max(np.abs(final))) + 1e-9), 2)
    rms_db = round(20.0 * math.log10(float(np.sqrt(np.mean(final ** 2))) + 1e-9), 2)
    return {
        "wav_path": str(out_wav),
        "mp3_path": str(out_mp3),
        "duration_sec": dur,
        "peak_dbfs": pk_db,
        "rms_dbfs": rms_db,
    }


def render_with_musescore4(
    musicxml_path: str | Path,
    output_dir: str | Path,
) -> dict:
    """Invoke locally installed MuseScore Studio 4 CLI to render MusicXML with MuseSounds, then master."""
    ms_bin, ms_desc = detect_musescore4_binary()
    if not ms_bin:
        raise RuntimeError(
            "이 PC에서 MuseScore Studio 4 실행 파일을 찾지 못했습니다. "
            "musescore.org에서 무료 MuseScore Studio 4 + MuseSounds를 설치하거나, "
            "다운로드한 `cinematic_musescore4.musicxml`을 MuseScore 4로 직접 열어 내보내 주세요."
        )

    xml_p = Path(musicxml_path)
    out_dir = Path(output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    raw_wav = out_dir / "musesounds_raw.wav"

    res = subprocess.run(
        [ms_bin, "-o", str(raw_wav), str(xml_p)],
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode != 0 or not raw_wav.exists():
        raise RuntimeError(f"MuseScore 4 렌더링 실패: {res.stderr or res.stdout}")

    mastered = master_external_wav(
        raw_wav,
        out_dir / "full_mix_musesounds.wav",
        out_dir / "full_mix_musesounds.mp3",
    )
    mastered["engine"] = ms_desc
    return mastered
