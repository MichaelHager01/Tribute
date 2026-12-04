import { expect, type Page } from "@playwright/test";

export const INVITE_CODE = process.env.E2E_INVITE_CODE ?? "PANEM-74";
export const PASSWORD = "correct-horse-battery";

export const phase = (page: Page) => page.getByTestId("phase");

export async function signUp(page: Page, email: string, name = "Wren of Eleven") {
  await page.goto("/sign-up");
  await page.getByLabel("Invite code").fill(INVITE_CODE);
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/play$/);
}

export async function signIn(page: Page, email: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/play$/);
}

/** From the main screen, takes the free roll for a new tribute and lands on the district declaration. */
export async function freeRoll(page: Page) {
  await expect(page.getByTestId("main-screen")).toBeVisible();
  await page.getByRole("button", { name: "Free roll (District 10–12)" }).click();
  await expect(page).toHaveURL(/\/play\/run$/);
  await expect(phase(page)).toHaveAttribute("data-phase", "district");
}

/** Plays a fresh account through every pre-Games step as quickly as possible. */
export async function playToArena(
  page: Page,
  tributeName = "Wren Ashby",
  opts: { beforeRise?: "fast-games" | "inspect-switch"; signUp?: boolean; train?: string[] } = {},
) {
  if (opts.signUp === false) return playRunToArena(page, tributeName, opts);
  await signUp(page, `fast-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`);
  await freeRoll(page);
  await expect(page.getByTestId("district-number")).toHaveAttribute("data-revealed", "true", { timeout: 10_000 });
  await page.getByRole("button", { name: "Create your tribute" }).click();
  await page.getByLabel("Tribute name").fill(tributeName);
  await page.getByRole("button", { name: "Write your backstory" }).click();
  await page.getByLabel("Backstory").fill("My little brother and I climb in the orchards. My token is a carved wooden pear.");
  await page.getByRole("button", { name: "Save backstory" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.getByRole("button", { name: "Continue to the Reaping" }).click();
  await page.getByRole("button", { name: "Skip scene" }).click();
  await page.getByRole("button", { name: "Board the train to the Capitol" }).click();
  await skipTrain(page);
  await playRunToArena(page, tributeName, opts);
}

/** The Capitol train cutscene between the Reaping and the Training Center, skipped. */
export async function skipTrain(page: Page) {
  await expect(phase(page)).toHaveAttribute("data-phase", "train");
  await page.getByRole("button", { name: "Skip scene" }).click();
  await page.getByRole("button", { name: "Arrive at the Training Center" }).click();
}

/** From the Training Center to the arena. A returning victor first passes the Reaping and the train (`fromReaping`). */
export async function playRunToArena(
  page: Page,
  _tributeName: string,
  opts: { beforeRise?: "fast-games" | "inspect-switch"; fromReaping?: boolean; train?: string[] } = {},
) {
  if (opts.fromReaping) {
    await expect(phase(page)).toHaveAttribute("data-phase", "reaping");
    await page.getByRole("button", { name: "Skip scene" }).click();
    await page.getByRole("button", { name: "Board the train to the Capitol" }).click();
    await skipTrain(page);
  }
  await expect(phase(page)).toHaveAttribute("data-phase", "training");
  // `train` lists station names to train one level each, in order (repeat a name for more levels).
  for (const skill of opts.train ?? []) {
    const hours = await page.getByTestId("hours-left").textContent();
    await page.getByRole("button", { name: `Train ${skill}` }).click();
    await expect(page.getByTestId("hours-left")).not.toHaveText(hours!);
  }
  await page.getByRole("button", { name: /Finish training/ }).click();
  await continueThroughPrivateSession(page);
  await expect(phase(page)).toHaveAttribute("data-phase", "interview");
  for (const answer of ["I'd tell him to keep climbing.", "He carved it the night before the Reaping.", "Sticky hands and tall trees!"]) {
    await expect(page.getByTestId("question")).toBeVisible();
    await page.getByLabel("Your answer").fill(answer);
    await page.getByRole("button", { name: "Answer" }).click();
    await expect(page.getByTestId("transcript")).toContainText(answer);
  }
  await page.getByRole("button", { name: "Enter the arena" }).click();
  await expect(phase(page)).toHaveAttribute("data-phase", "games");
  if (opts.beforeRise) {
    const toggle = page.getByRole("switch", { name: "Dev fast Games" });
    await expect(toggle).toBeVisible();
    if ((await toggle.getAttribute("aria-checked")) !== "true") await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    if (opts.beforeRise === "inspect-switch") {
      await page.reload();
      await expect(page.getByRole("switch", { name: "Dev fast Games" })).toHaveAttribute("aria-checked", "true");
      await page.getByRole("switch", { name: "Dev fast Games" }).click();
      await expect(page.getByRole("switch", { name: "Dev fast Games" })).toHaveAttribute("aria-checked", "false");
      await riseIntoArena(page);
      await expect(page.getByText("Dev fast Games")).toHaveCount(0);
      return;
    }
  }
  await riseIntoArena(page);
}

/** The private Gamemaker session: show the best skill, watch the scores on TV, move on. */
export async function continueThroughPrivateSession(page: Page, opts: { boldMove?: boolean } = {}) {
  await expect(phase(page)).toHaveAttribute("data-phase", "private_session");
  await page.getByTestId("private-session").locator("button[aria-pressed]").first().click();
  if (opts.boldMove) await page.getByLabel(/Make a bold move/).check();
  await page.getByRole("button", { name: "Begin the session" }).click();
  await page.getByRole("button", { name: "Watch the scores on TV" }).click({ timeout: 20_000 });
  await expect(page.getByTestId("score-broadcast").locator("li")).toHaveCount(24);
  await expect(page.getByTestId("broadcast-you")).toBeVisible();
  await page.getByRole("button", { name: "Continue to the interview" }).click();
}

/** The odds board on the morning of the Games. */
export async function riseIntoArena(page: Page) {
  await expect(page.getByTestId("odds-board")).toBeVisible();
  await page.getByRole("button", { name: "Rise into the arena" }).click();
}
