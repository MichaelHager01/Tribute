import * as Phaser from "phaser";
import { TILE_SIZE } from "@/game/render/palette";
import { ArenaPlaceholderScene } from "@/game/scenes/ArenaPlaceholderScene";

/** Browser-only. Import dynamically from a client component, never from server code. */
export function createGame(parent: HTMLElement, seed: number): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: 40 * TILE_SIZE,
    height: 30 * TILE_SIZE,
    pixelArt: true,
    backgroundColor: "#101418",
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [],
  });
  game.scene.add("ArenaPlaceholder", ArenaPlaceholderScene, true, { seed });
  return game;
}
