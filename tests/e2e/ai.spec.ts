import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * AI add-food flows. /api/ai/* are mocked in the browser (deterministic, no Gemini
 * quota); everything else (batch save, log, DB) is real, against the E2E temp DB.
 */
test.describe.configure({ mode: "serial" });

const total = (page: Page) => page.getByTestId("calorie-total");
// Our error notices (Next.js also renders a hidden role="alert" route announcer).
const notice = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

// 1×1 PNG, decodable so the preview <img> renders.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const item = (name: string, emoji: string, calories: number, confidence = "high") => ({
  name,
  emoji,
  servingSize: "1 portion",
  calories,
  protein: 10,
  carbs: 20,
  fat: 5,
  confidence,
});
const analysis = (source: "text" | "image", items: ReturnType<typeof item>[], notes = "Typical portions assumed.") => ({
  source,
  model: "mock",
  items,
  totals: { calories: items.reduce((s, i) => s + i.calories, 0), protein: 0, carbs: 0, fat: 0 },
  notes,
});

/** Open the app and wait until React has hydrated and loaded the log (clicks before that are lost). */
async function open(page: Page) {
  await page.goto("/");
  await expect(page.getByText("Nothing logged yet")).toBeVisible();
}

async function fulfillAfter(route: Route, ms: number, status: number, body: unknown) {
  await new Promise((r) => setTimeout(r, ms));
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// The E2E database is a throwaway temp file, so clearing it between tests is safe.
test.afterEach(async ({ request }) => {
  const entries = (await (await request.get(`/api/log?date=${today()}`)).json()) as { id: number }[];
  for (const e of entries) await request.delete(`/api/log/${e.id}`);
  const foods = (await (await request.get("/api/foods")).json()) as { id: string }[];
  for (const f of foods) await request.delete(`/api/foods/${f.id}`);
});

test("describe a meal: spinner, review, untick, add, persists", async ({ page }) => {
  let sentBody: unknown;
  await page.route("**/api/ai/text", async (route) => {
    sentBody = route.request().postDataJSON();
    await fulfillAfter(route, 800, 200, analysis("text", [item("Grilled chicken", "🍗", 250), item("Rice", "🍚", 200), item("Side salad", "🥗", 80, "low")]));
  });

  await open(page);
  await page.getByRole("radio", { name: "Lunch" }).click();
  await page.getByRole("tab", { name: /Describe/ }).click();
  await page.getByLabel("What did you eat?").fill("grilled chicken with rice and salad");
  await page.getByRole("button", { name: /Look up nutrition/ }).click();

  await expect(page.getByRole("status").filter({ hasText: "Estimating nutrition" })).toBeVisible();
  await expect(page.getByText("Found 3 foods")).toBeVisible();
  expect(sentBody).toEqual({ description: "grilled chicken with rice and salad" });
  await expect(page.getByText("Unsure")).toBeVisible(); // low-confidence badge

  await page.getByLabel("Include Side salad").uncheck();
  await page.getByRole("button", { name: "More Rice" }).click(); // ×1.5 → 300 kcal
  await page.getByRole("button", { name: "Add 2 items to Lunch" }).click();

  await expect(page.getByText("✓ Added 2 items to Lunch")).toBeVisible();
  await expect(page.getByText("Found 3 foods")).toBeHidden();
  await expect(page.getByLabel("What did you eat?")).toHaveValue("");
  await expect(total(page)).toHaveText("550");
  await expect(page.getByTestId("meal-lunch")).toContainText("Grilled chicken");
  await expect(page.getByTestId("meal-lunch")).not.toContainText("Side salad");

  await page.reload();
  await expect(total(page)).toHaveText("550");
  await expect(page.getByTestId("meal-lunch")).toContainText("1.5 × 1 portion");
});

test("photo: preview, all items shown for confirmation, add, persists", async ({ page }) => {
  let multipart = "";
  await page.route("**/api/ai/image", async (route) => {
    multipart = route.request().postDataBuffer()?.toString("latin1") ?? "";
    await fulfillAfter(
      route,
      800,
      200,
      analysis("image", [item("Fried egg", "🍳", 90), item("Bacon", "🥓", 85), item("Toast", "🍞", 80), item("Banana", "🍌", 105)])
    );
  });

  await open(page);
  await page.getByRole("radio", { name: "Breakfast" }).click();
  await page.getByRole("tab", { name: /Photo/ }).click();
  await expect(page.getByRole("button", { name: "Take photo" })).toBeVisible();
  await page.getByTestId("photo-input").setInputFiles({ name: "breakfast.png", mimeType: "image/png", buffer: PNG });

  await expect(page.getByRole("img", { name: "Your meal photo" })).toBeVisible();
  await page.getByLabel("Optional note about the photo").fill("one of each");
  await page.getByRole("button", { name: /Analyze photo/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Looking at your meal" })).toBeVisible();

  await expect(page.getByText("Found 4 foods")).toBeVisible();
  expect(multipart).toContain('name="image"');
  expect(multipart).toContain("one of each");
  for (const name of ["Fried egg", "Bacon", "Toast", "Banana"]) await expect(page.getByLabel(`Include ${name}`)).toBeChecked();
  await expect(page.getByRole("img", { name: "Your meal photo" })).toBeVisible(); // preview stays during review

  await page.getByRole("button", { name: "Add 4 items to Breakfast" }).click();
  await expect(page.getByText("✓ Added 4 items to Breakfast")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload photo" })).toBeVisible(); // reset for the next photo
  await expect(total(page)).toHaveText("360");

  await page.reload();
  await expect(page.getByTestId("meal-breakfast")).toContainText("Banana");
  await expect(total(page)).toHaveText("360");
});

test("friendly errors with retry, and nothing is logged on failure", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/ai/text", async (route) => {
    calls++;
    if (calls === 1) return fulfillAfter(route, 200, 503, { error: "The AI service is busy right now. Try again in a moment." });
    return fulfillAfter(route, 200, 200, analysis("text", [item("Pad thai", "🍜", 600)]));
  });
  await page.route("**/api/ai/image", (route) =>
    fulfillAfter(route, 200, 422, {
      error: "No food",
      analysis: analysis("image", [], "The photo shows a laptop keyboard."),
    })
  );

  await open(page);
  await page.getByRole("tab", { name: /Describe/ }).click();
  await page.getByLabel("What did you eat?").fill("pad thai");
  await page.getByRole("button", { name: /Look up nutrition/ }).click();
  await expect(notice(page)).toContainText("The AI service is busy right now. Please try again in a moment.");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Found 1 food")).toBeVisible();
  await expect(notice(page)).toBeHidden();

  await page.getByRole("tab", { name: /Photo/ }).click();
  await page.getByTestId("photo-input").setInputFiles({ name: "desk.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: /Analyze photo/ }).click();
  await expect(notice(page)).toContainText("We couldn't spot any food in that photo. The photo shows a laptop keyboard.");

  // Unconfirmed text result survived the tab switch
  await page.getByRole("tab", { name: /Describe/ }).click();
  await expect(page.getByText("Found 1 food")).toBeVisible();
  await expect(total(page)).toHaveText("0");
});

test("cancel a slow lookup", async ({ page }) => {
  await page.route("**/api/ai/text", (route) => fulfillAfter(route, 10_000, 200, analysis("text", [item("Soup", "🍲", 200)])));
  await open(page);
  await page.getByRole("tab", { name: /Describe/ }).click();
  await page.getByLabel("What did you eat?").fill("soup");
  await page.getByRole("button", { name: /Look up nutrition/ }).click();
  await expect(page.getByText("Estimating nutrition")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Estimating nutrition")).toBeHidden();
  await expect(notice(page)).toBeHidden();
  await expect(page.getByRole("button", { name: /Look up nutrition/ })).toBeEnabled();
});

test("unmatched quick search can be sent to the AI", async ({ page }) => {
  let sent: unknown;
  await page.route("**/api/ai/text", async (route) => {
    sent = route.request().postDataJSON();
    await fulfillAfter(route, 100, 200, analysis("text", [item("Pad thai", "🍜", 600)]));
  });
  await open(page);
  await page.getByLabel("Search foods").fill("pad thai");
  await page.getByRole("button", { name: /Ask AI about/ }).click();
  await expect(page.getByRole("tab", { name: /Describe/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Found 1 food")).toBeVisible();
  expect(sent).toEqual({ description: "pad thai" });
});

test("save an AI result as a custom food, then quick-add it", async ({ page }) => {
  await page.route("**/api/ai/text", (route) =>
    fulfillAfter(route, 100, 200, analysis("text", [item("Chicken katsu curry", "🍛", 720), item("Miso soup", "🍜", 40)]))
  );
  await open(page);
  await page.getByRole("tab", { name: /Describe/ }).click();
  await page.getByLabel("What did you eat?").fill("katsu curry and miso soup");
  await page.getByRole("button", { name: /Look up nutrition/ }).click();
  await expect(page.getByText("Found 2 foods")).toBeVisible();

  // Save one item without logging anything
  await page.getByRole("button", { name: "Save Chicken katsu curry to your foods" }).click();
  await expect(page.getByRole("button", { name: "Chicken katsu curry is saved to your foods" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Save Miso soup to your foods" })).toBeEnabled();
  await expect(total(page)).toHaveText("0");

  // Discard the AI result; the saved food lives on in Quick add
  await page.getByRole("button", { name: "Discard" }).click();
  await page.getByRole("tab", { name: /Quick add/ }).click();
  await page.getByRole("button", { name: "Custom", exact: true }).click();
  await page.getByRole("button", { name: "Add Chicken katsu curry" }).click();
  await expect(total(page)).toHaveText("720");

  // Persisted, and a repeat lookup shows it as already saved (no duplicate)
  await page.reload();
  await expect(total(page)).toHaveText("720");
  await page.getByRole("tab", { name: /Describe/ }).click();
  await page.getByLabel("What did you eat?").fill("katsu curry again");
  await page.getByRole("button", { name: /Look up nutrition/ }).click();
  await expect(page.getByRole("button", { name: "Chicken katsu curry is saved to your foods" })).toBeDisabled();
});
