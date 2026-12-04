import { expect, type Page, test } from "@playwright/test";
import { playToArena } from "./helpers";

type Arena = {
  state: { phase: string; tributes: { isPlayer: boolean; pos: { x: number; y: number }; stamina: number; maxStamina: number; hp: number }[] };
  map: { width: number; height: number; tiles: Uint8Array; center: { x: number; y: number } };
};

const WATER = 2;

/**
 * Puts the player one tile into the water, at open water beside a bank, away from the map edges and
 * about 16 tiles from the Cornucopia. Returns the key that walks back onto land.
 */
async function wadeIn(page: Page): Promise<string> {
  return page.evaluate((WATER) => {
    const a = (window as unknown as { __tributeArena: Arena }).__tributeArena;
    const { map } = a;
    const tile = (x: number, y: number) => (x < 0 || y < 0 || x >= map.width || y >= map.height ? 1 : map.tiles[y * map.width + x]);
    const land = (t: number) => t === 0 || t === 3 || t === 5 || t === 7 || t === 8;
    const dirs = [
      [1, 0, "d"],
      [-1, 0, "a"],
      [0, 1, "s"],
      [0, -1, "w"],
    ] as const;
    let best: { x: number; y: number; key: string; d: number } | undefined;
    for (let y = 12; y < map.height - 12; y++) {
      for (let x = 16; x < map.width - 16; x++) {
        if (tile(x, y) !== WATER) continue;
        for (const [dx, dy, key] of dirs) {
          // Land behind (the bank), open water on the three other sides.
          if (!land(tile(x + dx, y + dy)) || !land(tile(x + 2 * dx, y + 2 * dy))) continue;
          if (tile(x - dx, y - dy) !== WATER || tile(x - dy, y - dx) !== WATER || tile(x + dy, y + dx) !== WATER) continue;
          const d = Math.abs(Math.hypot(x - map.center.x, y - map.center.y) - 16);
          if (!best || d < best.d) best = { x, y, key, d };
        }
      }
    }
    if (!best) throw new Error("no water beside a bank");
    const p = a.state.tributes.find((t) => t.isPlayer)!;
    p.pos = { x: best.x + 0.5, y: best.y + 0.5 };
    return best.key;
  }, WATER);
}

const setPlayer = (page: Page, patch: { stamina?: number; hp?: number }) =>
  page.evaluate((patch) => Object.assign((window as unknown as { __tributeArena: Arena }).__tributeArena.state.tributes.find((t) => t.isPlayer)!, patch), patch);

test("swimming: slow water, stamina drain, drowning warning, and back to land", async ({ page }) => {
  test.setTimeout(180_000);
  await playToArena(page, "Coral Wade");
  await page.getByRole("button", { name: /Skip preview/ }).click({ timeout: 15_000 }).catch(() => {});
  await expect(page.getByTestId("countdown")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("countdown")).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId("arena-help")).toContainText("Water needs swimming skill");

  const backToLand = await wadeIn(page);
  const swim = page.getByTestId("hud-swimming");
  await expect(swim).toBeVisible();
  await expect(swim).toContainText("Swimming");
  const start = Number(await swim.getAttribute("data-stamina"));
  await expect.poll(async () => Number(await page.getByTestId("hud-swimming").getAttribute("data-stamina"))).toBeLessThan(start - 3);

  await setPlayer(page, { stamina: 20 });
  await expect(swim).toContainText("Stamina low");
  if (process.env.SWIM_SHOT) {
    await setPlayer(page, { stamina: 58 });
    await expect(swim).toContainText("Swimming");
    await page.waitForTimeout(4000);
    await setPlayer(page, { stamina: 64 });
    await expect.poll(async () => Number(await swim.getAttribute("data-stamina"))).toBeGreaterThan(55);
    await page.getByTestId("arena").screenshot({ path: process.env.SWIM_SHOT });
  }

  await setPlayer(page, { stamina: 0, hp: 100 });
  const drowning = page.getByTestId("hud-drowning");
  await expect(drowning).toBeVisible();
  await expect(drowning).toContainText("Drowning! Get to land");
  await expect.poll(async () => Number(await page.getByTestId("hud-health").getAttribute("data-value"))).toBeLessThan(97);

  await page.keyboard.down(backToLand);
  await expect(drowning).toHaveCount(0, { timeout: 10_000 });
  await page.keyboard.up(backToLand);
  await expect(page.getByTestId("hud-swimming")).toHaveCount(0);
});
