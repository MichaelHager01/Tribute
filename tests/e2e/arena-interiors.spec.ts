import { expect, test } from "@playwright/test";
import { playerPos, type Vec, walkTo } from "./arena-walk";
import { playToArena } from "./helpers";

// Runs as a dev fast Games (computer tributes stay passive) so nobody beats the player to a kit.
// Set SHOTS=<dir> for a normal Games instead that also walks into a cave and saves screenshots.
const SHOTS = process.env.SHOTS;
test.use({ video: SHOTS ? "on" : "off" });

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
      const p = a.state.tributes.find((t) => t.isPlayer)!.pos;
      const outside = a.state.items.filter((i) => i.kind === "medicine");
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
      const p = a.state.tributes.find((t) => t.isPlayer)!.pos;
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
