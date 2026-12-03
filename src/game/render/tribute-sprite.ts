import type { Appearance } from "@/content/appearance";
import { PixelBuffer, shade } from "./pixel-buffer";

export const OUTLINE = "#1d1621";
const MOUTH = "#9c4a4a";
const SHOES = "#2a211c";
const DEFAULT_PANTS = "#4a3f38";

export type Outfit = {
  shirt: string;
  pants?: string;
  trim?: string;
  /** Long robe over the legs (Gamemakers). */
  robe?: boolean;
  /** Helmet colour that replaces the hair (Peacekeepers). */
  helmet?: string;
};

export function reapingOutfit(appearance: Appearance): Outfit {
  return { shirt: appearance.outfitColor, pants: DEFAULT_PANTS };
}

// ---------------------------------------------------------------------------------------------
// Front-facing portrait (creator view), 40 x 64.
// ---------------------------------------------------------------------------------------------

export const PORTRAIT_SIZE = { width: 40, height: 64 } as const;

const FACE_INSETS: Record<Appearance["face"], { hw: number; top: number[]; bottom: number[] }> = {
  round: { hw: 6, top: [3, 1, 1], bottom: [1, 1, 2, 3] },
  oval: { hw: 5, top: [2, 1], bottom: [1, 1, 2, 3] },
  square: { hw: 6, top: [1], bottom: [1, 1] },
  angular: { hw: 6, top: [2, 1], bottom: [1, 2, 3, 4] },
};

