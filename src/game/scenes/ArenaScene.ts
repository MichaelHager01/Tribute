import * as Phaser from "phaser";
import type { Appearance } from "@/content/appearance";
import { arenaMapFor } from "@/game/arenas/layout";
import { type ArenaPreviewPlan, arenaPreviewPlan, PREVIEW_TIMING, previewCameraAt } from "@/game/arenas/preview";
import { animateCharacter, ensureCharacterTexture, facing } from "@/game/render/phaser-textures";
import { canopyColors, paintArena, paintInterior, waterColor } from "@/game/render/arena-painter";
import type { Outfit } from "@/game/render/tribute-sprite";
import { FixedStepLoop } from "@/game/sim/loop";
import { worldLabel } from "./shared";
import {
  aliveCount,
  type ArenaEvent,
  type ArenaMap,
  type ArenaState,
  COUNTDOWN_TICKS,
  createArena,
  dayNumber,
  DAY_TICKS,
  DAYLIGHT_TICKS,
  type Entrant,
  findPath,
  climbProgress,
  hiddenTribute,
  spotRange,
  visibleFootprints,
  isClimbing,
  isInTree,
  treeInReach,
  inCover,
  inWater,
  isDrowning,
  isInFirelight,
  warmedByFire,
  FIRE_LIGHT_RADIUS,
  isFreezing,
  coldArena,
  staminaCap,
  BOTTLE_SIPS,
  roomAt,
  spaceAt,
  isNight,
  type ItemKind,
  nearWater,
  playerResult,
  sendGift,
  type MentorGift,
  type PlayerInput,
  stepArena,
  TICKS_PER_SECOND,
} from "@/game/sim/arena";

export type ArenaEntrant = Entrant & { appearance: Appearance };

export type ArenaSceneData = {
  fontFamily: string;
  seed: number;
  gamesNumber: number;
  entrants: ArenaEntrant[];
  /** Dev-only fast Games; ignored in production builds. */
  fast?: boolean;
  /** Show the arena preview before the countdown (default true). */
  preview?: boolean;
  /** Mentor Games: no player; the camera follows this mentee and the mentor sends advice and gifts. */
  spectateId?: string;
};

export type ArenaPreviewStage = "overview" | "move-in" | "done";

export type ArenaHud = {
  phase: ArenaState["phase"];
  countdown: number;
  hp: number;
  hunger: number;
  thirst: number;
  stamina: number;
  maxStamina: number;
  alive: number;
  allies: number;
  day: number;
  night: boolean;
  dayProgress: number;
  melee: string;
  hasBow: boolean;
  arrows: number;
  food: number;
  equipped: "melee" | "bow";
  kills: number;
  hint: string | null;
  closing: boolean;
  /** The player is in cover: only tributes in the 8 tiles around them can see them. */
  hidden: boolean;
  /** In the water: slow, burning stamina that doesn't come back until land. */
  swimming: boolean;
  /** In the water with no stamina: losing health until they reach land. */
  drowning: boolean;
  /** Seconds since the gong (negative during the countdown). */
  sinceGong: number;
  /** The player (or the spectated mentee) hit or was hit in the last few seconds. */
  combat: boolean;
  /** The interior the player is in, if any. */
  inside: "cornucopia" | "cave" | null;
  medicine: number;
  /** How many footprints the player can see right now (from their tracking skill). */
  tracks: number;
  /** Climbing (with how far up, 0–1), sitting at the top of a tree, or coming down. */
  tree: { phase: "up" | "top" | "down"; progress: number } | null;
  hasBottle: boolean;
  /** Drinks left in the bottle. */
  water: number;
  bottleSips: number;
  rope: boolean;
  sleepingBag: boolean;
  asleep: boolean;
  /** Today's max stamina as a percentage of full, from last night's sleep. */
  rest: number;
  /** Nights get cold in this arena. */
  coldArena: boolean;
  /** Losing health to the cold right now. */
  freezing: boolean;
  /** Uses left on the fire starter (0 = none). */
  fireStarter: number;
  /** 0–1 while getting a fire going. */
  lighting: number | null;
  /** Standing in a campfire's light: anyone can see you from far off, cover or not. */
  inFirelight: boolean;
  /** Close enough to a campfire to be kept warm. */
  warm: boolean;
};

const COMBAT_TICKS = 10 * TICKS_PER_SECOND;

const T = 16;
const PLAY_ZOOM = 2;
/** On-canvas size of preview labels relative to their 8px font, whatever the camera zoom. */
const LABEL_SCALE = 1;
const ARENA_OUTFIT: Outfit = { shirt: "#2f3640", pants: "#23272e", trim: "#6b7d8f" };
const hex = (c: string) => Number.parseInt(c.slice(1), 16);

