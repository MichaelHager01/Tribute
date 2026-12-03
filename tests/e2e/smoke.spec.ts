import { expect, type Page, test } from "@playwright/test";

// Needs Postgres running, migrations applied, and the INVITE_CODES seeded (`pnpm db:setup`).
const INVITE_CODE = process.env.E2E_INVITE_CODE ?? "PANEM-74";
const PASSWORD = "correct-horse-battery";

async function signUp(page: Page, email: string, name = "Wren of Eleven") {
  await page.goto("/sign-up");
  await page.getByLabel("Invite code").fill(INVITE_CODE);
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/play$/);
}

async function signIn(page: Page, email: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/play$/);
}

const phase = (page: Page) => page.getByTestId("phase");

test("health endpoint reports the database and mock AI", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBe(true);
  expect(await res.json()).toMatchObject({ ok: true, database: "ok", aiProvider: "mock" });
});

test("sign-up rejects an invalid invite code", async ({ page }) => {
  await page.goto("/sign-up");
  await page.getByLabel("Invite code").fill("NOT-A-REAL-CODE");
  await page.getByLabel("Display name").fill("Nobody");
  await page.getByLabel("Email").fill(`nobody-${Date.now()}@example.test`);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("That invite code is not valid.")).toBeVisible();
  await expect(page).toHaveURL(/\/sign-up$/);
});

test("pre-Games flow: district, creator, Reaping, Training Center, and resume", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `tribute-${Date.now()}@example.test`;

  await page.goto("/play");
  await expect(page).toHaveURL(/\/sign-in$/);
  await signUp(page, email);

  // 1. District declaration: a new player never lands straight in training.
  await expect(phase(page)).toHaveAttribute("data-phase", "district");
  const number = page.getByTestId("district-number");
  await expect(number).toHaveAttribute("data-revealed", "true", { timeout: 10_000 });
  const district = (await number.textContent())?.trim();
  expect(["10", "11", "12"]).toContain(district);

  // Resume: signing out and back in returns to the same phase without rerolling the district.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await signIn(page, email);
  await expect(phase(page)).toHaveAttribute("data-phase", "district");
  await expect(number).toHaveAttribute("data-revealed", "true", { timeout: 10_000 });
  await expect(number).toHaveText(district!);
  await page.getByRole("button", { name: "Create your tribute" }).click();

  // 2. Creator: starting skills shown, canon names rejected, original tribute saved.
  await expect(phase(page)).toHaveAttribute("data-phase", "creation");
  await expect(page.getByTestId("starting-skills").locator("li").first()).toBeVisible();
  await page.getByRole("tab", { name: "Hair" }).click();
  await page.getByRole("button", { name: "Next Hair style" }).click();
  await page.getByLabel("Tribute name").fill("Katniss");
  await page.getByRole("button", { name: "Go to the Reaping" }).click();
  await expect(page.getByText(/too close to Katniss/)).toBeVisible();
  await page.getByLabel("Tribute name").fill("Wren Ashby");
  await page.getByRole("button", { name: "Go to the Reaping" }).click();

  // 3. Reaping cutscene calls the tribute's name.
  await expect(phase(page)).toHaveAttribute("data-phase", "reaping");
  const reaping = page.locator("[data-scene=reaping]");
  await expect(reaping.locator("canvas")).toBeVisible();
  await expect(reaping).toHaveAttribute("data-last-line", "Wren Ashby!", { timeout: 60_000 });
  await page.getByRole("button", { name: "Skip scene" }).click();
  await page.getByRole("button", { name: "Board the train to the Capitol" }).click();

  // 4. Training Center.
  await expect(phase(page)).toHaveAttribute("data-phase", "training");
  await expect(page.locator("[data-scene=training] canvas")).toBeVisible();
  await expect(page.getByTestId("welcome")).toHaveText(`Wren Ashby · District ${district}`);

  await page.reload();
  await expect(phase(page)).toHaveAttribute("data-phase", "training");

  // Spend training hours (saved on the server).
  await expect(page.getByTestId("hours-left")).toContainText("12");
  await page.getByRole("button", { name: "Train Archery" }).click();
  await expect(page.getByTestId("hours-left")).toHaveText(/^(9|10) hours left$/);
  const afterArchery = await page.getByTestId("hours-left").textContent();
  await page.reload();
  await expect(page.getByTestId("hours-left")).toHaveText(afterArchery!);

  // Standalone backstory step with mock AI traits.
  await page.getByRole("link", { name: "Backstory" }).first().click();
  await page.getByLabel("Backstory").fill("I set snares for rabbits by the orchard and swim in the river after the harvest.");
  await page.getByRole("button", { name: "Save backstory" }).click();
  await expect(page.getByTestId("traits")).toContainText("Trapper");
  await expect(page.getByTestId("traits")).toContainText("Swimmer");
  await page.getByLabel("Backstory").fill("My sister is Katniss.");
  await page.getByRole("button", { name: "Save backstory" }).click();
  await expect(page.getByText(/Keep them original/)).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();

  // Finish training and face Caesar.
  await page.getByRole("button", { name: /Finish training/ }).click();
  await expect(phase(page)).toHaveAttribute("data-phase", "interview");
  for (const answer of ["The orchards! I climb higher than anyone in District 11.", "My little brother. I promised him I'd come home.", "Haha, I'd sleep for a week!"]) {
    await expect(page.getByTestId("question")).toBeVisible();
    await page.getByLabel("Your answer").fill(answer);
    await page.getByRole("button", { name: "Answer" }).click();
    await expect(page.getByTestId("transcript")).toContainText(answer);
  }
  await expect(page.getByTestId("interview-result")).toBeVisible();
  await expect(page.getByTestId("capitol-feed").locator("li").first()).toBeVisible();
  await page.getByRole("button", { name: "Enter the arena" }).click();
  await expect(phase(page)).toHaveAttribute("data-phase", "games");

  // 5. The 74th arena: launch countdown, then stepping off the plate early sets off the mines.
  const arena = page.getByTestId("arena");
  await expect(arena.locator("canvas")).toBeVisible();
  await expect(page.getByTestId("countdown")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("hud-alive")).toHaveText("24 left");
  await arena.locator("canvas").click();
  await page.keyboard.down("s");
  await page.waitForTimeout(150);
  await page.keyboard.up("s");
  await expect(page.getByText(/The ground is mined/)).toBeVisible();
  await page.keyboard.down("s");
  await page.waitForTimeout(300);
  await page.keyboard.up("s");
  const result = page.getByTestId("games-result");
  await expect(result).toBeVisible({ timeout: 10_000 });
  await expect(result).toHaveAttribute("data-won", "false");
  await expect(result).toContainText("Stepped off the plate before the gong");
  await expect(result).toContainText("24th");
  await result.getByRole("button", { name: "A new Reaping" }).click();

  // The fallen tribute is saved; the player is reaped again as a brand-new tribute.
  await expect(phase(page)).toHaveAttribute("data-phase", "district");
  await expect(page.getByTestId("welcome")).toHaveText("Welcome, Wren of Eleven");
});