export function renderPortrait(a: Appearance, outfit: Outfit = reapingOutfit(a)): PixelBuffer {
  const b = new PixelBuffer(PORTRAIT_SIZE.width, PORTRAIT_SIZE.height);
  const cx = 20;
  const skin = a.skinTone;
  const skinShadow = shade(skin, -0.18);
  const hair = a.hairColor;
  const hairShadow = shade(hair, -0.3);
  const hairLight = shade(hair, 0.25);
  const shirt = outfit.shirt;
  const shirtShadow = shade(shirt, -0.22);
  const pants = outfit.pants ?? DEFAULT_PANTS;

  const legLen = { short: 14, average: 16, tall: 18 }[a.height];
  const torsoLen = { short: 13, average: 14, tall: 15 }[a.height];
  const shoulderHW = { slight: 6, average: 7, sturdy: 8 }[a.build];
  const baseWaist = { slight: 5, average: 6, sturdy: 7 }[a.build];
  const waistHW = a.bodyType === "b" ? baseWaist - 1 : baseWaist;
  const hipHW = a.bodyType === "b" ? baseWaist + 1 : baseWaist;
  const armW = a.build === "sturdy" ? 3 : 2;

  const feetY = 61;
  const legTop = feetY - legLen;
  const torsoTop = legTop - torsoLen;
  const neckTop = torsoTop - 2;
  const face = FACE_INSETS[a.face];
  const headH = 13;
  const headTop = neckTop - headH;

  // Hair that falls behind the body.
  if (a.hairStyle === "long") {
    for (let y = headTop + 4; y < torsoTop + 9; y++) b.span(cx, y, face.hw + 1, y > torsoTop + 6 ? hairShadow : hair);
  }
  if (a.hairStyle === "ponytail") {
    for (let y = headTop + 3; y < headTop + 12; y++) b.span(cx + face.hw + 1, y, 1, y % 3 === 0 ? hairShadow : hair);
  }

  // Legs and shoes.
  for (let y = legTop; y < legTop + 3; y++) b.span(cx, y, hipHW, pants);
  for (let y = legTop + 3; y < feetY; y++) {
    for (let x = cx - hipHW; x < cx - 1; x++) b.set(x, y, pants);
    for (let x = cx + 1; x < cx + hipHW; x++) b.set(x, y, x === cx + hipHW - 1 ? shade(pants, -0.2) : pants);
  }
  b.rect(cx - hipHW - 1, feetY, hipHW, 2, SHOES);
  b.rect(cx + 1, feetY, hipHW, 2, SHOES);

  // Torso: shoulders taper to the waist, then out to the hips.
  for (let i = 0; i < torsoLen; i++) {
    const y = torsoTop + i;
    const t = i / (torsoLen - 1);
    let hw: number;
    if (i === 0) hw = shoulderHW - 1;
    else if (t < 0.6) hw = Math.round(shoulderHW + (waistHW - shoulderHW) * (t / 0.6));
    else hw = Math.round(waistHW + (hipHW - waistHW) * ((t - 0.6) / 0.4));
    b.span(cx, y, hw, shirt);
    b.set(cx + hw - 1, y, shirtShadow);
    b.set(cx + hw - 2, y, shirtShadow);
  }
  if (outfit.trim) for (let y = torsoTop + 1; y < legTop; y++) b.set(cx - shoulderHW + 1, y, outfit.trim);
  // Collar.
  b.set(cx - 1, torsoTop, skin);
  b.set(cx, torsoTop, skin);
  b.set(cx - 1, torsoTop + 1, skinShadow);
  b.set(cx, torsoTop + 1, skinShadow);

  // Arms: sleeve, forearm, hand.
  const armBottom = legTop + 4;
  for (let y = torsoTop + 1; y < armBottom; y++) {
    const sleeve = y < torsoTop + 1 + Math.floor(torsoLen / 2);
    const isHand = y >= armBottom - 2;
    const color = sleeve ? shirt : isHand ? skinShadow : skin;
    for (let i = 0; i < armW; i++) {
      b.set(cx - shoulderHW - armW + i, y, color);
      b.set(cx + shoulderHW + i, y, sleeve ? shirtShadow : color);
    }
  }

  // Neck.
  b.rect(cx - 2, neckTop, 4, 2, skinShadow);

  // Head with face-shape insets.
  for (let r = 0; r < headH; r++) {
    const fromBottom = headH - 1 - r;
    const inset =
      r < face.top.length ? face.top[r] : fromBottom < face.bottom.length ? face.bottom[face.bottom.length - 1 - fromBottom] : 0;
    const hw = face.hw - inset;
    b.span(cx, headTop + r, hw, skin);
    b.set(cx + hw - 1, headTop + r, skinShadow);
  }
  // Ears.
  b.set(cx - face.hw - 1, headTop + 6, skinShadow);
  b.set(cx + face.hw, headTop + 6, skinShadow);

  // Eyes, brows, nose, mouth.
  const eyeY = headTop + 7;
  const brow = shade(hair, -0.35);
  b.set(cx - 4, eyeY - 1, brow);
  b.set(cx - 3, eyeY - 1, brow);
  b.set(cx + 2, eyeY - 1, brow);
  b.set(cx + 3, eyeY - 1, brow);
  b.set(cx - 4, eyeY, "#f4f1ea");
  b.set(cx - 3, eyeY, a.eyeColor);
  b.set(cx - 4, eyeY + 1, "#f4f1ea");
  b.set(cx - 3, eyeY + 1, shade(a.eyeColor, -0.5));
  b.set(cx + 3, eyeY, "#f4f1ea");
  b.set(cx + 2, eyeY, a.eyeColor);
  b.set(cx + 3, eyeY + 1, "#f4f1ea");
  b.set(cx + 2, eyeY + 1, shade(a.eyeColor, -0.5));
  b.set(cx, eyeY + 2, skinShadow);
  b.set(cx - 1, eyeY + 4, MOUTH);
  b.set(cx, eyeY + 4, MOUTH);

  if (outfit.helmet) {
    for (let y = headTop - 2; y < headTop + 5; y++) b.span(cx, y, face.hw + 1, y === headTop + 4 ? shade(outfit.helmet, -0.2) : outfit.helmet);
  } else {
    drawPortraitHair(b, a, cx, headTop, face.hw, { hair, hairShadow, hairLight }, torsoTop);
  }

  b.outline(OUTLINE);
  return b;
}

