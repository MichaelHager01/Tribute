import { expect, type Page, test } from "@playwright/test";
import { playToArena } from "./helpers";

type Tribute = { isPlayer: boolean; pos: { x: number; y: number }; hp: number; thirst: number; water: number; hasBottle: boolean; asleep: boolean; fireStarter: number; medicine: number; skills: Record<string, number> };
type Arena = {
  state: { tick: number; fires: unknown[]; tributes: Tribute[]; items: { id: number; kind: string; pos: { x: number; y: number }; amount: number; contents?: unknown }[] };
  map: { width: number; height: number; tiles: Uint8Array; center: { x: number; y: number }; biome: string };
};

const DAY_TICKS = 4 * 60 * 20;
const DAYLIGHT_TICKS = 2.5 * 60 * 20;

const arena = <T,>(page: Page, fn: (a: Arena, arg: unknown) => T, arg?: unknown) =>
  page.evaluate(([src, arg]) => new Function("a", "arg", `return (${src})(a, arg)`)((window as unknown as { __tributeArena: Arena }).__tributeArena, arg), [fn.toString(), arg] as const) as Promise<T>;

/** Moves the player to open grass about 12 tiles from the Cornucopia, away from the edges. */
async function toOpenGround(page: Page, from = 12) {
  await arena(page, (a, from) => {
    const { map } = a;
    const tile = (x: number, y: number) => map.tiles[y * map.width + x];
    let best: { x: number; y: number; d: number } | undefined;
    for (let y = 10; y < map.height - 10; y++) {
      for (let x = 14; x < map.width - 14; x++) {
        let open = true;
        for (let dy = -2; dy <= 2 && open; dy++) for (let dx = -2; dx <= 2 && open; dx++) open = tile(x + dx, y + dy) === 0;
        if (!open) continue;
        const d = Math.abs(Math.hypot(x - map.center.x, y - map.center.y) - (from as number));
        if (!best || d < best.d) best = { x, y, d };
      }
    }
    if (!best) throw new Error("no open ground");
    const p = a.state.tributes.find((t) => t.isPlayer)!;
    p.pos = { x: best.x + 0.5, y: best.y + 0.5 };
    p.hp = 100;
  }, from);
}

test("campfire: lighting by skill, warmth, firelight, and first aid", async ({ page }) => {
  test.setTimeout(180_000);
  await playToArena(page, "Odessa Brightwater");
  await page.getByRole("button", { name: /Skip preview/ }).click({ timeout: 15_000 }).catch(() => {});
  await expect(page.getByTestId("countdown")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("countdown")).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId("arena-help")).toContainText("F light a campfire");

  // First aid: 3 stars makes a kit heal 70.
  await arena(page, (a) => {
    const p = a.state.tributes.find((t) => t.isPlayer)!;
    Object.assign(p, { medicine: 1, hp: 25, fireStarter: 3 });
    p.skills.first_aid = 3;
    p.skills.fire_starting = 1;
  });
  await page.keyboard.press("h");
  await expect(page.getByText("You patch yourself up. +70 health.")).toBeVisible();

  await expect(page.getByTestId("hud-fire-starter")).toHaveAttribute("data-value", "3");
  await page.keyboard.press("f");
  await expect(page.getByText("Save your fire starter for the night.")).toBeVisible();

  await arena(page, (a, t) => (a.state.tick = t as number), DAYLIGHT_TICKS - 1);
  await expect(page.getByText(/Night falls/)).toBeVisible();
  await arena(page, (a) => (a.state.tick += 450));
  await toOpenGround(page, 24);
  await page.keyboard.press("f");
  await expect(page.getByTestId("hud-lighting")).toBeVisible();
  await expect(page.getByText(/The fire catches\. It will burn until dawn\. Fire starter: 2 uses left\./)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("hud-lighting")).toHaveCount(0);
  await expect(page.getByTestId("hud-fire-starter")).toHaveAttribute("data-value", "2");
  await expect(page.getByTestId("hud-firelight")).toBeVisible();
  const cold = await arena(page, (a) => ["forest", "pine", "desert"].includes(a.map.biome));
  if (cold) {
    await expect(page.getByTestId("hud-warm")).toBeVisible();
    await expect(page.getByTestId("hud-freezing")).toHaveCount(0);
  }
  // Step back from the fire so it shows beside the player, still in its light.
  await arena(page, (a) => {
    const p = a.state.tributes.find((t) => t.isPlayer)!;
    p.pos = { x: p.pos.x + 0.6, y: p.pos.y + 1.4 };
  });
  await expect(page.getByTestId("hud-firelight")).toBeVisible();
  if (process.env.FIRE_SHOT) {
    await page.waitForTimeout(3800);
    await page.getByTestId("arena").screenshot({ path: process.env.FIRE_SHOT });
  }

  // Dawn: the fire burns out.
  await arena(page, (a, t) => (a.state.tick = t as number), DAY_TICKS - 1);
  await expect.poll(() => arena(page, (a) => a.state.fires.length)).toBe(0);
  await expect(page.getByTestId("hud-firelight")).toHaveCount(0);
});