export class ArenaScene extends Phaser.Scene {
  private d!: ArenaSceneData;
  private map!: ArenaMap;
  private state!: ArenaState;
  private loop!: FixedStepLoop;
  private sprites = new Map<string, Phaser.GameObjects.Sprite>();
  private itemSprites = new Map<number, Phaser.GameObjects.Image>();
  private allyMarkers = new Map<string, Phaser.GameObjects.Text>();
  private fx!: Phaser.GameObjects.Graphics;
  /** Footprints the player can read, from their tracking skill. */
  private prints!: Phaser.GameObjects.Graphics;
  private glow!: Phaser.GameObjects.Graphics;
  private flames!: Phaser.GameObjects.Graphics;
  private night!: Phaser.GameObjects.Rectangle;
  /** Dims the outside while the player is inside the Cornucopia or a cave. */
  private fog!: Phaser.GameObjects.Rectangle;
  private interiors = new Map<number, Phaser.GameObjects.Image>();
  private shownSpace = 0;
  private marker!: Phaser.GameObjects.Text;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private pending: PlayerInput = {};
  private swings: { x: number; y: number; angle: number; life: number }[] = [];
  private over = false;
  private hudTimer = 0;
  private sleepMarks = new Map<string, Phaser.GameObjects.Text>();
  private lastCombatTick = -Infinity;
  private previewing = false;
  private preview?: {
    plan: ArenaPreviewPlan;
    labels: { box: Phaser.GameObjects.Text; pin: Phaser.GameObjects.Text; world: { x: number; y: number } }[];
    timers: Phaser.Time.TimerEvent[];
    tweens: Phaser.Tweens.Tween[];
  };

  constructor() {
    super("Arena");
  }

