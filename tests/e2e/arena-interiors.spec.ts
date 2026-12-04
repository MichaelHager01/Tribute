import { expect, type Page, test } from "@playwright/test";
import { playToArena } from "./helpers";

// Runs as a dev fast Games (computer tributes stay passive) so nobody beats the player to a kit.
// Set SHOTS=<dir> for a normal Games instead that also walks into a cave and saves screenshots.
const SHOTS = process.env.SHOTS;
test.use({ video: SHOTS ? "on" : "off" });

type Vec = { x: number; y: number };
type Hook = {
  map: { rooms: { space: number; kind: string; spot: Vec }[]; spaces: Uint8Array; width: number };
  state: () => { tributes: { isPlayer: boolean; alive: boolean; pos: Vec }[]; items: { kind: string; pos: Vec }[] };
  findPath: (map: unknown, from: Vec, to: Vec, budget?: number) => Vec[] | null;
};
declare global {
  interface Window {
    __tributeArena?: Hook;
  }
}

const playerPos = (page: Page) => page.evaluate(() => window.__tributeArena!.state().tributes.find((t) => t.isPlayer)!.pos);

/** Steers the player along an A* path with the arrow keys, checking the real position as it goes. */
async function walkTo(page: Page, target: Vec, timeoutMs = 25_000) {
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
      const p = a.state().tributes.find((t) => t.isPlayer)!;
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

test("medicine near the Cornucopia, and walking into the horn hides the player", async ({ page }) => {
  test.setTimeout(240_000);
  await playToArena(page, "Wren Ashby", SHOTS ? {} : { beforeRise: "fast-games" });
  const preview = page.getByTestId("arena-preview");
  await expect(preview).toHaveAttribute("data-stage", "overview", { timeout: 15_000 });
  await page.getByRole("button", { name: /Skip preview/ }).click();
  await page.mouse.move(2, 2);
  await expect(page.getByTestId("countdown")).toBeVisible();
  await expect(page.getByTestId("countdown")).toBeHidden({ timeout: 15_000 });

  // Grab the nearest medicine kit, around the mouth or inside the horn.
  const kits = page.getByTestId("hud-medicine");
  const nearestKit = () =>
    page.evaluate(() => {
      const a = window.__tributeArena!;
      const p = a.state().tributes.find((t) => t.isPlayer)!.pos;
      const outside = a.state().items.filter((i) => i.kind === "medicine");
      outside.sort((m, n) => Math.hypot(m.pos.x - p.x, m.pos.y - p.y) - Math.hypot(n.pos.x - p.x, n.pos.y - p.y));
      return outside[0]?.pos ?? null;
    });
  const besideKit = async (kit: Vec) => {
    const p = await playerPos(page);
    const d = Math.hypot(kit.x - p.x, kit.y - p.y) || 1;
    await walkTo(page, { x: kit.x + ((p.x - kit.x) / d) * 1.6, y: kit.y + ((p.y - kit.y) / d) * 1.6 }, 10_000);
  };
  let shot = false;
  for (let attempt = 0; attempt < 4 && (await kits.getAttribute("data-value")) === "0"; attempt++) {
    const kit = await nearestKit();
    if (!kit) break;
    await walkTo(page, kit, 10_000);
    await page.keyboard.press("e");
    await page.waitForTimeout(150);
  }
  await expect(kits).toHaveAttribute("data-value", /^[1-9]/);
  if (SHOTS) {
    const next = await nearestKit();
    if (next) {
      await besideKit(next);
      await page.waitForTimeout(300);
      await page.getByTestId("arena").screenshot({ path: `${SHOTS}/cornucopia-medicine.png` });
      shot = true;
    }
  }
  if (SHOTS && !shot) await page.getByTestId("arena").screenshot({ path: `${SHOTS}/cornucopia-medicine.png` });

  // Into the horn through its mouth: the scenery switches and the HUD says the player is hidden inside.
  const horn = await page.evaluate(() => window.__tributeArena!.map.rooms.find((r) => r.kind === "cornucopia")!.spot);
  await walkTo(page, horn);
  const hidden = page.getByTestId("hud-hidden");
  await expect(hidden).toHaveAttribute("data-inside", "cornucopia", { timeout: 3_000 });
  await expect(hidden).toContainText("in the Cornucopia");
  if (SHOTS) {
    await page.waitForTimeout(600);
    await page.getByTestId("arena").screenshot({ path: `${SHOTS}/cornucopia-interior.png` });
  }
  await walkTo(page, { x: horn.x, y: horn.y + 4 });
  await expect(hidden).toHaveCount(0);

  if (SHOTS) {
    const cave = await page.evaluate(() => {
      const a = window.__tributeArena!;
      const p = a.state().tributes.find((t) => t.isPlayer)!.pos;
      const caves = a.map.rooms.filter((r) => r.kind === "cave");
      caves.sort((m, n) => Math.hypot(m.spot.x - p.x, m.spot.y - p.y) - Math.hypot(n.spot.x - p.x, n.spot.y - p.y));
      return caves[0].spot;
    });
    await page.keyboard.down("Shift");
    await walkTo(page, cave, 40_000);
    await page.keyboard.up("Shift");
    await expect(hidden).toHaveAttribute("data-inside", "cave", { timeout: 3_000 });
    await page.waitForTimeout(800);
    await page.getByTestId("arena").screenshot({ path: `${SHOTS}/cave-interior.png` });
  }
});
