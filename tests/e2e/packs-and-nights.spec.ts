import { expect, type Page, test } from "@playwright/test";
import { playToArena } from "./helpers";

type Tribute = { isPlayer: boolean; pos: { x: number; y: number }; hp: number; thirst: number; water: number; hasBottle: boolean; asleep: boolean };
type Arena = {
  state: { tick: number; tributes: Tribute[]; items: { id: number; kind: string; pos: { x: number; y: number }; amount: number; contents?: unknown }[] };
  map: { width: number; height: number; tiles: Uint8Array; center: { x: number; y: number }; biome: string };
};

const DAY_TICKS = 4 * 60 * 20;
const DAYLIGHT_TICKS = 2.5 * 60 * 20;

const arena = <T,>(page: Page, fn: (a: Arena, arg: unknown) => T, arg?: unknown) =>
  page.evaluate(([src, arg]) => new Function("a", "arg", `return (${src})(a, arg)`)((window as unknown as { __tributeArena: Arena }).__tributeArena, arg), [fn.toString(), arg] as const) as Promise<T>;

/** Moves the player to open grass about 12 tiles from the Cornucopia, away from the edges. */
async function toOpenGround(page: Page) {
  await arena(page, (a) => {
    const { map } = a;
    const tile = (x: number, y: number) => map.tiles[y * map.width + x];
    let best: { x: number; y: number; d: number } | undefined;
    for (let y = 10; y < map.height - 10; y++) {
      for (let x = 14; x < map.width - 14; x++) {
        let open = true;
        for (let dy = -2; dy <= 2 && open; dy++) for (let dx = -2; dx <= 2 && open; dx++) open = tile(x + dx, y + dy) === 0;
        if (!open) continue;
        const d = Math.abs(Math.hypot(x - map.center.x, y - map.center.y) - 12);
        if (!best || d < best.d) best = { x, y, d };
      }
    }
    if (!best) throw new Error("no open ground");
    const p = a.state.tributes.find((t) => t.isPlayer)!;
    p.pos = { x: best.x + 0.5, y: best.y + 0.5 };
    p.hp = 100;
  });
}

