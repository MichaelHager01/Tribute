import * as Phaser from "phaser";
import { type Appearance, TRAINING_UNIFORM } from "@/content/appearance";
import { animateCharacter, ensureCharacterTexture, standFrame } from "@/game/render/phaser-textures";
import type { Outfit } from "@/game/render/tribute-sprite";
import { randomAppearance, type RosterTribute } from "@/game/rules/roster";
import { FixedStepLoop } from "@/game/sim/loop";
import { Rng } from "@/game/sim/rng";
import {
  createTrainingRoom,
  nearestStation,
  ROOM,
  STATIONS,
  stepTrainingRoom,
  nearestTribute,
  type NpcWalker,
  type TrainingRoomState,
  type TrainingStation,
  type TrainingStationId,
} from "@/game/sim/training-room";
import { DialogueBox, pixelText } from "./shared";

export type TrainingSceneData = {
  fontFamily: string;
  player: { name: string; appearance: Appearance; district: number };
  roster: RosterTribute[];
  seed: number;
  hoursLeft: number;
  /** Stations each tribute prefers (their best skills). */
  favorites: Record<string, TrainingStationId[]>;
  /** Tributes who will offer an alliance and haven't been answered yet. */
  offerers: string[];
  allies: string[];
};

const T = 16;
const UNIFORM: Outfit = { shirt: TRAINING_UNIFORM.shirt, pants: TRAINING_UNIFORM.pants, trim: TRAINING_UNIFORM.trim };
const TRAINER_OUTFIT: Outfit = { shirt: "#e6e1d3", pants: "#3a3d46", trim: "#2f6f8f" };
const GAMEMAKER_ROBES = ["#5b2a7a", "#6a3d8a", "#4b2366", "#7a4a96"];

const TRAINER_LINES: Record<string, string> = {
  archery: "Feet apart, draw to your cheek, breathe out, release.",
  knives: "Balance it on two fingers first. A thrown knife is all wrist.",
  spears: "Reach wins fights. Keep the point between you and them.",
  swords: "The Careers love this station. Watch their footwork.",
  weights: "Strength helps, but it won't find you water.",
  climbing: "Up a tree, most tributes can't reach you. Hands, then feet.",
  knots: "A good knot holds a snare, a net, or you on a branch at night.",
  snares: "A tripwire snare can feed you for days. Most tributes skip this station.",
  camouflage: "Mud, berry juice, leaves. If they can't see you, they can't hurt you.",
  edible_plants: "This one is safe. That one is nightlock. Learn the difference.",
  fire_starting: "Small, dry, and patient. And remember: smoke gives you away.",
  hand_to_hand: "If you lose your weapon, you'd better know how to fall and get up.",
  shelter: "Cold kills more tributes than Careers do. Branches, leaves, out of the wind.",
  first_aid: "Clean it, press it, wrap it. An infected cut can end your Games.",
  tracking: "Broken twigs, bent grass, footprints in mud. Everyone leaves a trail.",
  swimming: "Kick from the hips and don't panic. Water is a wall most tributes can't cross.",
};

export class TrainingScene extends Phaser.Scene {
  private d!: TrainingSceneData;
  private state!: TrainingRoomState;
  private loop!: FixedStepLoop;
  private playerSprite!: Phaser.GameObjects.Sprite;
  private marker!: Phaser.GameObjects.Text;
  private npcSprites = new Map<string, Phaser.GameObjects.Sprite>();
  private npcLabels = new Map<string, Phaser.GameObjects.Text>();
  private allyMarkers = new Map<string, Phaser.GameObjects.Text>();
  private offered = new Set<string>();
  private nearNpc: NpcWalker | null = null;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private prompt!: Phaser.GameObjects.Text;
  private dialogue!: DialogueBox;
  private talking = false;
  private near: TrainingStation | null = null;

  constructor() {
    super("Training");
  }

