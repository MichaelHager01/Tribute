/** Tiny indexed-pixel canvas used to compose 16-bit style sprites without the DOM. */
export class PixelBuffer {
  readonly data: (string | null)[];

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Array(width * height).fill(null);
  }

  get(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return null;
    return this.data[y * this.width + x];
  }

  set(x: number, y: number, color: string | null): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.data[y * this.width + x] = color;
  }

  rect(x: number, y: number, w: number, h: number, color: string): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, color);
  }

  /** Horizontal span centred on cx with half-width hw: covers cx-hw .. cx+hw-1. */
  span(cx: number, y: number, hw: number, color: string): void {
    for (let x = cx - hw; x < cx + hw; x++) this.set(x, y, color);
  }

  /** Adds a 1px outline around every filled pixel (GBA-style sprite edge). */
  outline(color: string): void {
    const add: number[] = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.get(x, y)) continue;
        if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) add.push(y * this.width + x);
      }
    }
    for (const i of add) this.data[i] = color;
  }

  filledCount(): number {
    return this.data.filter(Boolean).length;
  }
}

export type Ctx2D = Pick<CanvasRenderingContext2D, "fillStyle" | "fillRect">;

export function paintBuffer(ctx: Ctx2D, buf: PixelBuffer, scale = 1, ox = 0, oy = 0): void {
  for (let y = 0; y < buf.height; y++) {
    for (let x = 0; x < buf.width; x++) {
      const c = buf.data[y * buf.width + x];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
    }
  }
}

/** Lightens (amount > 0) or darkens (amount < 0) a #rrggbb colour. */
export function shade(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
    Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount)),
  );
  return `#${ch.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("")}`;
}
