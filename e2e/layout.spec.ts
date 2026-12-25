// Responsive layout and basic accessibility at the five sizes in the QA brief.
import { expect, test } from "@playwright/test";
import { stubPhotos } from "./helpers";

test.beforeEach(({ page }) => stubPhotos(page));

const sizes = [
  { name: "360x800", width: 360, height: 800 },
  { name: "390x844", width: 390, height: 844 },
  { name: "412x915", width: 412, height: 915 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "1366x768", width: 1366, height: 768 },
];

for (const size of sizes) {
  test(`LAY-${size.name} no sideways scrolling, 44 px touch targets, screenshot`, async ({ page }, info) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto("/");
    await expect(page.getByRole("article", { name: "Dried Chikku" })).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    const small = await page.locator("button").evaluateAll((buttons) =>
      buttons
        .map((b) => b.getBoundingClientRect())
        .filter((r) => r.width > 0 && (r.width < 44 || r.height < 44)).length,
    );
    expect(small).toBe(0);

    await page.screenshot({ path: info.outputPath(`layout-${size.name}.png`), fullPage: true });

    await page.getByRole("button", { name: /Add one of each/ }).click();
    for (const path of ["/fruit/dried-chikku", "/cart", "/checkout", "/track"]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(wide, path).toBeLessThanOrEqual(0);
      await page.screenshot({ path: info.outputPath(`layout-${size.name}${path.replaceAll("/", "-")}.png`), fullPage: true });
    }
  });
}

test("A11Y-01 one h1, language set, every button has an accessible name", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("article", { name: "Dried Chikku" })).toBeVisible();
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("html")).toHaveAttribute("lang", "en-IN");
  const unnamed = await page.locator("button").evaluateAll((bs) =>
    bs.filter((b) => !(b.getAttribute("aria-label") || b.textContent?.trim())).length,
  );
  expect(unnamed).toBe(0);
});

test("A11Y-02 focus is visible on the quantity buttons", async ({ page }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Add Banana to order" });
  await button.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const outline = await button.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
});
