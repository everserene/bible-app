// Pure recording auto-scroll pace & velocity math (unit-testable, zero DOM dependencies)

export const BASE_CHARS_PER_SEC = 7.5;
export const INTER_VERSE_PAUSE_SEC = 0.07;
export const PACE_BASELINE_SYL_PER_SEC = 4.6;
export const PACE_MIN_RATIO = 0.68;
export const PACE_MAX_RATIO = 2.25;
export const SPEECH_HOLD_MS = 450;
export const SPEECH_COAST_MS = 400;

export function createPaceTrackerState() {
  return {
    noiseFloor: 0.024,
    lastVoiceTs: 0,
    fastEnv: 0,
    slowEnv: 0,
    wasRisingPeak: false,
    lastOnsetTs: 0,
    onsetTimestamps: [],
    activeDuty: 0,
    adaptivePaceRatio: 1.0,
    wasSpeaking: false,
  };
}

/**
 * Updates voice activity detection and syllable-onset adaptive reading pace.
 *
 * Key invariant: steady continuous speech (high vocal energy with few deep dips)
 * must NEVER drag adaptivePaceRatio below 1.0x due to slowEnv catching up to fastEnv.
 */
export function stepVoicePaceTracker(state, lv, now, dtSec, voiceSync) {
  const safeLv = Math.max(0, Math.min(1, Number(lv) || 0));
  const safeDt = Math.max(0.004, Math.min(0.2, Number(dtSec) || 0.016));

  // Adaptive noise floor: drop quickly in quiet moments, only creep up during silence
  if (safeLv < state.noiseFloor) {
    state.noiseFloor = state.noiseFloor * 0.88 + safeLv * 0.12;
  } else if (!state.wasSpeaking && safeLv < state.noiseFloor * 1.25) {
    state.noiseFloor = state.noiseFloor * 0.994 + safeLv * 0.006;
  }

  const speechThreshold = Math.max(0.028, Math.min(0.14, state.noiseFloor * 1.75));
  const isLoud = safeLv >= speechThreshold;
  if (isLoud) {
    state.lastVoiceTs = now;
  }

  // Sliding ~1.4s voice-activity duty cycle (0 = silence, 1 = continuous voice)
  const dutyAlpha = 1 - Math.exp(-safeDt / 1.4);
  state.activeDuty = state.activeDuty + (isLoud ? 1 - state.activeDuty : -state.activeDuty) * dutyAlpha;

  // Syllable onset detector (vocal envelope peaks spaced >= 70ms apart, up to ~14 syl/s)
  state.fastEnv = state.fastEnv * 0.58 + safeLv * 0.42;
  state.slowEnv = state.slowEnv * 0.9 + safeLv * 0.1;
  const isPeak = isLoud && state.fastEnv > state.slowEnv * 1.1;
  if (isPeak && !state.wasRisingPeak && now - state.lastOnsetTs >= 70) {
    state.lastOnsetTs = now;
    state.onsetTimestamps.push(now);
  }
  state.wasRisingPeak = isPeak;

  // Prune onsets older than 2.2 seconds
  while (state.onsetTimestamps.length > 0 && now - state.onsetTimestamps[0] > 2200) {
    state.onsetTimestamps.shift();
  }

  let speakingNow = true;
  let coastFactor = 1;

  if (voiceSync) {
    const silenceMs = state.lastVoiceTs ? now - state.lastVoiceTs : 9999;
    speakingNow = silenceMs <= SPEECH_HOLD_MS;
    if (silenceMs <= SPEECH_HOLD_MS) {
      coastFactor = 1;
    } else if (silenceMs < SPEECH_HOLD_MS + SPEECH_COAST_MS) {
      coastFactor = 1 - (silenceMs - SPEECH_HOLD_MS) / SPEECH_COAST_MS;
    } else {
      coastFactor = 0;
    }

    if (speakingNow) {
      let onsetRatio = null;
      if (state.onsetTimestamps.length >= 3) {
        const spanSec = Math.max(0.65, (now - state.onsetTimestamps[0]) / 1000);
        const measuredSylPerSec = state.onsetTimestamps.length / spanSec;
        onsetRatio = measuredSylPerSec / PACE_BASELINE_SYL_PER_SEC;
      }

      // Continuous dense speech floor: prevents flat loud speech from undercounting & slowing down
      let targetRatio = state.adaptivePaceRatio;
      if (state.activeDuty >= 0.72) {
        const continuousFloor =
          state.activeDuty >= 0.85
            ? 1.1
            : 1.0 + ((state.activeDuty - 0.72) / 0.13) * 0.1;
        targetRatio = onsetRatio !== null ? Math.max(onsetRatio, continuousFloor) : Math.max(1.0, continuousFloor);
      } else if (onsetRatio !== null) {
        targetRatio = onsetRatio;
      }

      targetRatio = Math.max(PACE_MIN_RATIO, Math.min(PACE_MAX_RATIO, targetRatio));

      // Frame-rate independent asymmetric smoothing: accelerate briskly, decelerate smoothly
      const tau = targetRatio > state.adaptivePaceRatio ? 0.35 : 0.85;
      const alpha = 1 - Math.exp(-safeDt / tau);
      state.adaptivePaceRatio =
        state.adaptivePaceRatio + (targetRatio - state.adaptivePaceRatio) * alpha;
    }
  } else {
    state.adaptivePaceRatio = 1.0;
  }

  state.wasSpeaking = speakingNow;

  return {
    speakingNow,
    coastFactor,
    adaptivePaceRatio: state.adaptivePaceRatio,
    speechThreshold,
    activeDuty: state.activeDuty,
  };
}

