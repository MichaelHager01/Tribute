import { midiToFreq } from "./theory";
import type { InstrumentId, NoteEvent } from "./tracks";

/** Where a voice plays: `dry` straight out, `wet` into the shared reverb. */
export type VoiceOut = { ctx: BaseAudioContext; dry: AudioNode; wet: AudioNode; noise: AudioBuffer };

const SEND: Record<InstrumentId, number> = {
  strings: 0.6,
  choir: 0.8,
  horn: 0.5,
  brass: 0.35,
  flute: 0.7,
  pluck: 0.45,
  bell: 0.7,
  stab: 0.2,
  bass: 0.1,
  drone: 0.3,
  timpani: 0.4,
  taiko: 0.25,
  snare: 0.25,
  hat: 0.1,
  shaker: 0.15,
};

export function makeNoise(ctx: BaseAudioContext): AudioBuffer {
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 0x2545f491;
  for (let i = 0; i < data.length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = ((seed >>> 0) / 0xffffffff) * 2 - 1;
  }
  return buf;
}

/** A hall-like impulse response: decaying noise, a little longer on the right for width. */
export function makeReverb(ctx: BaseAudioContext, seconds = 2.8): ConvolverNode {
  const len = Math.floor(ctx.sampleRate * seconds);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  let seed = 0x9e3779b9;
  for (let c = 0; c < 2; c++) {
    const data = ir.getChannelData(c);
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = ((seed / 0xffffffff) * 2 - 1) * Math.pow(1 - i / len, c ? 2.6 : 3);
    }
  }
  const conv = ctx.createConvolver();
  conv.buffer = ir;
  return conv;
}

function connectOut(out: VoiceOut, node: AudioNode, inst: InstrumentId) {
  node.connect(out.dry);
  const send = out.ctx.createGain();
  send.gain.value = SEND[inst];
  node.connect(send).connect(out.wet);
}

/** Attack, decay to a sustain level, release from `end`. */
function envelope(g: GainNode, at: number, end: number, peak: number, attack: number, decay: number, sustain: number, release: number) {
  const p = g.gain;
  p.setValueAtTime(0, at);
  p.linearRampToValueAtTime(peak, at + attack);
  p.setTargetAtTime(peak * sustain, at + attack, decay);
  p.setTargetAtTime(0, Math.max(end, at + attack), release);
}

function osc(ctx: BaseAudioContext, type: OscillatorType, freq: number, detune = 0) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  o.detune.value = detune;
  return o;
}

function vibrato(ctx: BaseAudioContext, targets: OscillatorNode[], at: number, stop: number, rate: number, cents: number) {
  const lfo = osc(ctx, "sine", rate);
  const depth = ctx.createGain();
  depth.gain.setValueAtTime(0, at);
  depth.gain.linearRampToValueAtTime(cents, at + 0.35);
  lfo.connect(depth);
  for (const t of targets) depth.connect(t.detune);
  lfo.start(at);
  lfo.stop(stop);
}

