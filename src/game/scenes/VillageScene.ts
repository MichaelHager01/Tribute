import * as Phaser from "phaser";
import type { Appearance } from "@/content/appearance";
import { ordinal } from "@/content/arenas";
import { DISTRICT_SQUARE } from "@/content/escorts";
import { animateCharacter, ensureCharacterTexture, facing, standFrame } from "@/game/render/phaser-textures";
import { shade } from "@/game/render/pixel-buffer";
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

const hex = (c: string) => Number.parseInt(c.slice(1), 16);
const ROAD_X = 240;

/** Six houses around the green; the victor's is the first on the right. */
const HOUSES = [
  { x: 330, y: 120, owner: "you" },
  { x: 150, y: 120, owner: 0 },
  { x: 410, y: 196, owner: 1 },
  { x: 70, y: 196, owner: 2 },
  { x: 400, y: 60, owner: 3 },
  { x: 80, y: 60, owner: 4 },
] as const;

export class VillageScene extends Phaser.Scene {
  private d!: VillageSceneData;

  constructor() {
    super("Village");
  }

  create(data: VillageSceneData) {
    this.d = data;
    this.drawVillage();
    if (data.mode === "home") {
      this.showHome();
      return;
    }
    const rng = new Rng(data.victor.district * 97 + data.gamesNumber);

    // Townsfolk line the fences to see the new victor come home.
    for (let i = 0; i < 10; i++) {
      const look = randomAppearance(rng);
      const key = ensureCharacterTexture(this, `townsfolk-${i}`, look, reapingOutfit(look));
      const left = i % 2 === 0;
      const x = left ? 200 - (i >> 1) * 4 : 280 + (i >> 1) * 4;
      const y = 250 + (i >> 1) * 20;
      this.add.sprite(x + (left ? -16 : 16), y, key, standFrame(left ? "right" : "left")).setOrigin(0.5, 1).setDepth(y);
    }

    const key = ensureCharacterTexture(this, "victor", data.victor.appearance, { ...reapingOutfit(data.victor.appearance), trim: "#d4a017" });
    const victor = this.add.sprite(ROAD_X, 372, key, standFrame("up")).setOrigin(0.5, 1).setDepth(372);
    const dialogue = new DialogueBox(this, data.fontFamily);
    this.cameras.main.fadeIn(700, 0, 0, 0);
    void this.play(victor, key, dialogue);
  }

