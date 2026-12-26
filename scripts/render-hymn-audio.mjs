/* High-Quality 44.1kHz 16-bit Mastered Hymn Audio Generator (5 Core Verified PD Hymns x 2 Arrangements).
   - Produces two expressive real-instrument arrangements per hymn:
     1) `piano`         : Concert Acoustic Grand Piano (FluidR3_GM Program 0, MIT License)
     2) `piano_strings` : Acoustic Grand Piano + Orchestral String Ensemble (Program 0 + Program 48/49)
   - Uses natural phrase dynamics, stereo sustain pedal (CC64) lifted cleanly on chord changes,
     concert-hall reverb, and FFmpeg 44.1kHz / 16-bit PCM -> 192kbps Stereo MP3 mastering.
   - Outputs `public/audio/hymns/*.mp3` and exact millisecond-synced `src/hymns/hymnAudioManifest.js`. */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { VERIFIED_HYMNS } from '../src/hymns/hymnCatalog.js';
import { extractHymnPlaybackEvents } from '../src/hymns/hymnSchema.js';

const TARGET_HYMN_IDS = [
  'pd-amazing-grace',
  'pd-holy-holy-holy',
  'pd-what-a-friend',
  'pd-nearer-my-god',
  'pd-rock-of-ages',
];

const SOUNDFONT_PATH = '/usr/share/sounds/sf2/FluidR3_GM.sf2';
const OUT_AUDIO_DIR = path.resolve('public/audio/hymns');
const OUT_MANIFEST_PATH = path.resolve('src/hymns/hymnAudioManifest.js');
const INTRO_PAD_SEC = 0.28; // Subtle clean breathing lead-in before beat 0

