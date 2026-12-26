"""Phase 2: Orchestral Instrument Definitions, Playable Ranges, Stage Panning, and Mix Profiles.

Every instrument has:
- Strict physical playable MIDI range (min_midi .. max_midi)
- Sweet-spot orchestral voicing range (sweet_min .. sweet_max)
- General MIDI program numbers (ensemble + optional solo timbre)
- Realistic concert-hall stage panning (-1.0 left .. +1.0 right)
- Depth-aware reverb send & EQ shaping parameters for natural orchestral mixing
"""

from dataclasses import dataclass
from typing import Dict, List


@dataclass(frozen=True)
class InstrumentSpec:
    id: str
    name_en: str
    name_ko: str
    role_ko: str
    section: str  # 'keyboard' | 'strings' | 'woodwinds' | 'brass' | 'percussion'
    gm_program: int
    solo_program: int
    midi_channel: int  # 0..15 (avoid 9 which is GM drums)
    min_midi: int
    max_midi: int
    sweet_min: int
    sweet_max: int
    clef: str  # 'treble' | 'alto' | 'bass'
    pan: float  # -1.0 (far left) to +1.0 (far right)
    base_gain_db: float
    reverb_send: float  # 0.0 .. 1.0 (back sections sit deeper in the hall)
    highpass_hz: float
    lowpass_hz: float
    warmth_db: float  # gentle low-mid boost/cut around 300 Hz
    air_db: float  # gentle presence/air shelf around 4-6 kHz


