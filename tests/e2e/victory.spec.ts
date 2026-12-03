import { expect, test } from "@playwright/test";
import { phase, playToArena } from "./helpers";

// Needs the dev server started with TRIBUTE_FAST_GAMES=1 (see README): `E2E_FAST_GAMES=1 pnpm test:e2e`.
test.skip(process.env.E2E_FAST_GAMES !== "1", "Set E2E_FAST_GAMES=1 and run the dev server with TRIBUTE_FAST_GAMES=1");

test("victory: win the Games, see rewards, and be reaped again", async ({ page }) => {
  test.setTimeout(150_000);
  await playToArena(page, "Hollis Dray");

  await expect(page.getByText("Dev fast Games")).toBeVisible();
  await expect(page.getByTestId("countdown")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("countdown")).toBeHidden({ timeout: 15_000 });
  await expect(page.getByTestId("kill-feed").locator("li").first()).toBeVisible({ timeout: 10_000 });

  const result = page.getByTestId("games-result");
  await expect(result).toBeVisible({ timeout: 60_000 });
  await expect(result).toHaveAttribute("data-won", "true");
  await expect(result).toContainText("Hollis Dray, Victor of the 74th Hunger Games");
  await expect(result).toContainText("1st");
  await expect(result).toContainText(/\+\d+ experience · \+\d+ fame/);

  await result.getByRole("button", { name: "Return home and be reaped again" }).click();
  await expect(phase(page)).toHaveAttribute("data-phase", "district");
});
