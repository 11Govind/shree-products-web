// Responsive layout and basic accessibility at the five sizes in the QA brief.

import AxeBuilder from "@axe-core/playwright";
import { ADMIN_PASSWORD, expect, order, test } from "./helpers";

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
    for (const path of ["/fruit/dried-chikku", "/fruit/dried-banana-sukeli", "/cart", "/checkout", "/track", "/about", "/privacy"]) {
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
  const button = page.getByRole("button", { name: "Add to order: Banana" });
  await button.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const outline = await button.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
});

for (const [name, width] of [["phone", 390], ["desktop", 1280]] as const) {
  test(`A11Y-03 no automatic accessibility findings on any page, ${name}`, async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 844 });
    const { order: o } = await (await order(request)).json();
    const check = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).exclude("iframe").analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`), where).toEqual([]);
    };
    await page.goto("/");
    await check("/");
    await page.getByRole("button", { name: /Add one of each/ }).click();
    await check("/ with an order");
    for (const path of ["/fruit/dried-chikku", "/cart", "/checkout", "/about", "/shipping", "/refunds", "/privacy", "/terms", "/nope", "/admin"]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      await check(path);
    }
    await page.getByLabel("Password").fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
    for (const path of ["/admin", `/admin/orders/${o.code}`, "/admin/packs", "/admin/reviews", "/admin/shop", "/admin/numbers"]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      await check(path);
    }
    await page.goto(`/track?order=${o.code}`);
    await page.getByLabel("Mobile number used for the order").fill("9876543210");
    await page.getByRole("button", { name: "Find my order" }).click();
    await expect(page.getByRole("button", { name: "Cancel this order" })).toBeVisible();
    await check("/track");
  });
}

test("LAY-01 on a phone the fruits are listed one below the other", async ({ page }) => {
  const boxes = async (width: number) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("article")).toHaveCount(4);
    return Promise.all((await page.getByRole("article").all()).map(async (a) => (await a.boundingBox())!));
  };
  for (const width of [320, 390, 430]) {
    const b = await boxes(width);
    for (let i = 0; i < 4; i++) expect(b[i]!.width).toBeGreaterThan(width - 2);
    for (let i = 1; i < 4; i++) expect(b[i]!.y).toBeGreaterThanOrEqual(b[i - 1]!.y + b[i - 1]!.height - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  // With something in the cart, the menu button still fits on the smallest phone.
  await boxes(320);
  await page.getByRole("button", { name: "Add to order: Banana" }).click();
  const menu = (await page.getByRole("button", { name: "Menu" }).boundingBox())!;
  expect(menu.x + menu.width).toBeLessThanOrEqual(320);
  const wide = await boxes(1280);
  expect(new Set(wide.map((b) => Math.round(b.y))).size).toBe(1);
});
