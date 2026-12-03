import type { Appearance } from "@/content/appearance";
import { shade } from "@/game/render/pixel-buffer";
import { OUTLINE } from "@/game/render/tribute-sprite";
import { Rng } from "@/game/sim/rng";
import type { CrowdMood } from "./crowd-reaction";

/** Low-res stage drawn 1:1 and scaled up with nearest-neighbour, like the other scenes. */
export const STAGE_SIZE = { width: 320, height: 180 } as const;
const STAGE_LIP_Y = 118;

export type StageCtx = Pick<CanvasRenderingContext2D, "fillStyle" | "fillRect" | "globalAlpha">;

export const CAESAR_APPEARANCE: Appearance = {
  bodyType: "a",
  build: "average",
  height: "average",
  face: "round",
  hairStyle: "short",
  skinTone: "#f6d7c0",
  hairColor: "#1c1714",
  eyeColor: "#2b2b36",
  outfitColor: "#4b5a75",
};
const CAESAR_HAIR = "#3b6fd6";
const CAESAR_SUIT = "#1e2a6b";

// Capitol fashion: loud hair and clothes, powdered or dyed skin.
const CAPITOL_HAIR = ["#ff5fb3", "#3fe0d0", "#b6f03c", "#ffcf3a", "#a45cff", "#ff7a2f", "#f4f1ea", "#4fa3ff"];
const CAPITOL_CLOTHES = ["#d6336c", "#1fb5a5", "#7a3cd6", "#e8a92b", "#e85d9a", "#2b6fd6", "#9fd63a", "#f2f2f2", "#c2185b"];
const CAPITOL_SKIN = ["#f6d7c0", "#eac0a0", "#d9a37e", "#a26a45", "#5f3a22", "#e8c6e8", "#c8e6f0", "#f0e0a8"];

export type AudienceMember = {
  x: number;
  y: number;
  /** Pixel size: back rows draw at 1, front rows at 2. */
  u: number;
  row: number;
  skin: string;
  hair: string;
  clothes: string;
  /** Tall Capitol hairdo, in units. */
  hairHeight: number;
  /** 0–1. A member joins a reaction when this is below the reaction level, so louder means more of the hall. */
  eagerness: number;
  phase: number;
};

const ROWS: { y: number; u: number; spacing: number }[] = [
  { y: 30, u: 1, spacing: 7 },
  { y: 38, u: 1, spacing: 7 },
  { y: 46, u: 1, spacing: 7 },
  { y: 54, u: 1, spacing: 7 },
  { y: 62, u: 1, spacing: 7 },
  { y: 76, u: 2, spacing: 12 },
  { y: 90, u: 2, spacing: 12 },
  { y: 104, u: 2, spacing: 12 },
  { y: 118, u: 2, spacing: 12 },
];
const AISLES = [80, 240];

export function layoutAudience(seed: number): AudienceMember[] {
  const rng = new Rng(seed);
  const members: AudienceMember[] = [];
  ROWS.forEach(({ y, u, spacing }, row) => {
    const offset = row % 2 ? spacing / 2 : 0;
    for (let x = 3 * u + 2 + offset; x < STAGE_SIZE.width - 4 * u - 1; x += spacing) {
      if (AISLES.some((a) => Math.abs(x - a) < 4 * u)) continue;
      members.push({
        x: Math.round(x + rng.range(-1, 1)),
        y,
        u,
        row,
        skin: rng.pick(CAPITOL_SKIN),
        hair: rng.pick(CAPITOL_HAIR),
        clothes: rng.pick(CAPITOL_CLOTHES),
        hairHeight: rng.chance(0.3) ? rng.int(2, 3) : 1,
        eagerness: rng.next(),
        phase: rng.next() * Math.PI * 2,
      });
    }
  });
  return members;
}

/** How loud a reaction is `elapsedMs` after it starts: swells, holds, then settles to a murmur. */
export function reactionLevel(intensity: number, elapsedMs: number): number {
  if (elapsedMs < 0) return 0;
  const rise = Math.min(1, elapsedMs / 300);
  const settle = elapsedMs < 5000 ? 1 : elapsedMs < 7000 ? 1 - ((elapsedMs - 5000) / 2000) * 0.65 : 0.35;
  return intensity * rise * settle;
}

export type Pose = {
  arms: "down" | "up" | "face" | "belly" | "thumbs" | "wave";
  dx: number;
  dy: number;
  mouth: "closed" | "open" | "o";
};

