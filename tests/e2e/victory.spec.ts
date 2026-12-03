import { expect, test } from "@playwright/test";
import { phase, playToArena } from "./helpers";

// Uses the dev-only in-app fast-Games switch on the odds board (the dev server runs in development).
test("victory: flip the dev fast-Games switch, win, see rewards, and be reaped again", async ({ page }) => {
  test.setTimeout(150_000);
  await playToArena(page, "Hollis Dray", { beforeRise: "fast-games" });

  await expect(page.getByText("Dev fast Games")).toBeVisible();
  await page.getByRole("button", { name: /Skip preview/ }).click({ timeout: 15_000 }).catch(() => {});
  await expect(page.getByTestId("countdown")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("countdown")).toBeHidden({ timeout: 15_000 });
  await expect(page.getByTestId("kill-feed").locator("li").first()).toBeVisible({ timeout: 10_000 });

  const result = page.getByTestId("games-result");
  await expect(result).toBeVisible({ timeout: 60_000 });
  await expect(result).toHaveAttribute("data-won", "true");
  await expect(result).toContainText(/Hollis Dray, Victor of the \d+(st|nd|rd|th) Hunger Games/);
  await expect(result).toContainText("1st");
  await expect(result).toContainText(/\+\d+ experience · \+\d+ fame/);

  await result.getByRole("button", { name: "Return home and be reaped again" }).click();
  await expect(phase(page)).toHaveAttribute("data-phase", "district");
});

test("the dev switch is off by default and turns back off", async ({ page }) => {
  test.setTimeout(150_000);
  await playToArena(page, "Maren Holt", { beforeRise: "inspect-switch" });
});
