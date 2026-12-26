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
    await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
    for (const path of ["/admin", "/admin/orders", `/admin/orders/${o.code}`, `/admin/orders/${o.code}/label`, `/admin/orders/${o.code}/bill`, "/admin/packs", "/admin/reviews", "/admin/analytics"]) {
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

test("LAY-01 on a phone the fruits are listed one below the other, with a gap at every size", async ({ page }) => {
  const boxes = async (width: number) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("article")).toHaveCount(4);
    return Promise.all((await page.getByRole("article").all()).map(async (a) => (await a.boundingBox())!));
  };
  for (const width of [320, 390, 430]) {
    const b = await boxes(width);
    for (let i = 0; i < 4; i++) expect(b[i]!.width).toBeGreaterThan(width - 24);
    for (let i = 1; i < 4; i++) expect(Math.round(b[i]!.y - b[i - 1]!.y - b[i - 1]!.height)).toBe(10);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  // Every name fits on one line on usual phones.
  for (const width of [360, 375, 390, 412]) {
    await boxes(width);
    const heights = await page.locator(".tile h3").evaluateAll((all) => all.map((h) => Math.round(h.getBoundingClientRect().height)));
    expect(new Set(heights).size, String(width)).toBe(1);
  }
  // With something in the cart, the menu button still fits on the smallest phone.
  await boxes(320);
  await page.getByRole("button", { name: "Add to order: Banana" }).click();
  const menu = (await page.getByRole("button", { name: "Menu" }).boundingBox())!;
  expect(menu.x + menu.width).toBeLessThanOrEqual(320);
  const wide = await boxes(1280);
  expect(new Set(wide.map((b) => Math.round(b.y))).size).toBe(1);
  expect(new Set(wide.map((b) => Math.round(b.width))).size).toBe(1);
  for (let i = 1; i < 4; i++) expect(Math.round(wide[i]!.x - wide[i - 1]!.x - wide[i - 1]!.width)).toBe(16);
});

const wider = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("LAY-02 text enlarged to 200% still fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/", "/fruit/dried-pineapple", "/cart", "/checkout", "/track", "/refunds", "/privacy"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    expect(await wider(page), path).toBeLessThanOrEqual(0);
    await expect(page.getByRole("button", { name: "Menu" })).toBeInViewport({ ratio: 1 });
  }
});

test("LAY-03 a very long name and address do not widen any page", async ({ page, request }) => {
  const long = { name: "W".repeat(80), phone: "9876543210", addressLine1: "x".repeat(200), addressLine2: "y".repeat(200), city: "c".repeat(80), state: "Karnataka", pincode: "581334" };
  const { order: o } = await (await order(request, { customer: long })).json();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/track?order=${o.code}`);
  await page.getByLabel("Mobile number used for the order").fill("9876543210");
  await page.getByRole("button", { name: "Find my order" }).click();
  await expect(page.getByRole("button", { name: "Cancel this order" })).toBeVisible();
  expect(await wider(page), "tracking").toBeLessThanOrEqual(0);
  await page.goto("/admin");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/admin/orders");
    await expect(page.locator("tbody tr").first()).toBeVisible();
    expect(await wider(page), `orders ${width}`).toBeLessThanOrEqual(0);
    await page.goto(`/admin/orders/${o.code}`);
    await expect(page.locator("address")).toBeVisible();
    expect(await wider(page), `order ${width}`).toBeLessThanOrEqual(0);
  }
});

test("LAY-04 plus and minus stay visible in high-contrast mode", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  await page.getByRole("button", { name: "Add to order: Banana" }).click();
  const white = await page.locator(".qty").first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(white).toBe("rgb(255, 255, 255)"); // the green signs are drawn on it
});

test("LAY-05 the header stays on one line at every width", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add to order: Banana" }).click();
  for (const width of [320, 344, 360, 375, 390, 412, 430, 480, 600, 768, 859, 860, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect((await page.locator(".bar").boundingBox())!.height, String(width)).toBeLessThanOrEqual(66);
    expect(await wider(page), String(width)).toBeLessThanOrEqual(0);
  }
});

test("LAY-06 the fruits and the order bar fit at every width, also with text at 200% and 20 packs", async ({ page }) => {
  await page.goto("/");
  const pineapple = page.getByRole("article", { name: "Dried Pineapple" });
  await pineapple.getByRole("button").click();
  for (let i = 1; i < 20; i++) await pineapple.getByRole("button", { name: "One more pack" }).click();
  const tops = (selector: string) => page.locator(selector).evaluateAll((all) => new Set(all.map((e) => Math.round(e.getBoundingClientRect().top))).size);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(pineapple).toContainText("20 packs is the most per order.");
  expect(await tops(".tile-price")).toBe(1); // the message leaves no hole in the other three
  for (const size of ["100%", "200%"]) {
    await page.evaluate((s) => (document.documentElement.style.fontSize = s), size);
    // Below 360 px, single words at 200% are wider than the screen.
    for (const width of [...(size === "100%" ? [320, 340] : []), 360, 412, 560, 700, 860, 880, 900, 1000, 1200, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await wider(page), `${size} ${width}`).toBeLessThanOrEqual(0);
      if (size === "100%" && width >= 860) for (const part of [".tile", ".tile-price"]) expect(await tops(part), `${part} ${width}`).toBe(1);
    }
  }
});

test("LAY-07 a phone downloads the small fruit photos, not the large ones", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  const page = await context.newPage();
  await page.goto("/");
  const photo = page.locator(".tile img").first();
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain("banana-480");
  await context.close();
});