  create(data: TrainingSceneData) {
    this.d = data;
    this.drawRoom();
    this.drawStations();
    this.spawnStaff();

    this.state = createTrainingRoom(
      data.seed,
      data.roster.map((r) => ({ id: r.id, favorites: data.favorites[r.id] ?? [] })),
    );
    for (const tribute of data.roster) {
      const key = ensureCharacterTexture(this, `tribute-${tribute.id}`, tribute.appearance, UNIFORM);
      this.npcSprites.set(tribute.id, this.add.sprite(0, 0, key, standFrame("down")).setOrigin(0.5, 1));
      this.npcLabels.set(
        tribute.id,
        this.add
          .text(0, 0, `${tribute.name} · D${tribute.district}`, pixelText(data.fontFamily, 6, "#f8f4e8"))
          .setOrigin(0.5, 1)
          .setBackgroundColor("#1d1621cc")
          .setPadding(2, 1, 2, 1)
          .setDepth(9500)
          .setVisible(false),
      );
      this.allyMarkers.set(
        tribute.id,
        this.add.text(0, 0, "♦", pixelText(data.fontFamily, 8, "#5fd38d")).setOrigin(0.5, 1).setStroke("#1d1621", 3).setDepth(9400).setVisible(false),
      );
    }
    const showAllies = (ids: string[]) => {
      for (const [id, m] of this.allyMarkers) m.setData("ally", ids.includes(id));
    };
    this.registry.set("allies", data.allies);
    showAllies(data.allies);
    this.registry.events.on("changedata-allies", (_: unknown, ids: string[]) => showAllies(ids));
    const playerKey = ensureCharacterTexture(this, "player", data.player.appearance, UNIFORM);
    this.playerSprite = this.add.sprite(0, 0, playerKey, standFrame("up")).setOrigin(0.5, 1);
    this.marker = this.add.text(0, 0, "▼", pixelText(data.fontFamily, 8, "#f2c94c")).setOrigin(0.5, 1).setStroke("#1d1621", 3);
    this.tweens.add({ targets: this.marker, alpha: 0.4, yoyo: true, repeat: -1, duration: 500 });

    this.loop = new FixedStepLoop(() => {
      this.state = stepTrainingRoom(this.state, { move: this.talking ? undefined : this.readMove() });
    });

    const cam = this.cameras.main;
    cam.setBounds(0, 0, ROOM.width * T, ROOM.height * T);
    cam.startFollow(this.playerSprite, true, 0.15, 0.15);
    cam.setRoundPixels(true);
    cam.fadeIn(500, 0, 0, 0);

    this.drawHud();
    this.dialogue = new DialogueBox(this, data.fontFamily);

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys("UP,DOWN,LEFT,RIGHT,W,A,S,D,E") as Record<string, Phaser.Input.Keyboard.Key>;
    kb.on("keydown-E", () => void this.talk());
    kb.on("keydown-R", () => this.nearNpc && this.game.events.emit("watch", this.nearNpc.id));
    kb.on("keydown-T", () => this.nearNpc && this.game.events.emit("propose", this.nearNpc.id));
    this.render();
  }

  private readMove() {
    const k = this.keys;
    return {
      x: (k.RIGHT.isDown || k.D.isDown ? 1 : 0) - (k.LEFT.isDown || k.A.isDown ? 1 : 0),
      y: (k.DOWN.isDown || k.S.isDown ? 1 : 0) - (k.UP.isDown || k.W.isDown ? 1 : 0),
    };
  }

  update(_time: number, delta: number) {
    this.loop.advance(delta);
    this.render();
  }

  private render() {
    const p = this.state.player;
    this.playerSprite.setPosition(Math.round(p.pos.x * T), Math.round(p.pos.y * T)).setDepth(p.pos.y * T);
    animateCharacter(this.playerSprite, this.playerSprite.texture.key, p.dir, p.moving);
    this.marker.setPosition(this.playerSprite.x, this.playerSprite.y - 25).setDepth(10_000);
    for (const npc of this.state.npcs) {
      const sprite = this.npcSprites.get(npc.id)!;
      sprite.setPosition(Math.round(npc.pos.x * T), Math.round(npc.pos.y * T)).setDepth(npc.pos.y * T);
      animateCharacter(sprite, sprite.texture.key, npc.dir, npc.moving);
      const close = Math.hypot(npc.pos.x - p.pos.x, npc.pos.y - p.pos.y) < 3;
      this.npcLabels.get(npc.id)!.setPosition(sprite.x, sprite.y - 25).setVisible(close);
      const marker = this.allyMarkers.get(npc.id)!;
      marker.setPosition(sprite.x, sprite.y - (close ? 34 : 25)).setVisible(!!marker.getData("ally"));
      // Tributes looking for allies make their offer when the player comes close.
      if (close && this.d.offerers.includes(npc.id) && !this.offered.has(npc.id)) {
        this.offered.add(npc.id);
        this.game.events.emit("alliance-offer", npc.id);
      }
    }
    const nearNpc = nearestTribute(this.state);
    const near = nearestStation(p.pos);
    if (near !== this.near || nearNpc !== this.nearNpc) {
      this.near = near;
      this.nearNpc = nearNpc;
      const name = nearNpc ? this.d.roster.find((r) => r.id === nearNpc.id)?.name.toUpperCase() : null;
      this.prompt.setText(
        name ? `R: WATCH ${name}   T: ASK TO ALLY` : near ? `E: TRAIN AT ${near.name.toUpperCase()}` : "WASD / ARROWS: MOVE",
      );
    }
  }

