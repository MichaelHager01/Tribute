import type * as Phaser from "phaser";
import type { Appearance } from "@/content/appearance";
import { paintBuffer } from "./pixel-buffer";
import { DIRECTIONS, type Direction, FRAMES_PER_DIRECTION, type Outfit, OVERWORLD_SIZE, renderOverworldSheet } from "./tribute-sprite";

/** Builds (once) a 12-frame character texture plus walk animations for each direction. */
export function ensureCharacterTexture(scene: Phaser.Scene, key: string, appearance: Appearance, outfit: Outfit): string {
  if (scene.textures.exists(key)) return key;
  const sheet = renderOverworldSheet(appearance, outfit);
  const tex = scene.textures.createCanvas(key, sheet.width, sheet.height);
  if (!tex) throw new Error(`Could not create texture ${key}`);
  paintBuffer(tex.getContext(), sheet, 1);
  for (let i = 0; i < DIRECTIONS.length * FRAMES_PER_DIRECTION; i++) {
    tex.add(i, 0, i * OVERWORLD_SIZE.width, 0, OVERWORLD_SIZE.width, OVERWORLD_SIZE.height);
  }
  tex.refresh();
  DIRECTIONS.forEach((dir, d) => {
    scene.anims.create({
      key: walkAnim(key, dir),
      frames: [1, 0, 2, 0].map((f) => ({ key, frame: d * FRAMES_PER_DIRECTION + f })),
      frameRate: 8,
      repeat: -1,
    });
  });
  return key;
}

export function walkAnim(key: string, dir: Direction): string {
  return `${key}-walk-${dir}`;
}

export function standFrame(dir: Direction): number {
  return DIRECTIONS.indexOf(dir) * FRAMES_PER_DIRECTION;
}

/** Sets a character sprite walking in a direction, or standing still facing it. */
export function animateCharacter(sprite: Phaser.GameObjects.Sprite, key: string, dir: Direction, moving: boolean): void {
  if (moving) {
    const anim = walkAnim(key, dir);
    if (sprite.anims.currentAnim?.key !== anim || !sprite.anims.isPlaying) sprite.play(anim, true);
  } else {
    sprite.stop();
    sprite.setFrame(standFrame(dir));
  }
}

export function facing(dx: number, dy: number, fallback: Direction = "down"): Direction {
  if (dx === 0 && dy === 0) return fallback;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? "left" : "right";
  return dy < 0 ? "up" : "down";
}
