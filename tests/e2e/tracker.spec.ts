import { expect, test } from "@playwright/test";

/**
 * Full user journey against a real dev server and a throwaway database
 * (see playwright.config.ts). Tests run in order and share that database.
 */
test.describe.configure({ mode: "serial" });

const total = (page: import("@playwright/test").Page) => page.getByTestId("calorie-total");

test("starts empty", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Nothing logged yet")).toBeVisible();
  await expect(total(page)).toHaveText("0");
});

test("adds foods into meals, updates totals and persists across reloads", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Nothing logged yet")).toBeVisible();

  await page.getByRole("radio", { name: "Breakfast" }).click();
  await page.getByRole("button", { name: "Add Egg (large, boiled)" }).click();
  await page.getByRole("button", { name: "Add Banana" }).click();

  await page.getByRole("radio", { name: "Dinner" }).click();
  await page.getByLabel("Search foods").fill("chicken");
  await page.getByLabel("Search foods").press("Enter");

  // 78 + 105 + 165
  await expect(total(page)).toHaveText("348");
  await expect(page.getByTestId("meal-breakfast")).toContainText("183 kcal");
  await expect(page.getByTestId("meal-dinner")).toContainText("Chicken breast (grilled)");

  // +0.5 serving of chicken → 348 + 82.5 = 430.5 → 431
  const inc = page.getByRole("button", { name: "Increase servings of Chicken breast (grilled)" });
  await expect(inc).toBeEnabled();
  const saved = page.waitForResponse((r) => r.url().includes("/api/log/") && r.request().method() === "PATCH");
  await inc.click();
  await expect(total(page)).toHaveText("431");
  expect((await saved).ok()).toBe(true); // don't reload before the server has the change

  await page.reload();
  await expect(total(page)).toHaveText("431");
  await expect(page.getByTestId("meal-dinner")).toContainText("1.5 ×");
});

test("moves an entry to another meal", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("meal-breakfast")).toContainText("Banana");

  const saved = page.waitForResponse((r) => r.url().includes("/api/log/") && r.request().method() === "PATCH");
  await page.getByLabel("Move Banana to meal").selectOption("snacks");
  expect((await saved).ok()).toBe(true);

  await expect(page.getByTestId("meal-snacks")).toContainText("Banana");
  await expect(page.getByTestId("meal-breakfast")).not.toContainText("Banana");
  await expect(page.getByTestId("meal-breakfast")).toContainText("78 kcal"); // egg only
  await expect(total(page)).toHaveText("431"); // totals unchanged

  await page.reload();
  await expect(page.getByTestId("meal-snacks")).toContainText("Banana");
  await expect(page.getByLabel("Move Banana to meal")).toHaveValue("snacks");
});

