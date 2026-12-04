import type { Page } from "@playwright/test";

/** Steering helpers for arena browser tests, built on the dev-only `window.__tributeArena` hook. */
export type Vec = { x: number; y: number };
type Hook = {
  map: { biome: string; rooms: { space: number; kind: string; spot: Vec }[]; spaces: Uint8Array; tiles: Uint8Array; width: number; height: number };
  state: { tributes: { isPlayer: boolean; alive: boolean; pos: Vec; tree?: { phase: string } }[]; items: { kind: string; pos: Vec }[] };
  findPath: (map: unknown, from: Vec, to: Vec, budget?: number) => Vec[] | null;
};
declare global {
  interface Window {
    __tributeArena?: Hook;
  }
}

export const playerPos = (page: Page) => page.evaluate(() => window.__tributeArena!.state.tributes.find((t) => t.isPlayer)!.pos);

/** Steers the player along an A* path with the arrow keys, checking the real position as it goes. */
export async function walkTo(page: Page, target: Vec, timeoutMs = 25_000) {
  const held = new Set<string>();
  const hold = async (keys: string[]) => {
    for (const k of [...held]) {
      if (keys.includes(k)) continue;
      await page.keyboard.up(k);
      held.delete(k);
    }
    for (const k of keys) {
      if (held.has(k)) continue;
      await page.keyboard.down(k);
      held.add(k);
    }
  };
  const plan = () =>
    page.evaluate(([x, y]) => {
      const a = window.__tributeArena!;
      const p = a.state.tributes.find((t) => t.isPlayer)!;
      return a.findPath(a.map, p.pos, { x, y }, 20_000) ?? [];
    }, [target.x, target.y] as const);
  let path = await plan();
  path.push(target);
  const end = Date.now() + timeoutMs;
  let last = await playerPos(page);
  let lastMove = Date.now();
  while (path.length > 0 && Date.now() < end) {
    const pos = await playerPos(page);
    if (Math.hypot(pos.x - last.x, pos.y - last.y) > 0.05) {
      last = pos;
      lastMove = Date.now();
    } else if (Date.now() - lastMove > 1200) {
      path = [...(await plan()), target];
      lastMove = Date.now();
    }
    const next = path[0];
    const dx = next.x - pos.x;
    const dy = next.y - pos.y;
    if (Math.hypot(dx, dy) < (path.length === 1 ? 0.2 : 0.35)) {
      path.shift();
      continue;
    }
    const keys: string[] = [];
    if (dx > 0.1) keys.push("ArrowRight");
    if (dx < -0.1) keys.push("ArrowLeft");
    if (dy > 0.1) keys.push("ArrowDown");
    if (dy < -0.1) keys.push("ArrowUp");
    await hold(keys);
    await page.waitForTimeout(25);
  }
  await hold([]);
}
