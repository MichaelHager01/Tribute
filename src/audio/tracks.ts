import { chordTones, noteToMidi } from "./theory";

/**
 * The soundtrack, composed for this game as note data (no samples or recordings). Each track is a loop of bars;
 * `barEvents` turns one bar into timed notes, which `instruments.ts` plays with Web Audio synths.
 */

export const TRACK_IDS = [
  "main",
  "creation",
  "reaping",
  "train",
  "training",
  "interview",
  "arena",
  "bloodbath",
  "victory",
  "death",
] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export type InstrumentId =
  | "strings"
  | "choir"
  | "horn"
  | "brass"
  | "flute"
  | "pluck"
  | "bell"
  | "stab"
  | "bass"
  | "drone"
  | "timpani"
  | "taiko"
  | "snare"
  | "hat"
  | "shaker";

/** One note: start `t` and length `d` in beats from the start of its bar; `midi` tunes pitched drums too. */
export type NoteEvent = { inst: InstrumentId; t: number; d: number; midi: number; v: number };

type Part = (bar: number) => NoteEvent[];

export type Track = {
  id: TrackId;
  title: string;
  /** Where it plays, for the credits and the sampler. */
  screen: string;
  bpm: number;
  beatsPerBar: number;
  bars: number;
  gain: number;
  /** Reverb send, 0 to 1. */
  reverb: number;
  /** The bar the sampler starts from, so it plays the melody rather than the intro. */
  samplerBar: number;
  parts: Part[];
};

const cycle = <T>(xs: readonly T[], i: number) => xs[((i % xs.length) + xs.length) % xs.length];

/** Bars written as "D4/1.5 A4/.5 r/2": note (or r for a rest) and length in beats. */
function melody(inst: InstrumentId, v: number, bars: string[]): Part {
  const parsed = bars.map(parseBar);
  return (bar) => cycle(parsed, bar).map((n) => ({ inst, v, ...n }));
}

export function parseBar(text: string): { t: number; d: number; midi: number }[] {
  const out: { t: number; d: number; midi: number }[] = [];
  let t = 0;
  for (const token of text.split(/\s+/).filter(Boolean)) {
    const [note, len] = token.split("/");
    const d = Number(len);
    if (!(d > 0)) throw new Error(`Bad note length: ${token}`);
    if (note !== "r") out.push({ t, d, midi: noteToMidi(note) });
    t += d;
  }
  return out;
}

/** Bar length in beats of a melody bar, for tests. */
export const barLength = (text: string) => text.split(/\s+/).filter(Boolean).reduce((s, tok) => s + Number(tok.split("/")[1]), 0);

/** Step patterns: a symbol starts a note, "-" holds it, "." rests. */
function steps(pattern: string, step: number): { i: number; sym: string; t: number; d: number }[] {
  const out: { i: number; sym: string; t: number; d: number }[] = [];
  for (let i = 0; i < pattern.length; i++) {
    const sym = pattern[i];
    if (sym === "." || sym === "-") continue;
    let len = 1;
    while (pattern[i + len] === "-") len++;
    out.push({ i, sym, t: i * step, d: len * step });
  }
  return out;
}

const ACCENT: Record<string, number> = { X: 1, x: 0.7, o: 0.4 };

/** Percussion (or a fixed-pitch toll). Patterns cycle bar by bar. */
function drums(inst: InstrumentId, v: number, patterns: string | string[], step: number, midi = 0): Part {
  const list = (Array.isArray(patterns) ? patterns : [patterns]).map((p) => steps(p, step));
  return (bar) => cycle(list, bar).map((s) => ({ inst, t: s.t, d: s.d, midi, v: v * (ACCENT[s.sym] ?? 0.7) }));
}

/** Whole-bar chords. */
function pad(inst: InstrumentId, v: number, prog: string[], octave: number, beats: number): Part {
  return (bar) => chordTones(cycle(prog, bar), octave).map((midi) => ({ inst, t: 0, d: beats + 0.15, midi, v }));
}

/** Bass: r root, 5 fifth, 8 octave. */
function bass(inst: InstrumentId, v: number, prog: string[], pattern: string, step: number, octave: number): Part {
  const s = steps(pattern, step);
  return (bar) => {
    const root = chordTones(cycle(prog, bar), octave)[0];
    return s.map((n) => ({ inst, t: n.t, d: n.d * 0.92, midi: root + (n.sym === "5" ? 7 : n.sym === "8" ? 12 : 0), v }));
  };
}

