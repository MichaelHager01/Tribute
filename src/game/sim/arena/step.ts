import { Rng } from "../rng";
import type { Vec2 } from "../state";
import { BIOMES } from "./biomes";
import { type ArenaMap, inCover, inWater, isWalkable, nearWater, Tile, tileAt, walkableAt } from "./map";
import { findPath, lineOfSight, nearestWalkable } from "./pathfinding";
import { fireLightTicks, isInFirelight, medicineHeal, warmedByFire } from "./fire";
import { hiddenTribute, perceives, roomAt, spaceAt, spotRange } from "./perception";
import { followTrail, updateFootprints } from "./tracking";
import { advanceClimb, FALL_DAMAGE_SHARE, isClimbing, isInTree, leaveTree, sameTree, startClimb, startDescent, treeInReach, treeOf, underCanopy } from "./trees";
import {
  type ArenaItem,
  type ArenaState,
  type ArenaTribute,
  BOTTLE_SIP_THIRST,
  BOTTLE_SIPS,
  BOW,
  COLD_DAMAGE,
  CLOSE_IN_DURATION,
  CLOSE_IN_TICK,
  CONVERGE_TICK,
  COUNTDOWN_TICKS,
  DAY_TICKS,
  DAYLIGHT_TICKS,
  DROWN_DAMAGE,
  FIRE_GLOW_SIGHT,
  FIRE_STARTER_USES,
  FULL_SLEEP_TICKS,
  type ItemKind,
  MELEE,
  MIN_REST,
  type PlayerInput,
  RETALIATE_TICKS,
  RUN_MIN_STAMINA,
  RUN_SPEED,
  RUN_STAMINA_DRAIN,
  SLEEP_HIT_BONUS,
  SLEEP_HURT_LOCKOUT,
  STAMINA_REGEN,
  SWIM_DRAIN_PER_LEVEL,
  SWIM_PLAN_STAMINA,
  SWIM_SPEED_BASE,
  SWIM_SPEED_PER_LEVEL,
  SWIM_STAMINA_DRAIN,
  SWIM_TURN_BACK_STAMINA,
} from "./types";

const HUNGER_PER_TICK = 100 / (DAY_TICKS * 2.2);
const THIRST_PER_TICK = 100 / (DAY_TICKS * 1.4);
const FOOT = 0.28;
const PICKUP_REACH = 1.1;
const THINK_EVERY = 8;
/** Chance a computer tribute stays up all night to hunt, by personality. */
const NIGHT_OWL_ODDS = { career: 0.5, opportunist: 0.3, loner: 0.1, survivalist: 0.05 } as const;

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
const angleTo = (a: Vec2, b: Vec2) => Math.atan2(b.y - a.y, b.x - a.x);
const angleDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

export function isNight(tick: number): boolean {
  return tick % DAY_TICKS >= DAYLIGHT_TICKS;
}

export function dayNumber(tick: number): number {
  return Math.floor(tick / DAY_TICKS) + 1;
}

export function aliveCount(state: ArenaState): number {
  return state.tributes.reduce((n, t) => n + (t.alive ? 1 : 0), 0);
}

/** Tributes with no swimming skill can't go into water at all. */
export function canSwim(t: Pick<ArenaTribute, "skills">): boolean {
  return (t.skills.swimming ?? 0) >= 1;
}

function canWalk(map: ArenaMap, t: ArenaTribute, x: number, y: number): boolean {
  // Someone already in the water (however they got there) can always swim out.
  const swims = canSwim(t) || inWater(map, t.pos);
  const ok = (px: number, py: number) => {
    const tile = tileAt(map, px, py);
    return isWalkable(tile) || (swims && tile === Tile.Water);
  };
  return ok(x - FOOT, y - FOOT) && ok(x + FOOT, y - FOOT) && ok(x - FOOT, y + FOOT) && ok(x + FOOT, y + FOOT);
}

const swimLevel = (t: Pick<ArenaTribute, "skills">) => Math.max(1, Math.min(5, t.skills.swimming ?? 0));

/** Fraction of walking speed in water for a tribute's swimming level. */
export function swimSpeedFactor(t: Pick<ArenaTribute, "skills">): number {
  return SWIM_SPEED_BASE + SWIM_SPEED_PER_LEVEL * (swimLevel(t) - 1);
}

/** Stamina burned per tick in water for a tribute's swimming level. */
export function swimStaminaDrain(t: Pick<ArenaTribute, "skills">): number {
  return SWIM_STAMINA_DRAIN - SWIM_DRAIN_PER_LEVEL * (swimLevel(t) - 1);
}

/** Today's max stamina: last night's sleep sets it between 50% and 100%. */
export function staminaCap(t: Pick<ArenaTribute, "maxStamina" | "rest">): number {
  return t.maxStamina * t.rest;
}

/** Next-day rest from ticks slept last night: 50% with no sleep, rising linearly to 100% at a full night. */
export function restFromSleep(sleptTicks: number): number {
  return MIN_REST + (1 - MIN_REST) * Math.min(1, sleptTicks / FULL_SLEEP_TICKS);
}

export function coldArena(map: ArenaMap): boolean {
  return BIOMES[map.biome]?.coldNights ?? false;
}

/** Losing health to the cold right now: a cold arena at night, unless asleep in a sleeping bag. */
export function isFreezing(map: ArenaMap, state: Pick<ArenaState, "tick" | "phase" | "fires">, t: Pick<ArenaTribute, "asleep" | "sleepingBag" | "pos">): boolean {
  return state.phase === "running" && coldArena(map) && isNight(state.tick) && !(t.asleep && t.sleepingBag) && !warmedByFire(state, t.pos);
}

/** True while a tribute is in the water with no stamina left: losing health until they reach land. */
export function isDrowning(map: ArenaMap, t: Pick<ArenaTribute, "pos" | "stamina">): boolean {
  return t.stamina <= 0 && inWater(map, t.pos);
}

/** Moves with tile collision, sliding along walls. Returns true if any movement happened. */
function move(map: ArenaMap, t: ArenaTribute, dx: number, dy: number): boolean {
  const slow = tileAt(map, t.pos.x, t.pos.y) === Tile.Wheat ? 0.8 : 1;
  dx *= slow;
  dy *= slow;
  let moved = false;
  if (dx && canWalk(map, t, t.pos.x + dx, t.pos.y)) {
    t.pos.x += dx;
    moved = true;
  }
  if (dy && canWalk(map, t, t.pos.x, t.pos.y + dy)) {
    t.pos.y += dy;
    moved = true;
  }
  if (moved) t.heading = Math.atan2(dy, dx);
  return moved;
}

function speedOf(map: ArenaMap, t: ArenaTribute): number {
  const terrain = inWater(map, t.pos) ? swimSpeedFactor(t) : t.sprinting ? RUN_SPEED : 1;
  return t.speed * terrain * (t.hp < 30 ? 0.85 : 1);
}

