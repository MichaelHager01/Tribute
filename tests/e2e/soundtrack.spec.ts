import { expect, type Page, test } from "@playwright/test";
import { freeRoll, phase, playRunToArena, signUp, skipTrain } from "./helpers";

const html = (page: Page) => page.locator("html");

test("soundtrack: waits for a click, follows each screen, and remembers mute and volume", async ({ page }) => {
  test.setTimeout(240_000);
  await signUp(page, `music-${Date.now()}@example.test`);
  await expect(html(page)).toHaveAttribute("data-music", "main");

  // Until the first click or key press nothing may play. Playwright's own page scripts count as user gestures,
  // so present the page as one nobody has touched yet.
  await page.addInitScript(() => Object.defineProperty(navigator, "userActivation", { value: { hasBeenActive: false, isActive: false } }));
  await page.reload();
  await expect(html(page)).toHaveAttribute("data-music", "main");
  await expect(html(page)).toHaveAttribute("data-music-state", "waiting");
  await page.getByTestId("home-welcome").click();
  await expect(html(page)).toHaveAttribute("data-music-state", "running");

  const controls = page.getByTestId("music-controls");
  await controls.getByTestId("music-volume").fill("25");
  await controls.getByTestId("music-mute").click();
  await expect(html(page)).toHaveAttribute("data-music-state", "muted");
  await page.reload();
  await expect(controls.getByTestId("music-mute")).toHaveAttribute("aria-pressed", "true");
  await expect(controls.getByTestId("music-volume")).toHaveValue("25");
  await controls.getByTestId("music-mute").click();
  await expect(html(page)).toHaveAttribute("data-music-state", "running");

  await freeRoll(page);
  await expect(page.getByTestId("music-controls").filter({ visible: true })).toHaveCount(1);
  await expect(html(page)).toHaveAttribute("data-music", "creation");
  await expect(page.getByTestId("district-number")).toHaveAttribute("data-revealed", "true", { timeout: 10_000 });
  await page.getByRole("button", { name: "Create your tribute" }).click();
  await page.getByLabel("Tribute name").fill("Lark Fenwick");
  await page.getByRole("button", { name: "Write your backstory" }).click();
  await page.getByLabel("Backstory").fill("I mend nets with my grandmother. My token is a fishhook on a cord.");
  await page.getByRole("button", { name: "Save backstory" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.getByRole("button", { name: "Continue to the Reaping" }).click();
  await expect(phase(page)).toHaveAttribute("data-phase", "reaping");
  await expect(html(page)).toHaveAttribute("data-music", "reaping");
  await page.getByRole("button", { name: "Skip scene" }).click();
  await page.getByRole("button", { name: "Board the train to the Capitol" }).click();
  await expect(phase(page)).toHaveAttribute("data-phase", "train");
  await expect(html(page)).toHaveAttribute("data-music", "train");
  await skipTrain(page);
  await expect(phase(page)).toHaveAttribute("data-phase", "training");
  await expect(html(page)).toHaveAttribute("data-music", "training");

  await playRunToArena(page, "Lark Fenwick", { beforeRise: "fast-games" });
  await expect(page.getByTestId("arena")).toBeVisible();
  await expect(html(page)).toHaveAttribute("data-music", "arena");
  await expect(html(page)).toHaveAttribute("data-music", "bloodbath", { timeout: 60_000 });
  await expect(page.getByTestId("games-result")).toHaveAttribute("data-won", "true", { timeout: 90_000 });
  await expect(html(page)).toHaveAttribute("data-music", "victory");
  await expect(html(page)).toHaveAttribute("data-music-state", "running");
});