  private drawVillage() {
    const { width, height } = this.scale;
    const d = this.d.victor.district;
    const theme = DISTRICT_SQUARE[d] ?? DISTRICT_SQUARE[12];
    const g = this.add.graphics();
    g.fillStyle(d === 12 ? 0x9aa3ad : 0xb8cfe0).fillRect(0, 0, width, 40);
    // District backdrop beyond the village wall.
    if (d === 12) {
      g.fillStyle(0x4a4644).fillTriangle(-20, 40, 90, 6, 200, 40).fillTriangle(260, 40, 380, 10, 500, 40);
    } else if (d === 11) {
      for (let x = 0; x < width; x += 22) g.fillStyle(0x3f6a35).fillCircle(x + 8, 34, 10);
    } else {
      g.fillStyle(0x8c3b2e).fillRect(30, 18, 50, 22).fillTriangle(24, 20, 55, 4, 86, 20);
      g.fillStyle(0xc9b45a).fillRect(120, 30, width - 120, 10);
    }
    // Lawns, hedges, the road, and the fountain.
    g.fillStyle(0x5f9c4c).fillRect(0, 40, width, height - 40);
    const rng = new Rng(4242);
    for (let i = 0; i < 300; i++) g.fillStyle(rng.chance(0.5) ? 0x56904a : 0x6fae58).fillRect(rng.int(0, width), rng.int(42, height), 2, 1);
    g.fillStyle(0x8a8a82).fillRect(0, 40, width, 4);
    g.fillStyle(hex(shade(theme.ground, 0.25))).fillRect(ROAD_X - 14, 150, 28, height - 150);
    g.fillStyle(hex(shade(theme.ground, 0.25))).fillEllipse(ROAD_X, 150, 120, 50);
    g.fillStyle(0x9aa0a8).fillCircle(ROAD_X, 150, 18);
    g.fillStyle(0x6aa6e0).fillCircle(ROAD_X, 150, 13);
    g.fillStyle(0xdfe4ea).fillRect(ROAD_X - 2, 136, 4, 12);
    for (const [x, y] of [[ROAD_X - 60, 240], [ROAD_X + 60, 240], [ROAD_X - 60, 300], [ROAD_X + 60, 300]]) {
      g.fillStyle(0x2f5d2a).fillRoundedRect(x - 26, y, 52, 10, 4);
    }
    // The gate.
    g.fillStyle(0x2a2622).fillRect(ROAD_X - 40, height - 18, 12, 18).fillRect(ROAD_X + 28, height - 18, 12, 18);
    g.lineStyle(2, 0x2a2622);
    for (let x = ROAD_X - 28; x <= ROAD_X + 28; x += 6) g.lineBetween(x, height - 14, x, height);
    g.fillStyle(0xd4a017).fillCircle(ROAD_X - 34, height - 20, 3).fillCircle(ROAD_X + 34, height - 20, 3);

    for (const h of HOUSES) this.drawHouse(h.x, h.y, h.owner === "you");
    const label = (x: number, y: number, text: string, color: string) =>
      this.add.text(x, y, text, pixelText(this.d.fontFamily, 6, color)).setOrigin(0.5, 0).setBackgroundColor("#1d1621cc").setPadding(3, 2, 3, 2).setDepth(500);
    label(HOUSES[0].x, HOUSES[0].y + 46, this.d.victor.name.toUpperCase(), "#f2c94c");
    this.d.neighbours.slice(0, 5).forEach((name, i) => {
      const h = HOUSES[i + 1];
      label(h.x, h.y + 46, name.toUpperCase(), "#f8f4e8");
    });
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
      .setDepth(600);
  }

  /** The victor at home: strolls between the front door and the fountain, beside their trophy. */
  private showHome() {
    const { victor, fame = 0, wins = 1 } = this.d;
    const house = HOUSES[0];
    this.drawTrophy(house.x - 44, house.y + 44, trophyFor(fame));
    this.add
      .text(house.x, house.y + 58, "★".repeat(Math.min(wins, 5)), pixelText(this.d.fontFamily, 8, "#f2c94c"))
      .setOrigin(0.5, 0)
      .setStroke("#1d1621", 3)
      .setDepth(600);
    const rng = new Rng(victor.district * 31 + fame);
    for (let i = 0; i < 3; i++) {
      const look = randomAppearance(rng);
      const key = ensureCharacterTexture(this, `stroller-${i}`, look, reapingOutfit(look));
      const s = this.add.sprite(120 + i * 110, 300 + (i % 2) * 30, key, standFrame("right")).setOrigin(0.5, 1).setDepth(300);
      animateCharacter(s, key, "right", true);
      this.tweens.add({
        targets: s,
        x: s.x + 60,
        duration: 4000 + i * 700,
        yoyo: true,
        repeat: -1,
        onYoyo: () => animateCharacter(s, key, "left", true),
        onRepeat: () => animateCharacter(s, key, "right", true),
      });
    }
    const key = ensureCharacterTexture(this, "victor", victor.appearance, { ...reapingOutfit(victor.appearance), trim: "#d4a017" });
    const door = { x: house.x + 21, y: house.y + 46 };
    const sprite = this.add.sprite(door.x, door.y, key, standFrame("down")).setOrigin(0.5, 1).setDepth(door.y);
    const loop = async () => {
      while (this.scene.isActive()) {
        await this.walk(sprite, key, [[door.x - 30, door.y + 16], [ROAD_X + 40, 176]], 28);
        animateCharacter(sprite, key, "left", false);
        await wait(this, 1500);
        await this.walk(sprite, key, [[door.x - 30, door.y + 16], [door.x, door.y]], 28);
        animateCharacter(sprite, key, "down", false);
        await wait(this, 2200);
      }
    };
    void loop();
    this.game.events.emit("village-ready");
  }