function damage(state: ArenaState, target: ArenaTribute, amount: number, attacker?: ArenaTribute) {
  if (!target.alive) return;
  if (attacker && target.lighting) {
    target.lighting = undefined;
    if (target.isPlayer) state.events.push({ type: "message", text: "The fire you were lighting goes out." });
  }
  if (attacker && target.asleep) {
    amount *= SLEEP_HIT_BONUS;
    wake(state, target, "You wake to a blow!");
  }
  target.hp -= amount;
  target.hurtTicks = 6;
  if (attacker) target.hurtAt = state.tick;
  state.events.push({ type: "hit", targetId: target.id, attackerId: attacker?.id, damage: Math.round(amount) });
  if (attacker && !target.isPlayer) {
    target.ai.attackedBy = attacker.id;
    target.ai.attackedAt = state.tick;
    target.ai.targetId = attacker.id;
  }
  if (target.hp <= 0) kill(state, target, attacker ? `Killed by ${attacker.name}, District ${attacker.district}` : "Wounds", attacker);
}

/** Slipping off a tree (only tributes with no climbing skill): half of max health, so it can kill. */
function fall(state: ArenaState, t: ArenaTribute) {
  const hurt = t.maxHp * FALL_DAMAGE_SHARE;
  if (t.isPlayer) state.events.push({ type: "message", text: `You lose your grip and fall! -${hurt} health.` });
  if (t.hp <= hurt) kill(state, t, "Fell from a tree");
  else damage(state, t, hurt);
}

function drop(state: ArenaState, t: ArenaTribute, kind: ArenaItem["kind"], amount = 1) {
  const a = (state.nextId * 2.399) % (Math.PI * 2);
  state.items.push({ id: state.nextId++, kind, pos: { x: t.pos.x + Math.cos(a) * 0.5, y: t.pos.y + Math.sin(a) * 0.5 }, amount });
}

/** Anything dropped in the water (a swimmer's gear when they die) washes up on the nearest bank. */
function washAshore(map: ArenaMap, state: ArenaState) {
  for (const i of state.items) {
    if (walkableAt(map, i.pos.x, i.pos.y)) continue;
    const land = nearestWalkable(map, i.pos, 12);
    if (land) i.pos = { x: land.x + 0.5, y: land.y + 0.5 };
  }
}

function kill(state: ArenaState, t: ArenaTribute, cause: string, killer?: ArenaTribute) {
  if (!t.alive) return;
  // A body in a tree drops to the foot of it, along with what it carried.
  leaveTree(t);
  t.placement = aliveCount(state);
  t.alive = false;
  t.hp = 0;
  t.causeOfDeath = cause;
  t.killedBy = killer?.name;
  t.diedTick = state.tick;
  if (killer) killer.kills++;
  if (t.melee !== "none") drop(state, t, t.melee);
  if (t.hasBow) drop(state, t, "bow");
  if (t.arrows > 0) drop(state, t, "arrows", t.arrows);
  if (t.food > 0) drop(state, t, "food", t.food);
  if (t.medicine > 0) drop(state, t, "medicine", t.medicine);
  if (t.hasBottle) drop(state, t, "bottle", t.water);
  if (t.rope) drop(state, t, "rope");
  if (t.sleepingBag) drop(state, t, "sleeping_bag");
  if (t.fireStarter > 0) drop(state, t, "fire_starter", t.fireStarter);
  t.asleep = false;
  t.lighting = undefined;
  state.events.push({ type: "cannon", tributeId: t.id, name: t.name, district: t.district, cause, killerId: killer?.id });
}

function meleeAttack(state: ArenaState, rng: Rng, t: ArenaTribute) {
  const w = MELEE[t.melee];
  t.cooldown = w.cooldown;
  state.events.push({ type: "swing", tributeId: t.id, angle: t.angle });
  let best: ArenaTribute | undefined;
  let bestD = Infinity;
  for (const o of state.tributes) {
    if (o === t || !o.alive || allies(state, t, o)) continue;
    // Melee needs both on the ground or both in the same tree.
    if ((isInTree(t) || isInTree(o)) && !sameTree(t, o)) continue;
    const d = dist(t.pos, o.pos);
    if (d <= w.reach + 0.3 && (d < 0.05 || angleDiff(angleTo(t.pos, o.pos), t.angle) <= 1.05) && d < bestD) {
      best = o;
      bestD = d;
    }
  }
  if (best) damage(state, best, w.damage * t.strength * (1 + 0.08 * (t.skills[w.skill] ?? 0)) * rng.range(0.85, 1.15), t);
}

function shoot(state: ArenaState, rng: Rng, t: ArenaTribute) {
  if (!t.hasBow || t.arrows <= 0) return;
  const archery = t.skills.archery ?? 0;
  t.arrows--;
  t.cooldown = Math.max(10, BOW.baseCooldown - 2 * archery);
  const spread = Math.max(0.03, BOW.baseSpread - 0.045 * archery);
  const a = t.angle + rng.range(-spread, spread);
  state.projectiles.push({
    id: state.nextId++,
    ownerId: t.id,
    pos: { x: t.pos.x + Math.cos(a) * 0.5, y: t.pos.y + Math.sin(a) * 0.5 },
    vel: { x: Math.cos(a) * BOW.speed, y: Math.sin(a) * BOW.speed },
    ttl: BOW.ttl,
    damage: BOW.damage * (1 + 0.1 * archery),
    ...(isInTree(t) ? { overTrees: true } : {}),
  });
}

/** Whether a tribute can (keep) running this tick: needs stamina, with a threshold to start again after running dry. */
export function canRun(t: Pick<ArenaTribute, "stamina" | "sprinting">): boolean {
  return t.sprinting ? t.stamina > 0 : t.stamina >= RUN_MIN_STAMINA;
}

function attack(map: ArenaMap, state: ArenaState, rng: Rng, t: ArenaTribute): boolean {
  // A running tribute can't attack (project-context "Running and the Bloodbath"), and nobody can while swimming.
  if (t.cooldown > 0 || state.phase !== "running" || t.sprinting || inWater(map, t.pos)) return false;
  if (t.equipped === "bow" && t.hasBow && t.arrows > 0) shoot(state, rng, t);
  else meleeAttack(state, rng, t);
  return true;
}

/** True when a tribute is moving away from the Cornucopia: running from the Bloodbath. */
function fleeingCenter(map: ArenaMap, t: ArenaTribute): boolean {
  return t.moving && angleDiff(t.heading, angleTo(map.center, t.pos)) < 1.2;
}

/**
 * Opens a backpack: keeps what the tribute can use and leaves duplicates (a second bottle, a knife
 * when they hold something better) on the ground. Returns a summary of the contents.
 */
function openPack(state: ArenaState, t: ArenaTribute, item: ArenaItem): string {
  const c = item.contents ?? { food: 2, bottle: false, rope: false, sleepingBag: false, knife: false, medicine: 0, arrows: 0 };
  const found: string[] = [`${c.food} ration${c.food === 1 ? "" : "s"}`];
  const spill: ItemKind[] = [];
  t.food += c.food;
  if (c.bottle) {
    found.push("a water bottle (empty)");
    if (t.hasBottle) spill.push("bottle");
    else {
      t.hasBottle = true;
      t.water = 0;
    }
  }
  if (c.rope) {
    found.push("rope");
    if (t.rope) spill.push("rope");
    t.rope = true;
  }
  if (c.sleepingBag) {
    found.push("a sleeping bag");
    if (t.sleepingBag) spill.push("sleeping_bag");
    t.sleepingBag = true;
  }
  if (c.knife) {
    found.push("a knife");
    if (MELEE.knife.rank > MELEE[t.melee].rank) t.melee = "knife";
    else spill.push("knife");
  }
  if (c.fireStarter) {
    found.push("a fire starter");
    if (t.fireStarter > 0) spill.push("fire_starter");
    else t.fireStarter = FIRE_STARTER_USES;
  }
  if (c.medicine > 0) {
    found.push("a medicine kit");
    t.medicine += c.medicine;
  }
  if (c.arrows > 0) {
    found.push(`${c.arrows} arrows`);
    t.arrows += c.arrows;
  }
  for (const kind of spill) drop(state, t, kind, kind === "fire_starter" ? FIRE_STARTER_USES : 0);
  return `Backpack: ${found.join(", ")}.`;
}