const IDLE: Pose = { arms: "down", dx: 0, dy: 0, mouth: "closed" };

export function memberPose(m: AudienceMember, mood: CrowdMood | null, level: number, t: number): Pose {
  const beat = t / 1000;
  const joined = mood !== null && m.eagerness < level;
  if (!joined) {
    // A few fans wave at the stage between answers; nobody moves while the hall is silent.
    if (mood !== "silence" && m.eagerness > 0.96) return { ...IDLE, arms: "wave", dy: Math.sin(beat * 3 + m.phase) > 0 ? -1 : 0 };
    return IDLE;
  }
  const big = level > 0.6;
  switch (mood) {
    case "cheer": {
      const bounce = Math.sin(beat * (8 + level * 6) + m.phase);
      return { arms: "up", dx: 0, dy: bounce > 0 ? -(big ? 2 : 1) : 0, mouth: "open" };
    }
    case "laugh": {
      const shake = Math.sin(beat * 18 + m.phase);
      return { arms: "belly", dx: shake > 0.3 ? 1 : shake < -0.3 ? -1 : 0, dy: big && Math.sin(beat * 4 + m.phase) > 0.5 ? -1 : 0, mouth: "open" };
    }
    case "gasp":
      return { arms: "face", dx: 0, dy: -1, mouth: "o" };
    case "boo": {
      const shake = Math.sin(beat * 10 + m.phase);
      return { arms: "thumbs", dx: 0, dy: shake > 0.6 ? -1 : 0, mouth: "o" };
    }
    case "silence":
      return { ...IDLE };
    default:
      return IDLE;
  }
}

export type StageFrame = {
  t: number;
  members: AudienceMember[];
  tribute: Appearance;
  mood: CrowdMood | null;
  /** Current reaction level from `reactionLevel`. */
  level: number;
  speaker: "caesar" | "tribute" | null;
};

export function drawStage(ctx: StageCtx, f: StageFrame): void {
  const { height } = STAGE_SIZE;
  const rect = (x: number, y: number, w: number, h: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  };
  const alpha = (a: number, draw: () => void) => {
    ctx.globalAlpha = a;
    draw();
    ctx.globalAlpha = 1;
  };

  drawHall(rect, f.t);
  for (const m of f.members) drawMember(rect, m, memberPose(m, f.mood, f.level, f.t));
  drawCrowdEffects(rect, alpha, f);
  drawStageFloor(rect, alpha);

  const caesarX = 108 + (f.speaker === "tribute" ? 2 : 0);
  const tributeX = 214;
  const talking = (who: "caesar" | "tribute") => f.speaker === who && Math.sin(f.t / 110) > 0;
  drawChair(rect, caesarX);
  drawChair(rect, tributeX);
  drawBackFigure(rect, caesarX, {
    appearance: CAESAR_APPEARANCE,
    hair: CAESAR_HAIR,
    suit: CAESAR_SUIT,
    sparkle: f.t,
    gesture: talking("caesar") ? "left" : null,
  });
  drawBackFigure(rect, tributeX, {
    appearance: f.tribute,
    hair: f.tribute.hairColor,
    suit: shade(f.tribute.outfitColor, -0.1),
    trim: "#c9a54a",
    gesture: f.mood === "cheer" && f.level > 0.5 ? "wave" : talking("tribute") ? "right" : null,
    nod: talking("tribute") ? 1 : 0,
  });

  // Spotlights on the two chairs, falling from the rig above the camera.
  alpha(0.1 + (f.mood === "silence" ? 0.06 : 0), () => {
    for (const x of [caesarX, tributeX]) for (let y = 0; y < height; y += 4) rect(x - 18 - y / 10, y, 36 + y / 5, 4, "#fff4d0");
  });
}

type Rect = (x: number, y: number, w: number, h: number, c: string) => void;
type Alpha = (a: number, draw: () => void) => void;

