import { describe, expect, it } from "vitest";
import { DISTRICTS } from "@/content/districts";
import { generateRoster } from "@/game/rules/roster";
import { rollNewTribute } from "@/game/rules/new-tribute";
import {
  decayedMentorAwards,
  DISTRICT_COSTS,
  districtCost,
  isDiscardableRun,
  isFreeRollDistrict,
  levelFor,
  mentorAwards,
  mentorMultiplier,
  nextMentorPayout,
  trophyFor,
  victoryAwards,
} from "@/game/rules/progression";
import { aliveCount, COUNTDOWN_TICKS, createArena, generate74thArena, sendGift, stepArena, type Entrant } from "@/game/sim/arena";

describe("district costs", () => {
  it("prices every district, rising toward the Careers", () => {
    for (const d of DISTRICTS) expect(districtCost(d.number)).toBeGreaterThan(0);
    expect(districtCost(9)).toBeLessThan(districtCost(5));
    expect(districtCost(5)).toBeLessThan(districtCost(3));
    for (const career of [1, 2, 4]) expect(districtCost(career)).toBeGreaterThan(districtCost(3));
    expect(Math.max(...Object.values(DISTRICT_COSTS))).toBe(districtCost(1));
    expect(() => districtCost(13)).toThrow();
  });

  it("keeps Districts 10–12 as the free roll", () => {
    expect([10, 11, 12].every(isFreeRollDistrict)).toBe(true);
    expect(isFreeRollDistrict(9)).toBe(false);
  });

  it("puts a new tribute in the district they paid for", () => {
    for (const seed of [1, 2, 3]) expect(rollNewTribute(seed, [10, 11, 12], { chosenDistrict: 2 }).district).toBe(2);
    expect([10, 11, 12]).toContain(rollNewTribute(5, [10, 11, 12]).district);
  });
});

describe("awards", () => {
  it("rewards a win with account experience and the victor's fame", () => {
    expect(victoryAwards({ kills: 0, daysSurvived: 1, popularity: 40 })).toEqual({ experience: 160, fame: 35 });
    expect(victoryAwards({ kills: 3, daysSurvived: 4, popularity: null })).toEqual({ experience: 265, fame: 55 });
  });

  it("makes mentoring a slight gain, more when the mentee does well", () => {
    expect(mentorAwards({ placement: 12, won: false })).toEqual({ experience: 30, fame: 10 });
    expect(mentorAwards({ placement: 3, won: false })).toEqual({ experience: 50, fame: 20 });
    expect(mentorAwards({ placement: 1, won: true })).toEqual({ experience: 110, fame: 45 });
    expect(mentorAwards({ placement: 1, won: true }).experience).toBeLessThan(victoryAwards({ kills: 0, daysSurvived: 1, popularity: 0 }).experience);
  });

  it("one win buys District 9; Careers take several", () => {
    const win = victoryAwards({ kills: 1, daysSurvived: 2, popularity: 40 }).experience;
    expect(win).toBeGreaterThanOrEqual(districtCost(9));
    expect(win * 3).toBeLessThan(districtCost(1));
    expect(levelFor(0)).toBe(1);
    expect(levelFor(450)).toBe(3);
  });
});

describe("mentor Games in the sim", () => {
  const map = generate74thArena();
  const roster = generateRoster(21, { district: 0, gender: "female" });
  const entrants: Entrant[] = roster.map((r) => ({
    id: r.id,
    name: r.name,
    district: r.district,
    isPlayer: false,
    age: r.age,
    build: r.appearance.build,
    skills: r.trainedSkills,
    personality: r.personality,
  }));

  it("has 24 computer tributes and no player", () => {
    expect(entrants).toHaveLength(24);
  });

  it("spares the mentee in fast Games, so they win", () => {
    const mentee = roster.find((t) => t.district === 12)!;
    const s = createArena(map, 21, entrants, { fast: true });
    s.spareId = mentee.id;
    while (aliveCount(s) > 1 && s.tick < 2000) stepArena(map, s);
    expect(s.tributes.find((t) => t.alive)?.id).toBe(mentee.id);
  });

  it("delivers sponsor gifts", () => {
    const s = createArena(map, 3, entrants);
    const t = s.tributes[0];
    t.hp = 30;
    t.thirst = 10;
    expect(sendGift(s, t.id, "medicine")).toBe(true);
    expect(t.hp).toBe(70);
    sendGift(s, t.id, "water");
    expect(t.thirst).toBe(100);
    sendGift(s, t.id, "food");
    expect(t.food).toBe(2);
    sendGift(s, t.id, "weapon");
    expect(t.melee !== "none" || t.hasBow).toBe(true);
    expect(s.events.some((e) => e.type === "message" && e.text.includes("silver parachute"))).toBe(true);
  });

  it("follows advice: a mentee told to find water heads for it", () => {
    const s = createArena(map, 4, entrants);
    const mentee = s.tributes[5];
    s.directives = { [mentee.id]: "water" };
    for (let i = 0; i < COUNTDOWN_TICKS + 40; i++) stepArena(map, s);
    mentee.thirst = 70;
    for (let i = 0; i < 20; i++) stepArena(map, s);
    if (mentee.alive) expect(["water", "hunt", "flee"]).toContain(mentee.ai.goalKind);
  });
});

describe("mentoring payout decay", () => {
  it("halves with each mentorship since the last win", () => {
    expect([0, 1, 2, 3].map(mentorMultiplier)).toEqual([1, 0.5, 0.25, 0.125]);
  });

  it("rounds awards down and never runs out", () => {
    const win = { placement: 1, won: true };
    expect(decayedMentorAwards({ ...win, mentorshipsSinceWin: 0 })).toEqual({ experience: 110, fame: 45 });
    expect(decayedMentorAwards({ ...win, mentorshipsSinceWin: 1 })).toEqual({ experience: 55, fame: 22 });
    expect(decayedMentorAwards({ ...win, mentorshipsSinceWin: 2 })).toEqual({ experience: 27, fame: 11 });
    expect(decayedMentorAwards({ placement: 12, won: false, mentorshipsSinceWin: 3 })).toEqual({ experience: 3, fame: 1 });
    expect(decayedMentorAwards({ placement: 12, won: false, mentorshipsSinceWin: 20 })).toEqual({ experience: 0, fame: 0 });
  });

  it("shows the next mentorship's percent and payout range", () => {
    expect(nextMentorPayout(0)).toEqual({ percent: 100, min: { experience: 30, fame: 10 }, max: { experience: 110, fame: 45 } });
    expect(nextMentorPayout(1).percent).toBe(50);
    expect(nextMentorPayout(3).percent).toBe(12.5);
  });
});

describe("victor home trophy", () => {
  it("grows with fame", () => {
    expect(trophyFor(0)).toBe("bronze");
    expect(trophyFor(59)).toBe("bronze");
    expect(trophyFor(60)).toBe("silver");
    expect(trophyFor(150)).toBe("gold");
  });
});

describe("unfinished tributes never block the main screen", () => {
  it("lets a new tribute be replaced until the Reaping", () => {
    for (const phase of ["district", "creation", "backstory"]) expect(isDiscardableRun("in_progress", phase)).toBe(true);
    for (const phase of ["reaping", "training", "private_session", "interview", "games"]) expect(isDiscardableRun("in_progress", phase)).toBe(false);
  });

  it("never discards a victor who went back into the Games", () => {
    expect(isDiscardableRun("victor", "reaping")).toBe(false);
    expect(isDiscardableRun("victor", "district")).toBe(false);
  });
});