function pickUp(state: ArenaState, t: ArenaTribute, item: ArenaItem): boolean {
  let note: string | undefined;
  switch (item.kind) {
    case "bow":
      if (t.hasBow) return false;
      t.hasBow = true;
      if (!t.isPlayer && t.arrows > 0) t.equipped = "bow";
      break;
    case "arrows":
      t.arrows += item.amount;
      break;
    case "food":
      t.food += item.amount;
      break;
    case "berries":
      t.hunger = Math.min(100, t.hunger + 18);
      break;
    case "backpack":
      note = openPack(state, t, item);
      break;
    case "medicine":
      t.medicine += item.amount;
      break;
    case "bottle":
      if (t.hasBottle) return false;
      t.hasBottle = true;
      t.water = item.amount;
      break;
    case "rope":
      if (t.rope) return false;
      t.rope = true;
      break;
    case "sleeping_bag":
      if (t.sleepingBag) return false;
      t.sleepingBag = true;
      break;
    case "fire_starter":
      if (t.fireStarter > 0) return false;
      t.fireStarter = item.amount;
      break;
    default:
      if (MELEE[item.kind].rank <= MELEE[t.melee].rank && t.melee !== "none") return false;
      if (t.melee !== "none") drop(state, t, t.melee);
      t.melee = item.kind;
  }
  state.items = state.items.filter((i) => i !== item);
  state.events.push({ type: "pickup", tributeId: t.id, kind: item.kind, amount: item.amount });
  if (note && t.isPlayer) state.events.push({ type: "message", text: note });
  return true;
}

function nearestItem(state: ArenaState, pos: Vec2, maxD: number, filter: (i: ArenaItem) => boolean = () => true) {
  let best: ArenaItem | undefined;
  let bestD = maxD;
  for (const i of state.items) {
    const d = dist(pos, i.pos);
    if (d <= bestD && filter(i)) {
      best = i;
      bestD = d;
    }
  }
  return best;
}

function wantsItem(t: ArenaTribute, i: ArenaItem): boolean {
  if (i.kind === "bow") return !t.hasBow;
  if (i.kind === "arrows") return t.hasBow || t.arrows < 6;
  if (i.kind === "food") return true;
  // Packs are closed until opened: worth grabbing while missing any of the usual gear or short on food.
  if (i.kind === "backpack") return !t.hasBottle || !t.rope || !t.sleepingBag || t.fireStarter === 0 || t.food < 2;
  if (i.kind === "fire_starter") return t.fireStarter === 0;
  if (i.kind === "bottle") return !t.hasBottle;
  if (i.kind === "rope") return !t.rope;
  if (i.kind === "sleeping_bag") return !t.sleepingBag;
  if (i.kind === "berries") return t.hunger < 85;
  if (i.kind === "medicine") return t.medicine < 3;
  return MELEE[i.kind].rank > MELEE[t.melee].rank;
}

/** Uses one medicine kit (more with first aid). Returns the HP actually healed, or 0 with no kit or nothing to heal. */
function applyMedicine(t: ArenaTribute): number {
  if (t.medicine <= 0 || t.hp >= t.maxHp) return 0;
  t.medicine--;
  const before = t.hp;
  t.hp = Math.min(t.maxHp, t.hp + medicineHeal(t));
  return t.hp - before;
}

/** Why a tribute can't light a campfire right now, or null if they can. */
function fireBlocker(map: ArenaMap, state: ArenaState, t: ArenaTribute): string | null {
  if (t.fireStarter <= 0) return "You have no fire starter.";
  if (state.phase !== "running" || !isNight(state.tick)) return "Save your fire starter for the night.";
  if (t.tree) return "You can't light a fire up a tree.";
  if (inWater(map, t.pos) || !walkableAt(map, t.pos.x, t.pos.y)) return "You need dry ground for a fire.";
  if (spaceAt(map, t.pos) !== 0) return "Not in here: the smoke would choke you.";
  if (warmedByFire(state, t.pos)) return "There's already a fire here.";
  return null;
}

function startLighting(t: ArenaTribute) {
  const total = fireLightTicks(t.skills.fire_starting ?? 0);
  t.lighting = { left: total, total, pos: { ...t.pos } };
  t.moving = false;
  t.sprinting = false;
}

/** One tick of getting a fire going; on the last one the campfire is lit and a use is spent. */
function advanceLighting(state: ArenaState, t: ArenaTribute) {
  const l = t.lighting!;
  t.moving = false;
  t.sprinting = false;
  if (--l.left > 0) return;
  t.lighting = undefined;
  t.fireStarter--;
  state.fires.push({ id: state.nextId++, pos: { ...l.pos }, litTick: state.tick, ownerId: t.id });
  if (t.isPlayer) state.events.push({ type: "message", text: `The fire catches. It will burn until dawn. Fire starter: ${t.fireStarter} use${t.fireStarter === 1 ? "" : "s"} left.` });
}

/** One drink from the water bottle. */
function drinkBottle(t: ArenaTribute): boolean {
  if (!t.hasBottle || t.water <= 0 || t.thirst >= 100) return false;
  t.water--;
  t.thirst = Math.min(100, t.thirst + BOTTLE_SIP_THIRST);
  return true;
}

/** Drinking at the water also tops up the bottle. */
function drinkAtWater(t: ArenaTribute): boolean {
  const filled = t.hasBottle && t.water < BOTTLE_SIPS;
  t.thirst = 100;
  if (t.hasBottle) t.water = BOTTLE_SIPS;
  return filled;
}

/** Why a tribute can't lie down to sleep right now, or null if they can. */
function sleepBlocker(map: ArenaMap, state: ArenaState, t: ArenaTribute): string | null {
  if (state.phase !== "running" || !isNight(state.tick)) return "You can only sleep at night.";
  if (inWater(map, t.pos)) return "You can't sleep in the water.";
  if (isClimbing(t)) return "Not while you're climbing.";
  if (isInTree(t) && !t.rope) return "You need rope to tie yourself to a branch before you can sleep up here.";
  if (t.hurtAt !== undefined && state.tick - t.hurtAt < SLEEP_HURT_LOCKOUT) return "You're too shaken to sleep. You were just hurt.";
  return null;
}

function fallAsleep(t: ArenaTribute) {
  t.asleep = true;
  t.moving = false;
  t.sprinting = false;
  t.ai.path = [];
}

function wake(state: ArenaState, t: ArenaTribute, text: string) {
  if (!t.asleep) return;
  t.asleep = false;
  if (t.isPlayer) state.events.push({ type: "message", text });
}

