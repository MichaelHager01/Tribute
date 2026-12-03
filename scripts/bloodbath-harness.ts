// Headless Bloodbath check: how often a scripted player is hit or killed in the first 30 s after the gong.
// Usage: pnpm sim:bloodbath (MODE=flee|charge, SPRINT=0|1, SEEDS=n).
import { arenaMapFor } from "@/game/arenas/layout";
import { generateRoster } from "@/game/rules/roster";
import { createArena, stepArena, COUNTDOWN_TICKS, MELEE, type ArenaEvent } from "@/game/sim/arena";

const GAMES = [3, 22, 31, 61, 72, 74];
const SEEDS = Array.from({ length: Number(process.env.SEEDS ?? 20) }, (_, i) => 1000 + i * 37);
const SPRINT = process.env.SPRINT !== "0";
/** "flee" runs straight away from the Cornucopia at the gong; "charge" runs into it and grabs what it can. */
const MODE = process.env.MODE ?? "flee";

let runs = 0, hitRuns = 0, killed = 0, totalHits = 0;
const attackers: Record<string, number> = {};
const weapons: Record<string, number> = {};
const firstHitSec: number[] = [];
for (const g of GAMES) for (const seed of SEEDS) {
  const map = arenaMapFor(g, seed);
  const roster = generateRoster(seed, { district: 12, gender: "female" });
  const s = createArena(map, seed, [
    { id: "player", name: "P", district: 12, isPlayer: true, age: 16, build: "average", skills: { archery: 1, climbing: 1 } },
    ...roster.map((r) => ({ id: r.id, name: r.name, district: r.district, isPlayer: false, age: r.age, build: r.appearance.build, skills: r.trainedSkills, personality: r.personality })),
  ]);
  const p = s.tributes[0];
  let hits = 0;
  let first = -1;
  for (let t = 0; t < COUNTDOWN_TICKS + 600 && p.alive && s.phase !== "over"; t++) {
    const running = s.phase === "running";
    const sign = MODE === "charge" ? -1 : 1;
    const dx = (p.pos.x - map.center.x) * sign, dy = (p.pos.y - map.center.y) * sign;
    const near = Math.hypot(p.pos.x - map.center.x, p.pos.y - map.center.y) < 2.5;
    stepArena(map, s, running ? { move: near && MODE === "charge" ? { x: 0, y: 0 } : { x: dx, y: dy }, sprint: SPRINT, interact: MODE === "charge" && t % 5 === 0, attack: MODE === "charge" && t % 7 === 0 } : {});
    for (const e of s.events as ArenaEvent[]) if (e.type === "hit" && e.targetId === "player" && e.attackerId) {
      hits++;
      if (first < 0) first = (s.tick - COUNTDOWN_TICKS) / 20;
      const a = s.tributes.find((x) => x.id === e.attackerId)!;
      attackers[a.ai.personality] = (attackers[a.ai.personality] ?? 0) + 1;
      weapons[a.melee + (a.equipped === "bow" ? "/bow" : "")] = (weapons[a.melee] ?? 0) + 1;
    }
  }
  runs++;
  if (hits) { hitRuns++; firstHitSec.push(first); }
  if (!p.alive) killed++;
  totalHits += hits;
}
const pct = (n: number) => `${((n / runs) * 100).toFixed(0)}%`;
console.log(`mode=${MODE} sprint=${SPRINT} runs=${runs} escapedUnharmed=${pct(runs - hitRuns)} attacked=${pct(hitRuns)} killed30s=${pct(killed)} avgHits=${(totalHits / runs).toFixed(2)}`);
console.log("attackers by personality", attackers, "weapon", weapons);
firstHitSec.sort((a, b) => a - b);
console.log("first-hit seconds (median)", firstHitSec[Math.floor(firstHitSec.length / 2)], "speed walk", 0.16, "unarmed dmg", MELEE.none.damage);
