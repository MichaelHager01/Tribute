export type AudioSettings = { volume: number; muted: boolean };

export const AUDIO_STORAGE_KEY = "tribute:audio";
export const DEFAULT_AUDIO: AudioSettings = { volume: 0.6, muted: false };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function parseAudioSettings(raw: string | null | undefined): AudioSettings {
  if (!raw) return DEFAULT_AUDIO;
  try {
    const v = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      volume: typeof v.volume === "number" && Number.isFinite(v.volume) ? clamp01(v.volume) : DEFAULT_AUDIO.volume,
      muted: typeof v.muted === "boolean" ? v.muted : DEFAULT_AUDIO.muted,
    };
  } catch {
    return DEFAULT_AUDIO;
  }
}

export const serializeAudioSettings = (s: AudioSettings) => JSON.stringify({ volume: clamp01(s.volume), muted: s.muted });

/** Slider position to output gain; squared so the slider feels even to the ear. */
export const masterGainFor = (s: AudioSettings) => (s.muted ? 0 : clamp01(s.volume) ** 2);