function drawPortraitHair(
  b: PixelBuffer,
  a: Appearance,
  cx: number,
  headTop: number,
  hw: number,
  c: { hair: string; hairShadow: string; hairLight: string },
  torsoTop: number,
) {
  const cap = (fromY: number, toY: number, extra = 1) => {
    for (let y = fromY; y <= toY; y++) {
      const inset = y === fromY ? 2 : y === fromY + 1 ? 1 : 0;
      b.span(cx, y, hw + extra - inset, y === toY ? c.hairShadow : c.hair);
    }
  };
  const highlight = (y: number) => {
    b.set(cx - 3, y, c.hairLight);
    b.set(cx - 2, y, c.hairLight);
    b.set(cx - 1, y + 1, c.hairLight);
  };
  const sides = (toY: number, width = 1) => {
    for (let y = headTop + 2; y <= toY; y++) {
      for (let i = 0; i < width; i++) {
        b.set(cx - hw - 1 + i, y, c.hair);
        b.set(cx + hw - i, y, c.hairShadow);
      }
    }
  };

  switch (a.hairStyle) {
    case "buzz":
      cap(headTop - 1, headTop + 1, 0);
      break;
    case "short":
      cap(headTop - 2, headTop + 3);
      sides(headTop + 6);
      highlight(headTop - 1);
      break;
    case "messy":
      cap(headTop - 2, headTop + 3);
      for (let x = cx - hw; x < cx + hw; x += 2) b.set(x, headTop - 3, c.hair);
      for (let x = cx - hw + 1; x < cx + hw; x += 3) b.set(x, headTop + 4, c.hairShadow);
      sides(headTop + 5);
      highlight(headTop - 1);
      break;
    case "curly":
      cap(headTop - 3, headTop + 3, 2);
      for (let y = headTop - 2; y <= headTop + 9; y++) {
        b.set(cx - hw - 2, y, y % 2 ? c.hair : c.hairShadow);
        b.set(cx - hw - 1, y, c.hair);
        b.set(cx + hw, y, c.hairShadow);
        b.set(cx + hw + 1, y, y % 2 ? c.hairShadow : c.hair);
      }
      for (let x = cx - hw - 1; x < cx + hw + 1; x += 2) b.set(x, headTop - 4, c.hair);
      highlight(headTop - 2);
      break;
    case "ponytail":
      cap(headTop - 2, headTop + 2);
      sides(headTop + 5);
      b.rect(cx + hw, headTop + 1, 2, 2, c.hairShadow);
      highlight(headTop - 1);
      break;
    case "braid":
      cap(headTop - 2, headTop + 2);
      b.set(cx - 1, headTop - 1, c.hairShadow);
      b.set(cx - 1, headTop, c.hairShadow);
      sides(headTop + 6);
      for (let y = headTop + 7; y < torsoTop + 10; y++) {
        const x = cx - hw - 1 + ((y >> 1) % 2);
        b.set(x, y, y % 2 ? c.hair : c.hairShadow);
        b.set(x + 1, y, c.hair);
      }
      b.rect(cx - hw - 1, torsoTop + 10, 2, 1, "#7a3b2e");
      break;
    case "long":
      cap(headTop - 2, headTop + 3);
      sides(headTop + 15, 2);
      highlight(headTop - 1);
      break;
    case "bun":
      cap(headTop - 2, headTop + 2);
      sides(headTop + 4);
      for (let y = headTop - 6; y <= headTop - 3; y++) b.span(cx, y, y === headTop - 6 || y === headTop - 3 ? 2 : 3, y === headTop - 3 ? c.hairShadow : c.hair);
      break;
  }
}

// ---------------------------------------------------------------------------------------------
// Top-down overworld sprite (Reaping, Training Center, arena), 16 x 24, 4 directions x 3 frames.
// ---------------------------------------------------------------------------------------------

