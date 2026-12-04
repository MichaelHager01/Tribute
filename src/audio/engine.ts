import { createMix, type Mix, TrackPlayer } from "./player";
import { AUDIO_STORAGE_KEY, type AudioSettings, DEFAULT_AUDIO, masterGainFor, parseAudioSettings, serializeAudioSettings } from "./settings";
import { TRACKS, type TrackId } from "./tracks";

const CROSSFADE_SECONDS = 2.5;
const LOOKAHEAD_SECONDS = 0.6;

type Request = { track: TrackId; priority: number; seq: number };

/**
 * The game's music, one per browser tab. Screens request a track; the highest-priority, most recent request plays.
 * Nothing sounds until the first click or key press (browser autoplay rules).
 */
class MusicEngine {
  private ctx: AudioContext | null = null;
  private mix: Mix | null = null;
  private effects: GainNode | null = null;
  private current: TrackPlayer | null = null;
  private fading: { player: TrackPlayer; until: number }[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly requests = new Map<number, Request>();
  private seq = 0;
  private settings: AudioSettings = DEFAULT_AUDIO;
  private readonly listeners = new Set<() => void>();

  constructor() {
    try {
      this.settings = parseAudioSettings(localStorage.getItem(AUDIO_STORAGE_KEY));
    } catch {}
    const unlock = () => this.unlock();
    for (const type of ["pointerdown", "keydown", "touchend"]) window.addEventListener(type, unlock, { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => this.syncRunning());
    if (navigator.userActivation?.hasBeenActive) this.unlock();
    this.publish();
  }

  /** Asks for a track while the caller is on screen; returns the release function. */
  request(track: TrackId, priority = 0): () => void {
    const id = ++this.seq;
    this.requests.set(id, { track, priority, seq: id });
    this.apply();
    return () => {
      this.requests.delete(id);
      // Let the next screen's request land first, so leaving a screen crossfades instead of dipping to silence.
      setTimeout(() => this.apply(), 0);
    };
  }

  getSettings = () => this.settings;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  setVolume(volume: number) {
    this.update({ ...this.settings, volume, muted: volume <= 0 ? this.settings.muted : false });
  }

  setMuted(muted: boolean) {
    this.update({ ...this.settings, muted });
  }

  /** Output for one-shot sound effects (the cannon), or null while muted or before audio is allowed. */
  effectsOut(): { ctx: AudioContext; out: AudioNode } | null {
    if (!this.ctx || !this.effects || this.settings.muted) return null;
    return { ctx: this.ctx, out: this.effects };
  }

  private update(next: AudioSettings) {
    this.settings = next;
    try {
      localStorage.setItem(AUDIO_STORAGE_KEY, serializeAudioSettings(next));
    } catch {}
    if (this.ctx && this.mix) this.mix.master.gain.setTargetAtTime(masterGainFor(next), this.ctx.currentTime, 0.05);
    this.syncRunning();
    this.publish();
    for (const fn of this.listeners) fn();
  }

  private unlock() {
    if (!this.ctx) {
      const ctx = new AudioContext({ latencyHint: "playback" });
      this.ctx = ctx;
      this.mix = createMix(ctx);
      this.mix.master.gain.value = masterGainFor(this.settings);
      this.effects = ctx.createGain();
      this.effects.connect(this.mix.master);
      this.timer = setInterval(() => this.tick(), 150);
      ctx.onstatechange = () => this.publish();
    }
    this.syncRunning();
    this.apply();
  }

  /** Muted or hidden tabs suspend the audio clock, which also saves the CPU the synths would use. */
  private syncRunning() {
    if (!this.ctx) return;
    const shouldRun = !this.settings.muted && document.visibilityState === "visible";
    if (shouldRun && this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
    else if (!shouldRun && this.ctx.state === "running") void this.ctx.suspend();
  }

  private desired(): TrackId | null {
    let best: Request | null = null;
    for (const r of this.requests.values()) {
      if (!best || r.priority > best.priority || (r.priority === best.priority && r.seq > best.seq)) best = r;
    }
    return best?.track ?? null;
  }

  private apply() {
    const want = this.desired();
    this.publish();
    if (!this.ctx || !this.mix || (this.current?.track.id ?? null) === want) return;
    const now = this.ctx.currentTime + 0.05;
    if (this.current) {
      this.current.fade(1, 0, now, CROSSFADE_SECONDS);
      this.fading.push({ player: this.current, until: now + CROSSFADE_SECONDS });
      this.current = null;
    }
    if (want) {
      const fresh = this.fading.length === 0;
      this.current = new TrackPlayer(this.mix, TRACKS[want], now + (fresh ? 0 : 0.4));
      this.current.fade(0, 1, now, fresh ? 1 : CROSSFADE_SECONDS);
    }
    this.tick();
  }

  private tick() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.current?.scheduleUntil(now + LOOKAHEAD_SECONDS);
    this.fading = this.fading.filter((f) => {
      if (now < f.until) {
        f.player.scheduleUntil(Math.min(f.until, now + LOOKAHEAD_SECONDS));
        return true;
      }
      // Notes already scheduled keep ringing a little past the fade; disconnect once they're inaudible.
      f.player.stop();
      setTimeout(() => f.player.disconnect(), 6000);
      return false;
    });
  }

  /** Exposes what's playing on <html> for tests and debugging. */
  private publish() {
    const root = document.documentElement;
    root.dataset.music = this.desired() ?? "";
    root.dataset.musicState = !this.ctx ? "waiting" : this.settings.muted ? "muted" : this.ctx.state;
  }
}

let engine: MusicEngine | null = null;

/** The tab's music engine; client only. */
export function music(): MusicEngine {
  engine ??= new MusicEngine();
  return engine;
}

export type { MusicEngine };
