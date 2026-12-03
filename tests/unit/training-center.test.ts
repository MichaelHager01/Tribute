import { describe, expect, it } from "vitest";
import { SKILLS } from "@/content/skills";
import { acceptsProposal, allianceOfferers, scoutReport } from "@/game/rules/alliances";
import { generateRoster } from "@/game/rules/roster";
import { bestSkills, hoursSpent, stationForSkill, trainNpc, TRAINING_HOURS, costToNextLevel } from "@/game/rules/training";
import { COUNTDOWN_TICKS, createArena, generate74thArena, stepArena, type Entrant } from "@/game/sim/arena";
import { blocked, createTrainingRoom, STATIONS, stepTrainingRoom } from "@/game/sim/training-room";

describe("Training Center stations", () => {
  it("has a station for every skill in the plan (trident is a District 4 specialty)", () => {
    expect(STATIONS).toHaveLength(16);
    for (const s of SKILLS) {
      if (s.id === "trident") continue;
      expect(stationForSkill(s.id), s.id).not.toBeNull();
    }
  });

  it("keeps every station's training spots and trainer on open floor", () => {
    for (const s of STATIONS) for (const p of [...s.spots, s.trainer]) expect(blocked(p), `${s.id} ${JSON.stringify(p)}`).toBe(false);
  });

  it("sends tributes to their favourite stations most of the time", () => {
    let state = createTrainingRoom(3, [{ id: "a", favorites: ["archery"] }]);
    const visits: string[] = [];
    for (let i = 0; i < 20_000; i++) {
      state = stepTrainingRoom(state);
      if (state.npcs[0].idle === 1) visits.push(state.npcs[0].station);
    }
    const archery = visits.filter((v) => v === "archery").length;
    expect(archery / visits.length).toBeGreaterThan(0.5);
  });
});

describe("computer tributes in training", () => {
  it("spend at most 12 hours, using the same costs, and specialise", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const start = { knives: 1, spear: 2, hand_to_hand: 1 };
      const trained = trainNpc(start, seed, true);
      let hours = 0;
      for (const [skill, level] of Object.entries(trained)) {
        const from = (start as Record<string, number>)[skill] ?? 0;
        for (let l = from; l < level; l++) hours += costToNextLevel(l)!;
      }
      expect(hours).toBeLessThanOrEqual(TRAINING_HOURS);
      expect(bestSkills(trained, 1)[0].level).toBeGreaterThanOrEqual(3);
    }
    expect(trainNpc({ snares: 1 }, 9, false)).toEqual(trainNpc({ snares: 1 }, 9, false));
  });

  it("makes Careers the strongest fighters on average", () => {
    const combat = new Set(SKILLS.filter((s) => s.combat).map((s) => s.id as string));
    const bestCombat = (skills: Record<string, number>) => Math.max(0, ...Object.entries(skills).filter(([id]) => combat.has(id)).map(([, l]) => l));
    for (const seed of [77, 78, 79]) {
      const roster = generateRoster(seed, { district: 12, gender: "female" });
      const avg = (careers: boolean) => {
        const group = roster.filter((t) => (t.personality === "career") === careers);
        return group.reduce((sum, t) => sum + bestCombat(t.trainedSkills), 0) / group.length;
      };
      expect(avg(true)).toBeGreaterThan(avg(false) + 1);
    }
  });
});

describe("alliances and scouting", () => {
  const roster = generateRoster(42, { district: 11, gender: "female" });

  it("has up to two non-Career offerers, the same every time", () => {
    const offerers = allianceOfferers(roster, 42, 11);
    expect(offerers.length).toBeGreaterThan(0);
    expect(offerers.length).toBeLessThanOrEqual(2);
    for (const id of offerers) expect(roster.find((t) => t.id === id)?.personality).not.toBe("career");
    expect(allianceOfferers(roster, 42, 11)).toEqual(offerers);
  });

  it("gives the same answer to the same proposal, and Careers refuse weak outsiders", () => {
    const player = { district: 11, skills: { climbing: 1 } };
    for (const t of roster) expect(acceptsProposal(t, player, 42)).toBe(acceptsProposal(t, player, 42));
    const careers = roster.filter((t) => t.personality === "career");
    const accepted = careers.filter((t) => acceptsProposal(t, player, 42)).length;
    expect(accepted).toBeLessThanOrEqual(1);
  });

  it("watching reveals a tribute's two best trained skills", () => {
    const report = scoutReport(roster[0]);
    expect(report.best.length).toBeLessThanOrEqual(2);
    expect(report.best[0].level).toBe(bestSkills(roster[0].trainedSkills, 1)[0].level);
  });
});

describe("alliances in the arena", () => {
  const map = generate74thArena();

  it("allies can't hurt each other, and the alliance ends when three are left", () => {
    const base: Omit<Entrant, "id" | "name" | "isPlayer"> = { district: 11, age: 16, build: "average", skills: { sword: 3 } };
    const s = createArena(map, 5, [
      { ...base, id: "player", name: "Wren", isPlayer: true },
      { ...base, id: "ally", name: "Rowan", isPlayer: false, allied: true },
      { ...base, id: "x", name: "X", isPlayer: false },
      { ...base, id: "y", name: "Y", isPlayer: false },
    ]);
    s.phase = "running";
    s.tick = COUNTDOWN_TICKS;
    const [p, ally] = s.tributes;
    p.pos = { x: 40.5, y: 36.5 };
    ally.pos = { x: 41.3, y: 36.5 };
    p.melee = "sword";
    for (let i = 0; i < 30; i++) stepArena(map, s, { aim: 0, attack: true });
    expect(ally.hp).toBe(100);

    s.tributes[3].alive = false;
    stepArena(map, s, {});
    expect(ally.allied).toBe(false);
    expect(s.events.some((e) => e.type === "message" && e.text.includes("breaks off"))).toBe(true);
  });

  it("allied tributes stay close to the player", () => {
    const base: Omit<Entrant, "id" | "name" | "isPlayer"> = { district: 11, age: 16, build: "average", skills: {} };
    const s = createArena(map, 8, [
      { ...base, id: "player", name: "Wren", isPlayer: true },
      { ...base, id: "ally", name: "Rowan", isPlayer: false, allied: true, personality: "loner" },
      ...Array.from({ length: 4 }, (_, i) => ({ ...base, id: `n${i}`, name: `N${i}`, isPlayer: false, personality: "loner" as const })),
    ]);
    for (let i = 0; i < COUNTDOWN_TICKS + 1200; i++) stepArena(map, s, {});
    const [p, ally] = s.tributes;
    if (ally.alive) expect(Math.hypot(p.pos.x - ally.pos.x, p.pos.y - ally.pos.y)).toBeLessThan(6);
    expect(hoursSpent({})).toBe(0);
  });
});