export const OVERWORLD_SIZE = { width: 16, height: 24 } as const;
export const DIRECTIONS = ["down", "left", "right", "up"] as const;
export type Direction = (typeof DIRECTIONS)[number];
export const FRAMES_PER_DIRECTION = 3;

const LONG_HAIR = new Set<Appearance["hairStyle"]>(["long", "braid", "ponytail"]);

export function renderOverworld(a: Appearance, outfit: Outfit, dir: Direction, frame: number): PixelBuffer {
  const b = new PixelBuffer(OVERWORLD_SIZE.width, OVERWORLD_SIZE.height);
  const cx = 8;
  const skin = a.skinTone;
  const skinShadow = shade(skin, -0.18);
  const hair = outfit.helmet ?? a.hairColor;
  const hairShadow = shade(hair, -0.3);
  const shirt = outfit.shirt;
  const shirtShadow = shade(shirt, -0.22);
  const pants = outfit.pants ?? DEFAULT_PANTS;
  const offset = { short: 1, average: 0, tall: -1 }[a.height];
  const legLen = { short: 3, average: 4, tall: 5 }[a.height];
  const bodyHW = a.build === "sturdy" ? 4 : 3;
  const side = dir === "left" || dir === "right";
  const flip = dir === "left";
  const px = (x: number, y: number, c: string) => b.set(flip ? 15 - x : x, y, c);

  const headTop = 3 + offset;
  const headBottom = headTop + 8;
  const bodyTop = headBottom + 1;
  const bodyBottom = bodyTop + 6;
  const legTop = bodyBottom + 1;
  const step = frame === 0 ? 0 : frame === 1 ? 1 : -1;

  // Legs.
  if (!outfit.robe) {
    for (let y = legTop; y < legTop + legLen; y++) {
      if (side) {
        px(cx - 2 + Math.max(0, step), y, pants);
        px(cx - 1 + Math.max(0, step), y, pants);
        px(cx + Math.min(0, step) + 1, y, shade(pants, -0.2));
        px(cx + Math.min(0, step) + 2, y, shade(pants, -0.2));
      } else {
        const leftShort = step === 1 && y === legTop + legLen - 1;
        const rightShort = step === -1 && y === legTop + legLen - 1;
        if (!leftShort) b.rect(cx - 3, y, 2, 1, pants);
        if (!rightShort) b.rect(cx + 1, y, 2, 1, shade(pants, -0.15));
      }
    }
    b.rect(side ? cx - 2 : cx - 3, legTop + legLen, side ? 5 : 2, 1, SHOES);
    if (!side) b.rect(cx + 1, legTop + legLen, 2, 1, SHOES);
  }

  // Body (robes run to the feet).
  const bodyEnd = outfit.robe ? legTop + legLen : bodyBottom;
  for (let y = bodyTop; y <= bodyEnd; y++) {
    const hw = side ? 2 : y === bodyTop ? bodyHW - 1 : bodyHW;
    for (let x = cx - hw; x < cx + hw; x++) px(x, y, x >= cx + hw - 1 ? shirtShadow : shirt);
  }
  if (outfit.trim) for (let y = bodyTop + 1; y <= bodyEnd; y++) px(side ? cx + 1 : cx - bodyHW, y, outfit.trim);

  // Arms swing opposite the legs.
  if (side) {
    for (let y = bodyTop + 1; y < bodyBottom; y++) px(cx - 1 + step, y, y > bodyBottom - 3 ? skin : shirtShadow);
  } else {
    for (let y = bodyTop + 1; y <= bodyBottom; y++) {
      const hand = y >= bodyBottom - 1;
      b.set(cx - bodyHW - 1, y + (step === -1 ? -1 : 0), hand ? skin : shirt);
      b.set(cx + bodyHW, y + (step === 1 ? -1 : 0), hand ? skinShadow : shirtShadow);
    }
  }

  // Head.
  for (let y = headTop; y <= headBottom; y++) {
    const inset = y === headTop || y === headBottom ? 1 : 0;
    for (let x = cx - 5 + inset; x < cx + 5 - inset; x++) px(x, y, x >= cx + 4 - inset ? skinShadow : skin);
  }

  // Hair / helmet.
  if (dir === "up") {
    for (let y = headTop - 1; y <= headBottom; y++) {
      const inset = y === headTop - 1 ? 2 : 0;
      for (let x = cx - 5 + inset; x < cx + 5 - inset; x++) b.set(x, y, y >= headBottom - 1 ? hairShadow : hair);
    }
    if (!outfit.helmet && LONG_HAIR.has(a.hairStyle)) b.rect(cx - 2, headBottom + 1, 4, a.hairStyle === "long" ? 5 : 4, hairShadow);
  } else {
    const capBottom = outfit.helmet ? headTop + 3 : a.hairStyle === "buzz" ? headTop + 1 : headTop + 2;
    for (let y = headTop - 1; y <= capBottom; y++) {
      const inset = y === headTop - 1 ? 2 : 0;
      for (let x = cx - 5 + inset; x < cx + 5 - inset; x++) px(x, y, y === capBottom ? hairShadow : hair);
    }
    if (!outfit.helmet) {
      if (side) {
        for (let y = capBottom; y < headTop + 6; y++) {
          px(cx - 5, y, hair);
          px(cx - 4, y, hairShadow);
        }
        if (LONG_HAIR.has(a.hairStyle)) for (let y = headTop + 6; y < headBottom + 4; y++) px(cx - 4, y, hairShadow);
      } else {
        if (a.hairStyle !== "buzz") for (let y = capBottom; y < headTop + 6; y++) {
          b.set(cx - 5, y, hair);
          b.set(cx + 4, y, hairShadow);
        }
        if (a.hairStyle === "long") for (let y = headTop + 6; y < headBottom + 4; y++) {
          b.set(cx - 5, y, hair);
          b.set(cx + 4, y, hairShadow);
        }
        if (a.hairStyle === "curly") for (let y = headTop; y < headBottom; y += 2) {
          b.set(cx - 6, y, hair);
          b.set(cx + 5, y, hairShadow);
        }
      }
      if (a.hairStyle === "bun") b.rect(cx - 2, headTop - 3, 4, 2, hair);
      if (a.hairStyle === "messy") for (let x = cx - 4; x < cx + 4; x += 2) px(x, headTop - 2, hair);
    }
    // Eyes and mouth.
    const eyeY = headTop + 5;
    if (side) {
      px(cx + 2, eyeY, OUTLINE);
      px(cx + 2, eyeY + 1, a.eyeColor);
      px(cx + 3, eyeY + 3, skinShadow);
    } else {
      b.set(cx - 3, eyeY, OUTLINE);
      b.set(cx - 3, eyeY + 1, a.eyeColor);
      b.set(cx + 2, eyeY, OUTLINE);
      b.set(cx + 2, eyeY + 1, a.eyeColor);
      b.set(cx - 1, eyeY + 3, MOUTH);
      b.set(cx, eyeY + 3, MOUTH);
    }
  }

  b.outline(OUTLINE);
  return b;
}

/** All 12 overworld frames laid out in one row: down 0-2, left 3-5, right 6-8, up 9-11. */
export function renderOverworldSheet(a: Appearance, outfit: Outfit): PixelBuffer {
  const { width, height } = OVERWORLD_SIZE;
  const sheet = new PixelBuffer(width * DIRECTIONS.length * FRAMES_PER_DIRECTION, height);
  DIRECTIONS.forEach((dir, d) => {
    for (let f = 0; f < FRAMES_PER_DIRECTION; f++) {
      const frame = renderOverworld(a, outfit, dir, f);
      const ox = (d * FRAMES_PER_DIRECTION + f) * width;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) sheet.set(ox + x, y, frame.get(x, y));
    }
  });
  return sheet;
}