/** Arpeggio: digits index the chord tones (past the top, the next octave up). */
function arp(inst: InstrumentId, v: number, prog: string[], pattern: string, step: number, octave: number): Part {
  const s = steps(pattern, step);
  return (bar) => {
    const tones = chordTones(cycle(prog, bar), octave);
    return s.map((n) => {
      const k = Number(n.sym);
      return { inst, t: n.t, d: n.d, midi: tones[k % tones.length] + 12 * Math.floor(k / tones.length), v };
    });
  };
}

/** Full-chord hits. */
function hits(inst: InstrumentId, v: number, prog: string[], pattern: string, step: number, octave: number): Part {
  const s = steps(pattern, step);
  return (bar) => s.flatMap((n) => chordTones(cycle(prog, bar), octave).map((midi) => ({ inst, t: n.t, d: n.d, midi, v: v * (ACCENT[n.sym] ?? 0.7) })));
}

/** Plays a part only in some bars of the loop. */
function only(bars: number[], part: Part, loop: number): Part {
  return (bar) => (bars.includes(bar % loop) ? part(bar) : []);
}

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

const MAIN_PROG = ["Dm", "Bb", "F", "C", "Dm", "Bb", "Gm", "A", "Dm", "Bb", "F", "C", "Bb", "F", "Gm", "A"];
const CREATION_PROG = ["Am", "D", "Am", "D", "F", "G", "Am", "Esus4"];
const REAPING_PROG = ["Cm", "Ab", "Eb", "Bb", "Cm", "Ab", "Fm", "G"];
const TRAIN_PROG = ["Em", "Em", "C", "D", "Em", "G", "C", "B7"];
const TRAINING_PROG = ["Gm", "Gm", "Eb", "F", "Gm", "Bb", "Cm", "D"];
const INTERVIEW_PROG = ["Bb", "Eb", "F", "Bb", "Gm", "Eb", "F", "F7"];
const ARENA_PROG = ["Am", "Fmaj7", "C", "G", "Am", "Fmaj7", "Dm", "Esus4"];
const BLOODBATH_PROG = ["Dm", "Dm", "Bb", "C", "Dm", "Dm", "Gm", "A"];
const VICTORY_PROG = ["G", "D", "Em", "C", "G", "D", "C", "D"];
const DEATH_PROG = ["Bm", "G", "Em", "F#", "Bm", "G", "Em", "F#"];

