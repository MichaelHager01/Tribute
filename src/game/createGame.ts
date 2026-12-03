import * as Phaser from "phaser";
import { TILE_SIZE } from "@/game/render/palette";
import { ArenaPlaceholderScene } from "@/game/scenes/ArenaPlaceholderScene";
import { ReapingScene } from "@/game/scenes/ReapingScene";
import { TrainingScene } from "@/game/scenes/TrainingScene";

export const SCENES = {
  arena: { key: "ArenaPlaceholder", scene: ArenaPlaceholderScene, size: { width: 40 * TILE_SIZE, height: 30 * TILE_SIZE } },
  reaping: { key: "Reaping", scene: ReapingScene, size: { width: 480, height: 360 } },
  training: { key: "Training", scene: TrainingScene, size: { width: 640, height: 480 } },
} as const;

export type SceneName = keyof typeof SCENES;

/** Browser-only. Import dynamically from a client component, never from server code. */
export function createGame(
  parent: HTMLElement,
  sceneName: SceneName,
  data: object,
  onEvent?: (event: string, payload?: unknown) => void,
): Phaser.Game {
  const { key, scene, size } = SCENES[sceneName];
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    ...size,
    pixelArt: true,
    backgroundColor: "#101418",
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [],
  });
  const fontFamily =
    getComputedStyle(document.documentElement).getPropertyValue("--font-press-start").trim() || "monospace";
  game.scene.add(key, scene, true, { fontFamily, ...data });
  if (onEvent) {
    for (const event of ["reaping-complete", "dialogue-line", "station", "hud", "games-over", "cannon"]) game.events.on(event, (payload?: unknown) => onEvent(event, payload));
  }
  return game;
}
