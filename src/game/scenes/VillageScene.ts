import * as Phaser from "phaser";
import type { Appearance } from "@/content/appearance";
import { ordinal } from "@/content/arenas";
import { animateCharacter, ensureCharacterTexture, facing, standFrame } from "@/game/render/phaser-textures";
import { reapingOutfit } from "@/game/render/tribute-sprite";
import { trophyFor } from "@/game/rules/progression";
import { randomAppearance } from "@/game/rules/roster";
import { Rng } from "@/game/sim/rng";
import { DialogueBox, pixelText, tweenTo, wait } from "./shared";

export type VillageSceneData = {
  fontFamily: string;
  victor: { name: string; district: number; appearance: Appearance };
  gamesNumber: number;
  /** Other living victors of this account from the same district, who already have houses. */
  neighbours: string[];
  /** "arrival" is the post-win cutscene; "home" is the looping roster view of a victor at home. */
  mode?: "arrival" | "home";
  fame?: number;
  wins?: number;
};

/**
 * A snowy Victor's Village (project-context "Victor's Village look"): identical large houses side
 * by side along one straight street, spruce trees behind the houses and along the street, drifts,
 * and falling snow. Original pixel art, drawn in code.
 */

const STREET_Y = 250;
const HOUSE_W = 68;
const HOUSE_TOP = 128;
const HOUSE_BOTTOM = 206;
const HOUSE_XS = [44, 120, 196, 272, 348, 424];
/** The victor's house is fourth from the left; neighbours fill the rest, nearest first. */
const MINE = 3;
const NEIGHBOUR_ORDER = [2, 4, 1, 5, 0];

const SNOW = 0xeef3f6;
const SNOW_SHADE = 0xd3dde6;
const SNOW_DEEP = 0xbac8d4;
const SPRUCE = 0x2b4a3c;
const SPRUCE_DARK = 0x203a2f;

const DOOR_COLORS: Record<number, number> = { 10: 0x7a3b2e, 11: 0x3f6a35, 12: 0x2b3442 };

type Flake = { x: number; y: number; speed: number; drift: number; size: number };

export class VillageScene extends Phaser.Scene {
  private d!: VillageSceneData;
  private flakes: Flake[] = [];
  private snow!: Phaser.GameObjects.Graphics;

  constructor() {
    super("Village");
  }

  create(data: VillageSceneData) {
    this.d = data;
    this.flakes = [];
    this.drawVillage();
    this.startSnowfall();
    if (data.mode === "home") {
      this.showHome();
      return;
    }
    this.spawnTownsfolk(10);
    const key = this.victorTexture();
    const victor = this.add.sprite(-12, STREET_Y + 4, key, standFrame("right")).setOrigin(0.5, 1).setDepth(STREET_Y + 4);
    const dialogue = new DialogueBox(this, data.fontFamily);
    this.cameras.main.fadeIn(700, 0, 0, 0);
    void this.play(victor, key, dialogue);
  }

  update(_time: number, delta: number) {
    const { width, height } = this.scale;
    const dt = delta / 1000;
    this.snow.clear();
    this.snow.fillStyle(0xffffff, 0.9);
    for (const f of this.flakes) {
      f.y += f.speed * dt;
      f.x += Math.sin((f.y + f.drift) / 18) * 6 * dt + 4 * dt;
      if (f.y > height) {
        f.y = -4;
        f.x = Math.random() * width;
      }
      if (f.x > width) f.x -= width;
      this.snow.fillRect(Math.round(f.x), Math.round(f.y), f.size, f.size);
    }
  }

  private startSnowfall() {
    const { width, height } = this.scale;
    const rng = new Rng(9001 + this.d.victor.district);
    for (let i = 0; i < 110; i++) {
      this.flakes.push({ x: rng.range(0, width), y: rng.range(0, height), speed: rng.range(14, 34), drift: rng.range(0, 100), size: rng.chance(0.25) ? 2 : 1 });
    }
    this.snow = this.add.graphics().setDepth(5000);
  }

  private victorTexture() {
    const { appearance } = this.d.victor;
    return ensureCharacterTexture(this, "victor", appearance, { ...reapingOutfit(appearance), trim: "#d4a017" });
  }

  private doorOf(i: number) {
    return { x: HOUSE_XS[i] + 14, y: HOUSE_BOTTOM + 6 };
  }

  // --- Art ------------------------------------------------------------------------------------

