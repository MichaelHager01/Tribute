import type { ArenaMap, BiomeId } from "@/game/sim/arena";
import { Tile } from "@/game/sim/arena";
import { Rng } from "@/game/sim/rng";
import { shade } from "./pixel-buffer";

type TreeStyle =
  | { kind: "canopy"; floor: string; dark: string; mids: string[]; hi: string; hi2: string }
  | { kind: "pine"; dark: string; mid: string; snow: string }
  | { kind: "cactus"; body: string; dark: string; hi: string }
  | { kind: "building"; roof: string; edge: string; hi: string; window: string; lit: string };

/** 16-bit colors for one biome. Tiles mean the same everywhere; only their look changes. */
type Palette = {
  ground: string;
  specks: [string, string];
  water: string;
  waterHi: string;
  beach: string;
  field: string;
  fieldStroke: string;
  rock: string;
  rockDark: string;
  rockHi: string;
  cave: string;
  caveDark: string;
  cover: string;
  coverDark: [string, string];
  coverLight: [string, string];
  tree: TreeStyle;
};

const PALETTES: Record<BiomeId, Palette> = {
  forest: {
    ground: "#5a8f3c",
    specks: ["#4b7d32", "#6ea34a"],
    water: "#3b7fc4",
    waterHi: "#6aa6e0",
    beach: "#d8c890",
    field: "#c9b45a",
    fieldStroke: "#a8923f",
    rock: "#7d7a74",
    rockDark: "#5f5c57",
    rockHi: "#9a968e",
    cave: "#3a3530",
    caveDark: "#2a2622",
    cover: "#4c8433",
    coverDark: ["#2f6224", "#3b7029"],
    coverLight: ["#76b04f", "#5f9a40"],
    tree: { kind: "canopy", floor: "#3b6b2c", dark: "#1f3f1c", mids: ["#2f5d2a", "#335f2c", "#2c5627"], hi: "#457f39", hi2: "#5f9c4c" },
  },
  pine: {
    ground: "#e4ebf0",
    specks: ["#cbd8e2", "#f7fbff"],
    water: "#8cbfd8",
    waterHi: "#d6eef8",
    beach: "#c5d3dc",
    field: "#6f8f6a",
    fieldStroke: "#4d6b4b",
    rock: "#8a8f96",
    rockDark: "#6a6f76",
    rockHi: "#b9c0c8",
    cave: "#3b4048",
    caveDark: "#2b3038",
    cover: "#86a38f",
    coverDark: ["#4f6d5c", "#5c7c68"],
    coverLight: ["#eef4f7", "#cfe0e6"],
    tree: { kind: "pine", dark: "#1d3a31", mid: "#2a5244", snow: "#f2f7fa" },
  },
  desert: {
    ground: "#e0bd86",
    specks: ["#cda66b", "#efd5a3"],
    water: "#3a9fb5",
    waterHi: "#8fd6e0",
    beach: "#c49e64",
    field: "#b89f5e",
    fieldStroke: "#8c773d",
    rock: "#b5774a",
    rockDark: "#8a5733",
    rockHi: "#d49b67",
    cave: "#4a2f22",
    caveDark: "#3a2319",
    cover: "#b9a463",
    coverDark: ["#7d7838", "#8f7f42"],
    coverLight: ["#c9c070", "#a8a45a"],
    tree: { kind: "cactus", body: "#4f8a3c", dark: "#2f5f24", hi: "#7fb35a" },
  },
  swamp: {
    ground: "#4f6b3a",
    specks: ["#3f5a2e", "#61804a"],
    water: "#3a5747",
    waterHi: "#5f7f66",
    beach: "#6b6b45",
    field: "#8a8f4a",
    fieldStroke: "#5f6630",
    rock: "#6b6a5f",
    rockDark: "#504f46",
    rockHi: "#87867a",
    cave: "#2c2a24",
    caveDark: "#1f1d19",
    cover: "#55703a",
    coverDark: ["#3a4f25", "#435a2b"],
    coverLight: ["#8a6a3a", "#6f8a45"],
    tree: { kind: "canopy", floor: "#33432a", dark: "#1d2a18", mids: ["#3a4a2a", "#41532e", "#36462a"], hi: "#56683a", hi2: "#76884a" },
  },
  jungle: {
    ground: "#3f8a3a",
    specks: ["#2f7330", "#57a34a"],
    water: "#2c97a0",
    waterHi: "#6fd0c8",
    beach: "#c8b47a",
    field: "#2f7a3a",
    fieldStroke: "#1f5a2a",
    rock: "#6f7a6a",
    rockDark: "#535d4f",
    rockHi: "#8f9a88",
    cave: "#2a302a",
    caveDark: "#1d221d",
    cover: "#2f7a34",
    coverDark: ["#1e5a24", "#246428"],
    coverLight: ["#6fc05a", "#55a84a"],
    tree: { kind: "canopy", floor: "#1d5a26", dark: "#103218", mids: ["#1f6a2a", "#237330", "#1a5f26"], hi: "#3f9a3a", hi2: "#6fc04f" },
  },
  city: {
    ground: "#8a8780",
    specks: ["#76736d", "#9d9a92"],
    water: "#4a6a7a",
    waterHi: "#7a9aa8",
    beach: "#6f6c66",
    field: "#7a8f4a",
    fieldStroke: "#56692f",
    rock: "#8f857a",
    rockDark: "#665e55",
    rockHi: "#aaa196",
    cave: "#2a2a2e",
    caveDark: "#1c1c20",
    cover: "#6f8a45",
    coverDark: ["#4a5f2c", "#556b33"],
    coverLight: ["#9ab35a", "#86a04e"],
    tree: { kind: "building", roof: "#5f5a63", edge: "#3e3a43", hi: "#7a747e", window: "#2a2730", lit: "#c9b26a" },
  },
};