/** The nearest spot within reach to bed down unseen: hiding cover, a cave, or (with `trees`) the foot of a climbable tree. */
function nearestHideout(map: ArenaMap, pos: Vec2, maxRadius = 12, trees = false): Vec2 | null {
  const px = Math.floor(pos.x);
  const py = Math.floor(pos.y);
  let best: Vec2 | null = null;
  let bestD = Infinity;
  for (let dy = -maxRadius; dy <= maxRadius; dy++) {
    for (let dx = -maxRadius; dx <= maxRadius; dx++) {
      const c = { x: px + dx + 0.5, y: py + dy + 0.5 };
      if (!walkableAt(map, c.x, c.y) || !(inCover(map, c) || roomAt(map, c)?.kind === "cave" || (trees && treeInReach(map, c)))) continue;
      const d = dist(pos, c);
      if (d < bestD) {
        best = c;
        bestD = d;
      }
    }
  }
  return best;
}

function eat(t: ArenaTribute): boolean {
  if (t.food <= 0 || t.hunger > 92) return false;
  t.food--;
  t.hunger = Math.min(100, t.hunger + 40);
  return true;
}

// --- Computer-controlled tributes -------------------------------------------------------------

function allies(state: ArenaState, a: ArenaTribute, b: ArenaTribute): boolean {
  // Training Center alliances with the player hold until the last few tributes.
  const withPlayer = (a.allied && (b.isPlayer || b.allied)) || (b.allied && a.isPlayer);
  if (withPlayer) return true;
  // The Career pack holds together until about eight tributes are left (plan 5.5).
  return a.ai.personality === "career" && b.ai.personality === "career" && !a.isPlayer && !b.isPlayer && aliveCount(state) > 8;
}

/**
 * A computer tribute's route. Non-swimmers stay on land unless there's no land route; good
 * swimmers (level 2+) also take a water shortcut when it's shorter. A route through water is only
 * planned when the tribute is already swimming or fresh enough, and only if the water stretch costs
 * well under the stamina it has, so it never plans a swim it would drown on.
 */
export function route(map: ArenaMap, t: ArenaTribute, goal: Vec2, budget = 5000): Vec2[] | null {
  const land = findPath(map, t.pos, goal, budget);
  const swimming = inWater(map, t.pos);
  const fresh = swimming || t.stamina >= SWIM_PLAN_STAMINA;
  if (!canSwim(t) || !fresh || (land && (t.skills.swimming ?? 0) < 2)) return land;
  const path = findPath(map, t.pos, goal, budget, true);
  if (!path) return land;
  const waterTiles = path.reduce((n, p) => n + (tileAt(map, p.x, p.y) === Tile.Water ? 1 : 0), 0);
  const cost = (waterTiles / (t.speed * swimSpeedFactor(t))) * swimStaminaDrain(t);
  return cost < t.stamina - 15 ? path : land;
}

function setGoal(map: ArenaMap, t: ArenaTribute, goal: Vec2, kind: ArenaTribute["ai"]["goalKind"]) {
  t.ai.goal = goal;
  t.ai.goalKind = kind;
  t.ai.path = route(map, t, goal) ?? [];
  t.ai.repathIn = 60;
}

/** The closest land tile centre to a point in the water, by straight-line distance. */
function nearestLand(map: ArenaMap, pos: Vec2, maxRadius = 14): Vec2 | null {
  const px = Math.floor(pos.x);
  const py = Math.floor(pos.y);
  let best: Vec2 | null = null;
  let bestD = Infinity;
  for (let dy = -maxRadius; dy <= maxRadius; dy++) {
    for (let dx = -maxRadius; dx <= maxRadius; dx++) {
      if (!walkableAt(map, px + dx, py + dy)) continue;
      const c = { x: px + dx + 0.5, y: py + dy + 0.5 };
      const d = dist(pos, c);
      if (d < bestD) {
        best = c;
        bestD = d;
      }
    }
  }
  return best;
}

/** Turn back: head for the nearest bank, swimming straight there. */
function headForLand(map: ArenaMap, t: ArenaTribute) {
  const land = nearestLand(map, t.pos);
  t.ai.targetId = undefined;
  t.ai.goalKind = "land";
  t.ai.goal = land ?? undefined;
  t.ai.path = land ? (findPath(map, t.pos, land, 1500, true) ?? [land]) : [];
}

/** Computer tributes won't wade in from the bank unless they're fresh enough to swim. */
function npcMove(map: ArenaMap, t: ArenaTribute, dx: number, dy: number): boolean {
  if (!inWater(map, t.pos) && inWater(map, { x: t.pos.x + dx * 4, y: t.pos.y + dy * 4 }) && t.stamina < SWIM_PLAN_STAMINA) return false;
  return move(map, t, dx, dy);
}

function randomGoal(map: ArenaMap, rng: Rng, around: Vec2, minR: number, maxR: number): Vec2 {
  for (let i = 0; i < 30; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(minR, maxR);
    const p = { x: around.x + Math.cos(a) * r, y: around.y + Math.sin(a) * r };
    const w = nearestWalkable(map, p, 3);
    if (w) return { x: w.x + 0.5, y: w.y + 0.5 };
  }
  return { ...map.center };
}

