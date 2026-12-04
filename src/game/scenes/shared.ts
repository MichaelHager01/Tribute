import * as Phaser from "phaser";

export type TextStyle = Phaser.Types.GameObjects.Text.TextStyle;

/**
 * Press Start 2P is drawn on an 8px grid, so sizes must be multiples of 8. `resolution` must equal the
 * text's on-canvas scale (camera zoom × object scale): with `pixelArt` the texture is sampled
 * nearest-neighbour, so any extra resolution is thrown away unevenly and the strokes break up.
 */
export function pixelText(fontFamily: string, size = 8, color = "#1d1621", resolution = 1): TextStyle {
  return { fontFamily, fontSize: `${size}px`, color, lineSpacing: 4, resolution };
}

export type LabelOptions = {
  color?: string;
  size?: 8 | 16;
  /** "plate" puts the text on a dark backing plate (signs, name tags); "outline" strokes it (floating glyphs). */
  style?: "plate" | "outline";
  /** On-canvas scale; defaults to the camera's current zoom. */
  resolution?: number;
  /** Wraps onto centred lines no wider than this. */
  wrap?: number;
};

const INK = "#1d1621";

/** A world-space label that stays crisp at the camera zoom: signs, name tags, markers. */
export function worldLabel(
  scene: Phaser.Scene,
  fontFamily: string,
  x: number,
  y: number,
  text: string,
  { color = "#f8f4e8", size = 8, style = "plate", resolution, wrap }: LabelOptions = {},
): Phaser.GameObjects.Text {
  const res = Math.max(1, Math.round(resolution ?? scene.cameras.main.zoom));
  const label = scene.add.text(Math.round(x), Math.round(y), text, {
    ...pixelText(fontFamily, size, color, res),
    lineSpacing: 2,
    align: "center",
    ...(wrap ? { wordWrap: { width: wrap, useAdvancedWrap: true } } : {}),
  });
  if (style === "plate") label.setBackgroundColor(`${INK}eb`).setPadding(4, 3, 4, 3);
  else label.setStroke(INK, 3).setPadding(2, 2, 2, 2);
  return label;
}

/** GBA-style dialogue box pinned to the bottom of the camera. */
export class DialogueBox {
  private readonly box: Phaser.GameObjects.Graphics;
  private readonly speaker: Phaser.GameObjects.Text;
  private readonly body: Phaser.GameObjects.Text;
  private readonly hint: Phaser.GameObjects.Text;
  private timer?: Phaser.Time.TimerEvent;
  private skipRequested = false;

  constructor(
    private readonly scene: Phaser.Scene,
    fontFamily: string,
  ) {
    const { width, height } = scene.scale;
    const h = 64;
    const y = height - h - 6;
    this.box = scene.add.graphics().setScrollFactor(0).setDepth(1000);
    this.box.fillStyle(0x1d1621).fillRoundedRect(6, y, width - 12, h, 6);
    this.box.fillStyle(0xf8f4e8).fillRoundedRect(9, y + 3, width - 18, h - 6, 4);
    this.box.lineStyle(2, 0xc9a54a).strokeRoundedRect(12, y + 6, width - 24, h - 12, 3);
    this.speaker = scene.add.text(22, y + 12, "", pixelText(fontFamily, 8, "#8e2b2b")).setScrollFactor(0).setDepth(1001);
    this.body = scene.add
      .text(22, y + 26, "", { ...pixelText(fontFamily, 8), wordWrap: { width: width - 48 } })
      .setScrollFactor(0)
      .setDepth(1001);
    this.hint = scene.add.text(width - 28, y + h - 18, "▼", pixelText(fontFamily, 8, "#8e2b2b")).setScrollFactor(0).setDepth(1001);
    this.hint.setVisible(false);
    scene.tweens.add({ targets: this.hint, y: this.hint.y + 2, yoyo: true, repeat: -1, duration: 350 });
    scene.input.on("pointerdown", () => (this.skipRequested = true));
    scene.input.keyboard?.on("keydown-SPACE", () => (this.skipRequested = true));
    scene.input.keyboard?.on("keydown-ENTER", () => (this.skipRequested = true));
    this.setVisible(false);
  }

  setVisible(visible: boolean) {
    this.box.setVisible(visible);
    this.speaker.setVisible(visible);
    this.body.setVisible(visible);
    if (!visible) this.hint.setVisible(false);
  }

  /** Types a line out, then waits `holdMs` (or a click/space) before resolving. */
  say(speaker: string, text: string, holdMs = 1400): Promise<void> {
    this.setVisible(true);
    this.speaker.setText(speaker);
    this.body.setText("");
    this.skipRequested = false;
    this.hint.setVisible(false);
    return new Promise((resolve) => {
      let i = 0;
      this.timer?.remove();
      this.timer = this.scene.time.addEvent({
        delay: 28,
        loop: true,
        callback: () => {
          if (this.skipRequested) {
            i = text.length;
            this.skipRequested = false;
          } else i++;
          this.body.setText(text.slice(0, i));
          if (i >= text.length) {
            this.timer?.remove();
            this.hint.setVisible(true);
            this.scene.game.events.emit("dialogue-line", text);
            const started = this.scene.time.now;
            const wait = this.scene.time.addEvent({
              delay: 50,
              loop: true,
              callback: () => {
                if (this.skipRequested || this.scene.time.now - started >= holdMs) {
                  wait.remove();
                  this.skipRequested = false;
                  this.hint.setVisible(false);
                  resolve();
                }
              },
            });
          }
        },
      });
    });
  }
}

export function wait(scene: Phaser.Scene, ms: number): Promise<void> {
  return new Promise((resolve) => scene.time.delayedCall(ms, resolve));
}

export function tweenTo(scene: Phaser.Scene, config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
  return new Promise((resolve) => scene.tweens.add({ ...config, onComplete: () => resolve() }));
}
