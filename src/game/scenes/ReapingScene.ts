import * as Phaser from "phaser";
import { APPEARANCE_OPTIONS, type Appearance, type Gender } from "@/content/appearance";
import { ordinal } from "@/content/arenas";
import { DISTRICT_SQUARE, type Escort } from "@/content/escorts";
import { animateCharacter, ensureCharacterTexture, facing, standFrame } from "@/game/render/phaser-textures";
import { shade } from "@/game/render/pixel-buffer";
import { reapingOutfit } from "@/game/render/tribute-sprite";
import { randomAppearance } from "@/game/rules/roster";
import { Rng } from "@/game/sim/rng";
import { DialogueBox, pixelText, tweenTo, wait } from "./shared";

export type ReapingSceneData = {
  fontFamily: string;
  player: { name: string; gender: Gender; appearance: Appearance; district: number };
  gamesNumber: number;
  escort: Escort;
  seed: number;
};

const hex = (c: string) => Number.parseInt(c.slice(1), 16);
const AISLE_X = 240;
const ROWS = [196, 220, 244, 268, 292, 316];
const STAGE_Y = 132;

type Actor = { sprite: Phaser.GameObjects.Sprite; key: string };

export class ReapingScene extends Phaser.Scene {
  private d!: ReapingSceneData;
  private dialogue!: DialogueBox;

  constructor() {
    super("Reaping");
  }

  create(data: ReapingSceneData) {
    this.d = data;
    this.drawSquare();
    const crowd = this.spawnCrowd();
    const player = crowd.find((c) => c.key === "player")!;
    const escort = this.spawnEscort();
    const peacekeepers = this.spawnPeacekeepers();
    this.dialogue = new DialogueBox(this, data.fontFamily);
    this.cameras.main.fadeIn(600, 0, 0, 0);
    void this.play(player, escort, crowd, peacekeepers);
  }

  private drawSquare() {
    const { width, height } = this.scale;
    const theme = DISTRICT_SQUARE[this.d.player.district] ?? DISTRICT_SQUARE[12];
    const g = this.add.graphics();
    const sky = this.d.player.district === 12 ? 0x8d97a3 : this.d.player.district === 11 ? 0xa9c2d6 : 0xb8cfe0;
    g.fillStyle(sky).fillRect(0, 0, width, 60);
    // Low district buildings behind the square, either side of the Justice Building.
    g.fillStyle(hex(shade(theme.ground, -0.3))).fillRect(0, 60, width, 64);
    for (let x = 0; x < width; x += 34) {
      if (x > 96 && x < 370) continue;
      const h = 30 + ((x * 7) % 18);
      g.fillStyle(hex(shade(theme.building, -0.12))).fillRect(x + 2, 124 - h, 30, h);
      g.fillStyle(hex(shade(theme.building, -0.35))).fillTriangle(x, 124 - h, x + 17, 112 - h, x + 34, 124 - h);
      g.fillStyle(0x23202a).fillRect(x + 8, 124 - h + 8, 6, 8).fillRect(x + 20, 124 - h + 8, 6, 8);
    }
    g.fillStyle(0xffffff, 0.35).fillRect(40, 14, 70, 6).fillRect(340, 22, 90, 6);

    // District landmark on the skyline.
    if (this.d.player.district === 12) {
      g.fillStyle(0x3a3634).fillTriangle(0, 60, 70, 30, 130, 60);
      g.lineStyle(2, 0x2a2624);
      g.strokeRect(392, 8, 30, 52).lineBetween(392, 8, 422, 60).lineBetween(422, 8, 392, 60);
      g.fillStyle(0x2a2624).fillCircle(407, 8, 7);
    } else if (this.d.player.district === 11) {
      for (let x = 0; x < width; x += 26) g.fillStyle(0x3f6a35).fillCircle(x + 10, 52, 12);
      g.fillStyle(0x5a4a3a).fillRect(410, 10, 8, 50).fillRect(402, 6, 24, 8);
    } else {
      g.fillStyle(0x8c3b2e).fillRect(20, 26, 70, 34).fillTriangle(14, 28, 55, 6, 96, 28);
      g.lineStyle(2, 0x6b5a45);
      for (let x = 100; x < width; x += 14) g.lineBetween(x, 46, x, 60);
      g.lineBetween(100, 50, width, 50);
    }

    // Justice Building.
    const wall = hex(theme.building);
    g.fillStyle(wall).fillRect(110, 20, 260, 104);
    g.fillStyle(hex(shade(theme.building, 0.18))).fillRect(104, 14, 272, 10);
    g.fillStyle(hex(shade(theme.building, -0.25))).fillRect(110, 24, 260, 3);
    for (let i = 0; i < 7; i++) {
      const x = 124 + i * 38;
      g.fillStyle(hex(shade(theme.building, 0.28))).fillRect(x, 30, 8, 88);
      g.fillStyle(hex(shade(theme.building, -0.15))).fillRect(x + 6, 30, 2, 88);
      if (i < 6) g.fillStyle(0x23202a).fillRect(x + 16, 40, 12, 18).fillRect(x + 16, 72, 12, 18);
    }
    g.fillStyle(0x2b2320).fillRect(226, 84, 28, 40);
    // Capitol banners (plain stripes, no emblems).
    for (const bx of [150, 318]) {
      g.fillStyle(0x9b1f1f).fillRect(bx, 26, 14, 56);
      g.fillStyle(0xd4a017).fillRect(bx, 26, 2, 56).fillRect(bx + 12, 26, 2, 56).fillRect(bx + 5, 30, 4, 48);
      g.fillStyle(0x9b1f1f).fillTriangle(bx, 82, bx + 14, 82, bx + 7, 90);
    }

    // Square.
    g.fillStyle(hex(theme.ground)).fillRect(0, 124, width, height - 124);
    const rng = new Rng(this.d.seed ^ 0xc0b);
    g.fillStyle(hex(shade(theme.ground, -0.12)));
    for (let i = 0; i < 260; i++) g.fillRect(rng.int(0, width), rng.int(126, height), 3, 2);

    // Stage, stairs, microphone, and the two reaping balls.
    g.fillStyle(0x6b4a2e).fillRect(150, 118, 180, 30);
    g.fillStyle(0x553a24).fillRect(150, 140, 180, 8);
    g.fillStyle(0x7d5836).fillRect(150, 118, 180, 3);
    g.fillStyle(0x553a24).fillRect(230, 148, 20, 4).fillRect(232, 152, 16, 4);
    g.fillStyle(0x222222).fillRect(239, 112, 2, 16);
    g.fillStyle(0x444444).fillCircle(240, 111, 2);
    for (const bx of [180, 300]) {
      g.fillStyle(0x3b3b44).fillRect(bx - 2, 112, 4, 12).fillRect(bx - 6, 122, 12, 3);
      g.fillStyle(0xcfeaff, 0.65).fillCircle(bx, 104, 11);
      g.fillStyle(0xffffff);
      for (let i = 0; i < 9; i++) g.fillRect(bx - 7 + rng.int(0, 12), 100 + rng.int(0, 10), 3, 2);
      g.lineStyle(1, 0xffffff, 0.8).strokeCircle(bx, 104, 11);
    }

    // Roped pens with a central aisle.
    g.lineStyle(1, 0xd8cfb8, 0.9);
    for (const y of [182, ...ROWS.map((r) => r + 12)]) {
      g.lineBetween(36, y, AISLE_X - 14, y);
      g.lineBetween(AISLE_X + 14, y, width - 36, y);
    }
    for (const x of [36, AISLE_X - 14, AISLE_X + 14, width - 36]) {
      g.fillStyle(0x7a6a50);
      for (const y of [182, 328]) g.fillRect(x - 1, y - 4, 3, 6);
    }

    this.add.text(8, 130, `DISTRICT ${this.d.player.district}`, pixelText(this.d.fontFamily, 8, "#f8f4e8")).setStroke("#1d1621", 3);
  }