function think(map: ArenaMap, state: ArenaState, rng: Rng, t: ArenaTribute) {
  if (isClimbing(t)) return;
  // A mentor's advice changes how the mentee behaves: hunting plays like a Career, hiding like a loner.
  const directive = state.directives?.[t.id];
  const personality = directive === "hunt" ? "career" : directive === "hide" ? "loner" : t.ai.personality;
  const night = isNight(state.tick);
  const vision = night ? 5 : 9;
  const sinceStart = state.tick - COUNTDOWN_TICKS;
  const enemies = state.tributes.filter(
    (o) => o !== t && o.alive && !allies(state, t, o) && perceives(map, t, o, vision, state),
  );
  // Spread targets: someone already being hunted by others looks farther away than they are.
  const hunters = (o: ArenaTribute) => state.tributes.filter((x) => x !== t && x.alive && !x.isPlayer && x.ai.targetId === o.id).length;
  const score = (o: ArenaTribute) => dist(t.pos, o.pos) + hunters(o) * 3;
  enemies.sort((a, b) => score(a) - score(b));
  const nearest = enemies[0];
  const armed = t.melee !== "none" || (t.hasBow && t.arrows > 0);
  const converge = state.tick > CONVERGE_TICK;
  // Only fight back against whoever actually hit this tribute, and only for a while.
  const grudge = t.ai.attackedBy && state.tick - (t.ai.attackedAt ?? 0) < RETALIATE_TICKS ? t.ai.attackedBy : undefined;
  const retaliate = grudge
    ? state.tributes.find((o) => o.id === grudge && o.alive && dist(t.pos, o.pos) < vision + 3 && !hiddenTribute(map, t, o, state))
    : undefined;

  if (t.hunger < 55) eat(t);
  if (t.hp < 50) applyMedicine(t);
  if (t.thirst < 60) drinkBottle(t);
  if (isInTree(t)) return thinkInTree(map, state, rng, t, enemies, converge);

  if (inWater(map, t.pos) && t.stamina < SWIM_TURN_BACK_STAMINA) return headForLand(map, t);

  // Flee when badly hurt.
  if (t.hp < 30 && nearest && dist(t.pos, nearest.pos) < 7 && !converge) {
    // Up the nearest tree if there's one in reach; tributes who can't climb only rarely try.
    if (((t.skills.climbing ?? 0) >= 1 || rng.chance(0.1)) && climbAndStay(map, rng, t, state.tick, 20, 60)) return;
    const away = angleTo(nearest.pos, t.pos);
    t.ai.targetId = undefined;
    return setGoal(map, t, randomGoal(map, rng, { x: t.pos.x + Math.cos(away) * 9, y: t.pos.y + Math.sin(away) * 9 }, 0, 3), "flee");
  }

  const aggressive =
    personality === "career" ||
    converge ||
    (personality === "opportunist" && nearest && (nearest.hp < 50 || (armed && nearest.melee === "none")));
  // During the Bloodbath even Careers grab weapons first: they only fight an armed-up rival right
  // next to them who is staying to loot, never someone running away, and never bare-handed.
  const bloodbath = sinceStart < 50 * 20;
  const bloodbathPrey = (o: ArenaTribute) => armed && dist(t.pos, o.pos) < 2.5 && !fleeingCenter(map, o);
  const willFight = nearest && aggressive && (armed || converge || personality === "career") && (!bloodbath || bloodbathPrey(nearest));
  const target = retaliate ?? (willFight ? nearest : undefined);
  if (target) {
    t.ai.targetId = target.id;
    t.ai.goalKind = "hunt";
    t.ai.goal = { ...target.pos };
    t.ai.path = dist(t.pos, target.pos) < 3 && lineOfSight(map, t.pos, target.pos) ? [] : (route(map, t, target.pos, 2500) ?? []);
    return;
  }
  t.ai.targetId = undefined;

  // A campfire's glow carries over the treetops: hunters out at night go and see who's there.
  if (night && !converge && !t.allied && (personality === "career" || t.ai.nightOwl)) {
    let glow: Vec2 | undefined;
    for (const f of state.fires) {
      if (f.ownerId === t.id || dist(t.pos, f.pos) > FIRE_GLOW_SIGHT) continue;
      if (!glow || dist(t.pos, f.pos) < dist(t.pos, glow)) glow = f.pos;
    }
    if (glow && dist(t.pos, glow) > 3) {
      if (t.ai.goal && dist(t.ai.goal, glow) < 3 && t.ai.path.length > 0) return;
      return setGoal(map, t, glow, "hunt");
    }
  }

  // Trackers who want a fight follow fresh footprints to prey they can't see yet.
  if (aggressive && (armed || converge) && !bloodbath && (t.skills.tracking ?? 0) >= 1 && !t.allied) {
    const trail = followTrail(map, state, t, (id) => {
      const o = state.tributes.find((x) => x.id === id);
      return !!o?.alive && !allies(state, t, o);
    });
    if (trail) {
      if (t.ai.goalKind !== "track" || t.ai.path.length === 0 || dist(t.ai.goal ?? t.pos, trail.goal) > 3) setGoal(map, t, trail.goal, "track");
      return;
    }
  }

  // Allies stick close to the player when there's nothing to fight.
  const player = state.tributes.find((o) => o.isPlayer && o.alive);
  if (t.allied && player && !converge) {
    if (dist(t.pos, player.pos) > 3.5 || t.ai.goalKind !== "wander") {
      return setGoal(map, t, randomGoal(map, rng, player.pos, 1, 2.5), "wander");
    }
    return;
  }

  // Shy tributes back away from anyone close.
  if (nearest && dist(t.pos, nearest.pos) < 4 && (personality === "loner" || personality === "survivalist")) {
    const away = angleTo(nearest.pos, t.pos);
    return setGoal(map, t, randomGoal(map, rng, { x: t.pos.x + Math.cos(away) * 8, y: t.pos.y + Math.sin(away) * 8 }, 0, 3), "flee");
  }

  // Hurt with no medicine: hole up deep in a cave, where nobody outside can see them, and recover.
  const resting = t.ai.goalKind === "rest";
  if ((t.hp < 40 || (resting && t.hp < 70)) && t.medicine === 0 && !converge && t.thirst > 30 && t.hunger > 25 && !bloodbath) {
    const here = roomAt(map, t.pos);
    if (here?.kind === "cave" && dist(t.pos, here.spot) < 1.5) {
      t.ai.goalKind = "rest";
      t.ai.path = [];
      return;
    }
    let cave: Vec2 | undefined;
    for (const r of map.rooms) if (r.kind === "cave" && (!cave || dist(t.pos, r.spot) < dist(t.pos, cave))) cave = r.spot;
    if (cave && (!resting || t.ai.path.length === 0)) return setGoal(map, t, cave, "rest");
    if (cave) return;
  }

  // Night: most bed down somewhere hidden; night owls stay up to hunt and pay for it tomorrow.
  if (night && !converge && !t.ai.nightOwl && t.thirst > 30 && t.hunger > 20 && !sleepBlocker(map, state, t) && !(nearest && dist(t.pos, nearest.pos) < 5)) {
    // No sleeping bag on a cold night: a campfire if they have a fire starter, light or not.
    const needFire = coldArena(map) && !t.sleepingBag && t.fireStarter > 0;
    const bedDown = () => {
      if (needFire && !fireBlocker(map, state, t)) return startLighting(t);
      fallAsleep(t);
    };
    // With rope and some climbing skill, the safest bed is up a tree (unless they need a fire).
    const treeBed = t.rope && (t.skills.climbing ?? 0) >= 1 && !needFire;
    if (treeBed && climbAndStay(map, rng, t, state.tick, 90, 120)) return;
    const hidden = inCover(map, t.pos) || roomAt(map, t.pos)?.kind === "cave";
    if (hidden || (t.ai.goalKind === "sleep" && t.ai.path.length === 0)) return bedDown();
    if (t.ai.goalKind !== "sleep") {
      const spot = nearestHideout(map, t.pos, 12, treeBed);
      if (!spot) return bedDown();
      return setGoal(map, t, spot, "sleep");
    }
    return;
  }

  const thirsty = directive === "water" ? 85 : t.hasBottle && t.water === 0 ? 65 : 45;
  if (t.thirst < thirsty && t.water === 0 && t.ai.goalKind !== "water") {
    let best = map.shore[0];
    for (const s of map.shore) if (dist(t.pos, s) < dist(t.pos, best)) best = s;
    return setGoal(map, t, best, "water");
  }

  if (t.hunger < 50 && t.food === 0 && t.ai.goalKind !== "food") {
    const food = nearestItem(state, t.pos, 25, (i) => i.kind === "food" || i.kind === "berries" || i.kind === "backpack");
    if (food) return setGoal(map, t, food.pos, "food");
  }

  // The bloodbath: Careers and some opportunists go for the Cornucopia, everyone grabs what's close.
  if (directive === "avoid_cornucopia" && dist(t.pos, map.center) < 16 && t.ai.goalKind !== "flee") {
    const away = angleTo(map.center, t.pos);
    return setGoal(map, t, randomGoal(map, rng, { x: map.center.x + Math.cos(away) * 26, y: map.center.y + Math.sin(away) * 26 }, 0, 4), "flee");
  }

  if (sinceStart < 40 * 20) {
    const greedy = personality === "career" || (personality === "opportunist" && rng.chance(0.35));
    const range = greedy ? 14 : 5;
    const loot = nearestItem(state, t.pos, range, (i) => wantsItem(t, i) && dist(i.pos, map.center) < 13);
    if (loot) return setGoal(map, t, loot.pos, "loot");
    if (!greedy && t.ai.goalKind !== "wander") return setGoal(map, t, randomGoal(map, rng, map.center, 20, 40), "wander");
  }

  if (converge) {
    const r = Math.min(8, state.safeRadius * 0.5);
    if (t.ai.goalKind !== "converge" || dist(t.pos, map.center) > r + 2) return setGoal(map, t, randomGoal(map, rng, map.center, 0, r), "converge");
  }

  const loot = nearestItem(state, t.pos, 8, (i) => wantsItem(t, i));
  if (loot && t.ai.goalKind !== "loot") return setGoal(map, t, loot.pos, "loot");

  // Loners who can climb sometimes wait a while up a tree, hidden, shooting down if they have a bow.
  if (!bloodbath && !converge && personality === "loner" && (t.skills.climbing ?? 0) >= 1 && rng.chance(0.2) && climbAndStay(map, rng, t, state.tick, 60, 120)) return;

  if (!t.ai.goal || t.ai.path.length === 0 || t.ai.goalKind === "flee" || t.ai.goalKind === "loot" || t.ai.goalKind === "food") {
    const goal =
      personality === "career"
        ? randomGoal(map, rng, map.center, 4, 26)
        : personality === "survivalist"
          ? randomGoal(map, rng, rng.pick(map.shore), 2, 8)
          : randomGoal(map, rng, t.pos, 6, 18);
    setGoal(map, t, goal, "wander");
  }
}

