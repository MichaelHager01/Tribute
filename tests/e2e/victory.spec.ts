import { expect, type Page, test } from "@playwright/test";
import { phase, playToArena } from "./helpers";

/** Wins with the dev fast-Games switch, then watches the Victor's Village and the awards. */
async function winAndComeHome(page: Page, name: string, opts: { watchVillage?: boolean } = {}) {
  await playToArena(page, name, { beforeRise: "fast-games" });
  await expect(page.getByText("Dev fast Games")).toBeVisible();
  await page.getByRole("button", { name: /Skip preview/ }).click({ timeout: 15_000 }).catch(() => {});
  const result = page.getByTestId("games-result");
  await expect(result).toBeVisible({ timeout: 90_000 });
  await expect(result).toHaveAttribute("data-won", "true");
  await expect(result).toContainText(`${name}, Victor of the`);
  await expect(result).toContainText("1st");
  await expect(result).toContainText(/\+\d+ experience · \+\d+ fame/);
  await result.getByRole("button", { name: "Go home to the Victor's Village" }).click();

  // Never straight back into a new tribute: the Village cutscene, then the awards, then the main screen.
  const celebration = page.getByTestId("celebration");
  await expect(celebration).toHaveAttribute("data-stage", "village");
  await expect(page.locator("[data-scene=village] canvas")).toBeVisible();
  if (opts.watchVillage) await expect(celebration).toHaveAttribute("data-stage", "awards", { timeout: 45_000 });
  else await page.getByRole("button", { name: "Skip scene" }).click();
  await expect(page.getByTestId("award-countup")).toBeVisible();
  const experience = Number(await page.getByTestId("award-experience").getAttribute("data-final"));
  const fame = Number(await page.getByTestId("award-fame").getAttribute("data-final"));
  expect(experience).toBeGreaterThanOrEqual(150);
  expect(fame).toBeGreaterThanOrEqual(25);
  await expect(page.getByTestId("award-experience")).toHaveText(String(experience), { timeout: 5_000 });
  await page.getByRole("button", { name: "Continue to the main screen" }).click();
  await expect(page.getByTestId("main-screen")).toBeVisible();
  return { experience, fame };
}

async function mentorOnce(page: Page, victor: string, opts: { advice?: string; gift?: string } = {}) {
  await page.getByRole("button", { name: `Mentor: ${victor}` }).click();
  await expect(page).toHaveURL(/\/play\/mentor$/);
  if (opts.advice) await page.getByRole("button", { name: opts.advice }).click();
  if (opts.gift) {
    await page.getByRole("button", { name: opts.gift }).click();
    await expect(page.getByText("Sponsor gifts · 2 left")).toBeVisible();
  }
  const mentorResult = page.getByTestId("mentor-result");
  await expect(mentorResult).toBeVisible({ timeout: 90_000 });
  await expect(mentorResult).toContainText(new RegExp(`\\+\\d+ experience · \\+\\d+ fame for ${victor}`));
  await mentorResult.getByRole("button", { name: "Back to the main screen" }).click();
  await expect(page.getByTestId("mentor-award")).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByTestId("mentor-award")).toHaveCount(0);
}

