import * as Phaser from "phaser";
import type { Appearance, Gender } from "@/content/appearance";
import { DISTRICT_SQUARE, type Escort, type Mentor } from "@/content/escorts";
import { animateCharacter, ensureCharacterTexture, standFrame } from "@/game/render/phaser-textures";
import { shade } from "@/game/render/pixel-buffer";
import { reapingOutfit } from "@/game/render/tribute-sprite";
import { Rng } from "@/game/sim/rng";
import { DialogueBox, tweenTo, wait } from "./shared";

export type TrainSceneData = {
  fontFamily: string;
  player: { name: string; gender: Gender; appearance: Appearance; district: number };
  escort: Escort;
  mentor: Mentor;
  seed: number;
};

const hex = (c: string) => Number.parseInt(c.slice(1), 16);

/** The window band, in scene pixels. Everything outside the three panes is car interior. */
const WIN = { x: 36, y: 28, w: 396, h: 96 };
const PANES = [36, 172, 308].map((x) => ({ x, w: 124 }));
const PAN_W = 2600;
/** Panorama x where each stretch of the journey starts. */
const STRETCH = { forest: 800, mountains: 900, lake: 1650, capitol: 1850 };
export const JOURNEY_MS = 12_500;
/** When the Capitol skyline fills the windows. */
const CAPITOL_AT_MS = 9_200;
const SCALE = 2;
const HORIZON = 74;

type Ctx = CanvasRenderingContext2D;
type Actor = { sprite: Phaser.GameObjects.Sprite; key: string };

