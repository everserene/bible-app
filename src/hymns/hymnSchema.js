/* Standards-compliant MusicXML 4.0 (score-partwise) + Standard MIDI File (SMF Type 1)
   compiler for verified Public-Domain 4-part (SATB) hymns.
   - Generates real MusicXML with grand staff (Treble: Soprano/Alto, Bass: Tenor/Bass),
     key & time signatures, dotted notes, ties, slurs, rests, chord symbols (<harmony>),
     and syllable-aligned Korean (verse 1) & English (verse 2) lyrics.
   - Generates note-for-note matching MIDI binary + structured playback events from the
     exact same SATB score representation so visual score and audio playback always agree 100%. */

const DIVISIONS = 4; // 1 quarter note = 4 divisions (supports 16th notes & dotted eighths cleanly)

const STEP_TO_SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const KEY_TO_FIFTHS = {
  Cb: -7,
  Gb: -6,
  Db: -5,
  Ab: -4,
  Eb: -3,
  Bb: -2,
  F: -1,
  C: 0,
  G: 1,
  D: 2,
  A: 3,
  E: 4,
  B: 5,
  'F#': 6,
  'C#': 7,
};

// Duration in quarter-note beats -> MusicXML type + dots
function beatsToNotation(beats) {
  const divs = Math.round(beats * DIVISIONS);
  const table = {
    16: { type: 'whole', dots: 0 },
    12: { type: 'half', dots: 1 },
    8: { type: 'half', dots: 0 },
    6: { type: 'quarter', dots: 1 },
    4: { type: 'quarter', dots: 0 },
    3: { type: 'eighth', dots: 1 },
    2: { type: 'eighth', dots: 0 },
    1: { type: '16th', dots: 0 },
  };
  return {
    divs,
    ...(table[divs] || { type: 'quarter', dots: 0 }),
  };
}