/** Climbs the tree in reach and plans to stay up for `min`–`max` seconds. */
function climbAndStay(map: ArenaMap, rng: Rng, t: ArenaTribute, tick: number, min: number, max: number): boolean {
  if (!startClimb(map, t, rng)) return false;
  t.tree!.until = tick + rng.int(min, max) * 20;
  t.ai.targetId = undefined;
  t.ai.path = [];
  return true;
}

/** Up a tree: fight anyone in the same tree, shoot down with a bow, otherwise stay hidden until it's safe. */
function thinkInTree(map: ArenaMap, state: ArenaState, rng: Rng, t: ArenaTribute, enemies: ArenaTribute[], converge: boolean) {
  t.ai.path = [];
  const climber = enemies.find((o) => sameTree(t, o));
  const below = t.hasBow && t.arrows > 0 ? enemies.find((o) => dist(t.pos, o.pos) <= 9) : undefined;
  const target = climber ?? below;
  t.ai.targetId = target?.id;
  if (target) return;
  const threatened = enemies.some((o) => dist(t.pos, o.pos) < 10);
  const needs = t.thirst < 30 || t.hunger < 25;
  // Bedtime up here takes rope; without it, climb down to sleep once nobody's near.
  if (isNight(state.tick) && !converge && !t.ai.nightOwl && !needs) {
    if (!sleepBlocker(map, state, t)) return fallAsleep(t);
    if (!t.rope && !threatened) return startDescent(t, rng);
  }
  if (!converge && !needs && (threatened || t.hp < 60 || state.tick < (t.tree?.until ?? 0))) return;
  startDescent(t, rng);
}

function driveNpc(map: ArenaMap, state: ArenaState, rng: Rng, t: ArenaTribute) {
  t.sprinting = false;
  if (isInTree(t)) {
    const foe = t.ai.targetId ? state.tributes.find((o) => o.id === t.ai.targetId && o.alive) : undefined;
    t.moving = false;
    if (!foe || hiddenTribute(map, t, foe, state)) return;
    t.angle = angleTo(t.pos, foe.pos);
    t.equipped = sameTree(t, foe) || !(t.hasBow && t.arrows > 0) ? "melee" : "bow";
    attack(map, state, rng, t);
    return;
  }
  if (inWater(map, t.pos) && t.stamina < SWIM_TURN_BACK_STAMINA && (t.ai.goalKind !== "land" || t.ai.path.length === 0)) headForLand(map, t);
  const target = t.ai.targetId ? state.tributes.find((o) => o.id === t.ai.targetId) : undefined;
  const perch = target?.alive ? treeOf(target) : undefined;
  const camoLost = !!target?.alive && (target.skills.camouflage ?? 0) > 0 && dist(t.pos, target.pos) > spotRange(target, isNight(state.tick) ? 5 : 9, state) + 3;
  if (target?.alive && (hiddenTribute(map, t, target, state) || camoLost)) {
    // Lost them in the cover: search where they were last seen.
    t.ai.targetId = undefined;
    setGoal(map, t, t.ai.goal ?? { ...target.pos }, "wander");
  } else if (perch) {
    // Their target is up a tree and they're right below it: shoot up, climb after them if they
    // can, or wait them out under the canopy (like the Careers under Katniss's tree).
    t.angle = angleTo(t.pos, target!.pos);
    t.moving = false;
    if (t.hasBow && t.arrows > 0) {
      t.equipped = "bow";
      attack(map, state, rng, t);
    } else if ((t.skills.climbing ?? 0) >= 2 && underCanopy(t.pos, perch)) startClimb(map, t, rng, perch);
    return;
  } else if (target?.alive) {
    const d = dist(t.pos, target.pos);
    t.angle = angleTo(t.pos, target.pos);
    const reach = MELEE[t.melee].reach;
    const canShoot = t.hasBow && t.arrows > 0 && d >= 2.5 && d <= 9 && lineOfSight(map, t.pos, target.pos);
    t.equipped = canShoot ? "bow" : "melee";
    if (canShoot || d <= reach + 0.2) {
      t.moving = false;
      attack(map, state, rng, t);
      return;
    }
    // Chasers only put on a short burst when the target is close and they have stamina to spare.
    t.sprinting = d < 4 && t.stamina > 50 && canRun(t) && !inWater(map, t.pos);
    if (t.ai.path.length === 0 || d < 3) {
      t.moving = npcMove(map, t, Math.cos(t.angle) * speedOf(map, t), Math.sin(t.angle) * speedOf(map, t));
      return;
    }
  }

  // Pick up anything useful underfoot, drink when at the water.
  const item = nearestItem(state, t.pos, 0.8, (i) => wantsItem(t, i));
  if (item) pickUp(state, t, item);
  if ((t.thirst < 85 || (t.hasBottle && t.water < BOTTLE_SIPS)) && nearWater(map, t.pos)) {
    drinkAtWater(t);
    if (t.ai.goalKind === "water") {
      t.ai.goal = undefined;
      t.ai.path = [];
    }
  }

  const next = t.ai.path[0];
  if (!next) {
    t.moving = false;
    return;
  }
  const d = dist(t.pos, next);
  if (d < 0.15) {
    t.ai.path.shift();
    return;
  }
  t.angle = angleTo(t.pos, next);
  t.sprinting = t.ai.goalKind === "flee" && canRun(t) && !inWater(map, t.pos);
  const step = Math.min(d, speedOf(map, t));
  t.moving = (t.ai.goalKind === "land" ? move : npcMove)(map, t, Math.cos(t.angle) * step, Math.sin(t.angle) * step);
  if (!t.moving) t.ai.path = [];
}

// --- Player --------------------------------------------------------------------------------