/** Paints the whole arena onto a canvas in the game's 16-bit style, using the map's biome palette. */
/** The biome's water colour, for drawing swimmers low in the water. */
/** Leaf colors (dark, mid, light) of a biome's climbable trees, for drawing a tribute up in the canopy. */
export function canopyColors(biome: BiomeId): [string, string, string] {
  const t = PALETTES[biome].tree;
  if (t.kind === "canopy") return [t.dark, t.mids[0], t.hi];
  if (t.kind === "pine") return [t.dark, t.mid, t.snow];
  return ["#1f3f1c", "#2f5d2a", "#457f39"];
}

export function waterColor(biome: BiomeId): string {
  return PALETTES[biome].water;
}

export function paintArena(ctx: CanvasRenderingContext2D, map: ArenaMap, T: number) {
  const W = map.width;
  const H = map.height;
  const pal = PALETTES[map.biome];
  const rng = new Rng(7474);
  const tileAt = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? Tile.Tree : map.tiles[y * W + x]);
  const px = (x: number, y: number, w: number, h: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  const circle = (x: number, y: number, r: number, c: string) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };

  for (let ty = 0; ty < H; ty++) {
    for (let tx = 0; tx < W; tx++) {
      const tile = map.tiles[ty * W + tx];
      const x = tx * T;
      const y = ty * T;
      const ground = () => {
        px(x, y, T, T, pal.ground);
        for (let i = 0; i < 5; i++) px(x + rng.int(0, 15), y + rng.int(0, 15), 1, 2, rng.chance(0.5) ? pal.specks[0] : pal.specks[1]);
        if (pal.tree.kind === "building" && rng.chance(0.12)) px(x + rng.int(0, 8), y + rng.int(0, 15), rng.int(3, 7), 1, pal.specks[0]);
      };
      switch (tile) {
        case Tile.Tree:
          if (pal.tree.kind === "building") {
            const b = pal.tree;
            px(x, y, T, T, b.roof);
            if (tileAt(tx, ty - 1) !== Tile.Tree) px(x, y, T, 2, b.hi);
            if (tileAt(tx - 1, ty) !== Tile.Tree) px(x, y, 2, T, b.hi);
            if (tileAt(tx, ty + 1) !== Tile.Tree) {
              px(x, y + 9, T, 7, b.edge);
              for (let i = 2; i < 14; i += 5) px(x + i, y + 11, 3, 3, rng.chance(0.15) ? b.lit : b.window);
            }
            if (tileAt(tx + 1, ty) !== Tile.Tree) px(x + 14, y, 2, T, b.edge);
            if (rng.chance(0.2)) px(x + rng.int(3, 10), y + rng.int(3, 6), 3, 2, b.edge);
          } else if (pal.tree.kind === "canopy") px(x, y, T, T, pal.tree.floor);
          else ground();
          break;
        case Tile.Water:
          px(x, y, T, T, pal.water);
          if (rng.chance(0.5)) px(x + rng.int(1, 10), y + rng.int(2, 13), 5, 1, pal.waterHi);
          break;
        case Tile.Wheat:
          px(x, y, T, T, pal.field);
          for (let i = 0; i < 16; i += 3) px(x + i, y + rng.int(0, 3), 1, 12, pal.fieldStroke);
          break;
        case Tile.TallGrass:
          px(x, y, T, T, pal.cover);
          for (let i = 0; i < 16; i += 2) {
            const h = rng.int(8, 13);
            const top = rng.int(0, 3);
            px(x + i, y + top, 1, h, rng.chance(0.5) ? pal.coverDark[0] : pal.coverDark[1]);
            px(x + i + 1, y + top + rng.int(1, 3), 1, h - 2, rng.chance(0.6) ? pal.coverLight[0] : pal.coverLight[1]);
          }
          px(x, y + 14, T, 2, pal.coverDark[0]);
          break;
        case Tile.Rock:
          px(x, y, T, T, pal.rock);
          px(x + rng.int(1, 8), y + rng.int(1, 10), 5, 1, pal.rockDark);
          px(x + 1, y + 1, 3, 2, pal.rockHi);
          break;
        case Tile.Cave:
          px(x, y, T, T, pal.cave);
          if (rng.chance(0.3)) px(x + rng.int(1, 13), y + rng.int(1, 13), 2, 2, pal.caveDark);
          break;
        case Tile.Plate:
          ground();
          circle(x + 8, y + 8, 7, "#3a3d46");
          circle(x + 8, y + 8, 6, "#b8b8c8");
          break;
        default:
          ground();
      }
      if (tile !== Tile.Water && tileAt(tx, ty + 1) === Tile.Water) px(x, y + 14, T, 2, pal.beach);
    }
  }

  // Trees, drawn top to bottom so they overlap.
  const tree = pal.tree;
  if (tree.kind !== "building") {
    for (let ty = 0; ty < H; ty++) {
      for (let tx = 0; tx < W; tx++) {
        if (map.tiles[ty * W + tx] !== Tile.Tree) continue;
        const x = tx * T + 8 + rng.int(-1, 1);
        const y = ty * T + 7 + rng.int(-1, 1);
        if (tree.kind === "canopy") {
          circle(x + 1, y + 3, 10, "rgba(20,40,16,0.55)");
          circle(x, y, 10, tree.dark);
          circle(x, y, 9, rng.pick(tree.mids));
          circle(x - 3, y - 3, 4, tree.hi);
          circle(x - 4, y - 4, 2, tree.hi2);
        } else if (tree.kind === "pine") {
          ctx.fillStyle = "rgba(40,60,80,0.35)";
          ctx.fillRect(x - 6, y + 7, 13, 3);
          px(x - 1, y + 4, 3, 5, "#5a3f2a");
          for (const [w, top] of [[14, -2], [11, -7], [7, -11]] as const) {
            ctx.fillStyle = tree.dark;
            ctx.beginPath();
            ctx.moveTo(x, y + top - 3);
            ctx.lineTo(x - w / 2 - 1, y + top + 6);
            ctx.lineTo(x + w / 2 + 1, y + top + 6);
            ctx.fill();
            ctx.fillStyle = tree.mid;
            ctx.beginPath();
            ctx.moveTo(x, y + top - 2);
            ctx.lineTo(x - w / 2, y + top + 5);
            ctx.lineTo(x + w / 2, y + top + 5);
            ctx.fill();
            px(x - w / 4, y + top + 1, w / 2, 1, tree.snow);
          }
          px(x - 1, y - 14, 2, 2, tree.snow);
        } else {
          ctx.fillStyle = "rgba(90,60,30,0.3)";
          ctx.fillRect(x - 5, y + 7, 11, 3);
          px(x - 2, y - 8, 5, 17, tree.dark);
          px(x - 1, y - 9, 3, 17, tree.body);
          px(x, y - 8, 1, 14, tree.hi);
          if (rng.chance(0.7)) {
            px(x - 6, y - 3, 4, 2, tree.body);
            px(x - 6, y - 7, 2, 5, tree.body);
          }
          if (rng.chance(0.7)) {
            px(x + 3, y - 1, 4, 2, tree.body);
            px(x + 5, y - 5, 2, 5, tree.body);
          }
        }
      }
    }
  }

  // The Cornucopia: a golden horn over its 6x4 footprint, open to the south.
  const cx = map.center.x * T;
  const cy = (map.center.y - 1) * T;
  const gold = "#d4a017";
  ctx.fillStyle = "rgba(40,30,10,0.35)";
  ctx.beginPath();
  ctx.ellipse(cx + 3, cy + 6, 50, 32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = shade(gold, -0.35);
  ctx.beginPath();
  ctx.ellipse(cx, cy + 2, 49, 32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 47, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = shade(gold, 0.35);
  for (let i = 0; i < 7; i++) ctx.fillRect(cx - 39 + i * 13, cy - 26, 3, 44);
  ctx.fillStyle = shade(gold, -0.2);
  ctx.beginPath();
  ctx.ellipse(cx, cy + 20, 26, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2a2116";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 24, 20, 9, 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * The inside look of one interior space, painted on a transparent canvas the size of the map:
 * dim rock walls and floor for a cave, the golden metal inside of the horn for the Cornucopia.
 */
export function paintInterior(ctx: CanvasRenderingContext2D, map: ArenaMap, space: number, T: number) {
  const W = map.width;
  const H = map.height;
  const room = map.rooms[space - 1];
  const horn = room?.kind === "cornucopia";
  const rng = new Rng(9000 + space);
  const px = (x: number, y: number, w: number, h: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  const inSpace = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && map.spaces[y * W + x] === space;
  const near = (x: number, y: number, r: number) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (inSpace(x + dx, y + dy)) return true;
    return false;
  };
  for (let ty = 0; ty < H; ty++) {
    for (let tx = 0; tx < W; tx++) {
      const tile = map.tiles[ty * W + tx];
      const x = tx * T;
      const y = ty * T;
      if (inSpace(tx, ty)) {
        if (horn) {
          px(x, y, T, T, "#6b5420");
          for (let i = (tx + ty) % 2 ? 0 : 4; i < 16; i += 8) px(x + i, y, 2, T, "#7f6427");
          if (rng.chance(0.2)) px(x + rng.int(2, 12), y + rng.int(2, 12), 2, 1, "#a07d30");
          if (!inSpace(tx, ty - 1)) px(x, y, T, 3, "rgba(0,0,0,0.35)");
        } else {
          px(x, y, T, T, "#37312b");
          for (let i = 0; i < 3; i++) px(x + rng.int(0, 14), y + rng.int(0, 14), 2, 1, rng.chance(0.5) ? "#29241f" : "#4a433b");
          if (!inSpace(tx, ty - 1)) px(x, y, T, 4, "rgba(0,0,0,0.4)");
        }
        continue;
      }
      const wall = horn ? tile === Tile.Cornucopia : tile === Tile.Rock && near(tx, ty, 2);
      if (!wall) continue;
      if (horn) {
        // One continuous curved metal shell: ribs run around it, light catches the inner face.
        const wallAt = (dx: number, dy: number) => map.tiles[(ty + dy) * W + tx + dx] === Tile.Cornucopia;
        const vertical = wallAt(0, -1) || wallAt(0, 1);
        px(x, y, T, T, "#a8780a");
        for (let i = 2; i < T; i += 5) {
          if (vertical && !wallAt(-1, 0) && !wallAt(1, 0)) px(x, y + i, T, 2, "#c99418");
          else px(x + i, y, 2, T, "#c99418");
        }
        if (inSpace(tx, ty + 1)) {
          px(x, y + 9, T, 7, "#e2b23a");
          px(x, y + 9, T, 1, "#f6d77a");
          px(x, y + T - 1, T, 1, "#6b4e0c");
        }
        if (inSpace(tx + 1, ty)) px(x + T - 3, y, 3, T, "#e2b23a");
        if (inSpace(tx - 1, ty)) px(x, y, 3, T, "#d9a52a");
        if (!wallAt(0, -1) && !inSpace(tx, ty - 1)) px(x, y, T, 2, "#7a5a10");
      } else {
        px(x, y, T, T, "#544d45");
        px(x + rng.int(0, 6), y + rng.int(0, 4), rng.int(5, 9), 3, "#6b635a");
        px(x + rng.int(2, 12), y + rng.int(6, 13), 1, rng.int(2, 4), "#2f2a25");
        if (inSpace(tx, ty + 1)) px(x, y + T - 4, T, 4, "#3e3833");
      }
    }
  }
}