test("creates, logs and deletes a custom food", async ({ page }) => {
  await page.goto("/");
  await expect(total(page)).toHaveText("431");

  await page.getByLabel("Search foods").fill("Lasagna");
  await page.getByRole("button", { name: "Create it as a custom food" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a custom food" });
  await expect(dialog.getByLabel("Name")).toHaveValue("Lasagna");
  await dialog.getByLabel("Serving size").fill("1 slice");
  await dialog.getByLabel(/Calories/).fill("350");
  await dialog.getByLabel(/Protein/).fill("20");
  await dialog.getByRole("button", { name: "Create food" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("radio", { name: "Lunch" }).click();
  await page.getByRole("button", { name: "Add Lasagna" }).click();
  await expect(total(page)).toHaveText("781");
  await expect(page.getByTestId("meal-lunch")).toContainText("Lasagna");

  // Edit it: the list shows the new values, the logged entry keeps its snapshot.
  await page.getByRole("button", { name: "Edit custom food Lasagna" }).click();
  const edit = page.getByRole("dialog", { name: "Edit custom food" });
  await expect(edit.getByLabel(/Calories/)).toHaveValue("350");
  await edit.getByLabel(/Calories/).fill("400");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByRole("list", { name: "Food results" })).toContainText("400 kcal");
  await expect(total(page)).toHaveText("781");

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete custom food Lasagna" }).click();
  await expect(page.getByRole("button", { name: "Add Lasagna" })).toBeHidden();
  // Already-logged entry stays
  await expect(page.getByTestId("meal-lunch")).toContainText("Lasagna");
});

test("edits goals", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Edit goals" }).click();
  const dialog = page.getByRole("dialog", { name: "Daily goals" });
  await dialog.getByLabel(/Calories/).fill("700");
  await dialog.getByLabel(/Protein/).fill("150");
  await dialog.getByRole("button", { name: "Save goals" }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText("of 700 kcal")).toBeVisible();
  await expect(page.getByText(/81 kcal over goal/)).toBeVisible();
  await expect(page.getByTestId("macro-protein")).toContainText("of 150 g");

  await page.reload();
  await expect(page.getByText("of 700 kcal")).toBeVisible();
});

test("shows the week chart and navigates days", async ({ page }) => {
  await page.goto("/");
  const chart = page.getByRole("region", { name: "Last 7 days" });
  await expect(chart).toContainText("Avg 781 kcal over 1 logged day");

  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(page.getByText("Yesterday")).toBeVisible();
  await expect(page.getByText("Nothing logged yet")).toBeVisible();
  await expect(total(page)).toHaveText("0");
  await page.getByRole("button", { name: "Jump to today" }).click();
  await expect(total(page)).toHaveText("781");
});

test("exports CSV", async ({ page }) => {
  await page.goto("/");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Export CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("calorie-log.csv");
  const fs = await import("node:fs/promises");
  const csv = (await fs.readFile((await download.path())!, "utf8")).replace(/^﻿/, "");
  const lines = csv.trim().split(/\r\n/);
  expect(lines).toHaveLength(5); // header + 4 entries
  expect(csv).toContain(',breakfast,"Egg (large, boiled)",'); // comma in name → quoted
});

test("backs up and restores without duplicating", async ({ page }) => {
  await page.goto("/");
  await expect(total(page)).toHaveText("781");
  await page.getByRole("button", { name: "Backup, restore and export" }).click();
  const dialog = page.getByRole("dialog", { name: "Your data" });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("link", { name: /Download backup/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^calorie-tracker-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const file = (await download.path())!;
  await dialog.getByRole("button", { name: "Done" }).click();

  // Lose an entry, then restore: only the missing one comes back.
  await page.getByRole("button", { name: "Remove Banana" }).click();
  await expect(total(page)).toHaveText("676");
  await page.getByRole("button", { name: "Backup, restore and export" }).click();
  await dialog.getByTestId("restore-input").setInputFiles(file);
  await expect(dialog.getByRole("status")).toHaveText("Added 1 entry. Goals restored. 3 already here, skipped.");
  await expect(total(page)).toHaveText("781");
  await expect(page.getByTestId("meal-snacks")).toContainText("Banana"); // back in the meal it was in
});

test("switches the history range", async ({ page }) => {
  await page.goto("/");
  await expect(total(page)).toHaveText("781");
  await page.getByRole("radio", { name: "30d" }).click();
  const chart = page.getByRole("region", { name: "Last 30 days" });
  await expect(chart).toContainText("Avg 781 kcal over 1 logged day");
  await expect(chart).toContainText("1 over goal");
  await page.reload();
  await expect(page.getByRole("region", { name: "Last 30 days" })).toBeVisible(); // remembered
  await page.getByRole("radio", { name: "7d" }).click();
  await expect(page.getByRole("region", { name: "Last 7 days" })).toBeVisible();
});

test("dark mode toggles and persists without a flash", async ({ page }) => {
  await page.goto("/");
  await expect(total(page)).toHaveText("781");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: /Switch to light theme/ }).click(); // system → light
  await page.getByRole("button", { name: /Switch to dark theme/ }).click(); // light → dark
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(21, 17, 24)");

  // The inline script applies it before hydration on the next load.
  await page.reload({ waitUntil: "commit" });
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: /Switch to system theme/ }).click(); // dark → system (light here)
  await expect(html).toHaveAttribute("data-theme", "light");
});

test("removes entries", async ({ page }) => {
  await page.goto("/");
  for (const name of ["Egg (large, boiled)", "Banana", "Chicken breast (grilled)", "Lasagna"]) {
    await page.getByRole("button", { name: `Remove ${name}` }).click();
  }
  await expect(page.getByText("Nothing logged yet")).toBeVisible();
  await page.reload();
  await expect(total(page)).toHaveText("0");
});
