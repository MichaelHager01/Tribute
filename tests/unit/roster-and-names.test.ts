import { describe, expect, it } from "vitest";
import { appearanceSchema, DEFAULT_APPEARANCE, TRAINING_UNIFORM } from "@/content/appearance";
import { getDistrict } from "@/content/districts";
import { findCanonNameMatch, validateTributeName } from "@/game/rules/names";
import { generateRoster, ROSTER_NAMES } from "@/game/rules/roster";
import { totalSkillLevels } from "@/game/rules/starting-skills";
import { renderOverworldSheet, renderPortrait } from "@/game/render/tribute-sprite";
import { createTrainingRoom, blocked, stepTrainingRoom } from "@/game/sim/training-room";

describe("name originality", () => {
  it("allows original names", () => {
    for (const name of ["Wren", "Hollis Dray", "Maren", "Ansel"]) expect(findCanonNameMatch(name)).toBeNull();
  });

  it("catches exact, spaced, leet, and doubled-letter copies", () => {
    expect(findCanonNameMatch("katniss")).toBe("Katniss");
    expect(findCanonNameMatch("Haymitchh")).toBe("Haymitch");
    expect(findCanonNameMatch("F1nnick")).toBe("Finnick");
    expect(findCanonNameMatch("Lucy Gray Baird")).toBe("Lucy Gray");
  });

  it("rejects odd characters", () => {
    expect(validateTributeName("Wren<script>").ok).toBe(false);
  });

  it("never gives computer tributes canon names", () => {
    for (const name of [...ROSTER_NAMES.female, ...ROSTER_NAMES.male]) expect(findCanonNameMatch(name)).toBeNull();
  });
});

describe("generateRoster", () => {
  it("fills the other 23 slots, two per district minus the player", () => {
    const roster = generateRoster(1234, { district: 12, gender: "female" });
    expect(roster).toHaveLength(23);
    expect(roster.filter((t) => t.district === 12)).toEqual([expect.objectContaining({ gender: "male" })]);
    expect(new Set(roster.map((t) => t.name)).size).toBe(23);
  });

  it("is deterministic and uses the same starting-skill rule", () => {
    expect(generateRoster(99, { district: 10, gender: "male" })).toEqual(generateRoster(99, { district: 10, gender: "male" }));
    for (const t of generateRoster(99, { district: 10, gender: "male" })) {
      expect(appearanceSchema.safeParse(t.appearance).success).toBe(true);
      expect(totalSkillLevels(t.skills)).toBeLessThanOrEqual(getDistrict(t.district).career ? 5 : 4);
    }
  });
});

describe("sprites", () => {
  it("renders a filled portrait and a 12-frame overworld sheet", () => {
    const portrait = renderPortrait(DEFAULT_APPEARANCE);
    expect(portrait.filledCount()).toBeGreaterThan(400);
    const sheet = renderOverworldSheet(DEFAULT_APPEARANCE, { shirt: TRAINING_UNIFORM.shirt });
    expect(sheet.width).toBe(16 * 12);
  });

  it("changes with the chosen look", () => {
    const a = renderPortrait(DEFAULT_APPEARANCE).data.join();
    const b = renderPortrait({ ...DEFAULT_APPEARANCE, hairStyle: "bun" }).data.join();
    expect(a).not.toEqual(b);
  });
});

describe("training room", () => {
  it("is deterministic and keeps the player out of walls", () => {
    const run = () => {
      let s = createTrainingRoom(5, ["a", "b", "c"]);
      for (let i = 0; i < 400; i++) s = stepTrainingRoom(s, { move: { x: -1, y: -1 } });
      return s;
    };
    const s = run();
    expect(s).toEqual(run());
    expect(blocked(s.player.pos)).toBe(false);
  });
});
