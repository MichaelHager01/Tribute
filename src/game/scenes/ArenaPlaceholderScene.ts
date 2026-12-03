import * as Phaser from "phaser";
import { createInitialState, FixedStepLoop, type SimInput, type SimState, step } from "@/game/sim";
import { PALETTE, TILE_SIZE } from "@/game/render/palette";

/**
 * Milestone 1 placeholder. Draws the pure simulation state each frame and feeds keyboard input
 * into it; all game logic stays in src/game/sim.
 */
export class ArenaPlaceholderScene extends Phaser.Scene {
  private state!: SimState;
  private loop!: FixedStepLoop;
  private input_: SimInput = {};
  private gfx!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Text;
  private keys!: Record<"up" | "down" | "left" | "right" | "w" | "a" | "s" | "d", Phaser.Input.Keyboard.Key>;

  constructor() {
    super("ArenaPlaceholder");
  }

  create(data: { seed?: number }) {
    this.state = createInitialState(data.seed ?? 74);
    this.loop = new FixedStepLoop(() => {
      this.state = step(this.state, this.input_);
    });

    const { width, height } = this.state;
    const bg = this.add.graphics();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        bg.fillStyle((x + y) % 2 === 0 ? PALETTE.grassDark : PALETTE.grassLight);
        bg.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }
    bg.fillStyle(PALETTE.cornucopia);
    bg.fillTriangle(
      (width / 2 - 1.5) * TILE_SIZE,
      (height / 2 + 1) * TILE_SIZE,
      (width / 2 + 1.5) * TILE_SIZE,
      (height / 2 + 1) * TILE_SIZE,
      (width / 2) * TILE_SIZE,
      (height / 2 - 1.5) * TILE_SIZE,
    );

    this.gfx = this.add.graphics();
    this.hud = this.add
      .text(8, 8, "", { fontFamily: "monospace", fontSize: "12px", color: PALETTE.text, backgroundColor: "#000000aa" })
      .setPadding(4)
      .setScrollFactor(0);

    const kb = this.input.keyboard!;
    this.keys = {
      up: kb.addKey("UP"),
      down: kb.addKey("DOWN"),
      left: kb.addKey("LEFT"),
      right: kb.addKey("RIGHT"),
      w: kb.addKey("W"),
      a: kb.addKey("A"),
      s: kb.addKey("S"),
      d: kb.addKey("D"),
    };
  }

  update(_time: number, deltaMs: number) {
    const k = this.keys;
    this.input_ = {
      move: {
        x: (k.right.isDown || k.d.isDown ? 1 : 0) - (k.left.isDown || k.a.isDown ? 1 : 0),
        y: (k.down.isDown || k.s.isDown ? 1 : 0) - (k.up.isDown || k.w.isDown ? 1 : 0),
      },
    };
    this.loop.advance(deltaMs);
    this.draw();
  }

  private draw() {
    this.gfx.clear();
    for (const [i, t] of this.state.tributes.entries()) {
      if (!t.alive) continue;
      this.gfx.fillStyle(PALETTE.outline);
      this.gfx.fillCircle(t.pos.x * TILE_SIZE, t.pos.y * TILE_SIZE, 6);
      this.gfx.fillStyle(i === 0 ? PALETTE.player : PALETTE.tribute);
      this.gfx.fillCircle(t.pos.x * TILE_SIZE, t.pos.y * TILE_SIZE, 5);
    }
    this.hud.setText(`TRIBUTE  seed ${this.state.seed}  tick ${this.state.tick}\nWASD / arrows to move`);
  }
}