export const TRACKS: Record<TrackId, Track> = {
  main: {
    id: "main",
    title: "Panem",
    screen: "Main screen",
    bpm: 76,
    beatsPerBar: 4,
    bars: 16,
    gain: 0.9,
    reverb: 0.55,
    samplerBar: 4,
    parts: [
      pad("strings", 0.5, MAIN_PROG, 3, 4),
      bass("bass", 0.45, MAIN_PROG, "r---", 1, 2),
      drums("timpani", 0.5, ["X...", "....", "x...", "..oo"], 1, noteToMidi("D2")),
      only([0, 1, 2, 3, 12, 13, 14, 15], arp("bell", 0.3, MAIN_PROG, "0.2.1.2.", 0.5, 5), 16),
      only(range(4, 12), melody("horn", 0.6, [
        "", "", "", "",
        "D4/1.5 A4/.5 A4/2", "Bb4/1 A4/1 F4/2", "G4/1 A4/1 Bb4/1 D5/1", "C#5/2 A4/2",
        "D5/1.5 E5/.5 F5/2", "D5/1 C5/1 Bb4/2", "A4/1 G4/1 F4/1 A4/1", "G4/4",
      ]), 16),
      only(range(12, 16), melody("flute", 0.45, [
        "", "", "", "", "", "", "", "", "", "", "", "",
        "r/2 D5/1 F5/1", "C5/3 A4/1", "Bb4/1 A4/1 G4/1 Bb4/1", "A4/4",
      ]), 16),
    ],
  },
  creation: {
    id: "creation",
    title: "Tribute Papers",
    screen: "District declaration, tribute creation, and backstory",
    bpm: 96,
    beatsPerBar: 4,
    bars: 8,
    gain: 0.85,
    reverb: 0.4,
    samplerBar: 2,
    parts: [
      pad("strings", 0.25, CREATION_PROG, 3, 4),
      arp("pluck", 0.4, CREATION_PROG, "01210121", 0.5, 4),
      bass("bass", 0.45, CREATION_PROG, "r---5---", 0.5, 2),
      drums("shaker", 0.35, ".x.x.x.x", 0.5),
      only(range(2, 8), melody("flute", 0.45, [
        "", "",
        "E5/1 D5/.5 C5/.5 A4/2", "F#4/1 A4/1 D5/2", "C5/1.5 A4/.5 F4/2", "D5/1 B4/1 G4/2", "A4/1 C5/1 E5/1 D5/1", "B4/4",
      ]), 8),
    ],
  },
  reaping: {
    id: "reaping",
    title: "Reaping Day",
    screen: "The Reaping",
    bpm: 58,
    beatsPerBar: 4,
    bars: 8,
    gain: 0.9,
    reverb: 0.6,
    samplerBar: 2,
    parts: [
      pad("strings", 0.45, REAPING_PROG, 3, 4),
      bass("drone", 0.4, REAPING_PROG, "r---", 1, 2),
      drums("snare", 0.35, ["x.......o.o.....", "x.......o.o.o.o."], 0.25),
      drums("bell", 0.35, ["X...", "...."], 1, noteToMidi("C4")),
      only(range(2, 8), melody("flute", 0.5, [
        "", "",
        "G4/2 Bb4/1 G4/1", "F4/3 r/1", "Eb4/1 F4/1 G4/2", "C5/2 Bb4/1 Ab4/1", "G4/2 F4/1 Eb4/1", "D4/4",
      ]), 8),
    ],
  },
  train: {
    id: "train",
    title: "Capitol Express",
    screen: "The train to the Capitol",
    bpm: 112,
    beatsPerBar: 4,
    bars: 8,
    gain: 0.8,
    reverb: 0.3,
    samplerBar: 4,
    parts: [
      pad("strings", 0.25, TRAIN_PROG, 3, 4),
      drums("shaker", 0.35, "X.x.x.x.X.x.x.x.", 0.25),
      drums("taiko", 0.3, "x.....x.x.....x.", 0.25),
      bass("bass", 0.45, TRAIN_PROG, "r.r.5.r.r.r.8.5.", 0.25, 2),
      arp("pluck", 0.25, TRAIN_PROG, "0.1.2.1.0.1.2.1.", 0.25, 4),
      only(range(4, 8), melody("horn", 0.5, [
        "", "", "", "",
        "B4/1.5 G4/.5 E4/2", "D5/1.5 B4/.5 G4/2", "E5/1 D5/1 C5/1 B4/1", "A4/2 F#4/2",
      ]), 8),
    ],
  },
  training: {
    id: "training",
    title: "Training Center",
    screen: "The Training Center and the private session",
    bpm: 124,
    beatsPerBar: 4,
    bars: 8,
    gain: 0.8,
    reverb: 0.25,
    samplerBar: 4,
    parts: [
      drums("taiko", 0.6, "X..x..x.X..x..x.", 0.25),
      drums("snare", 0.45, "....X.......X...", 0.25),
      drums("hat", 0.3, "x.x.x.x.x.x.x.x.", 0.25),
      arp("stab", 0.35, TRAINING_PROG, "0.0.2.0.1.0.2.0.", 0.25, 3),
      bass("bass", 0.45, TRAINING_PROG, "rr5rr8r5", 0.5, 2),
      only(range(4, 8), melody("brass", 0.5, [
        "", "", "", "",
        "G4/1 Bb4/.5 D5/2.5", "F5/1 D5/1 Bb4/2", "C5/1 Eb5/1 G5/1 Eb5/1", "F#5/2 D5/2",
      ]), 8),
    ],
  },
  interview: {
    id: "interview",
    title: "Capitol Fanfare",
    screen: "The interview",
    bpm: 108,
    beatsPerBar: 4,
    bars: 8,
    gain: 0.75,
    reverb: 0.45,
    samplerBar: 0,
    parts: [
      melody("brass", 0.55, [
        "F4/.5 Bb4/.5 D5/1 F5/2", "Eb5/1 G5/1 Bb5/1 G5/1", "F5/1.5 C5/.5 A4/1 C5/1", "Bb4/3 r/1",
        "D5/.5 D5/.5 D5/1 G5/2", "Bb4/.5 C5/.5 Eb5/1 G5/2", "F5/1 Eb5/1 D5/1 C5/1", "A4/1 C5/1 Eb5/2",
      ]),
      hits("brass", 0.3, INTERVIEW_PROG, "X.......x.x.....", 0.25, 3),
      drums("snare", 0.35, ["X..x..x.X.xxX...", "X..x..x.Xxxxxxxx"], 0.25),
      drums("timpani", 0.55, "X...x...", 0.5, noteToMidi("Bb1")),
      arp("bell", 0.2, INTERVIEW_PROG, "0.1.2.1.", 0.5, 5),
      bass("bass", 0.4, INTERVIEW_PROG, "r.5.r.5.", 0.5, 2),
    ],
  },
  arena: {
    id: "arena",
    title: "The Arena",
    screen: "The arena between fights, and the odds board",
    bpm: 66,
    beatsPerBar: 4,
    bars: 8,
    gain: 0.9,
    reverb: 0.7,
    samplerBar: 0,
    parts: [
      pad("choir", 0.35, ARENA_PROG, 3, 4),
      bass("drone", 0.3, ARENA_PROG, "r---", 1, 2),
      arp("pluck", 0.25, ARENA_PROG, "0...2...", 0.5, 4),
      drums("taiko", 0.2, "x..x............", 0.25),
      melody("flute", 0.3, ["", "", "r/3 E6/.25 C6/.25 r/.5", "", "", "r/1 A5/.25 E6/.25 r/2.5", "", ""]),
    ],
  },
  bloodbath: {
    id: "bloodbath",
    title: "Bloodbath",
    screen: "The Bloodbath and combat",
    bpm: 150,
    beatsPerBar: 4,
    bars: 8,
    gain: 0.75,
    reverb: 0.2,
    samplerBar: 0,
    parts: [
      drums("taiko", 0.8, ["X.x.X.xxX.x.X.x.", "X.x.X.xxX.xxXxXx"], 0.25),
      drums("timpani", 0.7, "X.......X.......", 0.25, noteToMidi("D2")),
      drums("snare", 0.5, "....X.......X.xx", 0.25),
      arp("stab", 0.3, BLOODBATH_PROG, "0000100002000100", 0.25, 3),
      bass("bass", 0.5, BLOODBATH_PROG, "rrrrrrrr", 0.5, 2),
      melody("brass", 0.55, [
        "D5/1 r/.5 D5/.5 F5/1 E5/1", "D5/2 A4/2", "Bb4/1 r/.5 Bb4/.5 D5/1 C5/1", "C5/2 G4/2",
        "D5/1 r/.5 D5/.5 A5/1 G5/1", "F5/2 D5/2", "G5/1 F5/1 E5/1 D5/1", "C#5/2 E5/2",
      ]),
    ],
  },
  victory: {
    id: "victory",
    title: "Victor's Village",
    screen: "Victory, the homecoming, and the Victor's Village",
    bpm: 84,
    beatsPerBar: 4,
    bars: 8,
    gain: 0.85,
    reverb: 0.5,
    samplerBar: 0,
    parts: [
      pad("strings", 0.35, VICTORY_PROG, 3, 4),
      arp("pluck", 0.25, VICTORY_PROG, "01210121", 0.5, 4),
      bass("bass", 0.4, VICTORY_PROG, "r---", 1, 2),
      drums("timpani", 0.3, "x.......", 0.5, noteToMidi("G2")),
      drums("bell", 0.25, ["x.......", "........"], 0.5, noteToMidi("D6")),
      melody("horn", 0.55, [
        "G4/1.5 D5/.5 D5/2", "E5/1 D5/1 A4/2", "B4/1 C5/1 D5/1 G5/1", "E5/4",
        "G5/1.5 F#5/.5 D5/2", "E5/1 D5/1 A4/2", "C5/1 B4/1 A4/1 G4/1", "A4/2 F#4/2",
      ]),
    ],
  },
  death: {
    id: "death",
    title: "Fallen",
    screen: "Death in the arena",
    bpm: 52,
    beatsPerBar: 4,
    bars: 8,
    gain: 0.9,
    reverb: 0.75,
    samplerBar: 1,
    parts: [
      pad("choir", 0.35, DEATH_PROG, 3, 4),
      pad("strings", 0.22, DEATH_PROG, 3, 4),
      bass("drone", 0.35, DEATH_PROG, "r---", 1, 2),
      drums("bell", 0.35, ["X...", "...."], 1, noteToMidi("B3")),
      melody("flute", 0.45, [
        "", "r/2 B4/1 D5/1", "E5/2 D5/1 B4/1", "C#5/3 r/1", "D5/1.5 C#5/.5 B4/2", "G4/2 B4/2", "A4/1 G4/1 F#4/1 E4/1", "F#4/4",
      ]),
    ],
  },
};

export function barEvents(track: Track, bar: number): NoteEvent[] {
  const inLoop = ((bar % track.bars) + track.bars) % track.bars;
  return track.parts.flatMap((p) => p(inLoop)).sort((a, b) => a.t - b.t);
}

export const secondsPerBeat = (track: Track) => 60 / track.bpm;
export const secondsPerBar = (track: Track) => secondsPerBeat(track) * track.beatsPerBar;