function encodeVlq(value) {
  let v = Math.max(0, Math.floor(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function uint32Bytes(n) {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function uint16Bytes(n) {
  return [(n >>> 8) & 0xff, n & 0xff];
}

function buildTrackChunk(rawMsgs) {
  rawMsgs.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const body = [];
  let lastTick = 0;
  for (const m of rawMsgs) {
    const delta = Math.max(0, m.tick - lastTick);
    lastTick = m.tick;
    body.push(...encodeVlq(delta), ...m.bytes);
  }
  body.push(0x00, 0xff, 0x2f, 0x00);
  return [0x4d, 0x54, 0x72, 0x6b, ...uint32Bytes(body.length), ...body];
}

/**
 * Build an expressive concert-performance SMF Type-1 MIDI with:
 * - Subtle phrase velocity shaping + natural human micro-timing (~5-12ms)
 * - Clean sustain pedal (CC64) re-pedaling on every harmonic/beat change
 * - Warm doubled bass octave for rich grand piano fullness
 * - Optional orchestral String Ensemble 1 (Prog 48) + Slow Strings pad (Prog 49) for `piano_strings`
 */
function buildConcertMidi(hymn, arrangementId) {
  const TPQ = 480;
  const pb = extractHymnPlaybackEvents(hymn);
  const usPerQuarter = Math.round(pb.secPerQuarter * 1_000_000);
  const leadTicks = Math.round((INTRO_PAD_SEC / pb.secPerQuarter) * TPQ);

  // Measure timings aligned 100% to the rendered audio timeline
  const measureMap = new Map();
  pb.events.forEach((ev) => {
    const startSec = INTRO_PAD_SEC + ev.startSec;
    const endSec = INTRO_PAD_SEC + ev.startSec + ev.durationSec;
    const prev = measureMap.get(ev.measure);
    if (!prev) {
      measureMap.set(ev.measure, { measure: ev.measure, startSec, endSec });
    } else {
      prev.startSec = Math.min(prev.startSec, startSec);
      prev.endSec = Math.max(prev.endSec, endSec);
    }
  });
  const measureTimings = Array.from(measureMap.values())
    .sort((a, b) => a.measure - b.measure)
    .map((m) => ({
      measure: m.measure,
      startSec: Number(m.startSec.toFixed(3)),
      endSec: Number(m.endSec.toFixed(3)),
    }));

  // Track 0: Tempo + Acoustic Grand Piano Right Hand (Soprano + Alto, Ch 0)
  const t0 = [
    {
      tick: 0,
      order: 0,
      bytes: [
        0xff,
        0x51,
        0x03,
        (usPerQuarter >> 16) & 0xff,
        (usPerQuarter >> 8) & 0xff,
        usPerQuarter & 0xff,
      ],
    },
    { tick: 0, order: 1, bytes: [0xc0, 0] }, // Acoustic Grand Piano
    { tick: 0, order: 2, bytes: [0xb0, 7, 114] }, // Volume
    { tick: 0, order: 2, bytes: [0xb0, 10, 68] }, // Slight right stereo image
    { tick: 0, order: 2, bytes: [0xb0, 91, 46] }, // Concert hall reverb send
  ];

  // Track 1: Acoustic Grand Piano Left Hand (Tenor + Bass + gentle sub-octave warmth, Ch 1)
  const t1 = [
    { tick: 0, order: 1, bytes: [0xc1, 0] }, // Acoustic Grand Piano
    { tick: 0, order: 2, bytes: [0xb1, 7, 100] },
    { tick: 0, order: 2, bytes: [0xb1, 10, 56] }, // Slight left stereo image
    { tick: 0, order: 2, bytes: [0xb1, 91, 46] },
  ];

  // Track 2 (only for piano_strings): Orchestral String Ensemble 1 (Ch 2) + Warm Strings (Ch 3)
  const t2 =
    arrangementId === 'piano_strings'
      ? [
          { tick: 0, order: 1, bytes: [0xc2, 48] }, // String Ensemble 1
          { tick: 0, order: 2, bytes: [0xb2, 7, 74] },
          { tick: 0, order: 2, bytes: [0xb2, 10, 48] },
          { tick: 0, order: 2, bytes: [0xb2, 91, 66] },
          { tick: 0, order: 1, bytes: [0xc3, 49] }, // String Ensemble 2 (Slow)
          { tick: 0, order: 2, bytes: [0xb3, 7, 62] },
          { tick: 0, order: 2, bytes: [0xb3, 10, 80] },
          { tick: 0, order: 2, bytes: [0xb3, 91, 72] },
        ]
      : null;

  // Collect chord-change beat points for clean damper pedal lift/press
  const chordChangeTicks = new Set();
  const totalMeasures = measureTimings.length || 16;

  pb.events.forEach((ev, idx) => {
    const startTick = leadTicks + Math.round(ev.startBeats * TPQ);
    const durTicks = Math.max(40, Math.round(ev.durationBeats * TPQ));
    const endTick = startTick + Math.max(36, durTicks - 14);
    chordChangeTicks.add(startTick);

    // Expressive phrase arc: gentle swell toward middle of every 4-measure phrase, warm ritard/softness on cadence
    const phrasePos = ((ev.measure - 1) % 4) / 3; // 0..1
    const phraseArc = 0.92 + Math.sin(phrasePos * Math.PI) * 0.13;
    const isFinalMeasure = ev.measure >= totalMeasures;
    const cadenceShape = isFinalMeasure ? 0.9 : 1.0;

    // Tiny deterministic humanization (0..6 ticks) so chords roll like real pianist fingers
    const rollOffset = ev.voice === 'b' ? 0 : ev.voice === 't' ? 4 : ev.voice === 'a' ? 8 : 11;
    const velBase =
      ev.voice === 's'
        ? 92
        : ev.voice === 'b'
          ? 76
          : ev.voice === 'a'
            ? 68
            : 65;
    const vel = Math.max(40, Math.min(114, Math.round(velBase * phraseArc * cadenceShape + ((idx % 3) - 1) * 2)));

    if (ev.voice === 's' || ev.voice === 'a') {
      t0.push({ tick: startTick + rollOffset, order: 4, bytes: [0x90, ev.midi, vel] });
      t0.push({ tick: endTick, order: 3, bytes: [0x80, ev.midi, 0] });
    } else {
      t1.push({ tick: startTick + rollOffset, order: 4, bytes: [0x91, ev.midi, vel] });
      t1.push({ tick: endTick, order: 3, bytes: [0x81, ev.midi, 0] });
      // Add soft sub-octave bass reinforcement on strong long bass notes for warm grand-piano depth
      if (ev.voice === 'b' && ev.durationBeats >= 1.5 && ev.midi >= 45) {
        const subMidi = ev.midi - 12;
        const subVel = Math.max(36, Math.round(vel * 0.68));
        t1.push({ tick: startTick, order: 4, bytes: [0x91, subMidi, subVel] });
        t1.push({ tick: endTick, order: 3, bytes: [0x81, subMidi, 0] });
      }
    }

    if (t2) {
      // Legato strings follow Soprano (Ch 2) & Alto/Tenor/Bass (Ch 3) with smooth overlap
      const strEnd = startTick + durTicks;
      if (ev.voice === 's') {
        const strVel = Math.max(48, Math.min(92, Math.round(vel * 0.82)));
        t2.push({ tick: startTick + 10, order: 4, bytes: [0x92, ev.midi, strVel] });
        t2.push({ tick: strEnd, order: 3, bytes: [0x82, ev.midi, 0] });
      } else {
        const padVel = Math.max(40, Math.min(82, Math.round(vel * 0.74)));
        t2.push({ tick: startTick + 14, order: 4, bytes: [0x93, ev.midi, padVel] });
        t2.push({ tick: strEnd, order: 3, bytes: [0x83, ev.midi, 0] });
      }
    }
  });

  // Clean sustain pedal (CC64) lifting just before each chord onset and pressing right after
  const sortedPedalTicks = Array.from(chordChangeTicks).sort((a, b) => a - b);
  let lastPedalTick = -9999;
  for (const pt of sortedPedalTicks) {
    if (pt - lastPedalTick < TPQ * 0.75) continue;
    lastPedalTick = pt;
    const liftTick = Math.max(0, pt - 18);
    const pressTick = pt + 18;
    t0.push({ tick: liftTick, order: 2, bytes: [0xb0, 64, 0] });
    t0.push({ tick: pressTick, order: 5, bytes: [0xb0, 64, 108] });
    t1.push({ tick: liftTick, order: 2, bytes: [0xb1, 64, 0] });
    t1.push({ tick: pressTick, order: 5, bytes: [0xb1, 64, 108] });
  }
  const finalReleaseTick = leadTicks + Math.round((pb.totalBeats + 1.5) * TPQ);
  t0.push({ tick: finalReleaseTick, order: 6, bytes: [0xb0, 64, 0] });
  t1.push({ tick: finalReleaseTick, order: 6, bytes: [0xb1, 64, 0] });

  const tracks = [buildTrackChunk(t0), buildTrackChunk(t1)];
  if (t2) tracks.push(buildTrackChunk(t2));

  const header = [
    0x4d, 0x54, 0x68, 0x64,
    ...uint32Bytes(6),
    ...uint16Bytes(1),
    ...uint16Bytes(tracks.length),
    ...uint16Bytes(TPQ),
  ];

  return {
    midiBytes: new Uint8Array([...header, ...tracks.flat()]),
    measureTimings,
  };
}

function probeDurationSec(filePath) {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { encoding: 'utf8' }
  ).trim();
  return Number.parseFloat(out) || 0;
}

function main() {
  if (!fs.existsSync(SOUNDFONT_PATH)) {
    throw new Error(`Missing SoundFont: ${SOUNDFONT_PATH}`);
  }
  fs.mkdirSync(OUT_AUDIO_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hymn-render-'));

  const manifest = {};

  const arrangements = [
    {
      id: 'piano',
      label_ko: '고음질 피아노 연주',
      short_label: '피아노',
      instruments: 'Acoustic Grand Piano (FluidR3_GM 실제 그랜드 피아노 멀티샘플)',
      reverbRoom: 0.55,
      reverbLevel: 0.42,
    },
    {
      id: 'piano_strings',
      label_ko: '피아노 + 스트링 앙상블',
      short_label: '피아노+스트링',
      instruments: 'Acoustic Grand Piano + Orchestral String Ensemble (FluidR3_GM)',
      reverbRoom: 0.68,
      reverbLevel: 0.52,
    },
  ];

  for (const hymnId of TARGET_HYMN_IDS) {
    const hymn = VERIFIED_HYMNS.find((h) => h.hymn_id === hymnId);
    if (!hymn) throw new Error(`Hymn not found in catalog: ${hymnId}`);

    manifest[hymnId] = [];

    for (const arr of arrangements) {
      const fileStem = `${hymnId}__${arr.id}`;
      const midPath = path.join(tmpDir, `${fileStem}.mid`);
      const wavPath = path.join(tmpDir, `${fileStem}.wav`);
      const mp3File = `${fileStem}.mp3`;
      const mp3Path = path.join(OUT_AUDIO_DIR, mp3File);

      const { midiBytes, measureTimings } = buildConcertMidi(hymn, arr.id);
      fs.writeFileSync(midPath, midiBytes);

      // Render 44.1kHz 16-bit Stereo PCM WAV using FluidSynth + FluidR3_GM real acoustic samples
      execFileSync(
        'fluidsynth',
        [
          '-ni',
          '-T', 'wav',
          '-O', 's16',
          '-r', '44100',
          '-g', '0.78',
          '-R', '1',
          '-C', '1',
          '-o', `synth.reverb.room-size=${arr.reverbRoom}`,
          '-o', `synth.reverb.level=${arr.reverbLevel}`,
          '-F', wavPath,
          SOUNDFONT_PATH,
          midPath,
        ],
        { stdio: 'pipe' }
      );

      // Master at 44.1kHz Stereo 192kbps MP3 with gentle concert hall warmth & loudness normalization
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-i', wavPath,
          '-ar', '44100',
          '-ac', '2',
          '-af', 'highpass=f=28,lowpass=f=18500,loudnorm=I=-16:TP=-1.5:LRA=11',
          '-c:a', 'libmp3lame',
          '-b:a', '192k',
          '-id3v2_version', '3',
          '-metadata', `title=${hymn.title_ko} (${arr.label_ko})`,
          '-metadata', `artist=${hymn.composer}`,
          '-metadata', 'album=말씀 성경 퍼블릭 도메인 찬송가',
          mp3Path,
        ],
        { stdio: 'pipe' }
      );

      const durationSec = Number(probeDurationSec(mp3Path).toFixed(3));
      const sizeBytes = fs.statSync(mp3Path).size;

      // Clamp last measure endSec to actual mastered duration
      if (measureTimings.length > 0) {
        const last = measureTimings[measureTimings.length - 1];
        last.endSec = Math.max(last.endSec, durationSec);
      }

      manifest[hymnId].push({
        track_id: fileStem,
        category: 'hymn_performance',
        arrangement_id: arr.id,
        label_ko: arr.label_ko,
        short_label: arr.short_label,
        instruments: arr.instruments,
        url: `./audio/hymns/${mp3File}`,
        format: 'MP3',
        sample_rate_hz: 44100,
        bit_depth: 16,
        bitrate_kbps: 192,
        channels: 2,
        duration_sec: durationSec,
        size_bytes: sizeBytes,
        measure_timings: measureTimings,
        audio_copyright_status: 'verified_open_production',
        audio_license: '직접 제작 마스터링 음원 (CC0) · FluidR3_GM 실제 악기 멀티샘플 (MIT License)',
        audio_copyright_source:
          '음원 제작: 앱 자체 4성부 연주 마스터링 (44.1kHz/16-bit/192kbps MP3, 배포 권한 확보) · 악기 샘플: FluidR3_GM (Frank Wen, MIT License)',
      });

      console.log(
        `Rendered ${mp3File}: ${durationSec.toFixed(1)}s, ${(sizeBytes / 1024).toFixed(0)}KB, ${measureTimings.length} measures`
      );
    }
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });

  const moduleSrc = `/* Auto-generated High-Quality Hymn Performance Audio Manifest (44.1kHz / 16-bit Mastered MP3).
   - Strictly separated from Meditation BGM (category: 'hymn_performance').
   - Each track carries independent audio copyright & provenance metadata plus millisecond measure timings. */

export const HYMN_AUDIO_CATEGORY = 'hymn_performance';

export const HYMN_AUDIO_MANIFEST = ${JSON.stringify(manifest, null, 2)};

export function getHymnAudioTracks(hymnId) {
  return HYMN_AUDIO_MANIFEST[hymnId] || [];
}
`;

  fs.writeFileSync(OUT_MANIFEST_PATH, moduleSrc, 'utf8');
  console.log(`Wrote manifest: ${OUT_MANIFEST_PATH}`);
}

main();
