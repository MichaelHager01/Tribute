const NOTE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "C4" is MIDI 60. Accepts sharps and flats: "F#3", "Bb2". */
export function noteToMidi(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`Bad note name: ${name}`);
  return 12 * (Number(m[3]) + 1) + NOTE[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
}

export const midiToFreq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

const QUALITIES: Record<string, number[]> = {
  "": [0, 4, 7],
  m: [0, 3, 7],
  "7": [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  dim: [0, 3, 6],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
};

/** Chord symbol ("Dm", "Bb", "Fmaj7", "Asus4") to MIDI notes with the root in the given octave. */
export function chordTones(symbol: string, octave = 3): number[] {
  const m = /^([A-G][#b]?)(.*)$/.exec(symbol);
  const tones = m && QUALITIES[m[2]];
  if (!m || !tones) throw new Error(`Bad chord symbol: ${symbol}`);
  const root = noteToMidi(`${m[1]}${octave}`);
  return tones.map((t) => root + t);
}