  private drawVillage() {
    const { width, height } = this.scale;
    const d = this.d.victor.district;
    const g = this.add.graphics();

    // Overcast winter sky and the district's landmark on the horizon.
    g.fillStyle(0xc9d3dc).fillRect(0, 0, width, 70);
    g.fillStyle(0xd8e0e7).fillRect(0, 0, width, 30);
    if (d === 12) {
      g.lineStyle(2, 0x6d747c).strokeRect(40, 30, 16, 34).lineBetween(40, 30, 56, 64).lineBetween(56, 30, 40, 64);
      g.fillStyle(0x7b828a).fillTriangle(330, 70, 390, 40, 450, 70);
    } else if (d === 11) {
      g.fillStyle(0x7d8a86);
      for (let x = 20; x < 120; x += 16) g.fillCircle(x, 60, 8);
      g.fillRect(400, 30, 5, 40).fillRect(394, 26, 17, 6);
    } else {
      g.fillStyle(0x8e7a76).fillRect(36, 44, 40, 24).fillTriangle(30, 46, 56, 30, 82, 46);
      g.lineStyle(1, 0x8e8a86);
      for (let x = 340; x < 470; x += 10) g.lineBetween(x, 58, x, 70);
    }

    // Snowy ground with drifts.
    g.fillStyle(SNOW).fillRect(0, 70, width, height - 70);
    const rng = new Rng(4242 + d);
    for (let i = 0; i < 26; i++) {
      const x = rng.int(0, width);
      const y = rng.pick([rng.int(214, 232), rng.int(270, height - 4)]);
      g.fillStyle(SNOW_SHADE).fillEllipse(x, y + 2, rng.int(30, 70), rng.int(6, 12));
      g.fillStyle(SNOW).fillEllipse(x - 3, y, rng.int(26, 60), rng.int(5, 9));
    }
    for (let i = 0; i < 160; i++) g.fillStyle(rng.chance(0.5) ? SNOW_SHADE : 0xffffff).fillRect(rng.int(0, width), rng.int(72, height), 2, 1);

    // Spruce trees behind the houses.
    for (let x = -6; x < width + 10; x += 22) this.drawSpruce(g, x + rng.int(-4, 4), 124 + rng.int(-4, 4), rng.int(42, 62), true);

    // The street: packed snow with wheel ruts and a curb drift on each side.
    g.fillStyle(SNOW_DEEP).fillRect(0, STREET_Y - 14, width, 28);
    g.fillStyle(0xc6d1db).fillRect(0, STREET_Y - 12, width, 24);
    g.fillStyle(0xaab7c3).fillRect(0, STREET_Y - 6, width, 2).fillRect(0, STREET_Y + 4, width, 2);
    g.fillStyle(0xffffff).fillRect(0, STREET_Y - 16, width, 3).fillRect(0, STREET_Y + 13, width, 3);

    // Identical houses side by side, each with a shovelled path to the street.
    HOUSE_XS.forEach((x, i) => {
      const door = this.doorOf(i);
      g.fillStyle(0xc6d1db).fillRect(door.x - 5, HOUSE_BOTTOM, 10, STREET_Y - 14 - HOUSE_BOTTOM);
      this.drawHouse(x, i === MINE, DOOR_COLORS[d] ?? 0x4a2f1e);
    });

    // A row of spruce trees along the far side of the street, between the watchers.
    for (const x of [18, 96, 176, 300, 380, 462]) this.drawSpruce(this.add.graphics().setDepth(318), x, 318, rng.int(46, 58), false);

    const label = (x: number, y: number, text: string, color: string) =>
      this.add.text(x, y, text, pixelText(this.d.fontFamily, 6, color)).setOrigin(0.5, 0).setBackgroundColor("#1d1621cc").setPadding(3, 2, 3, 2).setDepth(700);
    label(HOUSE_XS[MINE], HOUSE_BOTTOM + 14, this.d.victor.name.toUpperCase(), "#f2c94c");
    this.d.neighbours.slice(0, NEIGHBOUR_ORDER.length).forEach((name, n) => label(HOUSE_XS[NEIGHBOUR_ORDER[n]], HOUSE_BOTTOM + 14, name.toUpperCase(), "#f8f4e8"));
    this.add
      .text(
        width / 2,
        6,
        this.d.mode === "home" ? `HOME OF ${this.d.victor.name.toUpperCase()} · DISTRICT ${d}` : `VICTOR'S VILLAGE · DISTRICT ${d}`,
        pixelText(this.d.fontFamily, 8, "#f8f4e8"),
      )
      .setOrigin(0.5, 0)
      .setBackgroundColor("#1d1621cc")
      .setPadding(4, 3, 4, 3)
      .setDepth(6000);
  }