test("victory: Village cutscene, awards, victor home, mentoring decay, and buying a better district", async ({ page }) => {
  test.setTimeout(300_000);
  const { experience, fame } = await winAndComeHome(page, "Hollis Dray", { watchVillage: true });

  await expect(page.getByTestId("experience")).toHaveText(String(experience));
  await expect(page.getByTestId("fame")).toHaveText(String(fame));
  await expect(page.getByTestId("victor-card")).toContainText("Hollis Dray");
  await expect(page.getByTestId("victor-card")).toContainText("Wins 1");
  await expect(page.getByTestId("option-victor")).toHaveAttribute("data-locked", "false");
  await expect(page.getByTestId("option-mentor")).toHaveAttribute("data-locked", "false");

  // The victor's home in their district's Victor's Village, animated.
  const home = page.getByTestId("victor-home");
  await expect(home).toHaveAttribute("data-victor", "Hollis Dray");
  await expect(home.locator("canvas")).toBeVisible();
  await expect(home).toContainText("bronze trophy");

  // Mentoring is unlimited, but each mentorship since the last win pays half (server-side).
  // Fast Games spare the mentee, so each mentee wins: 110 experience, then 55, then 27.
  const mentorOption = page.getByTestId("option-mentor");
  await expect(mentorOption).toContainText("Next mentorship pays 100%: 30–110 experience, 10–45 fame");
  await mentorOnce(page, "Hollis Dray", { advice: "Hunt", gift: "Send medicine" });
  const afterMentor = Number(await page.getByTestId("experience").textContent());
  expect(afterMentor).toBe(experience + 110);
  await expect(mentorOption).toContainText("Next mentorship pays 50%: 15–55 experience, 5–22 fame");
  await mentorOnce(page, "Hollis Dray");
  const afterSecond = Number(await page.getByTestId("experience").textContent());
  expect(afterSecond).toBe(afterMentor + 55);
  await expect(mentorOption).toContainText("Next mentorship pays 25%: 7–27 experience, 2–11 fame");
  await expect(page.getByRole("button", { name: "Mentor: Hollis Dray" })).toBeEnabled();

  // Spend experience on a better district for a new tribute.
  await page.getByRole("button", { name: "District 9 for 150 experience" }).click();
  await expect(phase(page)).toHaveAttribute("data-phase", "district");
  await expect(page.getByTestId("district-number")).toHaveText("9", { timeout: 10_000 });
  await page.getByRole("link", { name: /Main screen/ }).click();
  await expect(page.getByTestId("experience")).toHaveText(String(afterSecond - 150));
  await expect(page.getByTestId("active-run")).toContainText("District 9");
});

test("a victor can go back into the Games", async ({ page }) => {
  test.setTimeout(240_000);
  await winAndComeHome(page, "Maren Holt");
  await page.getByRole("button", { name: "Send back in: Maren Holt" }).click();
  await expect(page).toHaveURL(/\/play\/run$/);
  await expect(phase(page)).toHaveAttribute("data-phase", "reaping");
  await expect(page.getByTestId("welcome")).toContainText("Maren Holt");
  await page.getByRole("link", { name: /Main screen/ }).click();
  await expect(page.getByTestId("active-run")).toContainText("Victor back in the Games");
  await expect(page.getByRole("button", { name: "Mentor: Maren Holt" })).toBeDisabled();
});

test("regression: a 160-experience victor with an unfinished tribute can buy District 9 and send the victor back in", async ({ page }) => {
  test.setTimeout(300_000);
  const { experience } = await winAndComeHome(page, "Ansel Ward");
  expect(experience).toBeGreaterThanOrEqual(150);

  // Leave a new tribute unfinished (the state Michael's account was stuck in).
  await page.getByRole("button", { name: "Free roll (District 10–12)" }).click();
  await expect(phase(page)).toHaveAttribute("data-phase", "district");
  await page.getByRole("link", { name: /Main screen/ }).click();
  await expect(page.getByTestId("discard-note")).toBeVisible();
  await expect(page.getByTestId("blocked-reason")).toHaveCount(0);

  // Buying District 9 replaces the unfinished tribute.
  const buy = page.getByRole("button", { name: "District 9 for 150 experience" });
  await expect(buy).toBeEnabled();
  await buy.click();
  await expect(page.getByTestId("district-number")).toHaveText("9", { timeout: 10_000 });
  await page.getByRole("link", { name: /Main screen/ }).click();
  await expect(page.getByTestId("experience")).toHaveText(String(experience - 150));
  await expect(page.getByTestId("discard-note")).toContainText("refunds the 150 experience spent on District 9");

  // Sending the victor back in replaces it again and refunds the 150.
  const sendBack = page.getByRole("button", { name: "Send back in: Ansel Ward" });
  await expect(sendBack).toBeEnabled();
  await sendBack.click();
  await expect(phase(page)).toHaveAttribute("data-phase", "reaping");
  await expect(page.getByTestId("welcome")).toContainText("Ansel Ward");
  await page.getByRole("link", { name: /Main screen/ }).click();
  await expect(page.getByTestId("experience")).toHaveText(String(experience));
  await expect(page.getByTestId("active-run")).toContainText("Victor back in the Games");
  await expect(page.getByTestId("blocked-reason")).toContainText("Use Continue above");
  await expect(page.getByRole("button", { name: "District 9 for 150 experience" })).toBeDisabled();
});

test("the dev switch is off by default and turns back off", async ({ page }) => {
  test.setTimeout(150_000);
  await playToArena(page, "Corin Ashdown", { beforeRise: "inspect-switch" });
});