function noiseBurst(out: VoiceOut, at: number, filter: BiquadFilterType, freq: number, q: number, peak: number, decay: number) {
  const { ctx } = out;
  const src = ctx.createBufferSource();
  src.buffer = out.noise;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(peak, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  src.connect(f).connect(g);
  src.start(at, (at * 7.31) % 1.5);
  src.stop(at + decay + 0.05);
  return g;
}

/** Schedules one note at `at` seconds; `dur` is its length in seconds. */
export function playVoice(out: VoiceOut, ev: NoteEvent, at: number, dur: number) {
  const { ctx } = out;
  const f = midiToFreq(ev.midi);
  const v = ev.v;
  const end = at + dur;
  const g = ctx.createGain();
  let stop = end + 3.5;
  const oscs: OscillatorNode[] = [];

  switch (ev.inst) {
    case "strings": {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1500;
      for (const d of [-9, 0, 9]) oscs.push(osc(ctx, "sawtooth", f, d));
      oscs.forEach((o) => o.connect(lp));
      lp.connect(g);
      envelope(g, at, end, v * 0.07, Math.min(0.6, dur / 3), 0.5, 0.85, 0.5);
      break;
    }
    case "choir": {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 850;
      bp.Q.value = 0.9;
      for (const d of [-7, 6]) oscs.push(osc(ctx, "sawtooth", f, d));
      oscs.push(osc(ctx, "triangle", f));
      oscs.forEach((o) => o.connect(bp));
      bp.connect(g);
      envelope(g, at, end, v * 0.16, Math.min(0.9, dur / 2), 0.6, 0.9, 0.7);
      vibrato(ctx, oscs, at, end + 3.5, 4.6, 7);
      break;
    }
    case "horn": {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(500, at);
      lp.frequency.linearRampToValueAtTime(1300, at + 0.12);
      lp.frequency.setTargetAtTime(900, at + 0.12, 0.3);
      oscs.push(osc(ctx, "sawtooth", f), osc(ctx, "triangle", f, 4));
      oscs.forEach((o) => o.connect(lp));
      lp.connect(g);
      envelope(g, at, end, v * 0.18, 0.07, 0.3, 0.8, 0.18);
      vibrato(ctx, oscs, at, end + 1, 5, 5);
      stop = end + 1;
      break;
    }
    case "brass": {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(700, at);
      lp.frequency.linearRampToValueAtTime(3200, at + 0.05);
      lp.frequency.setTargetAtTime(1900, at + 0.05, 0.2);
      for (const d of [-6, 6]) oscs.push(osc(ctx, "sawtooth", f, d));
      oscs.forEach((o) => o.connect(lp));
      lp.connect(g);
      envelope(g, at, end, v * 0.13, 0.035, 0.25, 0.75, 0.12);
      stop = end + 0.8;
      break;
    }
    case "flute": {
      oscs.push(osc(ctx, "sine", f));
      const breath = osc(ctx, "triangle", f * 2);
      const bg = ctx.createGain();
      bg.gain.value = 0.12;
      breath.connect(bg).connect(g);
      oscs[0].connect(g);
      oscs.push(breath);
      envelope(g, at, end, v * 0.3, 0.09, 0.4, 0.85, 0.25);
      vibrato(ctx, oscs, at, end + 1, 5.6, 9);
      stop = end + 1;
      break;
    }
    case "pluck": {
      oscs.push(osc(ctx, "triangle", f), osc(ctx, "sine", f * 2));
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(3500, at);
      lp.frequency.exponentialRampToValueAtTime(600, at + 0.6);
      oscs.forEach((o) => o.connect(lp));
      lp.connect(g);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v * 0.28, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(0.5, Math.min(1.4, dur * 2)));
      stop = at + 1.5;
      break;
    }
    case "bell": {
      const partials: [number, number, number][] = [
        [1, 1, 2.6],
        [2.01, 0.5, 1.6],
        [3.0, 0.3, 1.0],
        [4.17, 0.2, 0.6],
      ];
      for (const [ratio, amp, decay] of partials) {
        const o = osc(ctx, "sine", f * ratio);
        const pg = ctx.createGain();
        pg.gain.setValueAtTime(0, at);
        pg.gain.linearRampToValueAtTime(v * 0.12 * amp, at + 0.003);
        pg.gain.exponentialRampToValueAtTime(0.0001, at + decay);
        o.connect(pg).connect(g);
        oscs.push(o);
      }
      g.gain.value = 1;
      stop = at + 2.7;
      break;
    }
    case "stab": {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1400;
      oscs.push(osc(ctx, "sawtooth", f, -5), osc(ctx, "sawtooth", f, 5));
      oscs.forEach((o) => o.connect(lp));
      lp.connect(g);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v * 0.12, at + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, at + Math.min(0.22, dur + 0.08));
      stop = at + 0.3;
      break;
    }
    case "bass": {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 650;
      oscs.push(osc(ctx, "triangle", f), osc(ctx, "sine", f / 2));
      oscs.forEach((o) => o.connect(lp));
      lp.connect(g);
      envelope(g, at, end, v * 0.4, 0.015, 0.4, 0.7, 0.08);
      stop = end + 0.6;
      break;
    }
    case "drone": {
      oscs.push(osc(ctx, "sine", f), osc(ctx, "sine", f * 1.5, 3), osc(ctx, "triangle", f, -4));
      oscs.forEach((o) => o.connect(g));
      envelope(g, at, end, v * 0.16, Math.min(1.2, dur / 2), 1, 1, 0.8);
      stop = end + 4;
      break;
    }
    case "timpani": {
      const o = osc(ctx, "sine", f * 1.5);
      o.frequency.exponentialRampToValueAtTime(f, at + 0.06);
      oscs.push(o);
      o.connect(g);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v * 0.7, at + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 1.4);
      noiseBurst(out, at, "lowpass", 350, 0.7, v * 0.4, 0.12).connect(g);
      stop = at + 1.5;
      break;
    }
    case "taiko": {
      const o = osc(ctx, "sine", 150);
      o.frequency.exponentialRampToValueAtTime(48, at + 0.16);
      oscs.push(o);
      o.connect(g);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v * 0.9, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.55);
      noiseBurst(out, at, "lowpass", 900, 0.6, v * 0.35, 0.07).connect(g);
      stop = at + 0.6;
      break;
    }
    case "snare": {
      const o = osc(ctx, "triangle", 190);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(v * 0.25, at);
      tg.gain.exponentialRampToValueAtTime(0.0001, at + 0.08);
      o.connect(tg).connect(g);
      oscs.push(o);
      noiseBurst(out, at, "bandpass", 2200, 0.7, v * 0.9, 0.16).connect(g);
      g.gain.value = 0.5;
      stop = at + 0.2;
      break;
    }
    case "hat":
      noiseBurst(out, at, "highpass", 7500, 0.7, v * 0.35, 0.045).connect(g);
      g.gain.value = 1;
      stop = at + 0.1;
      break;
    case "shaker": {
      noiseBurst(out, at, "bandpass", 5200, 1.2, v * 0.5, 0.07).connect(g);
      g.gain.value = 1;
      stop = at + 0.12;
      break;
    }
  }

  for (const o of oscs) {
    o.start(at);
    o.stop(stop);
  }
  connectOut(out, g, ev.inst);
}
