// Customer journeys in a real browser at phone size (390 × 844).
import { expect, test, type Page } from "@playwright/test";

const fruit = (page: Page, name: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
const more = (page: Page, short: string) => page.getByRole("button", { name: `One more pack of ${short}` });
const less = (page: Page, short: string) => page.getByRole("button", { name: `One pack less of ${short}` });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Four fruits. Every ingredient listed.");
});

test("UI-01 shows all four fruits with ingredients, pack and price", async ({ page }) => {
  await expect(fruit(page, "Dried Banana (Sukeli)")).toContainText("Banana. Nothing added.");
  await expect(fruit(page, "Dried Banana (Sukeli)")).toContainText("₹120 · 100 g");
  await expect(fruit(page, "Dried Pineapple")).toContainText("Pineapple, sugar, salt.");
  await expect(fruit(page, "Dried Pineapple")).toContainText("₹160 · 100 g");
  await expect(fruit(page, "Dried Papaya")).toContainText("Papaya, sugar.");
  await expect(fruit(page, "Dried Papaya")).toContainText("₹150 · 100 g");
  await expect(fruit(page, "Dried Chikku")).toContainText("Chikku. Nothing added.");
  await expect(fruit(page, "Dried Chikku")).toContainText("₹100 · 50 g");
  await expect(page.getByText("Delivery by India Post is ₹80. Free when you order 4 packs or more.")).toBeVisible();
});

test("UI-02 lists coming-soon fruit without buy buttons", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Coming next." })).toBeVisible();
  await expect(page.getByText("Mango", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Mango/ })).toHaveCount(0);
});

test("UI-03 adding and removing packs updates totals and the free-delivery nudge", async ({ page }) => {
  await more(page, "Banana").click();
  await more(page, "Banana").click();
  await more(page, "Pineapple").click();
  const summary = page.locator(".summary");
  await expect(summary).toContainText("Subtotal (3 packs): ₹400");
  await expect(summary).toContainText("Delivery: ₹80");
  await expect(summary).toContainText("Total: ₹480");
  await expect(summary).toContainText("With a ₹100 pack your total goes from ₹480 to ₹500.");

  await more(page, "Chikku").click();
  await expect(summary).toContainText("Delivery: Free");
  await expect(summary).toContainText("Total: ₹500");

  await less(page, "Chikku").click();
  await less(page, "Pineapple").click();
  await less(page, "Banana").click();
  await less(page, "Banana").click();
  await expect(summary).toHaveCount(0);
});

test("UI-04 quantity cannot go below 0 or above 20", async ({ page }) => {
  await less(page, "Papaya").click();
  await expect(fruit(page, "Dried Papaya").locator("output")).toHaveText("0");
  for (let i = 0; i < 22; i++) await more(page, "Papaya").click();
  await expect(fruit(page, "Dried Papaya").locator("output")).toHaveText("20");
});

test("UI-05 the cart survives a page refresh", async ({ page }) => {
  await more(page, "Banana").click();
  await more(page, "Chikku").click();
  await page.reload();
  await expect(fruit(page, "Dried Banana (Sukeli)").locator("output")).toHaveText("1");
  await expect(page.locator(".summary")).toContainText("Total: ₹300");
});

test("UI-06 the cart can be used with the keyboard alone", async ({ page }) => {
  await more(page, "Banana").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await expect(fruit(page, "Dried Banana (Sukeli)").locator("output")).toHaveText("2");
});

test("UI-07 a failed product request shows an error instead of an empty shop", async ({ page }) => {
  await page.route("**/api/products", (route) => route.fulfill({ status: 503, body: "" }));
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("Could not load products");
});

test("UI-08 no console errors on load", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.reload();
  await expect(fruit(page, "Dried Chikku")).toBeVisible();
  expect(errors).toEqual([]);
});
