import { describe, expect, it } from "vitest";
import { samplerPlan, SAMPLER_CROSSFADE } from "@/audio/sampler";
import { arenaTrack, BLOODBATH_SECONDS, phaseTrack } from "@/audio/select";
import { DEFAULT_AUDIO, masterGainFor, parseAudioSettings, serializeAudioSettings } from "@/audio/settings";
import { chordTones, noteToMidi } from "@/audio/theory";
import { barEvents, parseBar, TRACK_IDS, TRACKS } from "@/audio/tracks";
import { PHASE_ORDER } from "@/game/rules/phases";

const PERCUSSION = new Set(["taiko", "snare", "hat", "shaker"]);

describe("music theory helpers", () => {
  it("names notes and chords", () => {
    expect(noteToMidi("C4")).toBe(60);
    expect(noteToMidi("A4")).toBe(69);
    expect(noteToMidi("Bb2")).toBe(46);
    expect(noteToMidi("F#3")).toBe(54);
    expect(chordTones("Dm", 3)).toEqual([50, 53, 57]);
    expect(chordTones("B7", 2)).toEqual([47, 51, 54, 57]);
    expect(() => noteToMidi("H4")).toThrow();
    expect(() => chordTones("Cblue")).toThrow();
  });

  it("parses melody bars with rests", () => {
    expect(parseBar("D4/1.5 r/.5 A4/2")).toEqual([
      { t: 0, d: 1.5, midi: 62 },
      { t: 2, d: 2, midi: 69 },
    ]);
    expect(() => parseBar("D4/0")).toThrow();
  });
});

describe("tracks", () => {
  it("has one track for every screen listed", () => {
    expect(TRACK_IDS).toEqual(["main", "creation", "reaping", "train", "training", "interview", "arena", "bloodbath", "victory", "death"]);
    for (const id of TRACK_IDS) expect(TRACKS[id].id).toBe(id);
    expect(new Set(TRACK_IDS.map((id) => TRACKS[id].title)).size).toBe(TRACK_IDS.length);
  });

  it.each(TRACK_IDS)("%s fits its bars, stays in range, and loops exactly", (id) => {
    const track = TRACKS[id];
    for (let bar = 0; bar < track.bars; bar++) {
      const events = barEvents(track, bar);
      expect(events.length).toBeGreaterThan(0);
      for (const e of events) {
        expect(e.t).toBeGreaterThanOrEqual(0);
        expect(e.t).toBeLessThan(track.beatsPerBar);
        expect(e.t + e.d).toBeLessThanOrEqual(track.beatsPerBar + 0.2);
        expect(e.v).toBeGreaterThan(0);
        expect(e.v).toBeLessThanOrEqual(1);
        if (!PERCUSSION.has(e.inst)) {
          expect(e.midi).toBeGreaterThanOrEqual(28);
          expect(e.midi).toBeLessThanOrEqual(96);
        }
      }
      expect(barEvents(track, bar + track.bars)).toEqual(events);
    }
    expect(track.samplerBar).toBeLessThan(track.bars);
  });

  it("sets each mood's tempo: the Bloodbath fastest, the Reaping and death slowest", () => {
    const bpm = (id: (typeof TRACK_IDS)[number]) => TRACKS[id].bpm;
    for (const id of TRACK_IDS) {
      if (id !== "bloodbath") expect(bpm("bloodbath")).toBeGreaterThan(bpm(id));
      if (id !== "death" && id !== "reaping") expect(Math.max(bpm("death"), bpm("reaping"))).toBeLessThan(bpm(id));
    }
  });
});

describe("track selection", () => {
  it("gives every pre-Games phase a track, and the train cutscene its own", () => {
    for (const phase of PHASE_ORDER.filter((p) => p !== "complete")) expect(phaseTrack(phase)).not.toBeNull();
    expect(phaseTrack("reaping")).toBe("reaping");
    expect(phaseTrack("interview")).toBe("interview");
    expect(phaseTrack("train")).toBe("train");
    expect(phaseTrack("complete")).toBeNull();
  });

  it("plays the Bloodbath after the gong and in fights, calm otherwise, then victory or death", () => {
    const base = { phase: "running" as const, sinceGong: 0, combat: false, hp: 100 };
    expect(arenaTrack(null, null)).toBe("arena");
    expect(arenaTrack({ ...base, phase: "countdown", sinceGong: -5 }, null)).toBe("arena");
    expect(arenaTrack({ ...base, sinceGong: 1 }, null)).toBe("bloodbath");
    expect(arenaTrack({ ...base, sinceGong: BLOODBATH_SECONDS + 1 }, null)).toBe("arena");
    expect(arenaTrack({ ...base, sinceGong: 600, combat: true }, null)).toBe("bloodbath");
    expect(arenaTrack({ ...base, sinceGong: 600, hp: 0 }, null)).toBe("death");
    expect(arenaTrack({ ...base, phase: "over" }, { won: true })).toBe("victory");
    expect(arenaTrack({ ...base, phase: "over" }, { won: false })).toBe("death");
  });
});

describe("audio settings", () => {
  it("falls back to defaults for missing or broken saved settings and clamps volume", () => {
    expect(parseAudioSettings(null)).toEqual(DEFAULT_AUDIO);
    expect(parseAudioSettings("{nope")).toEqual(DEFAULT_AUDIO);
    expect(parseAudioSettings(JSON.stringify({ volume: "loud", muted: 1 }))).toEqual(DEFAULT_AUDIO);
    expect(parseAudioSettings(JSON.stringify({ volume: 7, muted: true }))).toEqual({ volume: 1, muted: true });
    const saved = { volume: 0.35, muted: false };
    expect(parseAudioSettings(serializeAudioSettings(saved))).toEqual(saved);
  });

  it("mutes to silence and maps the slider to a squared gain", () => {
    expect(masterGainFor({ volume: 0.8, muted: true })).toBe(0);
    expect(masterGainFor({ volume: 0.5, muted: false })).toBe(0.25);
  });
});

describe("sampler", () => {
  it("plays every track once, each overlapping the next by the crossfade", () => {
    const plan = samplerPlan();
    expect(plan.map((p) => p.track)).toEqual([...TRACK_IDS]);
    for (let i = 1; i < plan.length; i++) expect(plan[i - 1].end - plan[i].start).toBeCloseTo(SAMPLER_CROSSFADE);
  });
});
