import { createMix, TrackPlayer } from "./player";
import { TRACK_IDS, TRACKS, type TrackId } from "./tracks";

/** A few seconds of every track back to back, crossfaded like the game does, for listening outside the game. */
export const SAMPLER_SECONDS = 6.5;
export const SAMPLER_CROSSFADE = 1.5;

export function samplerPlan(): { track: TrackId; start: number; end: number }[] {
  return TRACK_IDS.map((track, i) => {
    const start = i * (SAMPLER_SECONDS - SAMPLER_CROSSFADE);
    return { track, start, end: start + SAMPLER_SECONDS };
  });
}

export async function renderSampler(sampleRate = 44100): Promise<AudioBuffer> {
  const plan = samplerPlan();
  const seconds = plan[plan.length - 1].end + 2.5;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const mix = createMix(ctx);
  mix.master.gain.value = 0.6;
  plan.forEach((p, i) => {
    const track = TRACKS[p.track];
    const player = new TrackPlayer(mix, track, p.start, track.samplerBar);
    player.fade(0, 1, p.start, i === 0 ? 0.3 : SAMPLER_CROSSFADE);
    player.fade(1, 0, p.end - SAMPLER_CROSSFADE, SAMPLER_CROSSFADE);
    player.scheduleUntil(p.end);
  });
  return ctx.startRendering();
}

/** 16-bit PCM WAV. */
export function encodeWav(buffer: AudioBuffer): Uint8Array {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const bytes = new DataView(new ArrayBuffer(44 + frames * channels * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => bytes.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  bytes.setUint32(4, 36 + frames * channels * 2, true);
  text(8, "WAVEfmt ");
  bytes.setUint32(16, 16, true);
  bytes.setUint16(20, 1, true);
  bytes.setUint16(22, channels, true);
  bytes.setUint32(24, buffer.sampleRate, true);
  bytes.setUint32(28, buffer.sampleRate * channels * 2, true);
  bytes.setUint16(32, channels * 2, true);
  bytes.setUint16(34, 16, true);
  text(36, "data");
  bytes.setUint32(40, frames * channels * 2, true);
  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, data[c][i]));
      bytes.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  }
  return new Uint8Array(bytes.buffer);
}

/** Peak and RMS of each track's solo stretch of the sampler, to catch silent or clipping tracks. */
export function samplerLevels(buffer: AudioBuffer): { track: TrackId; peak: number; rms: number }[] {
  const left = buffer.getChannelData(0);
  return samplerPlan().map((p) => {
    const from = Math.floor((p.start + SAMPLER_CROSSFADE) * buffer.sampleRate);
    const to = Math.floor((p.end - SAMPLER_CROSSFADE) * buffer.sampleRate);
    let peak = 0;
    let sum = 0;
    for (let i = from; i < to; i++) {
      peak = Math.max(peak, Math.abs(left[i]));
      sum += left[i] * left[i];
    }
    return { track: p.track, peak, rms: Math.sqrt(sum / (to - from)) };
  });
}