function drivePlayer(map: ArenaMap, state: ArenaState, rng: Rng, t: ArenaTribute, input: PlayerInput) {
  if (t.asleep) {
    t.moving = false;
    t.sprinting = false;
    if (input.sleep) wake(state, t, "You get up.");
    return;
  }
  if (input.sleep) {
    const blocker = sleepBlocker(map, state, t);
    if (blocker) state.events.push({ type: "message", text: blocker });
    else {
      fallAsleep(t);
      state.events.push({
        type: "message",
        text: isInTree(t)
          ? `You rope yourself to a branch${t.sleepingBag ? " and pull your sleeping bag around you" : ""}. Z to get up.`
          : t.sleepingBag
            ? "You curl up in your sleeping bag. Z to get up."
            : coldArena(map)
              ? "You lie down on the cold ground. Z to get up."
              : "You lie down to sleep. Z to get up.",
      });
      return;
    }
  }
  if (input.aim !== undefined) t.angle = input.aim;
  if (input.equip) t.equipped = input.equip === "bow" && t.hasBow ? "bow" : "melee";
  const mx = input.move?.x ?? 0;
  const my = input.move?.y ?? 0;
  const len = Math.hypot(mx, my);
  t.sprinting = !!input.sprint && len > 0 && canRun(t) && !inWater(map, t.pos) && !t.tree;
  if (input.climb && state.phase === "running") {
    if (isInTree(t)) startDescent(t, rng);
    else if (!startClimb(map, t, rng)) state.events.push({ type: "message", text: "There's no tree close enough to climb." });
  }
  if (t.tree) t.moving = false;
  else if (len > 0) {
    const s = speedOf(map, t);
    const before = { ...t.pos };
    t.moving = move(map, t, (mx / len) * s, (my / len) * s);
    if (state.phase === "countdown" && t.moving) {
      // Stepping off the plate before the gong sets off the mines.
      t.plateWarnings++;
      if (t.plateWarnings === 1) {
        t.pos = before;
        state.events.push({ type: "warning", text: "Don't step off your plate before the gong. The ground is mined." });
      } else if (dist(before, t.pos) > 0) {
        kill(state, t, "Stepped off the plate before the gong");
      }
    }
  } else t.moving = false;
  if (input.attack && !attack(map, state, rng, t) && state.phase === "running") {
    if (inWater(map, t.pos)) state.events.push({ type: "message", text: "You can't attack while swimming." });
    else if (t.sprinting) state.events.push({ type: "message", text: "You can't attack while running." });
  }
  if (input.eat && !eat(t)) state.events.push({ type: "message", text: t.food > 0 ? "You're not hungry." : "You have no food." });
  if (input.fire && !t.lighting) {
    const blocker = fireBlocker(map, state, t);
    if (blocker) state.events.push({ type: "message", text: blocker });
    else {
      startLighting(t);
      state.events.push({ type: "message", text: "You crouch and strike the fire starter…" });
      return;
    }
  }
  if (input.heal) {
    const healed = applyMedicine(t);
    if (healed > 0) state.events.push({ type: "message", text: `You patch yourself up. +${Math.round(healed)} health.` });
    else state.events.push({ type: "message", text: t.medicine > 0 ? "You're not hurt." : "You have no medicine." });
  }
  if (input.drink) {
    if (drinkBottle(t)) state.events.push({ type: "message", text: `You drink from your bottle. ${t.water} of ${BOTTLE_SIPS} left.` });
    else state.events.push({ type: "message", text: !t.hasBottle ? "You have no water bottle." : t.water <= 0 ? "Your bottle is empty. Fill it at water with E." : "You're not thirsty." });
  }
  if (input.interact && !t.tree) {
    const item = nearestItem(state, t.pos, PICKUP_REACH);
    if (item && pickUp(state, t, item)) return;
    if (item) state.events.push({ type: "message", text: ["bottle", "rope", "sleeping_bag", "bow"].includes(item.kind) ? "You already have one." : "You already have something better." });
    else if (nearWater(map, t.pos)) {
      const filled = drinkAtWater(t);
      state.events.push({ type: "message", text: filled ? "You drink and fill your water bottle." : "You drink." });
    }
  }
}

// --- Step ----------------------------------------------------------------------------------

/**
 * Advances the arena one 20 Hz tick. Deterministic for the same map, starting state, and
 * inputs. Mutates `state` in place for speed (24 tributes, pathfinding) and returns it.
 */
