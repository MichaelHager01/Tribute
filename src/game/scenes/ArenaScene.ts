import * as Phaser from "phaser";
import type { Appearance } from "@/content/appearance";
import { type ArenaPreviewPlan, arenaPreviewPlan, PREVIEW_TIMING, previewCameraAt } from "@/game/arenas/preview";
import { animateCharacter, ensureCharacterTexture, facing } from "@/game/render/phaser-textures";
import { shade } from "@/game/render/pixel-buffer";
import type { Outfit } from "@/game/render/tribute-sprite";
import { FixedStepLoop } from "@/game/sim/loop";
import { Rng } from "@/game/sim/rng";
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
  generate74thArena,
  hiddenFrom,
  inCover,
  isNight,
  type ItemKind,
  nearWater,
  playerResult,
  type PlayerInput,
  stepArena,
  Tile,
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
};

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
  private night!: Phaser.GameObjects.Rectangle;
  private marker!: Phaser.GameObjects.Text;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private pending: PlayerInput = {};
  private swings: { x: number; y: number; angle: number; life: number }[] = [];
  private over = false;
  private hudTimer = 0;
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
    this.map = generate74thArena();
    this.state = createArena(this.map, data.seed, data.entrants, { fast: process.env.NODE_ENV !== "production" && !!data.fast });
    this.paintMap();
    this.makeItemTextures();

    for (const e of data.entrants) {
      const key = ensureCharacterTexture(this, `arena-${e.id}`, e.appearance, ARENA_OUTFIT);
      this.sprites.set(e.id, this.add.sprite(0, 0, key, 0).setOrigin(0.5, 0.9));
      if (e.allied) {
        this.allyMarkers.set(
          e.id,
          this.add.text(0, 0, "♦", { fontFamily: data.fontFamily, fontSize: "8px", color: "#5fd38d", resolution: 4 }).setOrigin(0.5, 1).setStroke("#1d1621", 3).setDepth(6000),
        );
      }
    }
    this.fx = this.add.graphics().setDepth(5000);
    this.marker = this.add.text(0, 0, "▼", { fontFamily: data.fontFamily, fontSize: "8px", color: "#f2c94c", resolution: 4 }).setOrigin(0.5, 1).setStroke("#1d1621", 3).setDepth(6000);
    this.night = this.add.rectangle(-2000, -2000, 8000, 8000, 0x0b1030, 0).setOrigin(0).setScrollFactor(0).setDepth(7000);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.map.width * T, this.map.height * T);
    cam.setRoundPixels(true);
    cam.fadeIn(600);

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys("UP,DOWN,LEFT,RIGHT,W,A,S,D,SHIFT,SPACE") as Record<string, Phaser.Input.Keyboard.Key>;
    kb.on("keydown-E", () => (this.pending.interact = true));
    kb.on("keydown-Q", () => (this.pending.eat = true));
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
      const box = this.add
        .text(world.x, world.y, text, { fontFamily: font, fontSize: "8px", color, backgroundColor: "#1d1621", padding: { x: 4, y: 3 }, resolution: 4 })
        .setOrigin(0.5, 1)
        .setDepth(8000)
        .setAlpha(0);
      const pin = this.add.text(world.x, world.y, "▼", { fontFamily: font, fontSize: "8px", color: pinColor, resolution: 4 }).setOrigin(0.5, 1).setStroke("#1d1621", 3).setDepth(8000).setAlpha(0);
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

  private player() {
    return this.state.tributes.find((t) => t.isPlayer)!;
  }

  private tick() {
    if (this.over) return;
    const k = this.keys;
    const p = this.player();
    const pointer = this.input.activePointer;
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const input: PlayerInput = {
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
    if (this.state.phase === "over" && !this.over) {
      this.over = true;
      this.game.events.emit("hud", this.hud());
      this.time.delayedCall(1200, () => this.game.events.emit("games-over", playerResult(this.state)));
    }
  }

  private onEvent(e: ArenaEvent) {
    if (e.type === "cannon") {
      this.cameras.main.shake(250, 0.003);
      this.game.events.emit("cannon", { name: e.name, district: e.district, cause: e.cause, isPlayer: e.tributeId === this.player().id });
    } else if (e.type === "swing") {
      const t = this.state.tributes.find((x) => x.id === e.tributeId)!;
      if (!t.isPlayer && hiddenFrom(this.map, this.player().pos, t.pos)) return;
      this.swings.push({ x: t.pos.x * T, y: t.pos.y * T - 8, angle: e.angle, life: 6 });
    } else if (e.type === "warning" || e.type === "message") {
      this.game.events.emit("hud-message", e.text);
    } else if (e.type === "pickup" && e.tributeId === this.player().id) {
      this.game.events.emit("hud-message", `Picked up ${e.kind === "arrows" ? `${e.amount} arrow${e.amount === 1 ? "" : "s"}` : e.kind}.`);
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
      maxStamina: p.maxStamina,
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
      hint: near ? "E: pick up" : nearWater(this.map, p.pos) && p.thirst < 100 ? "E: drink" : null,
      closing: this.state.safeRadius < Infinity,
      hidden: p.alive && inCover(this.map, p.pos),
    };
  }

  update(_time: number, delta: number) {
    if (this.previewing) this.layoutPreviewLabels();
    else this.loop.advance(delta);
    this.render();
  }

  private render() {
    const viewer = this.player();
    for (const t of this.state.tributes) {
      const s = this.sprites.get(t.id)!;
      // The player sees by the same cover rule as everyone else.
      if (!t.alive || (!t.isPlayer && viewer.alive && hiddenFrom(this.map, viewer.pos, t.pos))) {
        s.setVisible(false);
        continue;
      }
      s.setVisible(true).setAlpha(t.isPlayer && inCover(this.map, t.pos) ? 0.6 : 1);
      s.setPosition(Math.round(t.pos.x * T), Math.round(t.pos.y * T)).setDepth(t.pos.y * T);
      const dir = facing(Math.cos(t.angle), Math.sin(t.angle));
      animateCharacter(s, s.texture.key, dir, t.moving);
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
    }

    // Arrows, weapon swings, and the Gamemakers' fire.
    this.fx.clear();
    this.fx.lineStyle(1, 0xf2e6c8, 1);
    for (const a of this.state.projectiles) {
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
  }

  private paintMap() {
    const W = this.map.width;
    const H = this.map.height;
    const tex = this.textures.createCanvas("arena-map", W * T, H * T)!;
    const ctx = tex.getContext();
    const rng = new Rng(7474);
    const px = (x: number, y: number, w: number, h: number, c: string) => {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, w, h);
    };
    for (let ty = 0; ty < H; ty++) {
      for (let tx = 0; tx < W; tx++) {
        const tile = this.map.tiles[ty * W + tx];
        const x = tx * T;
        const y = ty * T;
        const grass = () => {
          px(x, y, T, T, "#5a8f3c");
          for (let i = 0; i < 5; i++) px(x + rng.int(0, 15), y + rng.int(0, 15), 1, 2, rng.chance(0.5) ? "#4b7d32" : "#6ea34a");
        };
        switch (tile) {
          case Tile.Tree:
            px(x, y, T, T, "#3b6b2c");
            break;
          case Tile.Water:
            px(x, y, T, T, "#3b7fc4");
            if (rng.chance(0.5)) px(x + rng.int(1, 10), y + rng.int(2, 13), 5, 1, "#6aa6e0");
            break;
          case Tile.Wheat:
            px(x, y, T, T, "#c9b45a");
            for (let i = 0; i < 16; i += 3) px(x + i, y + rng.int(0, 3), 1, 12, "#a8923f");
            break;
          case Tile.TallGrass:
            px(x, y, T, T, "#4c8433");
            for (let i = 0; i < 16; i += 2) {
              const h = rng.int(8, 13);
              const top = rng.int(0, 3);
              px(x + i, y + top, 1, h, rng.chance(0.5) ? "#2f6224" : "#3b7029");
              px(x + i + 1, y + top + rng.int(1, 3), 1, h - 2, rng.chance(0.6) ? "#76b04f" : "#5f9a40");
            }
            px(x, y + 14, T, 2, "#2f6224");
            break;
          case Tile.Rock:
            px(x, y, T, T, "#7d7a74");
            px(x + rng.int(1, 8), y + rng.int(1, 10), 5, 1, "#5f5c57");
            px(x + 1, y + 1, 3, 2, "#9a968e");
            break;
          case Tile.Cave:
            px(x, y, T, T, "#3a3530");
            if (rng.chance(0.3)) px(x + rng.int(1, 13), y + rng.int(1, 13), 2, 2, "#2a2622");
            break;
          case Tile.Plate:
            grass();
            ctx.fillStyle = "#3a3d46";
            ctx.beginPath();
            ctx.arc(x + 8, y + 8, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#b8b8c8";
            ctx.beginPath();
            ctx.arc(x + 8, y + 8, 6, 0, Math.PI * 2);
            ctx.fill();
            break;
          default:
            grass();
        }
        // Light edge where land meets water.
        if (tile !== Tile.Water && ty + 1 < H && this.map.tiles[(ty + 1) * W + tx] === Tile.Water) px(x, y + 14, T, 2, "#d8c890");
      }
    }
    // Tree canopies, drawn top to bottom so they overlap like a forest.
    const circle = (x: number, y: number, r: number, c: string) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    const greens = ["#2f5d2a", "#335f2c", "#2c5627"];
    for (let ty = 0; ty < H; ty++) {
      for (let tx = 0; tx < W; tx++) {
        if (this.map.tiles[ty * W + tx] !== Tile.Tree) continue;
        const x = tx * T + 8 + rng.int(-1, 1);
        const y = ty * T + 7 + rng.int(-1, 1);
        circle(x + 1, y + 3, 10, "rgba(20,40,16,0.55)");
        circle(x, y, 10, "#1f3f1c");
        circle(x, y, 9, rng.pick(greens));
        circle(x - 3, y - 3, 4, "#457f39");
        circle(x - 4, y - 4, 2, "#5f9c4c");
      }
    }

    // The Cornucopia: a golden horn, open to the south.
    const cx = this.map.center.x * T;
    const cy = this.map.center.y * T;
    const gold = "#d4a017";
    ctx.fillStyle = shade(gold, -0.35);
    ctx.beginPath();
    ctx.ellipse(cx, cy - 10, 30, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 12, 28, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shade(gold, 0.35);
    for (let i = 0; i < 5; i++) ctx.fillRect(cx - 24 + i * 11, cy - 30, 3, 34);
    ctx.fillStyle = "#2a2116";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, 18, 8, 0, 0, Math.PI * 2);
    ctx.fill();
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
    draw("backpack", (g) => g.fillStyle(hex("#c75b2b")).fillRoundedRect(2, 2, 8, 9, 2).fillStyle(hex("#8a3b1c")).fillRect(3, 6, 6, 1).fillRect(5, 2, 2, 2));
  }
}