function drawHall(rect: Rect, t: number) {
  const { width } = STAGE_SIZE;
  rect(0, 0, width, STAGE_LIP_Y, "#1b1630");
  // Ceiling rig with blinking lights and Capitol bunting.
  rect(0, 0, width, 10, "#120e22");
  for (let x = 6; x < width; x += 16) {
    const on = Math.floor(t / 400 + x / 16) % 5 !== 0;
    rect(x, 3, 4, 3, on ? "#ffe9a8" : "#6b5a3a");
  }
  for (let x = 0; x < width; x += 20) {
    rect(x, 10, 20, 2, "#c2185b");
    rect(x + 4, 12, 12, 2, "#c2185b");
    rect(x + 8, 14, 4, 2, "#e8a92b");
  }
  // Giant screens either side of the upper tier.
  for (const x of [10, 262]) {
    rect(x, 17, 48, 10, "#0b0a14");
    rect(x + 1, 18, 46, 8, Math.floor(t / 700) % 2 ? "#2b6fd6" : "#7a3cd6");
    rect(x + 4, 20, 40, 1, "#f4f1ea");
    rect(x + 4, 23, 24, 1, "#f4f1ea");
  }
  // Tiered seating: each riser a little lighter than the one behind it.
  ROWS.forEach(({ y, u }, i) => {
    const top = y - 6 * u;
    rect(0, top + 6 * u, width, 2 * u, shade("#3a1a3a", i * 0.04));
    rect(0, top + 8 * u, width, 6 * u, shade("#2a1030", i * 0.03));
  });
  for (const a of AISLES) {
    for (let y = 22; y < STAGE_LIP_Y; y += 3) rect(a - 3 - (y - 22) / 14, y, 6 + (y - 22) / 7, 1, y % 6 ? "#5a3a52" : "#c9a54a");
  }
}

function drawMember(rect: Rect, m: AudienceMember, pose: Pose) {
  const u = m.u;
  const x = m.x + pose.dx * u;
  const y = m.y + pose.dy * u;
  const r = (dx: number, dy: number, w: number, h: number, c: string) => rect(x + dx * u, y + dy * u, w * u, h * u, c);
  // Body (seat back hides the rest), then head and hair.
  r(-2, -4, 5, 5, m.clothes);
  r(2, -4, 1, 5, shade(m.clothes, -0.25));
  r(-1, -8, 3, 4, m.skin);
  r(-1, -8 - m.hairHeight, 3, m.hairHeight, m.hair);
  if (m.hairHeight > 1) r(0, -9 - m.hairHeight, 1, 1, shade(m.hair, 0.3));
  // Faces turn toward the stage (the camera), so they show eyes and a mouth.
  if (u > 1) {
    r(-1, -6, 1, 1, OUTLINE);
    r(1, -6, 1, 1, OUTLINE);
  }
  if (pose.mouth !== "closed") r(0, -5, 1, 1, pose.mouth === "o" ? "#2a0f1a" : "#9c2b3a");
  const arm = shade(m.clothes, -0.1);
  switch (pose.arms) {
    case "up":
      r(-3, -10, 1, 6, arm);
      r(3, -10, 1, 6, arm);
      r(-3, -11, 1, 1, m.skin);
      r(3, -11, 1, 1, m.skin);
      break;
    case "wave":
      r(3, -10, 1, 6, arm);
      r(3, -11, 1, 1, m.skin);
      break;
    case "face":
      r(-2, -7, 1, 3, m.skin);
      r(2, -7, 1, 3, m.skin);
      break;
    case "belly":
      r(-2, -2, 5, 1, m.skin);
      break;
    case "thumbs":
      r(-4, -3, 2, 1, arm);
      r(3, -3, 2, 1, arm);
      r(-4, -2, 1, 2, m.skin);
      r(4, -2, 1, 2, m.skin);
      break;
    case "down":
      break;
  }
}

