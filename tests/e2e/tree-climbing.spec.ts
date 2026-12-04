import { type Browser, expect, type Page, test } from "@playwright/test";
import { type Vec, walkTo } from "./arena-walk";
import { playToArena } from "./helpers";

// Runs as a dev fast Games (computer tributes stay passive). Set SHOTS=<dir> for a normal Games
// that saves screenshots of the climb and the view from the top.
const SHOTS = process.env.SHOTS;
test.use({ video: SHOTS ? "on" : "off" });

const TREE = 1;
const CLIMBABLE_BIOMES = ["forest", "pine", "swamp", "jungle"];

/** The open ground tile beside the nearest climbable tree, and the tree. */
const nearestTree = (page: Page) =>
  page.evaluate((TREE) => {
    const a = window.__tributeArena!;
    const { map } = a;
    const p = a.state.tributes.find((t) => t.isPlayer)!.pos;
    const tile = (x: number, y: number) => map.tiles[y * map.width + x];
    const open = (x: number, y: number) => [0, 7].includes(tile(x, y)) && map.spaces[y * map.width + x] === 0;
    let best: { stand: Vec; d: number } | undefined;
    for (let y = 3; y < map.height - 3; y++) {
      for (let x = 3; x < map.width - 3; x++) {
        if (tile(x, y) !== TREE) continue;
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          if (!open(x + dx, y + dy)) continue;
          const stand = { x: x + dx + 0.5, y: y + dy + 0.5 };
          const d = Math.hypot(stand.x - p.x, stand.y - p.y);
          if (!best || d < best.d) best = { stand, d };
        }
      }
    }
    return best!.stand;
  }, TREE);

/** Signs up fresh tributes until one lands in an arena with climbable trees (not the desert or the city). */
async function arenaWithTrees(browser: Browser): Promise<Page> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 960 }, ...(SHOTS ? { recordVideo: { dir: SHOTS, size: { width: 1280, height: 960 } } } : {}) });
    const page = await context.newPage();
    await playToArena(page, "Wren Ashby", SHOTS ? {} : { beforeRise: "fast-games" });
    await expect(page.getByTestId("arena-preview")).toHaveAttribute("data-stage", "overview", { timeout: 15_000 });
    const biome = await page.evaluate(() => (window.__tributeArena!.map as unknown as { biome: string }).biome);
    if (CLIMBABLE_BIOMES.includes(biome)) return page;
    await context.close();
  }
  throw new Error("no arena with trees in 5 draws");
}

test("climb a tree, hide at the top, and climb back down", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await arenaWithTrees(browser);
  await page.getByRole("button", { name: /Skip preview/ }).click();
  await page.mouse.move(2, 2);
  await expect(page.getByTestId("countdown")).toBeVisible();
  await expect(page.getByTestId("countdown")).toBeHidden({ timeout: 15_000 });

  await walkTo(page, await nearestTree(page), 15_000);
  await expect(page.getByText("C: climb", { exact: true })).toBeVisible();
  const hidden = page.getByTestId("hud-hidden");
  // A tribute with no climbing skill can slip and fall; just try again.
  const atTop = page.locator('[data-testid="hud-hidden"][data-inside="tree"]');
  for (let tries = 0; tries < 4 && (await atTop.count()) === 0; tries++) {
    await page.keyboard.press("c");
    await expect(page.getByTestId("hud-climb")).toHaveAttribute("data-phase", "up");
    if (SHOTS && tries === 0) {
      await page.waitForTimeout(500);
      await page.getByTestId("arena").screenshot({ path: `${SHOTS}/tree-climbing.png` });
    }
    await expect(page.getByTestId("hud-climb")).toHaveCount(0, { timeout: 8_000 });
    await page.waitForTimeout(100);
  }
  await expect(hidden).toHaveAttribute("data-inside", "tree");
  await expect(hidden).toContainText("Hidden · in a tree");
  await expect(page.getByText("C: climb down")).toBeVisible();
  if (SHOTS) {
    await page.waitForTimeout(600);
    await page.getByTestId("arena").screenshot({ path: `${SHOTS}/tree-top.png` });
  }

  await page.keyboard.press("c");
  await expect(page.getByTestId("hud-climb")).toHaveAttribute("data-phase", "down");
  await expect(page.getByTestId("hud-climb")).toHaveCount(0, { timeout: 8_000 });
  await expect(page.getByText("Hidden · in a tree")).toHaveCount(0);
  await page.context().close();
});