  private async talk() {
    if (this.talking || !this.near) return;
    this.talking = true;
    const station = this.near;
    this.game.events.emit("station", station.id);
    await this.dialogue.say(`${station.name} trainer`, TRAINER_LINES[station.id] ?? "Welcome.", 1800);
    this.dialogue.setVisible(false);
    this.talking = false;
  }

  private drawHud() {
    const { width } = this.scale;
    const f = this.d.fontFamily;
    const bar = this.add.graphics().setScrollFactor(0).setDepth(900);
    bar.fillStyle(0x1d1621, 0.85).fillRect(0, 0, width, 18);
    this.add.text(6, 5, "TRAINING CENTER · DAY 1", pixelText(f, 8, "#f2c94c")).setScrollFactor(0).setDepth(901);
    const hours = this.add.text(width - 6, 5, "", pixelText(f, 8, "#f8f4e8")).setOrigin(1, 0).setScrollFactor(0).setDepth(901);
    const showHours = (n: number) => hours.setText(`${n} HOUR${n === 1 ? "" : "S"} LEFT`);
    this.registry.set("hoursLeft", this.d.hoursLeft);
    showHours(this.d.hoursLeft);
    this.registry.events.on("changedata-hoursLeft", (_: unknown, n: number) => showHours(n));
    this.prompt = this.add
      .text(width / 2, this.scale.height - 8, "WASD / ARROWS: MOVE", pixelText(f, 8, "#f8f4e8"))
      .setOrigin(0.5, 1)
      .setBackgroundColor("#1d1621cc")
      .setPadding(6, 4, 6, 4)
      .setScrollFactor(0)
      .setDepth(901);
  }

  private drawRoom() {
    const W = ROOM.width * T;
    const H = ROOM.height * T;
    const g = this.add.graphics().setDepth(-10);

    // Gamemakers' balcony: back wall, carpet, banquet table, railing, and the balcony front.
    g.fillStyle(0x2b2f3a).fillRect(0, 0, W, 32);
    for (let x = 0; x < W; x += 48) g.fillStyle(0x333846).fillRect(x, 0, 2, 32);
    for (let x = 40; x < W; x += 96) g.fillStyle(0xf6e7b0, 0.8).fillRect(x, 6, 10, 4);
    g.fillStyle(0x4a2a4f).fillRect(0, 32, W, 64);
    for (let y = 36; y < 96; y += 12) for (let x = (y / 12) % 2 ? 0 : 12; x < W; x += 24) g.fillStyle(0x553159).fillRect(x, y, 6, 3);
    g.fillStyle(0xc9a54a).fillRect(0, 96, W, 3);
    for (let x = 4; x < W; x += 16) g.fillStyle(0xa8873a).fillRect(x, 96, 3, 10);
    g.fillStyle(0xc9a54a).fillRect(0, 104, W, 2);
    g.fillStyle(0x22252d).fillRect(0, 106, W, 38);
    for (let x = 24; x < W; x += 64) g.fillStyle(0xf2c94c, 0.6).fillRect(x, 138, 14, 3);
    for (const bx of [140, 486]) {
      g.fillStyle(0x9b1f1f).fillRect(bx, 106, 14, 30);
      g.fillStyle(0xd4a017).fillRect(bx + 5, 108, 4, 26);
    }

    // Floor: polished concrete with a tile grid and painted lines.
    g.fillStyle(0x7d828a).fillRect(0, 144, W, H - 144);
    g.lineStyle(1, 0x737880, 1);
    for (let x = 0; x <= W; x += T) g.lineBetween(x, 144, x, H);
    for (let y = 144; y <= H; y += T) g.lineBetween(0, y, W, y);
    g.fillStyle(0x000000, 0.25).fillRect(0, 144, W, 6);
    g.lineStyle(2, 0xd4b13a, 0.8);
    for (const s of STATIONS) g.strokeRect(s.area.x * T + 2, s.area.y * T + 2, s.area.w * T - 4, s.area.h * T - 4);

    // Walls and elevator doors.
    g.fillStyle(0x2b2f3a).fillRect(0, 144, T, H - 144).fillRect(W - T, 144, T, H - 144).fillRect(0, H - T, W, T);
    g.fillStyle(0x9aa0a8).fillRect(296, H - T, 48, T);
    g.fillStyle(0x6f757d).fillRect(319, H - T, 2, T);
  }

