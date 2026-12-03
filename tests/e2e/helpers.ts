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

/** Plays a fresh account through every pre-Games step as quickly as possible. */
export async function playToArena(page: Page, tributeName = "Wren Ashby") {
  await signUp(page, `fast-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`);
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
  await expect(phase(page)).toHaveAttribute("data-phase", "training");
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
}

/** The private Gamemaker session, once it exists in the flow. */
export async function continueThroughPrivateSession(page: Page) {
  const session = page.locator("[data-phase=private_session]");
  if (!(await session.isVisible().catch(() => false))) {
    await page.waitForTimeout(300);
    if (!(await session.isVisible().catch(() => false))) return;
  }
  await page.getByRole("button", { name: "Begin the session" }).click();
  await page.getByRole("button", { name: "Continue to the interview" }).click({ timeout: 30_000 });
}