  create(data: ArenaSceneData) {
    this.d = data;
    this.map = arenaMapFor(data.gamesNumber, data.seed);
    this.state = createArena(this.map, data.seed, data.entrants, { fast: process.env.NODE_ENV !== "production" && !!data.fast });
    if (data.spectateId) {
      this.state.spareId = data.spectateId;
      this.state.directives = {};
      const onAdvice = (advice: NonNullable<ArenaState["directives"]>[string]) => (this.state.directives![data.spectateId!] = advice);
      const onGift = (gift: MentorGift) => sendGift(this.state, data.spectateId!, gift) && this.state.events.forEach((e) => this.onEvent(e));
      this.game.events.on("mentor-advice", onAdvice);
      this.game.events.on("mentor-gift", onGift);
      this.events.once("shutdown", () => {
        this.game.events.off("mentor-advice", onAdvice);
        this.game.events.off("mentor-gift", onGift);
      });
    }
    if (process.env.NODE_ENV !== "production") {
      // Dev-only handle for end-to-end tests (e.g. putting the player in the water). Stripped from production builds.
      const w = window as unknown as { __tributeArena?: { state: ArenaState; map: ArenaMap; findPath: typeof findPath } };
      w.__tributeArena = { state: this.state, map: this.map, findPath };
      this.events.once("shutdown", () => delete w.__tributeArena);
    }
    this.paintMap();
    this.makeItemTextures();

    for (const e of data.entrants) {
      const key = ensureCharacterTexture(this, `arena-${e.id}`, e.appearance, ARENA_OUTFIT);
      this.sprites.set(e.id, this.add.sprite(0, 0, key, 0).setOrigin(0.5, 0.9));
      if (e.allied) {
        this.allyMarkers.set(
          e.id,
          worldLabel(this, data.fontFamily, 0, 0, "♦", { color: "#5fd38d", style: "outline", resolution: PLAY_ZOOM }).setOrigin(0.5, 1).setDepth(6000),
        );
      }
    }
    this.fx = this.add.graphics().setDepth(5000);
    this.prints = this.add.graphics().setDepth(-40);
    this.fog = this.add.rectangle(0, 0, this.map.width * T, this.map.height * T, 0x05070c, 0.62).setOrigin(0).setDepth(-60).setVisible(false);
    this.marker = worldLabel(this, data.fontFamily, 0, 0, "▼", { color: "#f2c94c", style: "outline", resolution: PLAY_ZOOM }).setOrigin(0.5, 1).setDepth(6000);
    this.night = this.add.rectangle(-2000, -2000, 8000, 8000, 0x0b1030, 0).setOrigin(0).setScrollFactor(0).setDepth(7000);
    // Campfires: the flames under the night, and an additive glow over it that lights them and their surroundings.
    this.glow = this.add.graphics().setDepth(7001).setBlendMode(Phaser.BlendModes.ADD);
    this.flames = this.add.graphics().setDepth(4500);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.map.width * T, this.map.height * T);
    cam.setRoundPixels(true);
    cam.fadeIn(600);

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys("UP,DOWN,LEFT,RIGHT,W,A,S,D,SHIFT,SPACE") as Record<string, Phaser.Input.Keyboard.Key>;
    kb.on("keydown-E", () => (this.pending.interact = true));
    kb.on("keydown-Q", () => (this.pending.eat = true));
    kb.on("keydown-H", () => (this.pending.heal = true));
    kb.on("keydown-C", () => (this.pending.climb = true));
    kb.on("keydown-R", () => (this.pending.drink = true));
    kb.on("keydown-Z", () => (this.pending.sleep = true));
    kb.on("keydown-F", () => (this.pending.fire = true));
    kb.on("keydown-ONE", () => (this.pending.equip = "melee"));
    kb.on("keydown-TWO", () => (this.pending.equip = "bow"));
    kb.on("keydown-SPACE", () => (this.pending.attack = true));
    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      if (p.leftButtonDown()) this.pending.attack = true;
    });
    this.input.mouse?.disableContextMenu();
    for (const key of ["keydown-SPACE", "keydown-ENTER", "keydown-ESC"]) kb.on(key, () => this.skipPreview());
    this.game.events.on("skip-preview", this.skipPreview, this);
    this.events.once("shutdown", () => this.game.events.off("skip-preview", this.skipPreview, this));

    this.loop = new FixedStepLoop(() => this.tick());
    if (data.preview === false) this.beginLaunch();
    else this.startPreview();
    this.render();
  }

  /** The Gamemakers' view of the whole arena, then a dive to the player's plate. The sim is held still throughout. */
  private startPreview() {
    this.previewing = true;
    const cam = this.cameras.main;
    const plan = arenaPreviewPlan(this.map, this.player().pos, { width: this.scale.width, height: this.scale.height }, T, PLAY_ZOOM);
    cam.setZoom(plan.overview.zoom).centerOn(plan.overview.center.x, plan.overview.center.y);
    const font = this.d.fontFamily;
    const label = (text: string, world: { x: number; y: number }, color: string, pinColor: string) => {
      // Scaled by 1/zoom in layoutPreviewLabels, so they always land on the canvas at 1:1.
      const box = worldLabel(this, font, world.x, world.y, text, { color, resolution: LABEL_SCALE }).setOrigin(0.5, 1).setDepth(8000).setAlpha(0);
      const pin = worldLabel(this, font, world.x, world.y, "▼", { color: pinColor, style: "outline", resolution: LABEL_SCALE }).setOrigin(0.5, 1).setDepth(8000).setAlpha(0);
      return { box, pin, world };
    };
    const labels = plan.landmarks.map((l) => label(l.label, l.world, "#f8f4e8", "#c9a54a"));
    const you = label("YOUR PLATE", { x: plan.plate.center.x, y: plan.plate.center.y - 22 }, "#f2c94c", "#f2c94c");
    this.preview = { plan, labels: [...labels, you], timers: [], tweens: [] };
    const { timers, tweens } = this.preview;

    labels.forEach((l, i) => timers.push(this.time.delayedCall(500 + i * PREVIEW_TIMING.labelStagger, () => tweens.push(this.tweens.add({ targets: [l.box, l.pin], alpha: 1, duration: 220 })))));
    timers.push(this.time.delayedCall(500 + labels.length * PREVIEW_TIMING.labelStagger, () => tweens.push(this.tweens.add({ targets: [you.box, you.pin], alpha: 1, duration: 220 }))));
    tweens.push(this.tweens.add({ targets: you.pin, alpha: { from: 1, to: 0.35 }, duration: 420, yoyo: true, repeat: -1, delay: 900 + labels.length * PREVIEW_TIMING.labelStagger }));
    this.game.events.emit("arena-preview", { stage: "overview", landmarks: plan.landmarks.map((l) => l.label) });

    timers.push(
      this.time.delayedCall(PREVIEW_TIMING.overview, () => {
        this.game.events.emit("arena-preview", { stage: "move-in" });
        tweens.push(this.tweens.add({ targets: labels.flatMap((l) => [l.box, l.pin]), alpha: 0, duration: 500 }));
        const progress = { t: 0 };
        tweens.push(
          this.tweens.add({
            targets: progress,
            t: 1,
            duration: PREVIEW_TIMING.moveIn,
            onUpdate: () => {
              const at = previewCameraAt(plan, progress.t);
              cam.setZoom(at.zoom).centerOn(at.center.x, at.center.y);
            },
            onComplete: () => {
              cam.setZoom(plan.plate.zoom).centerOn(plan.plate.center.x, plan.plate.center.y);
              timers.push(this.time.delayedCall(PREVIEW_TIMING.hold, () => this.beginLaunch()));
            },
          }),
        );
      }),
    );
  }

  private skipPreview() {
    if (this.previewing) this.beginLaunch();
  }

  private beginLaunch() {
    if (this.preview) {
      for (const t of this.preview.timers) t.remove();
      for (const t of this.preview.tweens) t.stop();
      for (const l of this.preview.labels) {
        l.box.destroy();
        l.pin.destroy();
      }
      this.preview = undefined;
    }
    this.previewing = false;
    // Keys pressed to watch or skip the preview never reach the sim.
    this.pending = {};
    const cam = this.cameras.main;
    const ps = this.sprites.get(this.player().id)!;
    cam.setZoom(PLAY_ZOOM).centerOn(ps.x, ps.y);
    cam.startFollow(ps, true, 0.2, 0.2);
    this.game.events.emit("arena-preview", { stage: "done" });
  }

  private layoutPreviewLabels() {
    if (!this.preview) return;
    const s = LABEL_SCALE / this.cameras.main.zoom;
    for (const l of this.preview.labels) {
      l.pin.setScale(s).setPosition(l.world.x, l.world.y - 2 * s);
      l.box.setScale(s).setPosition(l.world.x, l.world.y - 10 * s);
    }
  }

  /** The player, or in a mentor Games the mentee the camera follows. */
  private player() {
    return this.state.tributes.find((t) => t.isPlayer) ?? this.state.tributes.find((t) => t.id === this.d.spectateId)!;
  }

  private tick() {
    if (this.over) return;
    const k = this.keys;
    const p = this.player();
    const pointer = this.input.activePointer;
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const input: PlayerInput = this.d.spectateId ? {} : {
      ...this.pending,
      move: {
        x: (k.RIGHT.isDown || k.D.isDown ? 1 : 0) - (k.LEFT.isDown || k.A.isDown ? 1 : 0),
        y: (k.DOWN.isDown || k.S.isDown ? 1 : 0) - (k.UP.isDown || k.W.isDown ? 1 : 0),
      },
      sprint: k.SHIFT.isDown,
      aim: Math.atan2(world.y - p.pos.y * T, world.x - p.pos.x * T),
    };
    this.pending = {};
    stepArena(this.map, this.state, input);
    for (const e of this.state.events) this.onEvent(e);
    if (++this.hudTimer >= 4) {
      this.hudTimer = 0;
      this.game.events.emit("hud", this.hud());
    }
    if (this.d.spectateId && !this.over && (!p.alive || this.state.phase === "over")) {
      this.over = true;
      this.game.events.emit("hud", this.hud());
      const won = p.alive && aliveCount(this.state) <= 1;
      const result = { won, placement: won ? 1 : (p.placement ?? aliveCount(this.state) + 1), kills: p.kills, daysSurvived: dayNumber(p.diedTick ?? this.state.tick) };
      this.time.delayedCall(1200, () => this.game.events.emit("mentor-over", result));
      return;
    }
    if (this.state.phase === "over" && !this.over) {
      this.over = true;
      this.game.events.emit("hud", this.hud());
      this.time.delayedCall(1200, () => this.game.events.emit("games-over", playerResult(this.state)));
    }
  }

  private onEvent(e: ArenaEvent) {
    if (e.type === "hit") {
      const id = this.player().id;
      if (e.targetId === id || e.attackerId === id) this.lastCombatTick = this.state.tick;
    } else if (e.type === "cannon") {
      this.cameras.main.shake(250, 0.003);
      this.game.events.emit("cannon", { name: e.name, district: e.district, cause: e.cause, isPlayer: e.tributeId === this.player().id });
    } else if (e.type === "swing") {
      const t = this.state.tributes.find((x) => x.id === e.tributeId)!;
      if (!t.isPlayer && hiddenTribute(this.map, this.player(), t, this.state)) return;
      this.swings.push({ x: t.pos.x * T, y: t.pos.y * T - 8, angle: e.angle, life: 6 });
    } else if (e.type === "warning" || e.type === "message") {
      this.game.events.emit("hud-message", e.text);
    } else if (e.type === "pickup" && e.tributeId === this.player().id) {
      const label = e.kind === "arrows" ? `${e.amount} arrow${e.amount === 1 ? "" : "s"}` : e.kind === "sleeping_bag" ? "a sleeping bag" : e.kind === "bottle" ? "a water bottle" : e.kind === "fire_starter" ? "a fire starter" : e.kind;
      this.game.events.emit("hud-message", `Picked up ${label}.`);
    }
  }

  private hud(): ArenaHud {
    const p = this.player();
    const near = this.state.items.some((i) => Math.hypot(i.pos.x - p.pos.x, i.pos.y - p.pos.y) < 1.1);
    return {
      phase: this.state.phase,
      countdown: Math.max(0, Math.ceil((COUNTDOWN_TICKS - this.state.tick) / 20)),
      hp: Math.ceil(p.hp),
      hunger: Math.round(p.hunger),
      thirst: Math.round(p.thirst),
      stamina: Math.round(p.stamina),
      maxStamina: Math.round(staminaCap(p)),
      alive: aliveCount(this.state),
      allies: this.state.tributes.filter((t) => t.allied && t.alive).length,
      day: dayNumber(this.state.tick),
      night: isNight(this.state.tick),
      dayProgress: (this.state.tick % DAY_TICKS) / DAY_TICKS,
      melee: p.melee,
      hasBow: p.hasBow,
      arrows: p.arrows,
      food: p.food,
      equipped: p.equipped,
      kills: p.kills,
      hint: p.asleep
        ? "Z: get up"
        : isInTree(p)
          ? "C: climb down"
          : p.tree
            ? null
            : near
              ? "E: pick up"
              : nearWater(this.map, p.pos) && (p.thirst < 100 || (p.hasBottle && p.water < BOTTLE_SIPS))
                ? p.hasBottle && p.water < BOTTLE_SIPS
                  ? "E: drink and fill bottle"
                  : "E: drink"
                : p.alive && treeInReach(this.map, p.pos)
                  ? "C: climb"
                  : p.alive && p.fireStarter > 0 && isNight(this.state.tick) && !p.lighting && !warmedByFire(this.state, p.pos) && spaceAt(this.map, p.pos) === 0
                    ? "F: light a fire"
                    : null,
      closing: this.state.safeRadius < Infinity,
      hidden: p.alive && (spaceAt(this.map, p.pos) > 0 || isInTree(p) || (inCover(this.map, p.pos) && !isInFirelight(this.state, p.pos))),
      tree: (p.alive && p.tree && { phase: p.tree.phase, progress: climbProgress(p) }) || null,
      swimming: p.alive && inWater(this.map, p.pos),
      drowning: p.alive && isDrowning(this.map, p),
      sinceGong: (this.state.tick - COUNTDOWN_TICKS) / TICKS_PER_SECOND,
      combat: this.state.tick - this.lastCombatTick < COMBAT_TICKS,
      inside: (p.alive && roomAt(this.map, p.pos)?.kind) || null,
      medicine: p.medicine,
      tracks: p.alive ? visibleFootprints(this.map, this.state, p).length : 0,
      hasBottle: p.hasBottle,
      water: p.water,
      bottleSips: BOTTLE_SIPS,
      rope: p.rope,
      sleepingBag: p.sleepingBag,
      asleep: p.alive && p.asleep,
      rest: Math.round(p.rest * 100),
      coldArena: coldArena(this.map),
      freezing: p.alive && isFreezing(this.map, this.state, p),
      fireStarter: p.fireStarter,
      lighting: p.alive && p.lighting ? 1 - p.lighting.left / p.lighting.total : null,
      inFirelight: p.alive && isInFirelight(this.state, p.pos),
      warm: p.alive && warmedByFire(this.state, p.pos) && coldArena(this.map) && isNight(this.state.tick),
    };
  }

  update(_time: number, delta: number) {
    if (this.previewing) this.layoutPreviewLabels();
    else this.loop.advance(delta * ((this.registry.get("speed") as number | undefined) ?? 1));
    this.render();
  }

  /** Switches the scenery to the inside look of `space` (0 = the open arena). */
  private showInterior(space: number) {
    if (space === this.shownSpace) return;
    this.interiors.get(this.shownSpace)?.setVisible(false);
    this.shownSpace = space;
    this.fog.setVisible(space > 0);
    if (space === 0) return;
    let img = this.interiors.get(space);
    if (!img) {
      const key = `arena-interior-${space}`;
      const tex = this.textures.createCanvas(key, this.map.width * T, this.map.height * T)!;
      paintInterior(tex.getContext(), this.map, space, T);
      tex.refresh();
      img = this.add.image(0, 0, key).setOrigin(0).setDepth(-50);
      this.interiors.set(space, img);
    }
    img.setVisible(true);
  }

  /** Each print is a small sole pointing the way its tribute walked, fading as it ages out of the player's tracking. */
  private drawFootprints(viewer: ReturnType<ArenaScene["player"]>) {
    this.prints.clear();
    if (!viewer.alive) return;
    const color = this.map.biome === "pine" ? 0x4f6177 : this.map.biome === "desert" ? 0x5e4421 : this.map.biome === "city" ? 0x34312c : 0x241a10;
    for (const { print, fade } of visibleFootprints(this.map, this.state, viewer)) {
      const x = print.x * T;
      const y = print.y * T;
      const cx = Math.cos(print.angle);
      const cy = Math.sin(print.angle);
      this.prints.lineStyle(2.5, color, 0.85 * fade).lineBetween(x - cx * 2.5, y - cy * 2.5, x + cx * 1.5, y + cy * 1.5);
      this.prints.fillStyle(color, 0.85 * fade).fillCircle(x + cx * 3.2, y + cy * 3.2, 1.5);
    }
  }

  private render() {
    const viewer = this.player();
    const here = viewer.alive ? spaceAt(this.map, viewer.pos) : 0;
    this.drawFootprints(viewer);
    this.showInterior(here);
    for (const t of this.state.tributes) {
      const s = this.sprites.get(t.id)!;
      // The player sees by the same cover rule as everyone else.
      const camoHidden = (t.skills.camouflage ?? 0) > 0 && Math.hypot(t.pos.x - viewer.pos.x, t.pos.y - viewer.pos.y) > spotRange(t, isNight(this.state.tick) ? 5 : 9, this.state);
      if (!t.alive || (!t.isPlayer && viewer.alive && (hiddenTribute(this.map, viewer, t, this.state) || camoHidden))) {
        s.setVisible(false);
        continue;
      }
      s.setVisible(true).setAlpha(t.isPlayer && (inCover(this.map, t.pos) || here > 0 || isInTree(t)) ? 0.6 : 1);
      let x = t.pos.x * T;
      let y = t.pos.y * T;
      if (t.tree) {
        // Climbing: slide from the trunk's foot up into the canopy, wobbling while hands are busy.
        const up = climbProgress(t);
        const top = { x: (t.tree.x + 0.5) * T, y: (t.tree.y + 0.5) * T - 5 };
        x = t.tree.base.x * T + (top.x - t.tree.base.x * T) * up;
        y = t.tree.base.y * T + (top.y - t.tree.base.y * T) * up;
        if (isClimbing(t)) x += Math.sin(this.state.tick * 0.9) * 1.2;
      }
      s.setPosition(Math.round(x), Math.round(y)).setDepth(t.tree ? 4000 + y / 10 : t.pos.y * T);
      const dir = isClimbing(t) ? "up" : facing(Math.cos(t.angle), Math.sin(t.angle));
      animateCharacter(s, s.texture.key, dir, t.moving || isClimbing(t));
      // Sleepers lie on their side (in a tree they doze sitting up).
      s.setAngle(t.asleep && !t.tree ? -90 : 0);
      if (t.hurtTicks > 0) s.setTint(0xff7070);
      else s.clearTint();
    }
    for (const [id, marker] of this.allyMarkers) {
      const t = this.state.tributes.find((x) => x.id === id)!;
      const s = this.sprites.get(id)!;
      marker.setPosition(s.x, s.y - 22).setVisible(t.alive && t.allied);
    }
    const p = this.player();
    const ps = this.sprites.get(p.id)!;
    this.marker.setPosition(ps.x, ps.y - 22).setVisible(p.alive && !this.previewing);

    // Items.
    const live = new Set(this.state.items.map((i) => i.id));
    for (const [id, img] of this.itemSprites) if (!live.has(id)) {
      img.destroy();
      this.itemSprites.delete(id);
    }
    for (const i of this.state.items) {
      if (!this.itemSprites.has(i.id)) this.itemSprites.set(i.id, this.add.image(i.pos.x * T, i.pos.y * T, `item-${i.kind}`).setDepth(i.pos.y * T - 4));
      // Nobody sees into (or out of) the Cornucopia or a cave, items included.
      this.itemSprites.get(i.id)!.setVisible(spaceAt(this.map, i.pos) === here);
    }

    // Arrows, weapon swings, and the Gamemakers' fire.
    this.fx.clear();
    this.fx.lineStyle(1, 0xf2e6c8, 1);
    for (const a of this.state.projectiles) {
      if (spaceAt(this.map, a.pos) !== here) continue;
      const len = 6;
      const ang = Math.atan2(a.vel.y, a.vel.x);
      this.fx.lineBetween(a.pos.x * T, a.pos.y * T - 8, a.pos.x * T - Math.cos(ang) * len, a.pos.y * T - 8 - Math.sin(ang) * len);
    }
    for (const sw of this.swings) {
      this.fx.lineStyle(2, 0xffffff, sw.life / 6);
      this.fx.beginPath().arc(sw.x, sw.y, 12, sw.angle - 0.9, sw.angle + 0.9).strokePath();
      sw.life--;
    }
    this.swings = this.swings.filter((s) => s.life > 0);
    // Up in a tree: leaves hide their legs.
    const [leafDark, leafMid, leafLight] = canopyColors(this.map.biome).map(hex);
    for (const t of this.state.tributes) {
      const s = this.sprites.get(t.id)!;
      if (!s.visible || !t.tree || climbProgress(t) < 0.6) continue;
      const cx = s.x;
      const cy = s.y - 3;
      this.fx.fillStyle(leafDark, 1).fillCircle(cx - 6, cy, 6).fillCircle(cx + 6, cy, 6).fillCircle(cx, cy + 2, 7);
      this.fx.fillStyle(leafMid, 1).fillCircle(cx - 5, cy - 1, 5).fillCircle(cx + 5, cy - 1, 5).fillCircle(cx, cy + 1, 5.5);
      this.fx.fillStyle(leafLight, 1).fillCircle(cx - 6, cy - 3, 2).fillCircle(cx + 3, cy - 3, 2);
    }
    // Sleeping bags over sleepers, and a drifting "z".
    for (const t of this.state.tributes) {
      const s = this.sprites.get(t.id)!;
      let z = this.sleepMarks.get(t.id);
      if (!s.visible || !t.asleep) {
        z?.setVisible(false);
        continue;
      }
      if (t.sleepingBag && !t.tree) {
        const len = s.displayHeight * 0.75;
        this.fx.fillStyle(0x3d5a80, 1).fillRoundedRect(s.x - len, s.y - 6, len + 3, 9, 3);
        this.fx.fillStyle(0x98c1d9, 1).fillRect(s.x - len + 3, s.y - 5, 2, 7);
      }
      if (!z) {
        z = this.add.text(0, 0, "z", { fontFamily: this.d.fontFamily, fontSize: "8px", color: "#e0e7ff", resolution: 4 }).setOrigin(0.5, 1).setStroke("#1d1621", 3).setDepth(6000);
        this.sleepMarks.set(t.id, z);
      }
      const drift = (this.state.tick % 40) / 40;
      z.setVisible(true).setPosition(s.x - s.displayHeight * 0.6 + drift * 4, s.y - 8 - drift * 6).setAlpha(1 - drift * 0.6);
    }
    // Swimmers sit low in the water: cover their legs and draw a ripple.
    for (const t of this.state.tributes) {
      const s = this.sprites.get(t.id)!;
      if (!s.visible || !inWater(this.map, t.pos)) continue;
      const w = s.displayWidth;
      const ripple = Math.sin((this.state.tick + t.pos.x * 7) / 5);
      this.fx.fillStyle(hex(waterColor(this.map.biome)), 1).fillRect(s.x - w / 2, s.y - 7, w, 8 + Math.ceil(s.displayHeight * 0.1));
      this.fx.lineStyle(1, 0xd6f0ff, 0.9).strokeEllipse(s.x, s.y - 7, w + 2 + ripple, 4);
    }
    if (this.state.safeRadius < Infinity) {
      this.fx.lineStyle(6, 0xff6a00, 0.7);
      this.fx.strokeCircle(this.map.center.x * T, this.map.center.y * T, this.state.safeRadius * T);
      this.fx.lineStyle(2, 0xffd166, 0.9);
      this.fx.strokeCircle(this.map.center.x * T, this.map.center.y * T, this.state.safeRadius * T - 3);
    }

    // Night falls for the last part of each day.
    const tod = this.state.tick % DAY_TICKS;
    const fade = 20 * 20;
    let darkness = 0;
    if (tod >= DAYLIGHT_TICKS) darkness = Math.min(1, (tod - DAYLIGHT_TICKS) / fade, (DAY_TICKS - tod) / fade);
    this.night.setFillStyle(0x0b1030, darkness * 0.55);
    this.drawFires(darkness);
  }

  /** Flickering campfires with a warm glow that reaches FIRE_LIGHT_RADIUS, plus sparks where someone is lighting one. */
  private drawFires(darkness: number) {
    this.glow.clear();
    this.flames.clear();
    const tick = this.state.tick;
    for (const f of this.state.fires) {
      const x = f.pos.x * T;
      const y = f.pos.y * T;
      const flicker = Math.sin(tick * 0.7 + f.id) * 0.5 + Math.sin(tick * 1.9 + f.id * 3) * 0.3;
      const r = FIRE_LIGHT_RADIUS * T * (1 + flicker * 0.04);
      const strength = 0.25 + darkness * 0.75;
      // Many faint rings stack into a soft falloff, warm at the edge and bright near the flames.
      for (let i = 16; i >= 1; i--) this.glow.fillStyle(i > 8 ? 0xb8521c : 0xff8a2a, 0.035 * strength).fillCircle(x, y, (r * i) / 16);
      for (let i = 4; i >= 1; i--) this.glow.fillStyle(0xffc46b, 0.06 * strength).fillCircle(x, y, T * (0.3 * i + flicker * 0.05));
      // Logs, then three tongues of flame that rise and fall out of step.
      this.flames.fillStyle(0x5a3a22, 1).fillRect(x - 6, y + 2, 12, 3).fillStyle(0x7a5232, 1).fillRect(x - 4, y + 1, 8, 2);
      const tongues = [
        [-3, 0xd9481f, 6],
        [3, 0xd9481f, 5],
        [0, 0xf6a623, 8],
      ] as const;
      for (const [dx, color, h] of tongues) {
        const hh = h + Math.sin(tick * 0.9 + dx + f.id) * 2;
        this.flames.fillStyle(color, 1).fillTriangle(x + dx - 3, y + 2, x + dx + 3, y + 2, x + dx + Math.sin(tick * 0.5 + dx) * 1.2, y + 2 - hh);
      }
      this.flames.fillStyle(0xfff1b8, 1).fillTriangle(x - 1.5, y + 2, x + 1.5, y + 2, x, y - 2 - Math.abs(flicker) * 2);
    }
    for (const t of this.state.tributes) {
      if (!t.alive || !t.lighting) continue;
      const s = this.sprites.get(t.id)!;
      if (!s.visible) continue;
      const done = 1 - t.lighting.left / t.lighting.total;
      for (let i = 0; i < 3; i++) {
        if ((tick + i * 3) % 7 > 3) continue;
        this.flames.fillStyle(i === 1 ? 0xfff1b8 : 0xf6a623, 1).fillRect(s.x + 4 + i * 2 - 2, s.y - 2 - ((tick + i * 5) % 6), 1, 1);
      }
      this.glow.fillStyle(0xff9a3c, 0.1 + done * 0.25).fillCircle(s.x + 5, s.y - 1, 4 + done * 8);
    }
  }

  private paintMap() {
    const tex = this.textures.createCanvas("arena-map", this.map.width * T, this.map.height * T)!;
    paintArena(tex.getContext(), this.map, T);
    tex.refresh();
    this.add.image(0, 0, "arena-map").setOrigin(0).setDepth(-100);
  }

  private makeItemTextures() {
    const draw = (kind: ItemKind, paint: (g: Phaser.GameObjects.Graphics) => void) => {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0x000000, 0.25).fillEllipse(6, 10, 10, 3);
      paint(g);
      g.generateTexture(`item-${kind}`, 12, 12);
      g.destroy();
    };
    const steel = hex("#dfe4ea");
    const wood = hex("#7a5a38");
    draw("sword", (g) => g.fillStyle(steel).fillRect(5, 1, 2, 7).fillStyle(hex("#d4a017")).fillRect(3, 8, 6, 1).fillStyle(wood).fillRect(5, 9, 2, 2));
    draw("knife", (g) => g.fillStyle(steel).fillRect(5, 3, 2, 4).fillStyle(wood).fillRect(5, 7, 2, 3));
    draw("spear", (g) => g.fillStyle(wood).fillRect(5, 3, 1, 9).fillStyle(steel).fillTriangle(5.5, 0, 3.5, 4, 7.5, 4));
    draw("trident", (g) => g.fillStyle(wood).fillRect(5, 4, 1, 8).fillStyle(steel).fillRect(3, 1, 1, 4).fillRect(5, 0, 1, 4).fillRect(7, 1, 1, 4).fillRect(3, 4, 5, 1));
    draw("axe", (g) => g.fillStyle(wood).fillRect(5, 2, 1, 9).fillStyle(steel).fillRect(6, 2, 4, 4));
    draw("bow", (g) => {
      g.lineStyle(2, wood).beginPath().arc(4, 6, 5, -1.2, 1.2).strokePath();
      g.lineStyle(1, hex("#f2e6c8")).lineBetween(6, 1, 6, 11);
    });
    draw("arrows", (g) => g.fillStyle(wood).fillRect(3, 2, 1, 8).fillRect(6, 2, 1, 8).fillStyle(steel).fillRect(3, 1, 1, 1).fillRect(6, 1, 1, 1).fillStyle(0xc0392b).fillRect(2, 9, 3, 2).fillRect(5, 9, 3, 2));
    draw("food", (g) => g.fillStyle(hex("#b5803f")).fillRoundedRect(2, 4, 8, 6, 2).fillStyle(hex("#d9b56a")).fillRect(3, 5, 6, 1));
    draw("berries", (g) => g.fillStyle(hex("#3f7a36")).fillCircle(6, 6, 4).fillStyle(hex("#b02a4a")).fillCircle(4, 5, 1.5).fillCircle(7, 4, 1.5).fillCircle(6, 8, 1.5));
    draw("medicine", (g) =>
      g.fillStyle(hex("#f2efe6")).fillRoundedRect(2, 3, 8, 7, 1).fillStyle(hex("#c0392b")).fillRect(5, 4, 2, 5).fillRect(3, 5.5, 6, 2).fillStyle(hex("#9a9384")).fillRect(4, 2, 4, 1),
    );
    draw("bottle", (g) =>
      g.fillStyle(hex("#7fb8d8")).fillRoundedRect(4, 3, 4, 8, 1).fillStyle(hex("#3c6e8f")).fillRect(5, 1, 2, 2).fillStyle(hex("#d7ecf7")).fillRect(5, 5, 1, 4),
    );
    draw("rope", (g) => {
      g.lineStyle(2, hex("#b08d57")).strokeCircle(6, 6, 3.5);
      g.lineStyle(1, hex("#7a5a38")).strokeCircle(6, 6, 1.5).lineBetween(9, 8, 11, 11);
    });
    draw("sleeping_bag", (g) => g.fillStyle(hex("#3d5a80")).fillRoundedRect(1, 4, 10, 6, 3).fillStyle(hex("#98c1d9")).fillRect(3, 5, 1, 4).fillRect(7, 5, 1, 4));
    draw("fire_starter", (g) =>
      g.fillStyle(hex("#6b6f76")).fillRect(2, 4, 5, 6).fillStyle(hex("#a9adb4")).fillRect(3, 5, 3, 1).fillStyle(hex("#7a5a38")).fillRect(7, 3, 2, 7).fillStyle(hex("#f6a623")).fillRect(9, 2, 1, 1).fillRect(10, 4, 1, 1),
    );
    draw("backpack", (g) => g.fillStyle(hex("#c75b2b")).fillRoundedRect(2, 2, 8, 9, 2).fillStyle(hex("#8a3b1c")).fillRect(3, 6, 6, 1).fillRect(5, 2, 2, 2));
  }
}