  private spawnCrowd(): Actor[] {
    const rng = new Rng(this.d.seed);
    const { player } = this.d;
    const actors: Actor[] = [];
    const playerRow = 3;
    const playerCol = 2;
    const muted = APPEARANCE_OPTIONS.outfitColor;
    ROWS.forEach((y, row) => {
      for (const gender of ["female", "male"] as const) {
        for (let col = 0; col < 9; col++) {
          const x = gender === "female" ? AISLE_X - 24 - col * 20 : AISLE_X + 24 + col * 20;
          const isPlayer = gender === player.gender && row === playerRow && col === playerCol;
          let key: string;
          if (isPlayer) {
            key = ensureCharacterTexture(this, "player", player.appearance, reapingOutfit(player.appearance));
          } else {
            const look = randomAppearance(rng);
            look.outfitColor = rng.pick(muted);
            key = ensureCharacterTexture(this, `kid-${row}-${gender}-${col}`, look, reapingOutfit(look));
          }
          const sprite = this.add.sprite(x + rng.int(-2, 2), y, key, standFrame("up")).setOrigin(0.5, 1).setDepth(y);
          actors.push({ sprite, key });
        }
      }
    });
    return actors;
  }

  private spawnEscort(): Actor {
    const e = this.d.escort;
    const look = {
      bodyType: "b",
      build: "slight",
      height: "tall",
      face: "oval",
      hairStyle: "curly",
      skinTone: e.skin,
      hairColor: e.hair,
      eyeColor: "#3d6b8f",
      outfitColor: e.coat,
    } as unknown as Appearance;
    const key = ensureCharacterTexture(this, "escort", look, { shirt: e.coat, pants: shade(e.coat, -0.3), robe: true });
    const sprite = this.add.sprite(240, 124, key, standFrame("down")).setOrigin(0.5, 1).setDepth(STAGE_Y);
    sprite.setVisible(false);
    return { sprite, key };
  }

  private spawnPeacekeepers(): Actor[] {
    const look = { ...randomAppearance(new Rng(7)), hairStyle: "buzz" } as Appearance;
    const key = ensureCharacterTexture(this, "peacekeeper", look, { shirt: "#eeeeea", pants: "#d9d9d4", trim: "#b5b5ae", helmet: "#f4f4f0" });
    return [
      [156, 150],
      [324, 150],
      [AISLE_X - 6, 210],
      [AISLE_X + 6, 300],
    ].map(([x, y]) => ({ sprite: this.add.sprite(x, y, key, standFrame("down")).setOrigin(0.5, 1).setDepth(y), key }));
  }

