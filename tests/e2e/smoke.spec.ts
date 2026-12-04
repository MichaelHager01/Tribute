import { expect, type Page, test } from "@playwright/test";
import { continueThroughPrivateSession, freeRoll, riseIntoArena } from "./helpers";

// Needs Postgres running, migrations applied, and the INVITE_CODES seeded (`pnpm db:setup`).
const INVITE_CODE = process.env.E2E_INVITE_CODE ?? "PANEM-74";
const PASSWORD = "correct-horse-battery";
const BACKSTORY =
  "My little brother and I set snares for rabbits by the fence and swim in the river after the harvest. My token is a bent fishing hook our grandpa carved.";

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

test("full flow: district, creator, backstory, Reaping, train, training, interview, arena, and resume", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `tribute-${Date.now()}@example.test`;

  await page.goto("/play");
  await expect(page).toHaveURL(/\/sign-in$/);
  await signUp(page, email);

  // 0. Every player lands on the main screen: 0 experience and 0 fame, explained; victor and
  // mentor options visible but locked.
  await expect(page.getByTestId("main-screen")).toBeVisible();
  await expect(page.getByTestId("experience")).toHaveText("0");
  await expect(page.getByTestId("fame")).toHaveText("0");
  await expect(page.getByText("Spend it to create a new tribute from a better district.")).toBeVisible();
  await expect(page.getByText(/Each tribute's own renown/)).toBeVisible();
  for (const option of ["option-victor", "option-mentor"]) {
    await expect(page.getByTestId(option)).toHaveAttribute("data-locked", "true");
    await expect(page.getByTestId(option)).toContainText("Win a Games");
  }
  await expect(page.getByRole("button", { name: "District 9 for 150 experience" })).toBeDisabled();

  // 1. District declaration via the free roll.
  await freeRoll(page);
  const number = page.getByTestId("district-number");
  await expect(number).toHaveAttribute("data-revealed", "true", { timeout: 10_000 });
  const district = (await number.textContent())?.trim();
  expect(["10", "11", "12"]).toContain(district);

  // Resume: signing out and back in returns to the same phase without rerolling the district.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await signIn(page, email);
  await expect(page.getByTestId("active-run")).toContainText("District declaration");
  // An unfinished tribute (not reaped yet) never blocks the main screen; starting anything replaces it.
  await expect(page.getByTestId("discard-note")).toBeVisible();
  await expect(page.getByRole("button", { name: "Free roll (District 10–12)" })).toBeEnabled();
  await page.getByTestId("active-run").getByRole("link", { name: "Continue" }).click();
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
  await page.getByRole("button", { name: "Write your backstory" }).click();
  await expect(page.getByText(/too close to Katniss/)).toBeVisible();
  await page.getByLabel("Tribute name").fill("Wren Ashby");
  await page.getByRole("button", { name: "Write your backstory" }).click();

  // 3. Backstory, right after the creator: mock AI picks capped traits, canon claims are rejected.
  await expect(phase(page)).toHaveAttribute("data-phase", "backstory");
  await expect(page.getByRole("button", { name: "Continue to the Reaping" })).toBeDisabled();
  await page.getByLabel("Backstory").fill("My sister is Katniss.");
  await page.getByRole("button", { name: "Save backstory" }).click();
  await expect(page.getByText(/Keep them original/)).toBeVisible();
  await page.getByLabel("Backstory").fill(BACKSTORY);
  await page.getByRole("button", { name: "Save backstory" }).click();
  await expect(page.getByTestId("traits")).toContainText("Trapper");
  await expect(page.getByTestId("traits")).toContainText("Swimmer");
  await page.reload();
  await expect(page.getByLabel("Backstory")).toHaveValue(BACKSTORY);
  await page.getByRole("button", { name: "Continue to the Reaping" }).click();

  // 4. Reaping cutscene calls the tribute's name.
  await expect(phase(page)).toHaveAttribute("data-phase", "reaping");
  const reaping = page.locator("[data-scene=reaping]");
  await expect(reaping.locator("canvas")).toBeVisible();
  await expect(reaping).toHaveAttribute("data-last-line", "Wren Ashby!", { timeout: 60_000 });
  await page.getByRole("button", { name: "Skip scene" }).click();
  await page.getByRole("button", { name: "Board the train to the Capitol" }).click();

  // 5. The Capitol train: resumes on reload, plays out in about 10-15 seconds, then the Training Center.
  await expect(phase(page)).toHaveAttribute("data-phase", "train");
  await page.reload();
  await expect(phase(page)).toHaveAttribute("data-phase", "train");
  const train = page.locator("[data-scene=train]");
  await expect(train.locator("canvas")).toBeVisible();
  const boarded = Date.now();
  await expect(train).toHaveAttribute("data-last-line", /out of District \d+\./);
  const arrive = page.getByRole("button", { name: "Arrive at the Training Center" });
  await expect(arrive).toBeVisible({ timeout: 20_000 });
  expect((Date.now() - boarded) / 1000).toBeGreaterThan(9);
  expect((Date.now() - boarded) / 1000).toBeLessThan(17);
  await expect(train).toHaveAttribute("data-last-line", /Capitol glitters across the lake/);
  await expect(page.getByRole("button", { name: "Skip scene" })).toHaveCount(0);
  await arrive.click();

  // 6. Training Center.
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

  // Watch other tributes, receive an alliance offer, and ask someone to ally.
  await page.getByRole("tab", { name: "Tributes" }).click();
  const list = page.getByTestId("tribute-list");
  const first = list.locator("li").first();
  const firstName = (await first.textContent())!.split(" D")[0].trim();
  await first.getByRole("button", { name: /^Watch / }).click();
  await expect(page.getByTestId("training-message")).toContainText(`You watch ${firstName} train`);
  await expect(first).not.toContainText("Not watched yet");
  const offer = page.getByTestId("alliance-offer");
  await expect(offer).toBeVisible({ timeout: 15_000 });
  await offer.getByRole("button", { name: "Accept" }).click();
  await expect(page.getByTestId("training-message")).toContainText("are allies");
  await expect(page.getByText("Allies 1/2")).toBeVisible();
  await list.getByRole("button", { name: /^Ask .* to ally$/ }).first().click();
  await expect(page.getByTestId("training-message")).toContainText(/agrees to an alliance|turns you down/);
  await page.reload();
  await page.getByRole("tab", { name: "Tributes" }).click();
  await expect(page.getByText(/Allies [12]\/2/)).toBeVisible();

  // 7. Private session with a bold move, the TV broadcast of all 24 scores, then Caesar, whose
  // questions come from the backstory and the training score.
  await page.getByRole("button", { name: /Finish training/ }).click();
  await continueThroughPrivateSession(page, { boldMove: true });
  await expect(phase(page)).toHaveAttribute("data-phase", "interview");
  const expectedDetails = ["little brother", "training score", "fishing hook"];
  const stage = page.getByTestId("interview-stage");
  await expect(stage).toHaveAttribute("data-camera", "behind-tribute");
  await expect(stage).toHaveAttribute("data-mood", "waiting");
  for (const [i, answer] of ["I'd tell him to keep the fire going.", "Grandpa made it for me before he passed.", "Haha, cold water and good fishing!"].entries()) {
    await expect(page.getByTestId("question")).toContainText(expectedDetails[i]);
    await page.getByLabel("Your answer").fill(answer);
    await page.getByRole("button", { name: "Answer" }).click();
    await expect(page.getByTestId("transcript")).toContainText(answer);
    // The crowd acts out the reaction the scoring returned for this answer.
    const reaction = (await page.getByTestId("transcript").locator("li").nth(i).locator("p").last().textContent())!;
    await expect(page.getByTestId("crowd-reaction")).toContainText(reaction);
    await expect(stage).toHaveAttribute("data-mood", /^(cheer|laugh|gasp|boo|silence)$/);
  }
  await expect(page.getByTestId("interview-result")).toBeVisible();
  await expect(page.getByTestId("capitol-feed").locator("li").first()).toBeVisible();
  await page.getByRole("button", { name: "Enter the arena" }).click();
  await expect(phase(page)).toHaveAttribute("data-phase", "games");
  await expect(page.getByTestId("odds-board").locator("li")).toHaveCount(24);
  await expect(page.getByTestId("odds-you")).toContainText("Wren Ashby");
  await riseIntoArena(page);

  // 8. The arena: the map preview (overview, then the move-in to the plate, skippable), which
  // holds the sim still, then the launch countdown, then stepping off the plate early sets off the mines.
  const arena = page.getByTestId("arena");
  await expect(arena.locator("canvas")).toBeVisible();
  const preview = page.getByTestId("arena-preview");
  await expect(preview).toHaveAttribute("data-stage", "overview", { timeout: 15_000 });
  await expect(page.getByTestId("countdown")).toHaveCount(0);
  await expect(preview).toHaveAttribute("data-stage", "move-in", { timeout: 10_000 });
  await page.getByRole("button", { name: /Skip preview/ }).click();
  await expect(preview).toHaveCount(0);
  await expect(page.getByTestId("countdown")).toBeVisible({ timeout: 5_000 });
  await expect(page.getByTestId("countdown").locator("p").first()).toHaveText(/^(10|9)$/);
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
  // The Capitol Feed reacts to the player's fall in the background (mock AI here).
  await expect(page.getByTestId("games-capitol-feed")).toContainText("has fallen", { timeout: 10_000 });
  await result.getByRole("button", { name: "Back to the main screen" }).click();

  // The fallen tribute is remembered on the main screen; no run is active.
  await expect(page.getByTestId("main-screen")).toBeVisible();
  await expect(page.getByTestId("main-screen").getByText("Wren Ashby")).toBeVisible();
  await expect(page.getByTestId("active-run")).toHaveCount(0);
  await expect(page.getByTestId("experience")).toHaveText("0");
});