# 10 Core Orchestral Instruments matching project specification
INSTRUMENTS: Dict[str, InstrumentSpec] = {
    "grand_piano": InstrumentSpec(
        id="grand_piano",
        name_en="Grand Piano",
        name_ko="그랜드 피아노",
        role_ko="기본 화성과 리듬",
        section="keyboard",
        gm_program=0,      # Acoustic Grand Piano
        solo_program=0,
        midi_channel=0,
        min_midi=21,       # A0
        max_midi=108,      # C8
        sweet_min=43,      # G2
        sweet_max=79,      # G5
        clef="treble",
        pan=-0.18,
        base_gain_db=-1.5,
        reverb_send=0.28,
        highpass_hz=35.0,
        lowpass_hz=15000.0,
        warmth_db=0.5,
        air_db=0.6,
    ),
    "violin_1": InstrumentSpec(
        id="violin_1",
        name_en="Violin I",
        name_ko="제1바이올린",
        role_ko="주요 멜로디 및 고음역",
        section="strings",
        gm_program=48,     # Lush Orchestral String Ensemble 1 (warm symphonic bow)
        solo_program=40,   # Solo Violin for intimate Intro/Ending passages
        midi_channel=1,
        min_midi=55,       # G3
        max_midi=96,       # C7
        sweet_min=60,      # C4
        sweet_max=86,      # D6
        clef="treble",
        pan=-0.52,
        base_gain_db=-0.8,
        reverb_send=0.38,
        highpass_hz=185.0,
        lowpass_hz=12500.0,
        warmth_db=0.5,
        air_db=1.2,
    ),
    "violin_2": InstrumentSpec(
        id="violin_2",
        name_en="Violin II",
        name_ko="제2바이올린",
        role_ko="화성 및 보조 선율",
        section="strings",
        gm_program=49,     # Slow Strings (velvety inner blend)
        solo_program=48,
        midi_channel=2,
        min_midi=55,       # G3
        max_midi=88,       # E6
        sweet_min=57,      # A3
        sweet_max=79,      # G5
        clef="treble",
        pan=-0.28,
        base_gain_db=-3.2,
        reverb_send=0.40,
        highpass_hz=175.0,
        lowpass_hz=11000.0,
        warmth_db=0.8,
        air_db=0.4,
    ),
    "viola": InstrumentSpec(
        id="viola",
        name_en="Viola",
        name_ko="비올라",
        role_ko="중간 화성",
        section="strings",
        gm_program=49,     # Warm Slow Strings / Viola section
        solo_program=41,   # Solo Viola
        midi_channel=3,
        min_midi=48,       # C3
        max_midi=81,       # A5
        sweet_min=50,      # D3
        sweet_max=69,      # A4
        clef="alto",
        pan=0.05,
        base_gain_db=-3.0,
        reverb_send=0.42,
        highpass_hz=125.0,
        lowpass_hz=9500.0,
        warmth_db=1.2,
        air_db=0.0,
    ),
    "cello": InstrumentSpec(
        id="cello",
        name_en="Cello",
        name_ko="첼로",
        role_ko="풍성한 저음 및 선율",
        section="strings",
        gm_program=42,     # Cello (expressive rich tenor/bass)
        solo_program=42,
        midi_channel=4,
        min_midi=36,       # C2
        max_midi=69,       # A4
        sweet_min=40,      # E2
        sweet_max=62,      # D4
        clef="bass",
        pan=0.38,
        base_gain_db=-1.6,
        reverb_send=0.38,
        highpass_hz=60.0,
        lowpass_hz=9000.0,
        warmth_db=1.5,
        air_db=0.3,
    ),
    "double_bass": InstrumentSpec(
        id="double_bass",
        name_en="Double Bass",
        name_ko="더블 베이스",
        role_ko="깊은 베이스 기반",
        section="strings",
        gm_program=43,     # Contrabass
        solo_program=43,
        midi_channel=5,
        min_midi=28,       # E1 (sounding)
        max_midi=55,       # G3
        sweet_min=31,      # G1
        sweet_max=48,      # C3
        clef="bass",
        pan=0.58,
        base_gain_db=-2.2,
        reverb_send=0.30,
        highpass_hz=30.0,
        lowpass_hz=4500.0,
        warmth_db=1.0,
        air_db=-1.0,
    ),
    "flute": InstrumentSpec(
        id="flute",
        name_en="Flute",
        name_ko="플루트",
        role_ko="보조 멜로디 및 데스칸트",
        section="woodwinds",
        gm_program=73,     # Concert Flute
        solo_program=73,
        midi_channel=6,
        min_midi=60,       # C4
        max_midi=96,       # C7
        sweet_min=71,      # B4
        sweet_max=91,      # G6
        clef="treble",
        pan=-0.16,
        base_gain_db=-4.2,
        reverb_send=0.48,
        highpass_hz=250.0,
        lowpass_hz=13500.0,
        warmth_db=-0.5,
        air_db=1.4,
    ),
    "french_horn": InstrumentSpec(
        id="french_horn",
        name_en="French Horn",
        name_ko="프렌치 호른",
        role_ko="웅장하고 따뜻한 화성",
        section="brass",
        gm_program=60,     # French Horn
        solo_program=60,
        midi_channel=7,
        min_midi=41,       # F2
        max_midi=77,       # F5
        sweet_min=48,      # C3
        sweet_max=67,      # G4
        clef="treble",
        pan=-0.34,
        base_gain_db=-3.6,
        reverb_send=0.54,
        highpass_hz=90.0,
        lowpass_hz=8200.0,
        warmth_db=1.4,
        air_db=-0.4,
    ),
    "trumpet": InstrumentSpec(
        id="trumpet",
        name_en="Trumpet",
        name_ko="트럼펫",
        role_ko="클라이맥스 강조",
        section="brass",
        gm_program=56,     # Trumpet
        solo_program=56,
        midi_channel=8,
        min_midi=52,       # E3
        max_midi=84,       # C6
        sweet_min=62,      # D4
        sweet_max=79,      # G5
        clef="treble",
        pan=0.32,
        base_gain_db=-5.2,
        reverb_send=0.56,
        highpass_hz=160.0,
        lowpass_hz=10500.0,
        warmth_db=0.0,
        air_db=0.4,
    ),
    "timpani": InstrumentSpec(
        id="timpani",
        name_en="Timpani",
        name_ko="팀파니",
        role_ko="극적인 강조 및 크레센도 롤",
        section="percussion",
        gm_program=47,     # Orchestral Timpani
        solo_program=47,
        midi_channel=10,   # Skip channel 9 (GM percussion kit)
        min_midi=38,       # D2
        max_midi=57,       # A3
        sweet_min=40,      # E2
        sweet_max=52,      # E3
        clef="bass",
        pan=0.08,
        base_gain_db=-4.8,
        reverb_send=0.52,
        highpass_hz=35.0,
        lowpass_hz=4000.0,
        warmth_db=1.5,
        air_db=-1.5,
    ),
}

INSTRUMENT_ORDER: List[str] = [
    "flute",
    "french_horn",
    "trumpet",
    "timpani",
    "grand_piano",
    "violin_1",
    "violin_2",
    "viola",
    "cello",
    "double_bass",
]


def clamp_pitch_to_range(midi_pitch: int, spec: InstrumentSpec, prefer_sweet: bool = True) -> int:
    """Shift a pitch by octaves so it stays comfortably within the instrument's playable range."""
    lo = spec.sweet_min if prefer_sweet else spec.min_midi
    hi = spec.sweet_max if prefer_sweet else spec.max_midi
    p = int(round(midi_pitch))
    while p < lo and p + 12 <= spec.max_midi:
        p += 12
    while p > hi and p - 12 >= spec.min_midi:
        p -= 12
    return max(spec.min_midi, min(spec.max_midi, p))


def serialize_instruments_metadata() -> List[dict]:
    """Return UI-friendly metadata for all 10 orchestral instruments."""
    result = []
    for inst_id in INSTRUMENT_ORDER:
        s = INSTRUMENTS[inst_id]
        result.append(
            {
                "id": s.id,
                "name_en": s.name_en,
                "name_ko": s.name_ko,
                "role_ko": s.role_ko,
                "section": s.section,
                "min_midi": s.min_midi,
                "max_midi": s.max_midi,
                "pan": s.pan,
            }
        )
    return result