  private async walk(actor: Actor, points: [number, number][], speed = 46) {
    for (const [x, y] of points) {
      const dx = x - actor.sprite.x;
      const dy = y - actor.sprite.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1) continue;
      const dir = facing(dx, dy);
      animateCharacter(actor.sprite, actor.key, dir, true);
      await tweenTo(this, {
        targets: actor.sprite,
        x,
        y,
        duration: (dist / speed) * 1000,
        onUpdate: () => actor.sprite.setDepth(actor.sprite.y),
      });
      animateCharacter(actor.sprite, actor.key, dir, false);
    }
  }

  private async play(player: Actor, escort: Actor, crowd: Actor[], peacekeepers: Actor[]) {
    const { name, gender, district } = this.d.player;
    const e = this.d.escort;
    await wait(this, 700);
    await this.dialogue.say("", `District ${district}. Reaping Day for the ${ordinal(this.d.gamesNumber)} Hunger Games.`, 1600);

    escort.sprite.setVisible(true).setPosition(240, 112).setAlpha(0);
    await tweenTo(this, { targets: escort.sprite, alpha: 1, y: 124, duration: 400 });
    await this.walk(escort, [[240, 130]]);
    await this.dialogue.say(e.name, "Happy Hunger Games! And may the odds be ever in your favor!", 1600);
    await this.dialogue.say(e.name, gender === "female" ? "Ladies first!" : "And now, for the young men!", 900);
    this.dialogue.setVisible(false);

    const ballX = gender === "female" ? 180 : 300;
    await this.walk(escort, [[ballX, 130]]);
    animateCharacter(escort.sprite, escort.key, "up", false);
    await wait(this, 300);
    const slip = this.add.rectangle(ballX, 104, 5, 3, 0xffffff).setStrokeStyle(1, 0x1d1621).setDepth(STAGE_Y + 1);
    await tweenTo(this, { targets: slip, y: 96, duration: 500, ease: "Sine.easeOut" });
    await this.walk(escort, [[240, 130]]);
    animateCharacter(escort.sprite, escort.key, "down", false);
    slip.destroy();

    await this.dialogue.say(e.name, `The tribute from District ${district} is...`, 1100);
    this.cameras.main.shake(220, 0.004);
    await this.dialogue.say(e.name, `${name}!`, 1100);

    // The crowd turns to look, and the kids beside the tribute step away.
    const ring = this.add.ellipse(player.sprite.x, player.sprite.y, 20, 8).setStrokeStyle(1, 0xf2c94c).setDepth(player.sprite.y - 1);
    this.tweens.add({ targets: ring, alpha: 0.2, yoyo: true, repeat: -1, duration: 400 });
    for (const kid of crowd) {
      if (kid === player) continue;
      const dx = player.sprite.x - kid.sprite.x;
      const dy = player.sprite.y - kid.sprite.y;
      if (Math.hypot(dx, dy) < 70) kid.sprite.setFrame(standFrame(facing(dx, dy, "up")));
      if (Math.abs(dy) < 4 && Math.abs(dx) < 24) this.tweens.add({ targets: kid.sprite, x: kid.sprite.x - Math.sign(dx) * 5, duration: 300 });
    }
    await this.dialogue.say(e.name, `Come on up, ${name}!`, 900);
    this.dialogue.setVisible(false);
    ring.destroy();

    // Walk out of the row, up the aisle, and onto the stage between two Peacekeepers.
    const [pkLeft, pkRight] = [peacekeepers[2], peacekeepers[3]];
    const rowY = player.sprite.y;
    void this.walk(pkLeft, [[AISLE_X - 12, rowY - 4]], 60);
    void this.walk(pkRight, [[AISLE_X + 12, rowY - 4]], 60);
    await this.walk(player, [[player.sprite.x, rowY + 2], [AISLE_X, rowY + 2]]);
    void this.walk(pkLeft, [[AISLE_X - 12, 160]]);
    void this.walk(pkRight, [[AISLE_X + 12, 160]]);
    await this.walk(player, [[AISLE_X, 150], [AISLE_X, 140]]);
    await this.walk(player, [[AISLE_X + 22, 136]]);
    animateCharacter(player.sprite, player.key, "down", false);
    animateCharacter(pkLeft.sprite, pkLeft.key, "down", false);
    animateCharacter(pkRight.sprite, pkRight.key, "down", false);

    await this.dialogue.say(e.name, `Let's hear it for District ${district}'s newest tribute!`, 1300);
    await this.dialogue.say("", "The square stays silent. No one claps.", 1500);
    await this.dialogue.say(e.name, "May the odds be ever in your favor.", 1400);
    this.dialogue.setVisible(false);
    this.cameras.main.fadeOut(700, 0, 0, 0);
    await wait(this, 750);
    this.game.events.emit("reaping-complete");
  }
}
