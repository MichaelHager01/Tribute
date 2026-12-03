import { expect, test } from "@playwright/test";

// Needs Postgres running, migrations applied, and the INVITE_CODES seeded (`pnpm db:setup`).
const INVITE_CODE = process.env.E2E_INVITE_CODE ?? "PANEM-74";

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
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("That invite code is not valid.")).toBeVisible();
  await expect(page).toHaveURL(/\/sign-up$/);
});

test("sign up with an invite, sign out, sign back in, and see the arena canvas", async ({ page }) => {
  const email = `tribute-${Date.now()}@example.test`;
  const password = "correct-horse-battery";

  await page.goto("/play");
  await expect(page).toHaveURL(/\/sign-in$/);

  await page.goto("/sign-up");
  await page.getByLabel("Invite code").fill(INVITE_CODE);
  await page.getByLabel("Display name").fill("Wren of Eleven");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByTestId("welcome")).toHaveText("Welcome, Wren of Eleven");
  await expect(page.getByTestId("phaser-game").locator("canvas")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByTestId("phaser-game").locator("canvas")).toBeVisible();
});
