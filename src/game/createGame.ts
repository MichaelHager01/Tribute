import * as Phaser from "phaser";
import { ArenaScene } from "@/game/scenes/ArenaScene";
import { ReapingScene } from "@/game/scenes/ReapingScene";
import { TrainingScene } from "@/game/scenes/TrainingScene";
import { TrainScene } from "@/game/scenes/TrainScene";
import { VillageScene } from "@/game/scenes/VillageScene";

export const SCENES = {
  arena: { key: "Arena", scene: ArenaScene, size: { width: 640, height: 480 } },
  reaping: { key: "Reaping", scene: ReapingScene, size: { width: 480, height: 360 } },
  train: { key: "Train", scene: TrainScene, size: { width: 480, height: 320 } },
  training: { key: "Training", scene: TrainingScene, size: { width: 640, height: 480 } },
  village: { key: "Village", scene: VillageScene, size: { width: 480, height: 360 } },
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
    for (const event of ["reaping-complete", "train-complete", "dialogue-line", "station", "watch", "propose", "alliance-offer", "hud", "hud-message", "games-over", "cannon", "arena-preview", "mentor-over", "village-complete", "village-ready"]) {
      game.events.on(event, (payload?: unknown) => onEvent(event, payload));
    }
  }
  return game;
}