  private drawTrophy(x: number, y: number, tier: "bronze" | "silver" | "gold") {
    const color = { bronze: 0xb5803f, silver: 0xcfd4da, gold: 0xf2c94c }[tier];
    const g = this.add.graphics().setDepth(y + 20);
    g.fillStyle(0x6b6b70).fillRect(x - 7, y + 10, 14, 6);
    g.fillStyle(color).fillRect(x - 2, y + 4, 4, 6);
    g.fillStyle(color).fillRoundedRect(x - 7, y - 8, 14, 12, 3);
    g.lineStyle(2, color).strokeCircle(x - 8, y - 3, 3).strokeCircle(x + 8, y - 3, 3);
    g.fillStyle(0xffffff, 0.6).fillRect(x - 4, y - 6, 2, 6);
    this.add
      .text(x, y + 18, tier.toUpperCase(), pixelText(this.d.fontFamily, 6, "#f8f4e8"))
      .setOrigin(0.5, 0)
      .setBackgroundColor("#1d1621cc")
      .setPadding(2, 1, 2, 1)
      .setDepth(600);
  }

  private drawHouse(x: number, y: number, mine: boolean) {
    const g = this.add.graphics().setDepth(y + 40);
    const wall = mine ? 0xe8dcc0 : 0xd8ccb0;
    g.fillStyle(0x000000, 0.2).fillRect(x - 34, y + 38, 70, 6);
    g.fillStyle(wall).fillRect(x - 32, y, 64, 40);
    g.fillStyle(hex(shade("#d8ccb0", -0.15))).fillRect(x + 22, y, 10, 40);
    g.fillStyle(0x7a3b2e).fillTriangle(x - 38, y + 2, x, y - 22, x + 38, y + 2);
    g.fillStyle(0x5a2b22).fillRect(x + 14, y - 22, 8, 14);
    const glass = mine ? 0xffd77a : 0x3b4a5a;
    for (const wx of [x - 24, x - 8, x + 8]) {
      g.fillStyle(glass).fillRect(wx, y + 8, 10, 9);
      g.fillStyle(glass).fillRect(wx, y + 24, 10, 9);
    }
    g.fillStyle(0x4a2f1e).fillRect(x + 16, y + 24, 10, 16);
    g.fillStyle(0xd4a017).fillCircle(x + 24, y + 33, 1);
    g.fillStyle(0x2f5d2a).fillRect(x - 32, y + 40, 64, 4);
    if (mine) {
      const glow = this.add.rectangle(x - 3, y + 21, 50, 30, 0xffd77a, 0.12).setDepth(y + 41);
      this.tweens.add({ targets: glow, alpha: 0.3, yoyo: true, repeat: -1, duration: 900 });
    }
  }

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
    await dialogue.say("", `The train pulls into District ${district}. The whole district came out to watch.`, 1300);
    dialogue.setVisible(false);
    await this.walk(victor, key, [[ROAD_X, 300]]);
    await dialogue.say("Mayor", `Welcome home, ${name}, Victor of the ${ordinal(this.d.gamesNumber)} Hunger Games.`, 1400);
    dialogue.setVisible(false);
    const house = HOUSES[0];
    await this.walk(victor, key, [[ROAD_X, 186], [ROAD_X + 50, 176], [house.x + 21, house.y + 46]]);
    animateCharacter(victor, key, "up", false);
    await dialogue.say("", "A house in the Victor's Village. It's yours for the rest of your life.", 1500);
    dialogue.setVisible(false);
    this.cameras.main.fadeOut(700, 0, 0, 0);
    await wait(this, 750);
    this.game.events.emit("village-complete");
  }
}