  private drawSpruce(g: Phaser.GameObjects.Graphics, x: number, baseY: number, h: number, far: boolean) {
    const green = far ? SPRUCE_DARK : SPRUCE;
    g.fillStyle(0x4a3628).fillRect(x - 2, baseY - 6, 4, 6);
    const tiers = 4;
    for (let t = 0; t < tiers; t++) {
      const top = baseY - 6 - h + (t * h) / tiers;
      const bottom = top + h / tiers + 8;
      const half = 6 + t * (far ? 3 : 4);
      g.fillStyle(green).fillTriangle(x - half, bottom, x, top, x + half, bottom);
      // Snow resting on each tier.
      g.fillStyle(0xffffff, far ? 0.75 : 0.95).fillTriangle(x - half + 3, bottom - 2, x, top + 3, x - half / 3, bottom - 3);
      g.fillStyle(0xffffff, far ? 0.6 : 0.85).fillRect(x - half + 2, bottom - 2, half * 2 - 4, 2);
    }
    g.fillStyle(0xffffff).fillRect(x - 1, baseY - 6 - h, 2, 3);
  }

  private drawHouse(cx: number, mine: boolean, doorColor: number) {
    const g = this.add.graphics().setDepth(HOUSE_BOTTOM);
    const left = cx - HOUSE_W / 2;
    const top = HOUSE_TOP;
    const wall = 0xe4ddd0;
    const shade = 0xc9c1b3;
    g.fillStyle(0x000000, 0.12).fillRect(left + 2, HOUSE_BOTTOM - 2, HOUSE_W, 6);
    // Two-storey body with a darker side and siding lines.
    g.fillStyle(wall).fillRect(left, top, HOUSE_W, HOUSE_BOTTOM - top);
    g.fillStyle(shade).fillRect(left + HOUSE_W - 8, top, 8, HOUSE_BOTTOM - top);
    g.fillStyle(0xd3ccbe);
    for (let y = top + 6; y < HOUSE_BOTTOM; y += 6) g.fillRect(left, y, HOUSE_W - 8, 1);
    // Steep slate roof with a thick layer of snow and a chimney.
    g.fillStyle(0x3d434c).fillTriangle(left - 6, top + 2, cx, top - 34, left + HOUSE_W + 6, top + 2);
    g.fillStyle(0xffffff).fillTriangle(left - 4, top - 1, cx, top - 33, left + HOUSE_W + 4, top - 1);
    g.fillStyle(0xe7eef3).fillTriangle(cx, top - 33, left + HOUSE_W + 4, top - 1, cx + 6, top - 1);
    g.fillStyle(0xffffff).fillRect(left - 6, top - 1, HOUSE_W + 12, 4);
    g.fillStyle(0x6b4a3a).fillRect(cx + 14, top - 34, 8, 18);
    g.fillStyle(0xffffff).fillRect(cx + 13, top - 36, 10, 3);
    // Windows: lit and warm only at the victor's house.
    const glass = mine ? 0xffd77a : 0x4a5a6a;
    for (const wx of [left + 6, left + 22, left + 40]) {
      g.fillStyle(0x7a6a5a).fillRect(wx - 1, top + 7, 12, 13).fillRect(wx - 1, top + 35, 12, 13);
      g.fillStyle(glass).fillRect(wx, top + 8, 10, 11).fillRect(wx, top + 36, 10, 11);
      g.fillStyle(0xffffff).fillRect(wx - 1, top + 20, 12, 2).fillRect(wx - 1, top + 48, 12, 2);
    }
    // Porch, door, and steps.
    g.fillStyle(0x8a8a86).fillRect(cx + 6, HOUSE_BOTTOM - 4, 16, 4);
    g.fillStyle(doorColor).fillRect(cx + 8, HOUSE_BOTTOM - 22, 12, 18);
    g.fillStyle(0xd4a017).fillCircle(cx + 17, HOUSE_BOTTOM - 13, 1);
    g.fillStyle(0xffffff).fillRect(cx + 4, HOUSE_BOTTOM - 25, 20, 3);
    // Snow piled along the foundation.
    g.fillStyle(0xffffff).fillEllipse(left + 10, HOUSE_BOTTOM, 26, 7).fillEllipse(left + HOUSE_W - 10, HOUSE_BOTTOM, 24, 7);
    if (mine) {
      const glow = this.add.rectangle(cx - 6, top + 28, HOUSE_W - 14, 46, 0xffd77a, 0.1).setDepth(HOUSE_BOTTOM + 1);
      this.tweens.add({ targets: glow, alpha: 0.28, yoyo: true, repeat: -1, duration: 900 });
      this.chimneySmoke(cx + 18, top - 38);
    }
  }

  private chimneySmoke(x: number, y: number) {
    for (let i = 0; i < 3; i++) {
      const puff = this.add.circle(x, y, 3, 0xdfe4ea, 0.7).setDepth(HOUSE_BOTTOM + 2);
      this.tweens.add({ targets: puff, y: y - 26, x: x + 10, alpha: 0, scale: 2.2, duration: 2400, delay: i * 800, repeat: -1 });
    }
  }

