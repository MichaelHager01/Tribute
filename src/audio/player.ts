import { makeNoise, makeReverb, playVoice, type VoiceOut } from "./instruments";
import { barEvents, secondsPerBar, secondsPerBeat, type Track } from "./tracks";

/** The shared output chain: master volume, a reverb, and a gentle limiter. */
export type Mix = { ctx: BaseAudioContext; master: GainNode; reverb: ConvolverNode; noise: AudioBuffer };

export function createMix(ctx: BaseAudioContext): Mix {
  const master = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 8;
  limiter.ratio.value = 6;
  limiter.attack.value = 0.005;
  limiter.release.value = 0.25;
  const reverb = makeReverb(ctx);
  const reverbOut = ctx.createGain();
  reverbOut.gain.value = 0.55;
  reverb.connect(reverbOut).connect(master);
  master.connect(limiter).connect(ctx.destination);
  return { ctx, master, reverb, noise: makeNoise(ctx) };
}

/** Plays one track from a given time, scheduling a bar at a time as the clock reaches it. */
export class TrackPlayer {
  private readonly dry: GainNode;
  private readonly wet: GainNode;
  private readonly out: VoiceOut;
  private bar: number;
  private barTime: number;
  private stopped = false;

  constructor(
    private readonly mix: Mix,
    readonly track: Track,
    startAt: number,
    startBar = 0,
  ) {
    const { ctx } = mix;
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.dry.gain.value = 0;
    this.wet.gain.value = 0;
    this.dry.connect(mix.master);
    this.wet.connect(mix.reverb);
    this.out = { ctx, dry: this.dry, wet: this.wet, noise: mix.noise };
    this.bar = startBar;
    this.barTime = startAt;
  }

  /** Schedules every bar that starts before `time`. */
  scheduleUntil(time: number) {
    if (this.stopped) return;
    const spb = secondsPerBeat(this.track);
    while (this.barTime < time) {
      for (const ev of barEvents(this.track, this.bar)) playVoice(this.out, ev, this.barTime + ev.t * spb, ev.d * spb);
      this.bar++;
      this.barTime += secondsPerBar(this.track);
    }
  }

  /** Linear fade of this track's level (0 to 1) between two times. */
  fade(from: number, to: number, at: number, seconds: number) {
    const { gain, reverb } = this.track;
    for (const [node, level] of [
      [this.dry, gain],
      [this.wet, gain * reverb],
    ] as const) {
      node.gain.cancelScheduledValues(at);
      node.gain.setValueAtTime(from * level, at);
      node.gain.linearRampToValueAtTime(to * level, at + seconds);
    }
  }

  stop() {
    this.stopped = true;
  }

  disconnect() {
    this.stopped = true;
    this.dry.disconnect();
    this.wet.disconnect();
  }
}