function drawCrowdEffects(rect: Rect, alpha: Alpha, f: StageFrame) {
  const { width } = STAGE_SIZE;
  const rng = new Rng(Math.floor(f.t / 120));
  if (f.mood === "cheer") {
    // Camera flashes and confetti, more of both the louder the cheer.
    const flashes = Math.round(f.level * 14);
    for (let i = 0; i < flashes; i++) {
      const x = rng.int(4, width - 4);
      const y = rng.int(20, STAGE_LIP_Y - 10);
      rect(x - 1, y, 3, 1, "#ffffff");
      rect(x, y - 1, 1, 3, "#ffffff");
    }
    if (f.level > 0.45) {
      const pieces = Math.round(f.level * 60);
      const fall = new Rng(7);
      for (let i = 0; i < pieces; i++) {
        const x = ((fall.int(0, width) + Math.sin(f.t / 300 + i) * 3 + width) | 0) % width;
        const y = (fall.int(0, 200) + f.t / (18 - fall.int(0, 6))) % (STAGE_LIP_Y + 10);
        rect(x, y, 2, 1, fall.pick(CAPITOL_HAIR));
      }
    }
  } else if (f.mood === "boo") {
    alpha(0.12 + f.level * 0.22, () => rect(0, 16, width, STAGE_LIP_Y - 16, "#c0182a"));
    // Thrown programs arcing toward the stage.
    const throws = Math.round(f.level * 6);
    for (let i = 0; i < throws; i++) {
      const p = ((f.t / 900 + i / throws) % 1 + 1) % 1;
      const x = 30 + ((i * 53) % 260);
      const y = 60 + p * 60 - Math.sin(p * Math.PI) * 30;
      rect(x + p * 10, y, 3, 2, i % 2 ? "#f2f2f2" : "#e8a92b");
    }
  } else if (f.mood === "silence") {
    alpha(0.25 + f.level * 0.35, () => rect(0, 0, width, STAGE_LIP_Y, "#05040c"));
  } else if (f.mood === "gasp") {
    alpha(0.08 + f.level * 0.12, () => rect(0, 16, width, STAGE_LIP_Y - 16, "#ffffff"));
  } else if (f.mood === "laugh") {
    alpha(0.06 + f.level * 0.1, () => rect(0, 16, width, STAGE_LIP_Y - 16, "#ffcf3a"));
  }
}

function drawStageFloor(rect: Rect, alpha: Alpha) {
  const { width, height } = STAGE_SIZE;
  // Footlights along the lip, then the polished stage floor running toward the camera.
  rect(0, STAGE_LIP_Y, width, 3, "#c9a54a");
  for (let x = 4; x < width; x += 12) rect(x, STAGE_LIP_Y + 3, 6, 2, "#ffe9a8");
  rect(0, STAGE_LIP_Y + 5, width, height - STAGE_LIP_Y - 5, "#2c2a44");
  for (let y = STAGE_LIP_Y + 8; y < height; y += 6) rect(0, y, width, 1, "#3a3858");
  alpha(0.2, () => {
    for (let x = 0; x < width; x += 24) rect(x + 6, STAGE_LIP_Y + 6, 8, height - STAGE_LIP_Y, "#5a5880");
  });
}

function drawChair(rect: Rect, cx: number) {
  const top = 150;
  rect(cx - 30, top + 6, 60, 30, OUTLINE);
  rect(cx - 29, top + 7, 58, 30, "#8e2b2b");
  rect(cx - 29, top + 7, 58, 2, "#c9a54a");
  for (let x = cx - 24; x < cx + 26; x += 10) rect(x, top + 14, 2, 2, "#c9a54a");
  rect(cx + 22, top + 9, 6, 30, "#6b1f24");
}

/**
 * Caesar or the tribute seen from behind, cut off by the bottom of the frame: the back of the head,
 * shoulders, and the top of the chair hide everything else.
 */