  private drawTrophy(x: number, y: number, tier: "bronze" | "silver" | "gold") {
    const color = { bronze: 0xb5803f, silver: 0xcfd4da, gold: 0xf2c94c }[tier];
    const g = this.add.graphics().setDepth(y + 20);
    g.fillStyle(0x6b6b70).fillRect(x - 7, y + 10, 14, 6);
    g.fillStyle(color).fillRect(x - 2, y + 4, 4, 6);
    g.fillStyle(color).fillRoundedRect(x - 7, y - 8, 14, 12, 3);
    g.lineStyle(2, color).strokeCircle(x - 8, y - 3, 3).strokeCircle(x + 8, y - 3, 3);
    g.fillStyle(0xffffff, 0.6).fillRect(x - 4, y - 6, 2, 6);
    g.fillStyle(0xffffff).fillEllipse(x, y + 16, 22, 5);
  }

  private spawnTownsfolk(count: number) {
    const rng = new Rng(this.d.victor.district * 97 + this.d.gamesNumber);
    for (let i = 0; i < count; i++) {
      const look = randomAppearance(rng);
      const key = ensureCharacterTexture(this, `townsfolk-${i}`, look, reapingOutfit(look));
      const x = 30 + i * 44 + rng.int(-6, 6);
      const y = STREET_Y + 34 + rng.int(0, 8);
      this.add.sprite(x, y, key, standFrame("up")).setOrigin(0.5, 1).setDepth(y);
    }
  }

  // --- Scenes ---------------------------------------------------------------------------------

  private async walk(sprite: Phaser.GameObjects.Sprite, key: string, points: [number, number][], speed = 40) {
    for (const [x, y] of points) {
      const dist = Math.hypot(x - sprite.x, y - sprite.y);
      const dir = facing(x - sprite.x, y - sprite.y);
      animateCharacter(sprite, key, dir, true);
      await tweenTo(this, { targets: sprite, x, y, duration: (dist / speed) * 1000, onUpdate: () => sprite.setDepth(sprite.y) });
      animateCharacter(sprite, key, dir, false);
    }
  }

  private async play(victor: Phaser.GameObjects.Sprite, key: string, dialogue: DialogueBox) {
    const { name, district } = this.d.victor;
    await wait(this, 600);
    await dialogue.say("", `Snow falls on District ${district}. The whole district came out to watch.`, 1300);
    dialogue.setVisible(false);
    const door = this.doorOf(MINE);
    await this.walk(victor, key, [[HOUSE_XS[1], STREET_Y + 4]], 44);
    await dialogue.say("Mayor", `Welcome home, ${name}, Victor of the ${ordinal(this.d.gamesNumber)} Hunger Games.`, 1400);
    dialogue.setVisible(false);
    await this.walk(victor, key, [[door.x, STREET_Y + 4], [door.x, door.y]], 40);
    animateCharacter(victor, key, "up", false);
    await dialogue.say("", "A house in the Victor's Village. It's yours for the rest of your life.", 1500);
    dialogue.setVisible(false);
    this.cameras.main.fadeOut(700, 0, 0, 0);
    await wait(this, 750);
    this.game.events.emit("village-complete");
  }

  /** The victor at home: walks the shovelled path between the door and the street, by their trophy. */
  private showHome() {
    const { fame = 0, wins = 1 } = this.d;
    const x = HOUSE_XS[MINE];
    this.drawTrophy(x - 22, HOUSE_BOTTOM - 4, trophyFor(fame));
    this.add
      .text(x, HOUSE_TOP - 50, "★".repeat(Math.min(wins, 5)), pixelText(this.d.fontFamily, 8, "#f2c94c"))
      .setOrigin(0.5, 0)
      .setStroke("#1d1621", 3)
      .setDepth(700);
    this.spawnTownsfolk(4);
    const key = this.victorTexture();
    const door = this.doorOf(MINE);
    const sprite = this.add.sprite(door.x, door.y, key, standFrame("down")).setOrigin(0.5, 1).setDepth(door.y);
    const loop = async () => {
      while (this.scene.isActive()) {
        await this.walk(sprite, key, [[door.x, STREET_Y + 2], [door.x + 40, STREET_Y + 2]], 26);
        animateCharacter(sprite, key, "right", false);
        await wait(this, 1500);
        await this.walk(sprite, key, [[door.x, STREET_Y + 2], [door.x, door.y]], 26);
        animateCharacter(sprite, key, "down", false);
        await wait(this, 2200);
      }
    };
    void loop();
    this.game.events.emit("village-ready");
  }
}