/**
 * Computes one frame of smooth, speed-synced teleprompter scrolling during recording.
 *
 * Guarantees:
 * 1. Dynamic velocity limits scale with user speed (0.5x~3.0x) and verse pixel density (large font / parallel text).
 * 2. Never lets an unfinished verse disappear off the top edge when we're caught up (errorPx <= 24).
 * 3. Smoothly catches up without stalling when behind (errorPx > 24) or on tall multi-line verses.
 */
export function computeRecordingScrollStep({
  rectTop,
  rectHeight,
  vh,
  safeTopY,
  vLen,
  charFloat,
  liveCharsPerSec,
  speed = 1.0,
  coastFactor = 1.0,
  smoothScrollVel = 0,
  carryPx = 0,
  dtSec = 0.016,
  canScrollMore = true,
}) {
  const safeVh = Math.max(300, vh || 780);
  const safeLen = Math.max(6, vLen || 6);
  const safeSpeed = Math.min(3.0, Math.max(0.5, Number(speed) || 1.0));
  const safeDt = Math.max(0.004, Math.min(0.2, Number(dtSec) || 0.016));

  const prog = Math.max(0, Math.min(1, charFloat / safeLen));
  const focalY = Math.max(safeTopY + 44, Math.round(safeVh * 0.34));
  const lineY = rectTop + prog * Math.max(0, rectHeight - 24);
  const errorPx = lineY - focalY;

  // Hold scroll before an unfinished verse disappears past the sticky bar,
  // while allowing tall multi-line/parallel verses to advance the active line smoothly
  const verseUnfinished = prog < 0.94;
  const guardTop = rectHeight > safeVh * 0.24 ? Math.max(rectTop, lineY - 38) : rectTop;
  const headroomPx = guardTop - safeTopY;
  const shouldGuardTop = verseUnfinished && errorPx <= 24;

  // Feedforward velocity matching actual verse pixel height & live character pace
  const pxPerChar = Math.max(0.8, rectHeight / safeLen);
  const maxFeedVel = Math.max(150, Math.min(360, 110 * safeSpeed * Math.max(1, pxPerChar / 3.2)));
  const maxTotalVel = Math.max(210, maxFeedVel * 1.45);
  const feedVel = Math.min(maxFeedVel, pxPerChar * liveCharsPerSec) * coastFactor;

  let nextSmoothVel = smoothScrollVel;
  let nextCarryPx = carryPx;
  let targetVel = 0;

  if (shouldGuardTop && headroomPx <= 2) {
    targetVel = 0;
    nextSmoothVel = 0;
    nextCarryPx = 0;
  } else if (coastFactor > 0 || errorPx > 60) {
    const effCoast = Math.max(coastFactor, errorPx > 60 ? 0.72 : 0);
    const effFeed = Math.min(maxFeedVel, pxPerChar * liveCharsPerSec) * effCoast;
    const speedSyncAdj = Math.max(
      -effFeed * 0.45,
      Math.min(maxTotalVel * 0.65, errorPx * 0.85)
    );
    targetVel = Math.max(10 * effCoast, effFeed + speedSyncAdj);
    targetVel = Math.min(maxTotalVel, targetVel);
    if (shouldGuardTop && headroomPx < 36) {
      targetVel *= Math.max(0, headroomPx / 36);
    }
  }

  // Smooth slew-rate limiting: swift catch-up when lagging, silky braking near top guard
  const maxUp = (errorPx > 70 ? 220 : 120) * safeDt;
  const maxDown = shouldGuardTop && headroomPx < 36 ? 180 * safeDt : 64 * safeDt;
  const vDiff = targetVel - nextSmoothVel;
  if (vDiff > 0) {
    nextSmoothVel += Math.min(maxUp, vDiff);
  } else {
    nextSmoothVel += Math.max(-maxDown, vDiff);
  }

  let stepPx = 0;
  if (nextSmoothVel > 0.35 && canScrollMore) {
    nextCarryPx += nextSmoothVel * safeDt;
    const wholePx = Math.trunc(nextCarryPx);
    const maxStep = shouldGuardTop ? Math.max(0, Math.floor(headroomPx)) : wholePx;
    stepPx = Math.min(wholePx, maxStep);
    if (stepPx >= 1) {
      nextCarryPx -= stepPx;
    } else if (shouldGuardTop && headroomPx <= 2) {
      nextCarryPx = 0;
    }
  }

  return {
    smoothScrollVel: nextSmoothVel,
    carryPx: nextCarryPx,
    stepPx,
    targetVel,
    feedVel,
    errorPx,
    headroomPx,
    shouldGuardTop,
  };
}