  private drawStations() {
    const g = this.add.graphics().setDepth(-5);
    const px = (n: number) => n * T;
    const f = this.d.fontFamily;
    for (const s of STATIONS) {
      const { x, y, w, h } = s.area;
      switch (s.id) {
        case "archery":
          for (let i = 0; i < 3; i++) {
            const cy = px(y) + 12 + i * 20;
            g.fillStyle(0xf8f4e8).fillCircle(px(x) + 10, cy, 8);
            g.fillStyle(0xc0392b).fillCircle(px(x) + 10, cy, 6);
            g.fillStyle(0xf8f4e8).fillCircle(px(x) + 10, cy, 4);
            g.fillStyle(0xd4a017).fillCircle(px(x) + 10, cy, 2);
          }
          g.fillStyle(0xf8f4e8).fillRect(px(x + 4.5), px(y) + 6, 2, px(h) - 12);
          g.fillStyle(0x6b4a2e).fillRect(px(7), px(9), px(2), px(1));
          g.lineStyle(2, 0x3b2a1a);
          for (let i = 0; i < 4; i++) g.beginPath().arc(px(7) + 5 + i * 7, px(9) + 8, 6, Math.PI * 1.1, Math.PI * 1.9).strokePath();
          break;
        case "knives":
          for (let i = 0; i < 2; i++) {
            g.fillStyle(0x8a6a44).fillRect(px(x), px(y) + 6 + i * 30, 14, 24);
            g.lineStyle(1, 0x2b2320).strokeCircle(px(x) + 7, px(y) + 12 + i * 30, 3).strokeRect(px(x) + 4, px(y) + 15 + i * 30, 6, 12);
          }
          g.fillStyle(0x5a5f68).fillRect(px(6), px(13.5), px(2), px(1));
          for (let i = 0; i < 5; i++) g.fillStyle(0xdfe4ea).fillRect(px(6) + 3 + i * 6, px(13.5) + 4, 2, 8);
          break;
        case "spears":
          for (let i = 0; i < 6; i++) {
            g.fillStyle(0x7a5a38).fillRect(px(x) + 2 + i * 2, px(y) + 4, 1, 54);
            g.fillStyle(0xcfd4da).fillRect(px(x) + 1 + i * 2, px(y) + 1, 3, 4);
          }
          for (const d of s.solids.slice(1)) this.drawDummy(g, px(d.x) + 8, px(d.y) + 14, 0xc9b27a);
          break;
        case "swords":
          for (let i = 0; i < 4; i++) g.fillStyle(0xcfd4da).fillRect(px(x) + 3 + i * 3, px(y) + 6, 2, 22).fillStyle(0x6b4a2e).fillRect(px(x) + 2 + i * 3, px(y) + 26, 4, 3);
          for (const d of s.solids.slice(1)) this.drawDummy(g, px(d.x) + 8, px(d.y) + 14, 0x8e2b2b);
          break;
        case "weights":
          g.fillStyle(0x3a3d46).fillRect(px(34), px(10), px(3), px(1));
          for (let i = 0; i < 3; i++) {
            const bx = px(34) + 6 + i * 16;
            g.fillStyle(0x9aa0a8).fillRect(bx - 4, px(10) + 7, 12, 2);
            g.fillStyle(0x15171c).fillRect(bx - 5, px(10) + 3, 3, 10).fillRect(bx + 6, px(10) + 3, 3, 10);
          }
          g.fillStyle(0x5a3a3a).fillRect(px(32.5), px(11.5), 22, 6);
          break;
        case "climbing":
          g.lineStyle(1, 0xc9b27a);
          for (let gx = px(37); gx <= px(39); gx += 5) g.lineBetween(gx, px(13), gx, px(18));
          for (let gy = px(13); gy <= px(18); gy += 5) g.lineBetween(px(37), gy, px(39), gy);
          g.lineStyle(2, 0xb59a62);
          for (const rx of [33.6, 35.6]) g.lineBetween(px(rx), px(13), px(rx), px(16.5));
          break;
        case "knots":
          g.fillStyle(0x6b4a2e).fillRect(px(35) + 5, px(19) - 6, 6, 22);
          for (let i = 0; i < 3; i++) g.lineStyle(2, 0xc9b27a).strokeCircle(px(33) + i * 12, px(21.5), 4);
          break;
        case "snares":
          g.fillStyle(0x5a5f68).fillRect(px(34), px(23), px(3), px(1));
          g.lineStyle(1, 0xdfe4ea);
          for (let i = 0; i < 4; i++) g.strokeCircle(px(34) + 6 + i * 11, px(23) + 8, 3);
          g.lineStyle(1, 0x2b2320).strokeRect(px(36.4), px(24.3), 10, 8);
          break;
        case "camouflage":
          g.fillStyle(0x6b4a2e).fillRect(px(11), px(27), px(4), px(1));
          [0x4f7d3c, 0x6b4a2e, 0x8a8f96, 0x2f4a2a, 0xa5643f].forEach((c, i) => g.fillStyle(c).fillCircle(px(11) + 7 + i * 12, px(27) + 8, 4));
          g.fillStyle(0x4a3a28).fillRect(px(10.4), px(25), 14, 10);
          break;
        case "edible_plants":
          g.fillStyle(0x2f6f8f).fillRect(px(18.5), px(24.6), px(3), 10);
          g.fillStyle(0x9fe0f0).fillRect(px(18.5) + 2, px(24.6) + 2, px(3) - 4, 6);
          g.fillStyle(0x6b4a2e).fillRect(px(18), px(27), px(4), px(1));
          [0x4f7d3c, 0x5b8f45, 0x3f6a35, 0x4f7d3c].forEach((c, i) => g.fillStyle(c).fillCircle(px(18) + 8 + i * 16, px(27) + 6, 4));
          [0x2b1a4a, 0xc0392b, 0x6a3d8a].forEach((c, i) => g.fillStyle(c).fillCircle(px(18) + 14 + i * 16, px(27) + 11, 2));
          break;
        case "fire_starting":
          for (const d of s.solids) {
            const cx = px(d.x) + 8;
            const cy = px(d.y) + 8;
            g.fillStyle(0x5a5f68).fillCircle(cx, cy, 8);
            g.fillStyle(0x2b2320).fillCircle(cx, cy, 5);
            const flame = this.add.triangle(cx, cy - 2, 0, 10, 5, 0, 10, 10, 0xf39c12).setDepth(-4);
            this.tweens.add({ targets: flame, scaleY: 1.3, alpha: 0.7, yoyo: true, repeat: -1, duration: 180 + d.x * 7 });
          }
          g.fillStyle(0x7a5a38).fillRect(px(26.2), px(27.4), 18, 3).fillRect(px(26.4), px(27.8), 14, 3);
          break;
        case "shelter":
          g.lineStyle(2, 0x6b4a2e);
          g.lineBetween(px(13), px(10.2), px(14.5), px(9) + 2).lineBetween(px(16), px(10.2), px(14.5), px(9) + 2);
          for (let i = 0; i < 5; i++) g.lineStyle(1, 0x4f7d3c).lineBetween(px(13.2) + i * 5, px(10.1), px(14.5), px(9) + 3);
          g.fillStyle(0x3f6a35).fillRect(px(17), px(11.5), 10, 6);
          break;
        case "first_aid":
          g.fillStyle(0xe6e1d3).fillRect(px(22), px(9), px(3), px(1));
          g.fillStyle(0x2f6f8f).fillRect(px(22) + 4, px(9) + 4, 10, 6);
          for (let i = 0; i < 3; i++) g.fillStyle(0xf8f4e8).fillCircle(px(23.5) + i * 7, px(9) + 8, 2.5);
          break;
        case "tracking":
          g.fillStyle(0xb8a070).fillRect(px(x) + 6, px(y) + 14, px(w) - 12, px(h) - 22);
          for (let i = 0; i < 6; i++) g.fillStyle(0x7a6448).fillEllipse(px(x) + 14 + i * 9, px(y) + 30 + (i % 2) * 8, 4, 6);
          break;
        case "swimming":
          g.fillStyle(0x9aa0a8).fillRect(px(26) - 2, px(15) - 2, px(3) + 4, px(4) + 4);
          g.fillStyle(0x3b7fc4).fillRect(px(26), px(15), px(3), px(4));
          for (let i = 0; i < 4; i++) g.fillStyle(0x6aa6e0).fillRect(px(26) + 4 + (i % 2) * 14, px(15) + 8 + i * 13, 12, 2);
          g.lineStyle(1, 0xdfe4ea).lineBetween(px(29) - 4, px(15), px(29) - 4, px(15) + 18).lineBetween(px(29) - 8, px(15), px(29) - 8, px(15) + 18);
          break;
        case "hand_to_hand":
          g.fillStyle(0x2f5f8f).fillRect(px(x) + 6, px(y) + 10, px(w) - 12, px(h) - 14);
          g.lineStyle(2, 0xf8f4e8, 0.8).strokeRect(px(x) + 10, px(y) + 14, px(w) - 20, px(h) - 22);
          break;
      }
      this.add
        .text(px(s.sign.x), px(s.sign.y), s.name.toUpperCase(), pixelText(f, 6, "#f8f4e8"))
        .setOrigin(0.5, 0)
        .setBackgroundColor("#1d1621")
        .setPadding(3, 2, 3, 2)
        .setAlpha(0.9)
        .setDepth(9000);
    }
  }