test("backpacks, the water bottle, sleeping at night, and the next day's stamina", async ({ page }) => {
  test.setTimeout(180_000);
  await playToArena(page, "Odessa Brightwater");
  await page.getByRole("button", { name: /Skip preview/ }).click({ timeout: 15_000 }).catch(() => {});
  await expect(page.getByTestId("countdown")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("countdown")).toHaveCount(0, { timeout: 20_000 });
  const help = page.getByTestId("arena-help");
  await expect(help).toContainText("R drink from bottle");
  await expect(help).toContainText("Z sleep");

  // A pack at the player's feet, opened with E.
  await toOpenGround(page);
  await expect(page.getByTestId("hud-sleeping-bag")).toHaveAttribute("data-has", "false");
  await arena(page, (a) => {
    const p = a.state.tributes.find((t) => t.isPlayer)!;
    a.state.items.push({ id: 99_001, kind: "backpack", pos: { ...p.pos }, amount: 1, contents: { food: 3, bottle: true, rope: true, sleepingBag: true, knife: false, medicine: 1, arrows: 5 } });
  });
  await page.keyboard.press("e");
  await expect(page.getByText("Backpack: 3 rations, a water bottle (empty), rope, a sleeping bag, a medicine kit, 5 arrows.")).toBeVisible();
  await expect(page.getByTestId("hud-bottle")).toHaveAttribute("data-has", "true");
  await expect(page.getByTestId("hud-bottle")).toContainText("Bottle 0/3");
  await expect(page.getByTestId("hud-rope")).toHaveAttribute("data-has", "true");
  await expect(page.getByTestId("hud-sleeping-bag")).toHaveAttribute("data-has", "true");
  await expect(page.getByTestId("hud-medicine")).toHaveAttribute("data-value", "1");
  if (process.env.PACK_SHOT) await page.getByTestId("arena").screenshot({ path: process.env.PACK_SHOT });

  // R drinks from the bottle anywhere.
  await arena(page, (a) => Object.assign(a.state.tributes.find((t) => t.isPlayer)!, { water: 2, thirst: 40 }));
  await page.keyboard.press("r");
  await expect(page.getByTestId("hud-bottle")).toContainText("Bottle 1/3");

  // No sleeping by day.
  await page.keyboard.press("z");
  await expect(page.getByText("You can only sleep at night.")).toBeVisible();

  // Dusk, then fully dark.
  await arena(page, (a, t) => (a.state.tick = t as number), DAYLIGHT_TICKS - 1);
  await expect(page.getByText(/Night falls/)).toBeVisible();
  await arena(page, (a) => (a.state.tick += 450));
  const cold = await arena(page, (a) => ["forest", "pine", "desert"].includes(a.map.biome));
  if (cold) await expect(page.getByTestId("hud-freezing")).toBeVisible();

  // Up a tree (arenas with climbable trees): no sleep without rope, then roped to a branch.
  const perched = await arena(page, (a) => {
    if (["desert", "city"].includes(a.map.biome)) return false;
    const { map } = a;
    for (let y = 12; y < map.height - 12; y++) {
      for (let x = 12; x < map.width - 12; x++) {
        if (map.tiles[y * map.width + x] !== 1 || map.tiles[(y + 1) * map.width + x] !== 0) continue;
        const p = a.state.tributes.find((t) => t.isPlayer)! as Tribute & { tree?: unknown; rope: boolean };
        p.tree = { x, y, phase: "top", left: 0, total: 1, base: { x: x + 0.5, y: y + 1.5 } };
        p.pos = { x: x + 0.5, y: y + 0.5 };
        p.rope = false;
        return true;
      }
    }
    return false;
  });
  if (perched) {
    await page.keyboard.press("z");
    await expect(page.getByText("You need rope to tie yourself to a branch before you can sleep up here.")).toBeVisible();
    await arena(page, (a) => ((a.state.tributes.find((t) => t.isPlayer)! as Tribute & { rope: boolean }).rope = true));
    await page.keyboard.press("z");
    await expect(page.getByTestId("hud-asleep")).toContainText("Asleep up a tree in your sleeping bag");
    await page.keyboard.press("z");
    await expect(page.getByTestId("hud-asleep")).toHaveCount(0);
    await arena(page, (a) => ((a.state.tributes.find((t) => t.isPlayer)! as Tribute & { tree?: unknown }).tree = undefined));
  }

  await toOpenGround(page);
  await page.keyboard.press("z");
  const asleep = page.getByTestId("hud-asleep");
  await expect(asleep).toBeVisible();
  await expect(asleep).toContainText("Asleep in your sleeping bag");
  await expect(asleep).toHaveAttribute("data-freezing", "false");
  const before = await arena(page, (a) => ({ ...a.state.tributes.find((t) => t.isPlayer)!.pos }));
  await page.keyboard.down("d");
  await page.waitForTimeout(500);
  await page.keyboard.up("d");
  expect(await arena(page, (a) => ({ ...a.state.tributes.find((t) => t.isPlayer)!.pos }))).toEqual(before);
  if (process.env.NIGHT_SHOT) {
    await page.waitForTimeout(3600);
    await page.getByTestId("arena").screenshot({ path: process.env.NIGHT_SHOT });
  }

  // Dawn after a short sleep: woken, and tired today.
  await page.waitForTimeout(2000);
  await arena(page, (a, t) => (a.state.tick = t as number), DAY_TICKS - 1);
  await expect(asleep).toHaveCount(0);
  await expect(page.getByText(/Dawn\. A short night: max stamina \d+% today\./)).toBeVisible();
  const rest = Number(await page.getByTestId("hud-rest").getAttribute("data-value"));
  expect(rest).toBeGreaterThanOrEqual(50);
  expect(rest).toBeLessThan(100);
});
