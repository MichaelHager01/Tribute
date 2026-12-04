import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE } from "@/content/appearance";
import { validateCreation } from "@/game/rules/creation";
import { escortFor, mentorFor } from "@/content/escorts";
import { canAdvance, CONTINUE_ONLY_PHASES, nextPhase, PHASE_ORDER } from "@/game/rules/phases";

describe("phase flow", () => {
  it("runs district → creation → backstory → reaping → train → training → interview → games", () => {
    expect(PHASE_ORDER).toEqual(["district", "creation", "backstory", "reaping", "train", "training", "private_session", "interview", "games", "complete"]);
    expect(nextPhase("district")).toBe("creation");
    expect(nextPhase("creation")).toBe("backstory");
    expect(nextPhase("backstory")).toBe("reaping");
    expect(nextPhase("reaping")).toBe("train");
    expect(nextPhase("train")).toBe("training");
    expect(canAdvance("reaping", "training")).toBe(false);
    expect(nextPhase("training")).toBe("private_session");
    expect(nextPhase("private_session")).toBe("interview");
    expect(nextPhase("interview")).toBe("games");
    expect(nextPhase("complete")).toBeNull();
  });

  it("only allows moving forward one step", () => {
    expect(canAdvance("district", "creation")).toBe(true);
    expect(canAdvance("district", "training")).toBe(false);
    expect(canAdvance("training", "reaping")).toBe(false);
    expect(canAdvance("creation", "creation")).toBe(false);
  });

  it("requires the creator form to leave the creation phase", () => {
    expect(CONTINUE_ONLY_PHASES).toEqual(["district", "backstory", "reaping", "train", "training", "private_session", "interview"]);
    expect(CONTINUE_ONLY_PHASES).not.toContain("creation");
  });
});

describe("validateCreation", () => {
  const valid = { name: "Wren Ashby", age: 15, gender: "female", appearance: DEFAULT_APPEARANCE };

  it("accepts an original tribute and tidies the name", () => {
    const result = validateCreation({ ...valid, name: "  Wren   Ashby " });
    expect(result).toEqual({ ok: true, value: { ...valid, name: "Wren Ashby" } });
  });

  it("rejects canon names and near-copies", () => {
    for (const name of ["Katniss", "Katnis Everdeen", "K4tniss", "Peeta", "Finnick Odair", "Primrose"]) {
      expect(validateCreation({ ...valid, name }).ok).toBe(false);
    }
  });

  it("rejects ages outside 12–18 and appearance values not on the lists", () => {
    expect(validateCreation({ ...valid, age: 19 })).toMatchObject({ ok: false, error: expect.stringContaining("12 to 18") });
    expect(validateCreation({ ...valid, appearance: { ...DEFAULT_APPEARANCE, skinTone: "#00ff00" } }).ok).toBe(false);
    expect(validateCreation({ ...valid, gender: "other" }).ok).toBe(false);
  });
});

describe("train cutscene cast", () => {
  it("rides with the district escort and a mentor; Haymitch only after the 50th Games", () => {
    expect(mentorFor(12, 74).name).toBe("Haymitch Abernathy");
    expect(mentorFor(12, 40).name).not.toBe("Haymitch Abernathy");
    for (const d of [1, 4, 9, 10, 11, 12]) {
      expect(mentorFor(d, 60).advice.length).toBeGreaterThan(20);
      expect(mentorFor(d, 60).name).not.toBe(escortFor(d, 60).name);
    }
  });
});