  private drawDummy(g: Phaser.GameObjects.Graphics, x: number, y: number, color: number) {
    g.fillStyle(0x6b4a2e).fillRect(x - 1, y - 2, 3, 10);
    g.fillStyle(color).fillRect(x - 5, y - 12, 10, 12);
    g.fillStyle(color).fillCircle(x, y - 15, 4);
  }

  private spawnStaff() {
    const rng = new Rng(this.d.seed ^ 0x7a1);
    for (const s of STATIONS) {
      const key = ensureCharacterTexture(this, `trainer-${s.id}`, randomAppearance(rng), TRAINER_OUTFIT);
      this.add.sprite(s.trainer.x * T, s.trainer.y * T, key, standFrame("down")).setOrigin(0.5, 1).setDepth(s.trainer.y * T);
    }
    // Gamemakers behind the banquet table, watching the floor.
    for (let i = 0; i < 9; i++) {
      const look = randomAppearance(rng);
      const robe = rng.pick(GAMEMAKER_ROBES);
      const key = ensureCharacterTexture(this, `gamemaker-${i}`, look, { shirt: robe, pants: robe, trim: "#d4a017", robe: true });
      this.add.sprite(120 + i * 48 + rng.int(-6, 6), 58, key, standFrame("down")).setOrigin(0.5, 1).setDepth(1);
    }
    const table = this.add.graphics().setDepth(2);
    table.fillStyle(0xf2efe6).fillRect(96, 54, 448, 20);
    table.fillStyle(0xd8d3c4).fillRect(96, 70, 448, 4);
    table.fillStyle(0x9e7a3a).fillEllipse(320, 62, 30, 12);
    table.fillStyle(0xc0392b).fillCircle(306, 61, 3);
    for (let x = 120; x < 540; x += 34) {
      table.fillStyle(0xd4a017).fillEllipse(x, 62, 14, 7);
      table.fillStyle([0xc0392b, 0x6a3d8a, 0x4f7d3c, 0xf39c12][(x / 34) % 4 | 0]).fillCircle(x, 61, 3);
      table.fillStyle(0xb02a4a).fillRect(x + 12, 56, 3, 6);
    }
  }
}