function rect(c: Ctx, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** A pixel peak: apex at (cx, baseY - h), drawn one row at a time so the edges stay stepped. */
function peak(c: Ctx, cx: number, baseY: number, halfW: number, h: number, color: string) {
  c.fillStyle = color;
  for (let i = 0; i < h; i++) {
    const w = Math.max(1, Math.round((halfW * (i + 1)) / h));
    c.fillRect(Math.round(cx - w), Math.round(baseY - h + i), w * 2, 1);
  }
}

function mix(a: string, b: string, t: number): string {
  const pa = hex(a);
  const pb = hex(b);
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}

type Sky = [top: string, mid: string, low: string];
const DISTRICT_SKY: Record<number, Sky> = {
  12: ["#727d8b", "#8e97a2", "#a9afb5"],
  11: ["#78aad8", "#a3c6e4", "#d2e2ea"],
  10: ["#80acd6", "#b0cde4", "#e2dccb"],
};
const MOUNTAIN_SKY: Sky = ["#5a90d4", "#8ab7e6", "#c8dff0"];
const CAPITOL_SKY: Sky = ["#6168bf", "#c48cb8", "#f4c58e"];

function skyAt(x: number, district: Sky): Sky {
  const keys: [number, Sky][] = [
    [0, district],
    [820, district],
    [1050, MOUNTAIN_SKY],
    [1650, MOUNTAIN_SKY],
    [2050, CAPITOL_SKY],
    [PAN_W, CAPITOL_SKY],
  ];
  const i = Math.max(0, keys.findIndex(([kx]) => kx > x) - 1);
  const [x0, a] = keys[i];
  const [x1, b] = keys[Math.min(i + 1, keys.length - 1)];
  const t = x1 === x0 ? 0 : Math.min(1, (x - x0) / (x1 - x0));
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

/** The view from the train: the district, forest, the mountains, then the lake and the Capitol. */
function paintJourney(c: Ctx, district: number, rng: Rng) {
  const H = WIN.h;
  const districtSky = DISTRICT_SKY[district] ?? DISTRICT_SKY[11];
  for (let x = 0; x < PAN_W; x += 2) {
    const [top, mid, low] = skyAt(x, districtSky);
    rect(c, x, 0, 2, 30, top);
    rect(c, x, 30, 2, 26, mid);
    rect(c, x, 56, 2, H - 56, low);
    // Dithered seams between the bands.
    for (let y = x % 4 === 0 ? 28 : 29; y < 32; y += 2) rect(c, x, y, 1, 1, mid);
    for (let y = x % 4 === 0 ? 54 : 55; y < 58; y += 2) rect(c, x, y, 1, 1, low);
  }
  for (let i = 0; i < 18; i++) {
    const x = rng.int(0, PAN_W - 60);
    const sky = skyAt(x, districtSky);
    rect(c, x, rng.int(6, 34), rng.int(20, 50), 3, mix(sky[1], "#ffffff", 0.45));
  }

  paintDistrict(c, district, rng);

  // Forest between the fence and the foothills.
  rect(c, STRETCH.forest, HORIZON, STRETCH.lake - STRETCH.forest, H - HORIZON, "#3a5236");

  // Mountains: a pale far range, a darker near range, both snow-capped, pines at their feet.
  for (const [from, to, hMin, hMax, color, snow] of [
    [STRETCH.mountains - 40, PAN_W, 40, 62, "#8796b5", 0.3],
    [STRETCH.mountains, STRETCH.lake + 80, 26, 42, "#566684", 0.22],
  ] as const) {
    for (let x = from; x < to; ) {
      const h = rng.int(hMin, hMax);
      const halfW = rng.int(36, 64);
      const tint = x > STRETCH.lake ? mix(color, "#8a6fa0", 0.45) : color;
      peak(c, x, HORIZON, halfW, h, tint);
      peak(c, x + Math.round(halfW / 4), HORIZON, Math.round(halfW / 2), Math.round(h * 0.9), shade(tint, -0.1));
      const sh = Math.round(h * snow);
      peak(c, x, HORIZON - h + sh, Math.round(halfW * snow), sh, "#eef3f8");
      x += rng.int(40, 80);
    }
  }
  for (let x = STRETCH.forest; x < STRETCH.lake + 40; x += rng.int(5, 9)) {
    const base = HORIZON + rng.int(2, 8);
    peak(c, x, base, rng.int(3, 5), rng.int(9, 15), rng.chance(0.5) ? "#24402d" : "#2f4f35");
    rect(c, x - 1, base, 2, 2, "#3a2a20");
  }

  // The lake, and the Capitol across it.
  const shore = STRETCH.lake;
  for (let x = shore; x < PAN_W; x += 2) {
    const waterTop = 80 + Math.max(0, Math.round((shore + 100 - x) / 8));
    rect(c, x, waterTop, 2, H - waterTop, "#4a78a8");
  }
  paintCapitol(c, rng);
  for (let i = 0; i < 120; i++) rect(c, rng.int(shore, PAN_W), rng.int(84, H - 2), rng.int(3, 9), 1, "#9cc3e6");
}

function paintDistrict(c: Ctx, district: number, rng: Rng) {
  const end = STRETCH.forest;
  const theme = DISTRICT_SQUARE[district] ?? { ground: "#7d8a5a", building: "#8a7a6a", accent: "#5f7a3a", label: "" };
  for (let x = 0; x < end; x += 2) {
    const h = Math.round(10 + 6 * Math.sin(x / 37) + 4 * Math.sin(x / 13));
    rect(c, x, HORIZON - h, 2, h, shade(theme.ground, -0.28));
  }
  rect(c, 0, HORIZON, end, WIN.h - HORIZON, theme.ground);
  for (let i = 0; i < 90; i++) rect(c, rng.int(0, end), rng.int(HORIZON + 2, WIN.h - 2), rng.int(4, 10), 1, shade(theme.ground, -0.12));

  const house = (x: number, w: number, h: number, wall: string) => {
    rect(c, x, HORIZON - h, w, h, wall);
    peak(c, x + w / 2, HORIZON - h + 1, w / 2 + 2, 6, shade(wall, -0.35));
    rect(c, x + 2, HORIZON - h + 3, 2, 3, "#23202a");
    if (w > 9) rect(c, x + w - 4, HORIZON - h + 3, 2, 3, "#23202a");
  };

  if (district === 12) {
    // Slag heaps, mine headframes, the Seam's shacks, and coal dust in the air.
    for (const x of [60, 330, 610]) peak(c, x, HORIZON, 40, 22, "#3e3a38");
    for (const x of [140, 470]) {
      c.fillStyle = "#2a2624";
      for (let y = 0; y < 34; y += 2) {
        const w = Math.round(10 - y / 5);
        c.fillRect(x - w, HORIZON - 34 + y, 2, 2);
        c.fillRect(x + w, HORIZON - 34 + y, 2, 2);
      }
      rect(c, x - 9, HORIZON - 26, 20, 2, "#2a2624");
      rect(c, x - 2, HORIZON - 40, 6, 6, "#2a2624");
    }
    for (let x = 180; x < 440; x += rng.int(14, 20)) house(x, rng.int(9, 13), rng.int(7, 10), mix("#5a5552", "#6e6a66", rng.next()));
    for (let i = 0; i < 40; i++) rect(c, rng.int(0, end), rng.int(10, 60), 1, 1, "#5f6670");
  } else if (district === 11) {
    // Orchard rows, ripening fields, and a watchtower.
    for (let x = 10; x < end - 60; x += 12) {
      rect(c, x, HORIZON - 4, 2, 5, "#5a4030");
      rect(c, x - 4, HORIZON - 11, 10, 7, rng.chance(0.5) ? "#3f6a35" : "#4c7a3c");
      if (rng.chance(0.4)) rect(c, x - 1 + rng.int(0, 4), HORIZON - 9, 2, 2, "#c94a3a");
    }
    for (let y = HORIZON + 4; y < WIN.h; y += 4) rect(c, 0, y, end, 2, y % 8 === 0 ? "#b9a24a" : "#9c8a3e");
    rect(c, 400, HORIZON - 34, 4, 34, "#5a4a3a");
    rect(c, 394, HORIZON - 40, 16, 7, "#5a4a3a");
  } else if (district === 10) {
    // Open pasture, red barns, and cattle.
    for (const x of [90, 380, 600]) {
      rect(c, x, HORIZON - 14, 22, 14, "#9b3a2a");
      peak(c, x + 11, HORIZON - 13, 14, 8, "#6b2a20");
      rect(c, x + 8, HORIZON - 8, 6, 8, "#3a1f18");
    }
    for (let i = 0; i < 26; i++) {
      const x = rng.int(0, end - 40);
      const y = rng.int(HORIZON + 4, WIN.h - 6);
      rect(c, x, y, 4, 2, rng.chance(0.5) ? "#2a2420" : "#efe9de");
      rect(c, x + 3, y - 1, 2, 2, "#2a2420");
    }
    for (let x = 0; x < end - 40; x += 8) rect(c, x, HORIZON + 1, 1, 4, "#6b5a45");
    rect(c, 0, HORIZON + 2, end - 40, 1, "#6b5a45");
  } else {
    // Factory blocks and chimneys.
    for (let x = 20; x < end - 60; x += rng.int(40, 70)) {
      const w = rng.int(24, 40);
      const h = rng.int(12, 22);
      rect(c, x, HORIZON - h, w, h, theme.building);
      rect(c, x + w - 6, HORIZON - h - 14, 4, 14, shade(theme.building, -0.3));
      for (let s = 0; s < 4; s++) rect(c, x + w - 8 - s * 3, HORIZON - h - 18 - s * 4, 6, 3, "#b8bcc2");
      for (let wx = x + 3; wx < x + w - 8; wx += 5) rect(c, wx, HORIZON - h + 4, 2, 3, "#f2d27a");
    }
  }

  // The district fence the train passes through on the way out.
  const fx = end - 44;
  for (let x = fx; x < end; x += 8) rect(c, x, HORIZON - 28, 2, 32, "#4a4a50");
  for (const y of [HORIZON - 26, HORIZON - 18, HORIZON - 10, HORIZON - 2]) rect(c, fx, y, 44, 1, "#7a7a82");
}

const TOWER_COLORS = ["#f4e1ec", "#d9c6f2", "#c4ecdf", "#f6e7b4", "#f2c1d1", "#e8eef6", "#b9d8f2"];

function paintCapitol(c: Ctx, rng: Rng) {
  const base = 80;
  const centre = 2400;
  const towers: { x: number; w: number; h: number; color: string }[] = [];
  for (let x = STRETCH.capitol; x < PAN_W - 6; ) {
    const w = rng.int(8, 18);
    const h = Math.min(62, Math.round(10 + 38 * Math.exp(-(((x - centre) / 240) ** 2)) + rng.int(0, 22)));
    towers.push({ x, w, h, color: rng.pick(TOWER_COLORS) });
    x += w + rng.int(1, 7);
  }
  const spire = { x: centre - 8, w: 16, h: 72, color: "#f6f1e4" };
  for (const t of [...towers, spire]) {
    const top = base - t.h;
    rect(c, t.x, top, t.w, t.h, t.color);
    rect(c, t.x + t.w - 2, top, 2, t.h, shade(t.color, -0.18));
    for (let y = top + 3; y < base - 2; y += 4) {
      for (let x = t.x + 2; x < t.x + t.w - 3; x += 3) if (rng.chance(0.55)) rect(c, x, y, 1, 1, "#ffe9a8");
    }
    const roll = t === spire ? 0 : rng.next();
    if (roll < 0.3) rect(c, t.x + Math.floor(t.w / 2) - 1, top - rng.int(6, 12), 2, 12, "#f2c94c");
    else if (roll < 0.5) {
      const r = Math.floor(t.w / 2);
      for (let i = 0; i < r; i++) {
        const half = Math.round(Math.sqrt(r * r - (r - i) ** 2));
        rect(c, t.x + r - half, top - r + i, half * 2, 1, shade(t.color, 0.08));
      }
    } else rect(c, t.x - 1, top, t.w + 2, 2, shade(t.color, -0.1));
    // Rippled reflection in the lake.
    const ref = Math.min(Math.round(t.h / 3), 14);
    for (let y = 0; y < ref; y += 2) rect(c, t.x + (y % 4 === 0 ? 0 : 1), base + 1 + y, t.w - 1, 1, mix(t.color, "#4a78a8", 0.55 + y / 40));
  }
  peak(c, centre, base - spire.h, 3, 16, "#f2c94c");
}

/** Telegraph poles and bushes rushing past close to the track; tiles horizontally. */
function paintTrackside(c: Ctx, rng: Rng) {
  const w = 256;
  rect(c, 60, 10, 3, WIN.h - 10, "#2e231c");
  rect(c, 50, 15, 23, 2, "#2e231c");
  for (const x of [51, 70]) rect(c, x, 12, 2, 3, "#9ab0c0");
  for (let x = 0; x < w; x += rng.int(18, 34)) {
    const r = rng.int(5, 9);
    for (let i = 0; i < r; i++) rect(c, x - i, WIN.h - r + i, 2 * i + 4, 1, "#1d2a1f");
  }
  for (let i = 0; i < 14; i++) rect(c, rng.int(0, w - 40), rng.int(WIN.h - 8, WIN.h - 1), rng.int(18, 40), 1, "#11161199");
}

export class TrainScene extends Phaser.Scene {
  private d!: TrainSceneData;
  private dialogue!: DialogueBox;
  private far!: Phaser.GameObjects.Image;
  private near!: Phaser.GameObjects.TileSprite;
  private lastFarX = 0;

  constructor() {
    super("Train");
  }

  create(data: TrainSceneData) {
    this.d = data;
    const rng = new Rng(data.seed ^ 0x7a1);
    this.drawWindowView(rng);
    this.drawCar();
    const tribute = this.spawn("player", data.player.appearance, reapingOutfit(data.player.appearance), 176, 244, "down");
    const e = data.escort;
    const escort = this.spawn(
      "escort",
      { bodyType: "b", build: "slight", height: "tall", face: "oval", hairStyle: "curly", skinTone: e.skin, hairColor: e.hair, eyeColor: "#3d6b8f", outfitColor: e.coat } as unknown as Appearance,
      { shirt: e.coat, pants: shade(e.coat, -0.3), robe: true },
      520,
      240,
      "left",
    );
    const m = data.mentor;
    const mentor = this.spawn(
      "mentor",
      { bodyType: m.bodyType, build: "average", height: "average", face: "square", hairStyle: m.hairStyle, skinTone: m.skin, hairColor: m.hair, eyeColor: "#5a4a3a", outfitColor: m.coat } as unknown as Appearance,
      { shirt: m.coat, pants: shade(m.coat, -0.35) },
      396,
      246,
      "left",
    );
    this.dialogue = new DialogueBox(this, data.fontFamily);
    this.rumble(rng);
    this.cameras.main.fadeIn(500, 0, 0, 0);
    void this.play(tribute, escort, mentor);
  }

  update() {
    const dx = -this.far.x - this.lastFarX;
    this.lastFarX = -this.far.x;
    this.near.tilePositionX += dx * 3;
  }

  private drawWindowView(rng: Rng) {
    const key = `journey-${this.d.player.district}-${this.d.seed}`;
    if (this.textures.exists(key)) this.textures.remove(key);
    const far = this.textures.createCanvas(key, PAN_W, WIN.h)!;
    paintJourney(far.getContext(), this.d.player.district, rng);
    far.refresh();
    if (this.textures.exists("trackside")) this.textures.remove("trackside");
    const near = this.textures.createCanvas("trackside", 256, WIN.h)!;
    paintTrackside(near.getContext(), rng);
    near.refresh();

    const shape = this.make.graphics({}, false);
    shape.fillStyle(0xffffff);
    for (const p of PANES) shape.fillRect(p.x, WIN.y, p.w, WIN.h);
    const mask = shape.createGeometryMask();
    this.far = this.add.image(WIN.x, WIN.y, key).setOrigin(0).setMask(mask).setDepth(1);
    this.near = this.add.tileSprite(WIN.x, WIN.y, WIN.w, WIN.h, "trackside").setOrigin(0).setMask(mask).setDepth(1);
    this.lastFarX = 0;
    this.tweens.add({ targets: this.far, x: WIN.x - (PAN_W - WIN.w), duration: JOURNEY_MS, ease: "Sine.easeInOut" });
    // Out over the lake there is nothing between the track and the city.
    this.tweens.add({ targets: this.near, alpha: 0, delay: CAPITOL_AT_MS - 1600, duration: 900 });
  }

  private drawCar() {
    const { width, height } = this.scale;
    const g = this.add.graphics();
    // Ceiling, wallpaper, and wainscot.
    g.fillStyle(0x3b1f1a).fillRect(0, 0, width, 18);
    g.fillStyle(0xc9a54a).fillRect(0, 16, width, 2);
    g.fillStyle(0x6e1f2e).fillRect(0, 18, width, 106);
    g.fillStyle(0x7a2534);
    for (let x = 0; x < width; x += 8) g.fillRect(x, 18, 2, 106);
    g.fillStyle(0x4a2a1e).fillRect(0, 124, width, 28);
    g.lineStyle(1, 0x5c3626);
    for (let x = 6; x < width; x += 52) g.strokeRect(x, 129, 44, 18);
    g.fillStyle(0xc9a54a).fillRect(0, 124, width, 3).fillRect(0, 150, width, 2);

    // Brass window frames, a glint on the glass, and velvet curtains, over the view.
    const trim = this.add.graphics().setDepth(2);
    for (const p of PANES) {
      trim.lineStyle(3, 0xc9a54a).strokeRect(p.x - 2, WIN.y - 2, p.w + 4, WIN.h + 4);
      trim.lineStyle(1, 0x8a6a2a).strokeRect(p.x - 4, WIN.y - 4, p.w + 8, WIN.h + 8);
      trim.fillStyle(0xffffff, 0.12);
      for (let i = 0; i < 18; i++) trim.fillRect(p.x + 70 + i, WIN.y + 6 + i * 2, 3, 2);
      for (const side of [-1, 1]) {
        const cx = side < 0 ? p.x - 6 : p.x + p.w - 6;
        trim.fillStyle(0x8e1b2b).fillRect(cx, WIN.y - 6, 12, WIN.h + 14);
        trim.fillStyle(0x6a1220).fillRect(cx + 3, WIN.y - 6, 2, WIN.h + 14).fillRect(cx + 8, WIN.y - 6, 2, WIN.h + 14);
        trim.fillStyle(0xd4a017).fillRect(cx, WIN.y + 52, 12, 3);
      }
    }
    trim.fillStyle(0x5a1620).fillRect(0, WIN.y - 8, width, 6);

    // Chandeliers.
    for (const x of [104, 376]) {
      trim.fillStyle(0xc9a54a).fillRect(x - 1, 0, 2, 10).fillRect(x - 12, 10, 24, 3);
      trim.fillStyle(0xf8f0c8);
      for (let i = -10; i <= 10; i += 5) trim.fillRect(x + i - 1, 13, 2, 4);
      trim.fillStyle(0xfff6d8, 0.25).fillCircle(x, 16, 14);
    }

    // Carpet with a gold lattice, and window light falling across it.
    g.fillStyle(0x5a1a2a).fillRect(0, 152, width, height - 152);
    g.fillStyle(0x7a2a38);
    for (let y = 160; y < height; y += 16) for (let x = (y / 16) % 2 ? 0 : 12; x < width; x += 24) g.fillRect(x, y, 4, 4);
    g.fillStyle(0xd4a017, 0.35);
    for (let x = 0; x < width; x += 24) g.fillRect(x, 152, 1, height - 152);
    g.fillStyle(0xfff0c8, 0.08);
    for (const p of PANES) g.fillPoints([new Phaser.Geom.Point(p.x + 10, 152), new Phaser.Geom.Point(p.x + p.w, 152), new Phaser.Geom.Point(p.x + p.w + 30, 230), new Phaser.Geom.Point(p.x + 40, 230)], true);

    // Sofa on the left, armchair on the right.
    g.fillStyle(0x3a1f4f).fillRect(14, 160, 112, 22);
    g.fillStyle(0x4b2c6b).fillRect(14, 182, 112, 18);
    g.fillStyle(0x2a1638).fillRect(10, 166, 8, 36).fillRect(122, 166, 8, 36);
    g.fillStyle(0xc9a54a).fillRect(14, 200, 3, 6).fillRect(123, 200, 3, 6);
    g.fillStyle(0x3a1f4f).fillRect(420, 164, 44, 20);
    g.fillStyle(0x4b2c6b).fillRect(420, 184, 44, 16);
    g.fillStyle(0xc9a54a).fillRect(422, 200, 3, 6).fillRect(459, 200, 3, 6);

    // The banquet table.
    g.fillStyle(0x2a1810, 0.35).fillRect(196, 200, 160, 8);
    g.fillStyle(0xf2ece0).fillRect(192, 168, 160, 22);
    g.fillStyle(0xd9d2c4).fillRect(192, 190, 160, 12);
    g.fillStyle(0xc9a54a).fillRect(192, 200, 160, 2);
    const food: [number, number][] = [
      [204, 0xd4d8de],
      [232, 0xf2a6c4],
      [262, 0xe58a3a],
      [292, 0xc94a3a],
      [322, 0x9ad0e6],
    ];
    for (const [x, color] of food) {
      g.fillStyle(0xb8bcc2).fillEllipse(x + 6, 178, 18, 6);
      g.fillStyle(color).fillRect(x, 170, 12, 7);
      g.fillStyle(0xffffff, 0.6).fillRect(x + 2, 170, 3, 2);
    }
    for (const x of [222, 282, 342]) {
      g.fillStyle(0xf8f4e8).fillRect(x, 160, 2, 10);
      g.fillStyle(0xf2c94c).fillRect(x, 157, 2, 3);
    }
  }

  private spawn(name: string, look: Appearance, outfit: Parameters<typeof ensureCharacterTexture>[3], x: number, y: number, dir: "up" | "down" | "left" | "right"): Actor {
    const key = ensureCharacterTexture(this, `train-${name}`, look, outfit);
    const sprite = this.add.sprite(x, y, key, standFrame(dir)).setOrigin(0.5, 1).setScale(SCALE).setDepth(y);
    return { sprite, key };
  }

  /** The car jolts a pixel now and then; the dialogue box is pinned to the camera and stays still. */
  private rumble(rng: Rng) {
    this.time.addEvent({
      delay: 160,
      loop: true,
      callback: () => {
        const cam = this.cameras.main;
        cam.scrollY = cam.scrollY === 0 && rng.chance(0.3) ? 1 : 0;
      },
    });
  }

  private async walk(actor: Actor, x: number, y: number, speed = 70) {
    const dir = x < actor.sprite.x ? "left" : x > actor.sprite.x ? "right" : y < actor.sprite.y ? "up" : "down";
    animateCharacter(actor.sprite, actor.key, dir, true);
    await tweenTo(this, { targets: actor.sprite, x, y, duration: (Math.hypot(x - actor.sprite.x, y - actor.sprite.y) / speed) * 1000, onUpdate: () => actor.sprite.setDepth(actor.sprite.y) });
    animateCharacter(actor.sprite, actor.key, dir, false);
  }

  private async play(tribute: Actor, escort: Actor, mentor: Actor) {
    const start = this.time.now;
    const { district } = this.d.player;
    await wait(this, 500);
    await this.dialogue.say("", `The Capitol train carries you out of District ${district}.`, 900);
    void this.walk(escort, 300, 240, 110).then(() => escort.sprite.setFrame(standFrame("left")));
    await this.dialogue.say(this.d.escort.name, "Now this is more like it! Eat up, darling. It's all yours until we arrive.", 900);
    await this.dialogue.say(this.d.mentor.name, this.d.mentor.advice, 900);
    this.dialogue.setVisible(false);
    await wait(this, Math.max(0, CAPITOL_AT_MS - (this.time.now - start)));

    void this.walk(tribute, 104, 236).then(() => tribute.sprite.setFrame(standFrame("up")));
    escort.sprite.setFrame(standFrame("up"));
    mentor.sprite.setFrame(standFrame("up"));
    await this.dialogue.say("", "Then the mountains part, and the Capitol glitters across the lake.", 1000);
    this.dialogue.setVisible(false);
    await wait(this, Math.max(0, JOURNEY_MS - (this.time.now - start)));
    this.cameras.main.fadeOut(600, 0, 0, 0);
    await wait(this, 650);
    this.game.events.emit("train-complete");
  }
}