export function parsePitch(pitchStr) {
  if (!pitchStr || pitchStr === 'R' || pitchStr === 'rest') return null;
  const m = String(pitchStr).trim().match(/^([A-Ga-g])([#b]?)(-?\d)$/);
  if (!m) return null;
  const step = m[1].toUpperCase();
  const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  const octave = Number.parseInt(m[3], 10);
  const midi = (octave + 1) * 12 + STEP_TO_SEMITONE[step] + alter;
  return { step, alter, octave, midi };
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseChordSymbol(symbol) {
  const s = String(symbol || '').trim();
  const m = s.match(/^([A-G])([#b]?)(m7|maj7|dim7|dim|aug|sus4|sus2|m|7|6)?(?:\/([A-G])([#b]?))?$/);
  if (!m) return null;
  const [, rootStep, rootAcc, quality, bassStep, bassAcc] = m;
  const kindMap = {
    '': { kind: 'major', text: '' },
    m: { kind: 'minor', text: 'm' },
    '7': { kind: 'dominant', text: '7' },
    m7: { kind: 'minor-seventh', text: 'm7' },
    maj7: { kind: 'major-seventh', text: 'maj7' },
    dim: { kind: 'diminished', text: 'dim' },
    dim7: { kind: 'diminished-seventh', text: 'dim7' },
    aug: { kind: 'augmented', text: 'aug' },
    sus4: { kind: 'suspended-fourth', text: 'sus4' },
    sus2: { kind: 'suspended-second', text: 'sus2' },
    '6': { kind: 'major-sixth', text: '6' },
  };
  const k = kindMap[quality || ''] || kindMap[''];
  return {
    rootStep,
    rootAlter: rootAcc === '#' ? 1 : rootAcc === 'b' ? -1 : 0,
    kind: k.kind,
    kindText: k.text,
    bassStep: bassStep || null,
    bassAlter: bassAcc === '#' ? 1 : bassAcc === 'b' ? -1 : 0,
  };
}

function buildHarmonyXml(chordStr) {
  const parsed = parseChordSymbol(chordStr);
  if (!parsed) return '';
  let xml = '      <harmony print-frame="no">\n';
  xml += '        <root>\n';
  xml += `          <root-step>${parsed.rootStep}</root-step>\n`;
  if (parsed.rootAlter !== 0) {
    xml += `          <root-alter>${parsed.rootAlter}</root-alter>\n`;
  }
  xml += '        </root>\n';
  xml += `        <kind text="${escapeXml(parsed.kindText)}">${parsed.kind}</kind>\n`;
  if (parsed.bassStep) {
    xml += '        <bass>\n';
    xml += `          <bass-step>${parsed.bassStep}</bass-step>\n`;
    if (parsed.bassAlter !== 0) {
      xml += `          <bass-alter>${parsed.bassAlter}</bass-alter>\n`;
    }
    xml += '        </bass>\n';
  }
  xml += '      </harmony>\n';
  return xml;
}

function parseLyricToken(raw) {
  if (!raw || raw === '_' || raw === '') return null;
  const s = String(raw);
  const startsDash = s.startsWith('-');
  const endsDash = s.endsWith('-');
  const text = s.replace(/^-+|-+$/g, '');
  if (!text) return null;
  let syllabic = 'single';
  if (startsDash && endsDash) syllabic = 'middle';
  else if (endsDash) syllabic = 'begin';
  else if (startsDash) syllabic = 'end';
  return { syllabic, text };
}

function buildNoteXml({
  pitchStr,
  beats,
  voice,
  staff,
  stem,
  tie = null,
  slur = null,
  koLyric = null,
  enLyric = null,
  showKo = true,
  showEn = true,
}) {
  const { divs, type, dots } = beatsToNotation(beats);
  const p = parsePitch(pitchStr);
  let xml = '      <note>\n';

  if (!p) {
    xml += '        <rest/>\n';
  } else {
    xml += '        <pitch>\n';
    xml += `          <step>${p.step}</step>\n`;
    if (p.alter !== 0) {
      xml += `          <alter>${p.alter}</alter>\n`;
    }
    xml += `          <octave>${p.octave}</octave>\n`;
    xml += '        </pitch>\n';
  }

  xml += `        <duration>${divs}</duration>\n`;
  if (p && (tie === 'stop' || tie === 'both')) {
    xml += '        <tie type="stop"/>\n';
  }
  if (p && (tie === 'start' || tie === 'both')) {
    xml += '        <tie type="start"/>\n';
  }
  xml += `        <voice>${voice}</voice>\n`;
  xml += `        <type>${type}</type>\n`;
  for (let d = 0; d < dots; d += 1) {
    xml += '        <dot/>\n';
  }
  if (p && stem) {
    xml += `        <stem>${stem}</stem>\n`;
  }
  xml += `        <staff>${staff}</staff>\n`;

  const hasNotations = Boolean(p && (tie || slur));
  if (hasNotations) {
    xml += '        <notations>\n';
    if (tie === 'stop' || tie === 'both') xml += '          <tied type="stop"/>\n';
    if (tie === 'start' || tie === 'both') xml += '          <tied type="start"/>\n';
    if (slur === 'start') xml += '          <slur type="start" number="1"/>\n';
    if (slur === 'stop') xml += '          <slur type="stop" number="1"/>\n';
    xml += '        </notations>\n';
  }

  if (p && voice === 1) {
    let lyricNum = 1;
    if (showKo) {
      const kTok = parseLyricToken(koLyric);
      if (kTok) {
        xml += `        <lyric number="${lyricNum}">\n`;
        xml += `          <syllabic>${kTok.syllabic}</syllabic>\n`;
        xml += `          <text>${escapeXml(kTok.text)}</text>\n`;
        xml += '        </lyric>\n';
      }
      lyricNum += 1;
    }
    if (showEn) {
      const eTok = parseLyricToken(enLyric);
      if (eTok) {
        xml += `        <lyric number="${lyricNum}">\n`;
        xml += `          <syllabic>${eTok.syllabic}</syllabic>\n`;
        xml += `          <text>${escapeXml(eTok.text)}</text>\n`;
        xml += '        </lyric>\n';
      }
    }
  }

  xml += '      </note>\n';
  return xml;
}

/**
 * Compile a verified hymn score definition into standards-compliant MusicXML 4.0.
 * `lyricMode`: 'both' | 'ko' | 'en' | 'none'
 */
export function buildHymnMusicXml(hymn, options = {}) {
  const lyricMode = options.lyricMode || 'both';
  const showKo = lyricMode === 'both' || lyricMode === 'ko';
  const showEn = lyricMode === 'both' || lyricMode === 'en';
  const fifths = KEY_TO_FIFTHS[hymn.key_signature] ?? 0;
  const [beatsNum, beatType] = String(hymn.time_signature || '4/4')
    .split('/')
    .map((n) => Number.parseInt(n, 10) || 4);
  const tempo = hymn.tempo || 88;
  const measures = Array.isArray(hymn.score?.measures) ? hymn.score.measures : [];

  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n';
  xml += '<score-partwise version="4.0">\n';
  xml += '  <work>\n';
  xml += `    <work-number>${escapeXml(String(hymn.hymn_number))}</work-number>\n`;
  xml += `    <work-title>${escapeXml(`${hymn.hymn_number}. ${hymn.title_ko} (${hymn.title_en})`)}</work-title>\n`;
  xml += '  </work>\n';
  xml += '  <identification>\n';
  xml += `    <creator type="composer">${escapeXml(hymn.composer)}</creator>\n`;
  xml += `    <creator type="lyricist">${escapeXml(hymn.lyricist)}</creator>\n`;
  xml += `    <rights>${escapeXml(hymn.copyright_status === 'public_domain' ? 'Public Domain' : hymn.copyright_status)}</rights>\n`;
  xml += '  </identification>\n';
  xml += '  <part-list>\n';
  xml += '    <score-part id="P1">\n';
  xml += '      <part-name print-object="no">Piano / SATB</part-name>\n';
  xml += '      <score-instrument id="P1-I1"><instrument-name>Acoustic Grand Piano</instrument-name></score-instrument>\n';
  xml += '      <midi-instrument id="P1-I1"><midi-channel>1</midi-channel><midi-program>1</midi-program></midi-instrument>\n';
  xml += '    </score-part>\n';
  xml += '  </part-list>\n';
  xml += '  <part id="P1">\n';

  measures.forEach((meas, idx) => {
    const mNum = idx + 1;
    const isPickup = idx === 0 && Boolean(meas.pickup);
    xml += `    <measure number="${mNum}"${isPickup ? ' implicit="yes"' : ''}>\n`;

    if (idx === 0) {
      xml += '      <attributes>\n';
      xml += `        <divisions>${DIVISIONS}</divisions>\n`;
      xml += '        <key>\n';
      xml += `          <fifths>${fifths}</fifths>\n`;
      xml += '          <mode>major</mode>\n';
      xml += '        </key>\n';
      xml += '        <time>\n';
      xml += `          <beats>${beatsNum}</beats>\n`;
      xml += `          <beat-type>${beatType}</beat-type>\n`;
      xml += '        </time>\n';
      xml += '        <staves>2</staves>\n';
      xml += '        <clef number="1"><sign>G</sign><line>2</line></clef>\n';
      xml += '        <clef number="2"><sign>F</sign><line>4</line></clef>\n';
      xml += '      </attributes>\n';
      xml += '      <direction placement="above">\n';
      xml += '        <direction-type>\n';
      xml += '          <metronome parentheses="no">\n';
      xml += `            <beat-unit>${beatType === 8 && beatsNum === 6 ? 'quarter' : 'quarter'}</beat-unit>\n`;
      if (beatType === 8 && beatsNum === 6) {
        xml += '            <beat-unit-dot/>\n';
      }
      xml += `            <per-minute>${tempo}</per-minute>\n`;
      xml += '          </metronome>\n';
      xml += '        </direction-type>\n';
      xml += `        <sound tempo="${tempo}"/>\n`;
      xml += '      </direction>\n';
    }

    const events = Array.isArray(meas.events) ? meas.events : [];
    const totalMeasureDivs = events.reduce(
      (sum, ev) => sum + Math.round((ev.d || 1) * DIVISIONS),
      0
    );

    // Voice 1 (Soprano, Staff 1, stem up) + Chord Symbols + Aligned Lyrics
    events.forEach((ev) => {
      if (ev.c) {
        xml += buildHarmonyXml(ev.c);
      }
      xml += buildNoteXml({
        pitchStr: ev.s,
        beats: ev.d,
        voice: 1,
        staff: 1,
        stem: 'up',
        tie: ev.tie || null,
        slur: ev.slur || null,
        koLyric: ev.ko || null,
        enLyric: ev.en || null,
        showKo,
        showEn,
      });
    });

    // Voice 2 (Alto, Staff 1, stem down)
    if (totalMeasureDivs > 0) {
      xml += `      <backup><duration>${totalMeasureDivs}</duration></backup>\n`;
      events.forEach((ev) => {
        xml += buildNoteXml({
          pitchStr: ev.a || 'R',
          beats: ev.d,
          voice: 2,
          staff: 1,
          stem: 'down',
          tie: ev.tieA || (ev.tie && ev.a ? ev.tie : null),
        });
      });

      // Voice 3 (Tenor, Staff 2, stem up)
      xml += `      <backup><duration>${totalMeasureDivs}</duration></backup>\n`;
      events.forEach((ev) => {
        xml += buildNoteXml({
          pitchStr: ev.t || 'R',
          beats: ev.d,
          voice: 3,
          staff: 2,
          stem: 'up',
          tie: ev.tieT || (ev.tie && ev.t ? ev.tie : null),
        });
      });

      // Voice 4 (Bass, Staff 2, stem down)
      xml += `      <backup><duration>${totalMeasureDivs}</duration></backup>\n`;
      events.forEach((ev) => {
        xml += buildNoteXml({
          pitchStr: ev.b || 'R',
          beats: ev.d,
          voice: 4,
          staff: 2,
          stem: 'down',
          tie: ev.tieB || (ev.tie && ev.b ? ev.tie : null),
        });
      });
    }

    if (idx === measures.length - 1) {
      xml += '      <barline location="right"><bar-style>light-heavy</bar-style></barline>\n';
    }

    xml += '    </measure>\n';
  });

  xml += '  </part>\n';
  xml += '</score-partwise>\n';
  return xml;
}

/**
 * Extract exact timeline of playback note events (with tied notes merged!) directly from
 * the hymn score definition so Web Audio playback matches the engraved score 100%.
 * Separates `melody` (Soprano) and `accompaniment` (Alto/Tenor/Bass) for independent volume control!
 */
export function extractHymnPlaybackEvents(hymn) {
  const tempo = hymn.tempo || 88;
  const [, beatType] = String(hymn.time_signature || '4/4')
    .split('/')
    .map((n) => Number.parseInt(n, 10) || 4);
  const [beatsNum] = String(hymn.time_signature || '4/4')
    .split('/')
    .map((n) => Number.parseInt(n, 10) || 4);
  // In 6/8, tempo is dotted-quarter (= 1.5 quarter-notes) per minute; otherwise quarter-note per minute
  const quarterNotesPerMin = beatType === 8 && beatsNum === 6 ? tempo * 1.5 : tempo;
  const secPerQuarter = 60 / quarterNotesPerMin;

  const events = [];
  const activeTieByVoice = { s: null, a: null, t: null, b: null };
  let cursorBeats = 0;

  const measures = Array.isArray(hymn.score?.measures) ? hymn.score.measures : [];
  measures.forEach((meas, mIdx) => {
    (meas.events || []).forEach((ev) => {
      const durBeats = Number(ev.d) || 1;
      const startSec = cursorBeats * secPerQuarter;
      const durSec = durBeats * secPerQuarter;

      const voiceSpecs = [
        { key: 's', role: 'melody', pitch: ev.s, tie: ev.tie || null, vel: 0.92 },
        { key: 'a', role: 'accompaniment', pitch: ev.a, tie: ev.tieA || ev.tie || null, vel: 0.62 },
        { key: 't', role: 'accompaniment', pitch: ev.t, tie: ev.tieT || ev.tie || null, vel: 0.6 },
        { key: 'b', role: 'accompaniment', pitch: ev.b, tie: ev.tieB || ev.tie || null, vel: 0.72 },
      ];

      voiceSpecs.forEach(({ key, role, pitch, tie, vel }) => {
        const parsed = parsePitch(pitch);
        if (!parsed) {
          activeTieByVoice[key] = null;
          return;
        }
        if ((tie === 'stop' || tie === 'both') && activeTieByVoice[key]?.midi === parsed.midi) {
          activeTieByVoice[key].durationBeats += durBeats;
          activeTieByVoice[key].durationSec += durSec;
          if (tie === 'stop') {
            activeTieByVoice[key] = null;
          }
          return;
        }
        const noteEvt = {
          role,
          voice: key,
          midi: parsed.midi,
          pitch,
          measure: mIdx + 1,
          startBeats: cursorBeats,
          durationBeats: durBeats,
          startSec,
          durationSec: durSec,
          velocity: vel,
        };
        events.push(noteEvt);
        if (tie === 'start' || tie === 'both') {
          activeTieByVoice[key] = noteEvt;
        } else {
          activeTieByVoice[key] = null;
        }
      });

      cursorBeats += durBeats;
    });
  });

  return {
    events,
    totalBeats: cursorBeats,
    totalSec: cursorBeats * secPerQuarter,
    secPerQuarter,
    tempo,
  };
}

// Encode variable-length quantity (VLQ) for Standard MIDI File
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

/**
 * Compile Standard MIDI File (SMF Type 1, 2 tracks: Track 0 Melody, Track 1 Piano Accompaniment)
 * directly from the exact same SATB note timeline as the MusicXML score.
 * Returns Uint8Array binary MIDI data (can also be downloaded as `.mid`!).
 */
export function buildHymnMidiBinary(hymn) {
  const TPQ = 480;
  const { events, secPerQuarter } = extractHymnPlaybackEvents(hymn);
  const usPerQuarter = Math.round(secPerQuarter * 1_000_000);

  const buildTrack = (trackEvents, channel, includeTempo) => {
    const rawMsgs = [];
    if (includeTempo) {
      rawMsgs.push({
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
      });
    }
    // Program Change -> Acoustic Grand Piano (0)
    rawMsgs.push({ tick: 0, order: 1, bytes: [0xc0 | channel, 0] });

    trackEvents.forEach((ev) => {
      const startTick = Math.round(ev.startBeats * TPQ);
      const endTick = Math.max(startTick + 30, Math.round((ev.startBeats + ev.durationBeats) * TPQ) - 8);
      const vel = Math.max(1, Math.min(127, Math.round(ev.velocity * 115)));
      rawMsgs.push({ tick: startTick, order: 3, bytes: [0x90 | channel, ev.midi, vel] });
      rawMsgs.push({ tick: endTick, order: 2, bytes: [0x80 | channel, ev.midi, 0] });
    });

    rawMsgs.sort((a, b) => a.tick - b.tick || a.order - b.order);

    const body = [];
    let lastTick = 0;
    rawMsgs.forEach((m) => {
      const delta = Math.max(0, m.tick - lastTick);
      lastTick = m.tick;
      body.push(...encodeVlq(delta), ...m.bytes);
    });
    // End of track meta event
    body.push(0x00, 0xff, 0x2f, 0x00);

    return [0x4d, 0x54, 0x72, 0x6b, ...uint32Bytes(body.length), ...body];
  };

  const melodyTrack = buildTrack(
    events.filter((e) => e.role === 'melody'),
    0,
    true
  );
  const accompTrack = buildTrack(
    events.filter((e) => e.role === 'accompaniment'),
    1,
    false
  );

  // Header chunk: MThd, length 6, format 1, 2 tracks, TPQ
  const header = [
    0x4d, 0x54, 0x68, 0x64,
    ...uint32Bytes(6),
    ...uint16Bytes(1),
    ...uint16Bytes(2),
    ...uint16Bytes(TPQ),
  ];

  return new Uint8Array([...header, ...melodyTrack, ...accompTrack]);
}

/**
 * Validate a hymn entry against the strict copyright & schema requirements.
 */
export function validatePublicDomainHymn(hymn) {
  const required = [
    'hymn_id',
    'title_ko',
    'title_en',
    'hymn_number',
    'composer',
    'lyricist',
    'translator',
    'key_signature',
    'time_signature',
    'lyrics',
    'copyright_status',
    'copyright_source',
    'arrangement_information',
  ];
  const missing = required.filter((k) => hymn[k] === undefined || hymn[k] === null || hymn[k] === '');
  const isPd = hymn.copyright_status === 'public_domain';
  return {
    valid: missing.length === 0 && isPd && Array.isArray(hymn.score?.measures) && hymn.score.measures.length > 0,
    missing,
    isPublicDomain: isPd,
  };
}
