import { expect, test } from "@playwright/test";
import { playToArena } from "./helpers";

// Set SHOTS=<dir> to save a screenshot of the footprints.
const SHOTS = process.env.SHOTS;
test.use({ video: SHOTS ? "on" : "off" });

test("a tribute trained in tracking sees footprints as the others scatter from the Cornucopia", async ({ page }) => {
  test.setTimeout(180_000);
  await playToArena(page, "Wren Ashby", { train: ["Tracking", "Tracking"] });
  await expect(page.getByTestId("arena-preview")).toHaveAttribute("data-stage", "overview", { timeout: 15_000 });
  await page.getByRole("button", { name: /Skip preview/ }).click();
  await page.mouse.move(2, 2);
  const arena = page.getByTestId("arena");
  await expect(page.getByTestId("countdown")).toBeVisible();
  await expect(arena).toHaveAttribute("data-tracks", "0");
  await expect(page.getByTestId("countdown")).toBeHidden({ timeout: 15_000 });
  await expect(arena).toHaveAttribute("data-tracks", /^([2-9]\d|\d{3,})$/, { timeout: 10_000 });
  if (SHOTS) {
    await page.waitForTimeout(700);
    await arena.screenshot({ path: `${SHOTS}/tracking-footprints.png` });
  }
});