export function stepArena(map: ArenaMap, state: ArenaState, input: PlayerInput = {}): ArenaState {
  if (state.phase === "over") return state;
  const rng = new Rng(0);
  rng.setState(state.rngState);
  state.events = [];
  state.tick++;

  if (state.phase === "countdown" && state.tick >= COUNTDOWN_TICKS) {
    state.phase = "running";
    state.events.push({ type: "message", text: `The gong sounds. Let the ${ordinal(map.gamesNumber)} Hunger Games begin!` });
  }

  if (state.tick >= CLOSE_IN_TICK) {
    const progress = Math.min(1, (state.tick - CLOSE_IN_TICK) / CLOSE_IN_DURATION);
    const before = state.safeRadius;
    state.safeRadius = 48 - 44 * progress;
    if (before === Infinity) state.events.push({ type: "message", text: "Fire sweeps in from the edges. The Gamemakers are driving everyone together." });
  }

  if (state.fast && state.phase === "running" && (state.tick - COUNTDOWN_TICKS) % 20 === 0) {
    const victims = state.tributes.filter((t) => t.alive && !t.isPlayer && t.id !== state.spareId);
    if (victims.length > 0) kill(state, victims[rng.int(0, victims.length - 1)], "Eliminated by the dev fast-Games option");
  }

  const tod = state.tick % DAY_TICKS;
  if (state.phase === "running" && tod === DAYLIGHT_TICKS) {
    // Dusk: last night's sleep is counted from here; each computer tribute decides whether to stay up.
    for (const t of state.tributes) {
      t.sleptTicks = 0;
      const directive = state.directives?.[t.id];
      const owlOdds = directive === "hunt" ? 1 : directive === "hide" ? 0 : NIGHT_OWL_ODDS[t.ai.personality];
      t.ai.nightOwl = !t.isPlayer && rng.chance(owlOdds);
    }
    state.events.push({ type: "message", text: coldArena(map) ? "Night falls, and it's getting cold. Z to sleep." : "Night falls. Z to sleep." });
  } else if (state.phase === "running" && tod === 0) {
    // Dawn: everyone wakes, and last night's sleep sets today's max stamina.
    for (const t of state.tributes) {
      if (!t.alive) continue;
      t.rest = restFromSleep(t.sleptTicks);
      t.stamina = Math.min(t.stamina, staminaCap(t));
      if (t.isPlayer) {
        const pct = Math.round(t.rest * 100);
        state.events.push({ type: "message", text: pct >= 100 ? "Dawn. You slept well: full stamina today." : `Dawn. ${t.sleptTicks === 0 ? "No sleep" : "A short night"}: max stamina ${pct}% today.` });
      }
      t.asleep = false;
    }
    if (state.fires.length > 0) state.events.push({ type: "message", text: "Dawn. The campfires burn down to ash." });
    state.fires = [];
  }

  for (const t of state.tributes) {
    if (!t.alive) continue;
    if (t.cooldown > 0) t.cooldown--;
    if (t.hurtTicks > 0) t.hurtTicks--;

    const climb = advanceClimb(t);
    if (climb === "fell") fall(state, t);
    if (!t.alive) continue;
    if (t.lighting && t.isPlayer && (Math.hypot(input.move?.x ?? 0, input.move?.y ?? 0) > 0 || input.fire)) {
      t.lighting = undefined;
      state.events.push({ type: "message", text: "You stop lighting the fire." });
    }
    if (climb === "busy") {
      // Climbing takes both hands: nothing else until they're up or down.
    } else if (t.lighting) advanceLighting(state, t);
    else if (t.isPlayer) drivePlayer(map, state, rng, t, input);
    else if (t.asleep) t.moving = false;
    else if (state.phase === "running" && !state.fast) {
      if (--t.ai.thinkIn <= 0) {
        t.ai.thinkIn = THINK_EVERY;
        think(map, state, rng, t);
      }
      driveNpc(map, state, rng, t);
    }
    if (!t.alive) continue;

    // Needs.
    if (state.phase === "running") {
      const pace = t.asleep ? 0.5 : 1;
      t.hunger = Math.max(0, t.hunger - HUNGER_PER_TICK * pace * (t.sprinting ? 1.5 : 1));
      t.thirst = Math.max(0, t.thirst - THIRST_PER_TICK * pace * (t.sprinting ? 1.8 : 1));
      if (t.asleep) t.sleptTicks++;
      if (t.hunger <= 0) damage(state, t, 0.03);
      if (t.thirst <= 0) damage(state, t, 0.06);
      const freezing = isFreezing(map, state, t);
      if (t.hp < t.maxHp && t.hunger > 40 && t.thirst > 40 && t.hurtTicks === 0 && !freezing) t.hp = Math.min(t.maxHp, t.hp + 0.015);
      const burning = state.safeRadius < Infinity && dist(t.pos, map.center) > state.safeRadius;
      if (burning) {
        wake(state, t, "You wake to smoke and fire!");
        damage(state, t, 0.4);
      }
      const drowning = isDrowning(map, t);
      if (drowning) damage(state, t, DROWN_DAMAGE);
      if (freezing && t.alive) {
        // The cold wears on quietly: no flinch, and it doesn't count as being hurt for sleep.
        t.hp -= COLD_DAMAGE;
        if (t.hp <= 0) kill(state, t, "Froze to death");
      }
      if (!t.alive) {
        t.causeOfDeath = drowning
          ? "Drowned"
          : t.thirst <= 0
            ? "Thirst"
            : t.hunger <= 0
              ? "Starvation"
              : burning
                ? "Caught by the Gamemakers' fire"
                : "Froze to death";
        const cannon = state.events.findLast((e) => e.type === "cannon" && e.tributeId === t.id);
        if (cannon && cannon.type === "cannon") cannon.cause = t.causeOfDeath;
      }
    }
    if (state.phase === "running" && inWater(map, t.pos)) t.stamina = Math.max(0, t.stamina - swimStaminaDrain(t));
    else if (t.sprinting) t.stamina = Math.max(0, t.stamina - RUN_STAMINA_DRAIN);
    else if (t.stamina < staminaCap(t)) t.stamina = Math.min(staminaCap(t), t.stamina + STAMINA_REGEN);
  }

  updateFootprints(map, state);

  // Arrows.
  for (const p of state.projectiles) {
    const fromSpace = spaceAt(map, p.pos);
    p.pos.x += p.vel.x;
    p.pos.y += p.vel.y;
    p.ttl--;
    // Arrows never cross into or out of the Cornucopia or a cave.
    if (spaceAt(map, p.pos) !== fromSpace) {
      state.items.push({ id: state.nextId++, kind: "arrows", pos: { x: p.pos.x - p.vel.x, y: p.pos.y - p.vel.y }, amount: 1 });
      p.ttl = -1;
      continue;
    }
    const owner = state.tributes.find((t) => t.id === p.ownerId);
    // Someone up a tree can only be hit by those who can see them: right below it or in the same tree.
    const hit = state.tributes.find(
      (t) => t.alive && t.id !== p.ownerId && dist(t.pos, p.pos) < (isInTree(t) ? 0.75 : 0.45) && !(owner && allies(state, owner, t)) && (!isInTree(t) || (!!owner && !hiddenTribute(map, owner, t, state))),
    );
    if (hit) {
      damage(state, hit, p.damage * rng.range(0.85, 1.15), owner);
      p.ttl = -1;
    } else if (p.ttl <= 0 || (!walkableAt(map, p.pos.x, p.pos.y) && tileAt(map, p.pos.x, p.pos.y) !== Tile.Water && !(p.overTrees && tileAt(map, p.pos.x, p.pos.y) === Tile.Tree))) {
      if (walkableAt(map, p.pos.x - p.vel.x, p.pos.y - p.vel.y)) {
        state.items.push({ id: state.nextId++, kind: "arrows", pos: { x: p.pos.x - p.vel.x, y: p.pos.y - p.vel.y }, amount: 1 });
      }
      p.ttl = -1;
    }
  }
  state.projectiles = state.projectiles.filter((p) => p.ttl >= 0);
  washAshore(map, state);

  const alive = aliveCount(state);
  if (alive <= 3) {
    for (const t of state.tributes) {
      if (!t.allied) continue;
      t.allied = false;
      if (t.alive) state.events.push({ type: "message", text: `${t.name} breaks off your alliance. Only three of you are left.` });
    }
  }
  const player = state.tributes.find((t) => t.isPlayer);
  if (alive <= 1 || (player && !player.alive)) {
    state.phase = "over";
    const winner = state.tributes.find((t) => t.alive);
    if (alive <= 1 && winner) {
      winner.placement = 1;
      state.winnerId = winner.id;
    }
  }

  state.rngState = rng.getState();
  return state;
}

export type GamesResult = {
  won: boolean;
  placement: number;
  kills: number;
  causeOfDeath: string | null;
  killedBy: string | null;
  daysSurvived: number;
};

export function playerResult(state: ArenaState): GamesResult | null {
  const p = state.tributes.find((t) => t.isPlayer);
  if (!p || state.phase !== "over") return null;
  const won = state.winnerId === p.id;
  return {
    won,
    placement: won ? 1 : (p.placement ?? aliveCount(state) + 1),
    kills: p.kills,
    causeOfDeath: won ? null : (p.causeOfDeath ?? null),
    killedBy: won ? null : (p.killedBy ?? null),
    daysSurvived: dayNumber(p.diedTick ?? state.tick),
  };
}

export type MentorGift = "food" | "water" | "medicine" | "weapon";

/** A sponsor's silver parachute lands at the tribute's feet (mentor Games). */
export function sendGift(state: ArenaState, tributeId: string, gift: MentorGift): boolean {
  const t = state.tributes.find((x) => x.id === tributeId);
  if (!t?.alive || state.phase === "over") return false;
  if (gift === "food") t.food += 2;
  else if (gift === "water") t.thirst = 100;
  else if (gift === "medicine") t.hp = Math.min(t.maxHp, t.hp + medicineHeal(t));
  else if (!t.hasBow && (t.skills.archery ?? 0) >= 2) {
    t.hasBow = true;
    t.arrows += 8;
    t.equipped = "bow";
  } else if (MELEE[t.melee].rank < MELEE.sword.rank) t.melee = "sword";
  else t.arrows += 6;
  state.events.push({ type: "message", text: `A silver parachute floats down to ${t.name}: ${gift}.` });
  return true;
}