function drawBackFigure(
  rect: Rect,
  cx: number,
  o: {
    appearance: Appearance;
    hair: string;
    suit: string;
    trim?: string;
    sparkle?: number;
    gesture: "left" | "right" | "wave" | null;
    nod?: number;
  },
) {
  const a = o.appearance;
  const headTop = 108 + ({ short: 4, average: 0, tall: -4 }[a.height] ?? 0) + (o.nod ?? 0);
  const shoulderHW = { slight: 20, average: 23, sturdy: 26 }[a.build] ?? 23;
  const headHW = 9;
  const skin = a.skinTone;
  const suitShadow = shade(o.suit, -0.25);
  const hair = o.hair;
  const hairShadow = shade(hair, -0.3);
  const hairLight = shade(hair, 0.25);
  const neckY = headTop + 20;
  const torsoTop = neckY + 4;

  // Raised arm for a gesture or a wave, drawn behind the shoulder.
  if (o.gesture) {
    const side = o.gesture === "left" ? -1 : 1;
    const ax = cx + side * (shoulderHW - 2);
    const handY = o.gesture === "wave" ? headTop - 6 : torsoTop - 6;
    rect(ax - 3 + (side > 0 ? 0 : -2), handY + 6, 7, torsoTop + 10 - handY - 6, OUTLINE);
    rect(ax - 2 + (side > 0 ? 0 : -2), handY + 6, 5, torsoTop + 10 - handY - 6, o.suit);
    rect(ax - 2 + (side > 0 ? 0 : -2), handY, 5, 6, skin);
  }

  // Shoulders and back, tapering down into the chair.
  for (let y = torsoTop; y < STAGE_SIZE.height; y++) {
    const t = Math.min(1, (y - torsoTop) / 8);
    const hw = Math.round(shoulderHW - 6 + t * 6 - Math.max(0, y - torsoTop - 14) / 4);
    rect(cx - hw - 1, y, hw * 2 + 2, 1, OUTLINE);
    rect(cx - hw, y, hw * 2, 1, o.suit);
    rect(cx + hw - 5, y, 5, 1, suitShadow);
    rect(cx - 1, y, 1, 1, suitShadow);
  }
  if (o.trim) {
    rect(cx - shoulderHW + 2, torsoTop + 3, 3, 30, o.trim);
    rect(cx + shoulderHW - 5, torsoTop + 3, 3, 30, o.trim);
  }
  if (o.sparkle !== undefined) {
    const rng = new Rng(Math.floor(o.sparkle / 180));
    for (let i = 0; i < 6; i++) rect(cx + rng.int(-shoulderHW + 3, shoulderHW - 4), torsoTop + rng.int(2, 26), 1, 1, "#cfe0ff");
  }
  // Collar and neck.
  rect(cx - 6, neckY + 2, 12, 3, "#f2f2f2");
  rect(cx - 4, neckY - 1, 8, 4, shade(skin, -0.15));

  // Back of the head: ears show at the sides, hair covers the rest.
  rect(cx - headHW - 1, headTop, headHW * 2 + 2, 21, OUTLINE);
  rect(cx - headHW, headTop + 1, headHW * 2, 19, skin);
  rect(cx - headHW - 2, headTop + 8, 2, 5, shade(skin, -0.18));
  rect(cx + headHW, headTop + 8, 2, 5, shade(skin, -0.18));
  const hairBottom = a.hairStyle === "buzz" ? headTop + 14 : headTop + 17;
  const hairColor = a.hairStyle === "buzz" ? shade(hair, 0.1) : hair;
  rect(cx - headHW - 1, headTop - 2, headHW * 2 + 2, 3, OUTLINE);
  rect(cx - headHW, headTop - 1, headHW * 2, hairBottom - headTop + 1, hairColor);
  rect(cx + headHW - 4, headTop + 1, 4, hairBottom - headTop - 1, hairShadow);
  rect(cx - headHW + 2, headTop + 1, 5, 1, hairLight);
  rect(cx - headHW + 1, headTop + 2, 3, 1, hairLight);

  switch (a.hairStyle) {
    case "long":
      rect(cx - headHW - 1, hairBottom, headHW * 2 + 2, 20, OUTLINE);
      rect(cx - headHW, hairBottom, headHW * 2, 19, hair);
      rect(cx + headHW - 4, hairBottom, 4, 19, hairShadow);
      break;
    case "ponytail":
      rect(cx - 3, hairBottom - 2, 6, 16, OUTLINE);
      rect(cx - 2, hairBottom - 2, 4, 15, hair);
      rect(cx - 3, hairBottom - 3, 6, 2, "#8e2b2b");
      break;
    case "braid":
      for (let y = hairBottom; y < hairBottom + 22; y += 3) {
        rect(cx - 3, y, 6, 3, OUTLINE);
        rect(cx - 2 + ((y / 3) % 2 ? 0 : 1), y, 3, 2, y % 2 ? hair : hairShadow);
      }
      rect(cx - 2, hairBottom + 22, 4, 2, "#7a3b2e");
      break;
    case "bun":
      rect(cx - 5, headTop - 8, 10, 8, OUTLINE);
      rect(cx - 4, headTop - 7, 8, 6, hair);
      rect(cx + 1, headTop - 6, 3, 4, hairShadow);
      break;
    case "curly":
      for (let y = headTop - 2; y < hairBottom + 2; y += 3) {
        rect(cx - headHW - 2, y, 2, 2, hair);
        rect(cx + headHW, y, 2, 2, hairShadow);
      }
      for (let x = cx - headHW; x < cx + headHW; x += 3) rect(x, headTop - 3, 2, 1, hair);
      break;
    case "messy":
      for (let x = cx - headHW + 1; x < cx + headHW; x += 3) rect(x, headTop - 3, 2, 2, hair);
      for (let x = cx - headHW + 2; x < cx + headHW - 1; x += 4) rect(x, hairBottom, 2, 2, hairShadow);
      break;
    default:
      break;
  }
}
