// Customer journeys in a real browser at phone size (390 × 844).
import type { Page } from "@playwright/test";

import { ADMIN_PASSWORD, expect, fillCheckout, order, signIn, test } from "./helpers";

const fruit = (page: Page, name: string) => page.getByRole("article", { name });
const add = (page: Page, short: string) => page.getByRole("button", { name: `Add to order: ${short}` });
const more = (page: Page, short: string) => page.getByRole("button", { name: `One more pack of ${short}` });
const less = (page: Page, short: string) => page.getByRole("button", { name: `One pack less of ${short}` });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Dried with care");
  await expect(fruit(page, "Dried Chikku")).toBeVisible();
});

test("UI-01 shows all four fruits with a photo from this site, sugar note, pack and price", async ({ page }) => {
  for (const [name, ingredients, pack, price] of [
    ["Dried Banana (Sukeli)", "No added sugar", "100 g", "₹120"],
    ["Dried Pineapple", "Added sugar and salt", "100 g", "₹160"],
    ["Dried Papaya", "Added sugar", "100 g", "₹150"],
    ["Dried Chikku", "No added sugar", "50 g", "₹100"],
  ] as const) {
    const card = fruit(page, name);
    await expect(card).toContainText(ingredients);
    await expect(card).toContainText(pack);
    await expect(card).toContainText(price);
    const photo = card.locator("img");
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    expect(await photo.evaluate((img: HTMLImageElement) => new URL(img.currentSrc).origin === location.origin)).toBe(true);
  }
  await expect(page.getByText("Delivery by India Post is ₹80. Free when you order 4 packs or more.", { exact: true })).toBeVisible();
});

test("UI-02 lists coming-soon fruit without buy buttons", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Coming next" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mango" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Mango/ })).toHaveCount(0);
});

test("UI-03 the cart shows totals and the free-delivery nudge", async ({ page }) => {
  await add(page, "Banana").click();
  await more(page, "Banana").click();
  await add(page, "Pineapple").click();
  await expect(page.locator(".orderbar")).toContainText("3 packs, ₹480 with delivery");
  await page.getByRole("link", { name: "View cart" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  const total = page.getByRole("complementary", { name: "Order total" });
  await expect(total).toContainText("₹480");
  await expect(page.getByText("With a ₹100 pack your total goes from ₹480 to ₹500.")).toBeVisible();
  await page.getByRole("button", { name: "Add Chikku" }).click();
  await expect(page.getByText("Delivery is free on this order.")).toBeVisible();
  await expect(total).toContainText("₹500");
  await page.getByRole("button", { name: "Remove Chikku" }).click();
  await less(page, "Pineapple").click();
  await page.getByRole("button", { name: "Remove Banana" }).click();
  await expect(page.getByRole("heading", { name: "Your cart is empty." })).toBeVisible();
});

test("UI-04 quantity stops at 20 and offers a bulk order", async ({ page }) => {
  await add(page, "Papaya").click();
  for (let i = 0; i < 19; i++) await more(page, "Papaya").click();
  await expect(fruit(page, "Dried Papaya").locator("output")).toHaveText("20 packs");
  await expect(more(page, "Papaya")).toBeDisabled();
  await expect(page.getByText("20 packs is the most per order.")).toBeVisible();
});

test("UI-05 the cart survives a page refresh", async ({ page }) => {
  await add(page, "Banana").click();
  await page.reload();
  await expect(fruit(page, "Dried Banana (Sukeli)").locator("output")).toHaveText("1 pack");
});

test("UI-06 the cart can be used with the keyboard alone", async ({ page }) => {
  await add(page, "Banana").focus();
  await page.keyboard.press("Enter");
  await expect(more(page, "Banana")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(fruit(page, "Dried Banana (Sukeli)").locator("output")).toHaveText("2 packs");
});

/** Opens a page as if the server could not put the fruits inside it. */
async function withoutPageData(page: Page) {
  await page.route((url) => !url.pathname.startsWith("/api/") && !/\.\w+$/.test(url.pathname), async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, body: (await res.text()).replace(/<script type="application\/json" id="shop-data">.*?<\/script>/s, "") });
  });
}

test("UI-07 when the fruits cannot load, the page says so and can try again", async ({ page }) => {
  await withoutPageData(page);
  await page.route("**/api/products", (route) => route.fulfill({ status: 503, body: "" }));
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("Could not load the fruits");
  await page.unroute("**/api/products");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(fruit(page, "Dried Chikku")).toBeVisible();
});

test("UI-08 no console errors on any page", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  for (const path of ["/", "/fruit/dried-papaya", "/cart", "/checkout", "/track", "/about", "/shipping", "/refunds", "/privacy", "/terms"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});

test("UI-09 the product page opens from the home page and Back returns", async ({ page }) => {
  await page.getByRole("link", { name: "Dried Papaya" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Dried Papaya" })).toBeVisible();
  await expect(page.getByText("Straight from the pack.")).toBeVisible();
  await page.goBack();
  await expect(fruit(page, "Dried Papaya")).toBeVisible();
});

test("UI-20 order from the home page to confirmation, then track it", async ({ page }) => {
  await page.getByRole("button", { name: "Add one of each" }).click();
  await page.getByRole("link", { name: "View cart" }).click();
  await page.getByRole("link", { name: "Checkout, ₹530" }).click();

  // Empty form: nothing is sent, the first problem is focused.
  await page.getByRole("button", { name: "Place order, ₹530" }).click();
  await expect(page.getByText("Please enter your name.")).toBeVisible();
  await expect(page.getByLabel("Full name")).toBeFocused();

  await page.getByLabel("Full name").fill("Asha Test");
  await page.getByLabel("Mobile number").fill("12345");
  await page.getByLabel("PIN code").fill("581334");
  await expect(page.getByText("Enter a 10-digit mobile number.")).toBeVisible();
  await page.getByLabel("Mobile number").fill("+91 98765 00001");
  await page.getByLabel("House, street").fill("1 Test Road");
  await page.getByLabel("Town or city").fill("Honnavar");
  await expect(page.getByLabel("State")).toHaveValue("Karnataka"); // from the PIN code
  await page.getByRole("button", { name: "Place order, ₹530" }).click();

  await expect(page).toHaveURL(/\/order\/SP-\d{4}-[A-Z2-9]{4}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Thank you, Asha.");
  const code = (await page.locator(".copy-text strong").textContent())!;
  const wa = await page.getByRole("link", { name: "Send order on WhatsApp" }).getAttribute("href");
  const text = decodeURIComponent(wa!.split("?text=")[1]!);
  expect(wa).toContain("https://wa.me/917899257995?");
  expect(text).toContain(`New order ${code}`);
  expect(text).toContain("Total: ₹530");
  expect(text).toContain("Address: 1 Test Road, Honnavar, Karnataka");

  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: "Your cart is empty." })).toBeVisible();

  await page.goto("/track");
  await page.getByLabel("Order number").fill(code.toLowerCase());
  await page.getByLabel("Mobile number used for the order").fill("9876500001");
  await page.getByRole("button", { name: "Find my order" }).click();
  await expect(page.getByRole("region", { name: "Order status" })).toContainText("Waiting for us to confirm");
});

test("UI-21 losing the connection keeps the form, and trying again orders once", async ({ page }) => {
  await add(page, "Banana").click();
  await page.goto("/checkout");
  await fillCheckout(page, "Retry Test", "9876500002", "1 Test Road");
  // The order reaches the server but the reply is lost.
  let first = "";
  await page.route("**/api/orders", async (route) => {
    first = (await (await route.fetch()).json()).order.code;
    await route.abort();
  });
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.getByRole("alert")).toContainText("No connection");
  await page.unroute("**/api/orders");
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.locator(".copy-text strong")).toHaveText(first);
});

test("UI-22 a lost reply, then leaving checkout and correcting the address, still makes one order", async ({ page }) => {
  await add(page, "Banana").click();
  await page.goto("/checkout");
  await fillCheckout(page, "Correct Test", "9876500003", "1 Wrong Road");
  let first = "";
  await page.route("**/api/orders", async (route) => {
    first = (await (await route.fetch()).json()).order.code;
    await route.abort();
  });
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.getByRole("alert")).toContainText("No connection");
  await page.unroute("**/api/orders");
  await page.goto("/cart");
  await page.getByRole("link", { name: /Checkout/ }).click();
  await page.getByLabel("House, street").fill("2 Right Road");
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.locator(".copy-text strong")).toHaveText(first);
  await expect(page.getByText("2 Right Road")).toBeVisible();

  // The next order is a new one.
  await page.goto("/");
  await add(page, "Papaya").click();
  await page.goto("/checkout");
  await expect(page.getByLabel("House, street")).toHaveValue(""); // forgotten once ordered
  await fillCheckout(page, "Correct Test", "9876500003");
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.locator(".copy-text strong")).not.toHaveText(first);
});

test("UI-23 every page has its own title, and focus starts at its heading", async ({ page }) => {
  await page.getByRole("link", { name: "Dried Papaya" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveTitle("Dried Papaya, 100 g | Shree Phalamruta");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.goBack();
  await expect(page).toHaveTitle("Shree Phalamruta | Dried fruit from Honnavar");
  for (const [path, title] of [["/cart", "Your cart"], ["/checkout", "Checkout"], ["/track", "Track your order"], ["/nope", "Page not found"]] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(`${title} | Shree Phalamruta`);
  }
});

test("UI-24 carts in two tabs stay the same", async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto("/");
  await add(page, "Banana").click();
  await expect(other.locator(".orderbar")).toContainText("1 pack");
  await add(other, "Papaya").click();
  await expect(page.locator(".orderbar")).toContainText("2 packs, ₹350");
  await page.reload();
  await expect(page.locator(".orderbar")).toContainText("2 packs, ₹350");
});

test("UI-25 checkout says what sold out, and marks required fields", async ({ page }) => {
  await add(page, "Chikku").click();
  await page.goto("/checkout");
  for (const label of ["Full name", "Mobile number", "PIN code", "House, street", "Town or city", "State"]) {
    await expect(page.getByLabel(label)).toHaveAttribute("required", "");
  }
  await expect(page.getByLabel("Area, landmark (optional)")).not.toHaveAttribute("required", "");
  await withoutPageData(page);
  await page.route("**/api/products", async (route) => {
    const body = await (await route.fetch()).json();
    for (const p of body.products) if (p.slug === "dried-chikku") p.variants[0].inStock = false;
    await route.fulfill({ json: body });
  });
  await page.reload();
  await expect(page.getByRole("alert")).toHaveText("Dried Chikku is out of stock.");
  await expect(page.getByText("Your cart is empty.")).toHaveCount(0);
});

test("UI-26 a server that never answers lets the customer try again", async ({ page }) => {
  await add(page, "Banana").click();
  await page.goto("/checkout");
  await fillCheckout(page, "Slow Test", "9876500004", "1 Test Road");
  await page.route("**/api/orders", () => undefined);
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.getByRole("alert")).toContainText("This is taking too long", { timeout: 20_000 });
  await page.unroute("**/api/orders");
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Thank you, Slow.");
});

test("UI-27 Back returns to the same place after using Choose your packs", async ({ page }) => {
  await page.getByRole("link", { name: "Choose your packs" }).click();
  const more = page.getByRole("link", { name: "Dried Chikku" });
  await more.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800); // let smooth scrolling finish
  // Read at the click itself: Playwright may scroll a little to reach the link.
  await page.evaluate(() => addEventListener("click", () => sessionStorage.setItem("test.y", String(scrollY)), { capture: true, once: true }));
  await more.click();
  await expect(page.getByRole("heading", { level: 1, name: "Dried Chikku" })).toBeVisible();
  await page.goBack();
  await expect(fruit(page, "Dried Chikku")).toBeVisible();
  const clickedAt = await page.evaluate(() => Number(sessionStorage.getItem("test.y")));
  expect(clickedAt).toBeGreaterThan(600);
  // Smooth scrolling takes about a second to get there; it must then stay.
  const offBy = () => page.evaluate((y) => Math.abs(scrollY - y), clickedAt);
  await expect.poll(offBy).toBeLessThan(5);
  await page.waitForTimeout(500);
  expect(await offBy()).toBeLessThan(5);

  // Links to a section still go there, also from another page.
  await page.goto("/track");
  await page.getByRole("link", { name: "Bulk orders" }).last().click();
  await expect(page.getByRole("heading", { name: "Buying in bulk?" })).toBeInViewport();
});

test("UI-43 a link straight to a section opens there, every time", async ({ page }) => {
  for (let i = 0; i < 10; i++) {
    await page.goto("/cart");
    await page.goto("/?ref=instagram#questions", { waitUntil: i % 2 ? "load" : "commit" });
    await page.waitForLoadState("load");
    await page.waitForTimeout(400); // it must also stay there
    await expect(page.getByRole("heading", { name: "Questions people ask us" })).toBeInViewport();
  }
});

test("UI-51 a section link still opens in place when the browser jumps to the top late, as Safari does", async ({ page }) => {
  await page.addInitScript(() => addEventListener("load", () => [30, 150, 400].forEach((ms) => setTimeout(() => scrollTo({ top: 0, behavior: "instant" }), ms))));
  const heading = page.getByRole("heading", { name: "Questions people ask us" });
  await page.goto("/#questions");
  await page.waitForTimeout(1500);
  await expect(heading).toBeInViewport();
  // A visitor who scrolls away is left alone.
  await page.goto("/cart");
  await page.goto("/#questions", { waitUntil: "commit" });
  await expect(heading).toBeInViewport();
  await page.mouse.wheel(0, -100_000);
  await page.waitForTimeout(1500);
  await expect(heading).not.toBeInViewport();
});

test("UI-52 photos that arrive late do not move the page, and a menu link still gets there", async ({ page }) => {
  let release = () => {};
  const hold = () => new Promise<void>((resolve) => (release = resolve));
  let held = hold();
  await page.route("**/images/**", async (route) => {
    await held;
    await route.continue().catch(() => undefined); // the test may already have left the page
  });
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  for (const path of ["/", "/fruit/dried-banana-sukeli", "/fruit/dried-chikku", "/about"]) {
    held = hold();
    await page.goto(path, { waitUntil: "commit" });
    await expect(page.locator("footer")).toBeAttached();
    await page.waitForTimeout(700); // the fonts; Safari never reports them ready while photos are held back
    const before = await height();
    release();
    await page.waitForLoadState("load");
    for (const img of await page.locator("main img").all()) await img.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    expect(await height(), path).toBe(before);
  }
  held = hold();
  await page.goto("/", { waitUntil: "commit" });
  await page.getByRole("navigation", { name: "Contact" }).getByRole("link", { name: "Bulk orders" }).waitFor();
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "Questions" }).click();
  await page.waitForTimeout(100);
  release(); // while the page is on its way
  await expect(page.getByRole("heading", { name: "Questions people ask us" })).toBeInViewport();
});

test("UI-28 fast clicks are all counted while a second tab is open", async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto("/");
  await expect(fruit(other, "Dried Chikku")).toBeVisible();
  for (let round = 0; round < 5; round++) {
    await add(page, "Banana").click();
    await page.evaluate(async () => {
      for (let i = 0; i < 9; i++) {
        document.querySelector<HTMLButtonElement>('[aria-label="One more pack of Banana"]')!.click();
        await new Promise((r) => setTimeout(r, i % 3 ? 0 : 15));
      }
    });
    await page.waitForTimeout(250);
    await expect(page.locator(".orderbar")).toContainText("10 packs");
    await expect(other.locator(".orderbar")).toContainText("10 packs");
    for (let i = 0; i < 10; i++) await less(page, "Banana").click();
  }
});

test("UI-29 the discovery pack never adds a fruit twice, and undoing it keeps what the customer chose", async ({ page }) => {
  const bar = page.locator(".orderbar");
  const box = page.locator(".discovery");
  const undo = box.getByRole("button", { name: "Undo adding the discovery pack" });
  await add(page, "Banana").click();
  await more(page, "Banana").click();
  await expect(box).toContainText("Banana is in your cart already.");
  await box.getByRole("button", { name: "Add Pineapple, Papaya and Chikku, ₹410" }).click();
  await expect(bar).toContainText("5 packs");
  await expect(undo).toBeFocused();
  await page.reload(); // also after a refresh
  await undo.click();
  await expect(bar).toContainText("2 packs, ₹320");

  // A fruit taken out and chosen again by hand is the customer's own.
  await box.getByRole("button", { name: /^Add Pineapple/ }).click();
  await less(page, "Pineapple").click();
  await add(page, "Pineapple").click();
  await undo.click();
  await expect(bar).toContainText("3 packs, ₹480");

  // Four fruits chosen one by one: nothing to undo, so nothing that could empty the cart.
  await add(page, "Papaya").click();
  await add(page, "Chikku").click();
  await expect(box).toContainText("All four fruits are in your cart.");
  await expect(undo).toHaveCount(0);
  await box.getByRole("link", { name: "View cart" }).click();
  await expect(page.getByRole("heading", { name: "Your cart" })).toBeVisible();
});

test("UI-30 cancel an order from the tracking page", async ({ page, request }) => {
  const { order: o } = await (await order(request)).json();
  await page.goto(`/track?order=${o.code}`);
  await expect(page.getByLabel("Order number")).toHaveValue(o.code);
  await page.getByLabel("Mobile number used for the order").fill("9876543210");
  await page.getByRole("button", { name: "Find my order" }).click();
  await page.getByRole("button", { name: "Cancel this order" }).click();
  await expect(page.getByRole("button", { name: "Keep my order" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Cancel this order" })).toBeFocused();
  await page.getByRole("button", { name: "Cancel this order" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  const status = page.getByRole("region", { name: "Order status" });
  await expect(status.getByRole("heading", { name: "Cancelled" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel this order" })).toHaveCount(0);
});

test("UI-31 if we confirm first, cancelling shows the confirmed order instead", async ({ page, request }) => {
  const { order: o } = await (await order(request)).json();
  await page.goto(`/track?order=${o.code}`);
  await page.getByLabel("Mobile number used for the order").fill("9876543210");
  await page.getByRole("button", { name: "Find my order" }).click();
  await page.getByRole("button", { name: "Cancel this order" }).click();
  await request.post(`/api/admin/orders/${o.code}/confirm`, { headers: await signIn(request), data: { totalPaise: o.totalPaise } });
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("heading", { name: "Confirmed, waiting for payment" })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("already confirmed");
});

test("UI-32 a delivered order is reviewed, approved and then shown in the shop", async ({ page, request }) => {
  const headers = await signIn(request);
  const { order: o } = await (await order(request, { lines: [{ sku: "papaya-100g", quantity: 1 }], expectedTotalPaise: 23000 })).json();
  for (const [from, to] of [["pending", "paid"], ["paid", "shipped"], ["shipped", "delivered"]]) {
    await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to } });
  }
  await page.goto(`/track?order=${o.code}`);
  await page.getByLabel("Mobile number used for the order").fill("9876543210");
  await page.getByRole("button", { name: "Find my order" }).click();
  await page.getByRole("button", { name: "Send review" }).click();
  await page.getByLabel("First name, shown with your review").fill("Asha");
  await page.getByRole("button", { name: "Send review" }).click();
  await expect(page.getByRole("alert")).toHaveText("Choose 1 to 5 stars.");
  await page.getByLabel("5 stars").check();
  await page.getByLabel("Your review (optional)").fill("Sweet test review");
  const pick = page.getByLabel("Add a photo");
  await pick.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a photo") });
  await expect(page.getByRole("alert").filter({ hasText: "This photo could not be opened." })).toBeVisible();
  await pick.setInputFiles("e2e/fixtures/photo.jpg");
  await expect(page.getByAltText("The photo you chose")).toBeVisible();
  await page.getByRole("button", { name: "Remove photo" }).click();
  await expect(page.getByAltText("The photo you chose")).toHaveCount(0);
  await pick.setInputFiles("e2e/fixtures/photo.jpg");
  await expect(page.getByAltText("The photo you chose")).toBeVisible();
  await page.getByRole("button", { name: "Send review" }).click();
  await expect(page.locator(".review-form").getByRole("status")).toContainText("Your review of Dried Papaya will show after we have checked it.");

  await page.goto("/admin");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Reviews" }).click();
  const card = page.locator(".ad-reviews > li").filter({ hasText: "Sweet test review" });
  await card.getByRole("button", { name: "Show", exact: true }).click();
  await expect(card).toHaveCount(0); // it no longer waits
  await page.getByRole("button", { name: /^All/ }).click();
  await expect(card).toContainText("Shown in the shop");
  await page.goto("/fruit/dried-papaya");
  await expect(page.getByText("Sweet test review")).toBeVisible();
  const shown = page.getByAltText("Dried Papaya, photo by Asha");
  await shown.scrollIntoViewIfNeeded();
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1000, 750]);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "What people say" })).toBeVisible();
  // Hide and Show count at the customer's very next look, not a minute later.
  for (const [button, message, count] of [["Hide", "The review by Asha is hidden from the shop.", 0], ["Show", "The review by Asha now shows in the shop.", 1]] as const) {
    await page.goto("/admin/reviews");
    await card.getByRole("button", { name: button, exact: true }).click();
    await expect(page.getByRole("status")).toHaveText(message);
    const loaded = page.waitForResponse("**/api/reviews");
    await page.goto("/");
    await loaded;
    await expect(page.getByText("Sweet test review")).toHaveCount(count);
  }
  const { reviews } = await (await request.get("/api/admin/reviews", { headers })).json();
  for (const r of reviews) await request.patch(`/api/admin/reviews/${r.id}`, { headers, data: { status: "rejected" } });
});

test("UI-33 a fruit's page shows the cost with delivery, more photos and a closer look", async ({ page }) => {
  await page.goto("/fruit/dried-banana-sukeli");
  await expect(page.getByText("₹200 for one pack with delivery.")).toBeVisible();
  await add(page, "Banana").click();
  await expect(page.getByText("Your order: 1 pack, ₹200")).toBeVisible();
  const photos = page.getByRole("group", { name: "Photos" }).getByRole("button");
  await expect(photos).toHaveCount(3);
  await photos.nth(1).click();
  await expect(photos.nth(1)).toHaveAttribute("aria-pressed", "true");
  await photos.nth(0).click();
  const open = page.getByRole("button", { name: /Look closer/ });
  await open.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("img")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
});

test("UI-34 the phone menu opens, goes places and closes", async ({ page }) => {
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation", { name: "Menu" })).toBeHidden();
  await expect(menu).toBeFocused();
  await menu.click();
  await page.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "Our story" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Our story" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu" })).toBeHidden();
});

test("UI-35 a bulk enquiry becomes a WhatsApp message", async ({ page }) => {
  await page.getByLabel("Fruit", { exact: true }).selectOption("Dried Papaya");
  await page.getByLabel("How much").fill("5 kg & more");
  await page.getByLabel("Town", { exact: true }).fill("Kumta");
  const href = (await page.getByRole("link", { name: "Send on WhatsApp" }).getAttribute("href"))!;
  expect(new URL(href).searchParams.get("text")).toBe(
    "Hello Shree Products, I would like to ask about a bulk order.\nFruit: Dried Papaya\nQuantity: 5 kg & more\nNeeded by: \nTown: Kumta",
  );
});

test("UI-36 a state the customer chose is not changed by the PIN code", async ({ page }) => {
  await add(page, "Banana").click();
  await page.goto("/checkout");
  await page.getByLabel("PIN code").fill("400001");
  await expect(page.getByLabel("State")).toHaveValue("Maharashtra");
  await page.getByLabel("PIN code").fill("403001");
  await expect(page.getByLabel("State")).toHaveValue("Goa");
  await page.getByLabel("State").selectOption("Kerala");
  await page.getByLabel("PIN code").fill("581334");
  await expect(page.getByLabel("State")).toHaveValue("Kerala");
});

test("UI-37 ordering works and thanks the customer when the browser blocks storage", async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, name, { get: () => { throw new DOMException("blocked", "SecurityError"); } });
    }
  });
  await page.goto("/");
  await add(page, "Banana").click();
  await page.getByRole("link", { name: "View cart" }).click();
  await page.getByRole("link", { name: /^Checkout/ }).click();
  await fillCheckout(page, "Private Test", "9876500009");
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Thank you, Private.");
});

test("UI-38 a visit is counted once per step, and not when the browser says do not track", async ({ page, browser }) => {
  const sent: string[] = [];
  page.on("request", (r) => r.url().endsWith("/api/count") && sent.push(r.postDataJSON().event));
  await page.goto("/fruit/dried-papaya");
  await add(page, "Papaya").click();
  await page.goto("/fruit/dried-papaya");
  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: "Your cart" })).toBeVisible();
  await expect.poll(() => sent).toEqual(["fruit", "add", "cart"]);

  const quiet = await browser.newPage();
  await quiet.addInitScript(() => Object.defineProperty(navigator, "doNotTrack", { get: () => "1" }));
  let counted = 0;
  quiet.on("request", (r) => r.url().endsWith("/api/count") && counted++);
  await quiet.goto("/");
  await expect(quiet.getByRole("article")).toHaveCount(4);
  expect(counted).toBe(0);
  await quiet.close();
});

test("UI-39 the last control on a page is not hidden behind the order bar", async ({ page }) => {
  await add(page, "Banana").click();
  // The shop first moves the focus to the button that replaces the one just used.
  await expect(page.getByRole("button", { name: "One more pack of Banana" })).toBeFocused();
  for (const name of ["Terms", "Privacy"]) {
    const link = page.getByRole("navigation", { name: "Help and policies" }).getByRole("link", { name });
    await link.focus();
    const covered = async () => {
      const [a, bar] = await Promise.all([link.boundingBox(), page.locator(".orderbar").boundingBox()]);
      return a!.y + a!.height - bar!.y;
    };
    await expect.poll(covered).toBeLessThanOrEqual(0); // once smooth scrolling ends
  }
});

test("UI-40 the order number can be copied, also where the browser does not allow it", async ({ page, context, request }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await add(page, "Banana").click();
  await page.goto("/checkout");
  await fillCheckout(page, "Copy Test", "9876500010");
  await page.getByRole("button", { name: /Place order/ }).click();
  const code = (await page.locator(".copy-text strong").textContent())!;
  const copy = page.getByRole("button", { name: "Copy order number" });
  await copy.click();
  await expect(page.getByRole("status")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);

  // Clicking the number selects all of it, with nothing before or after.
  await page.locator(".copy-text strong").click();
  expect(await page.evaluate(() => getSelection()!.toString())).toBe(code);

  const { order: o } = await (await order(request)).json();
  await page.goto(`/track?order=${o.code}`);
  await page.getByLabel("Mobile number used for the order").fill("9876543210");
  await page.getByRole("button", { name: "Find my order" }).click();
  const change = await page.getByRole("link", { name: "Change the address or phone number" }).getAttribute("href");
  expect(new URL(change!).searchParams.get("text")).toContain(`please change my order ${o.code}`);
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await copy.click();
  await expect(page.getByRole("status")).toHaveText("Selected. Now choose Copy.");
  expect(await page.evaluate(() => getSelection()!.toString())).toBe(o.code);
});

test("UI-41 a tracking page left open cannot cancel an order that is being packed", async ({ page, request }) => {
  const headers = await signIn(request);
  const { order: o } = await (await order(request)).json();
  await page.goto(`/track?order=${o.code}`);
  await page.getByLabel("Mobile number used for the order").fill("9876543210");
  await page.getByRole("button", { name: "Find my order" }).click();
  await page.getByRole("button", { name: "Cancel this order" }).click();
  for (const [from, to] of [["pending", "paid"], ["paid", "processing"]]) await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to } });
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("heading", { name: "Being packed" })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("can't be cancelled here");
  await expect(page.getByRole("button", { name: "Cancel this order" })).toHaveCount(0);

  await page.goto("/admin");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.goto(`/admin/orders/${o.code}`);
  await expect(page.getByRole("button", { name: "Mark as shipped" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
});

test("UI-42 a cart where everything sold out shows no totals", async ({ page, request }) => {
  const headers = await signIn(request);
  const stock = (active: boolean) => request.patch("/api/admin/variants/chikku-50g", { headers, data: { active } });
  await add(page, "Chikku").click();
  await stock(false);
  try {
    await page.goto("/cart");
    await expect(page.getByText("Everything in your cart is out of stock.")).toBeVisible();
    await expect(page.getByText("Subtotal")).toHaveCount(0);
    await expect(page.locator("progress")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add Banana" })).toBeVisible();
  } finally {
    await stock(true);
  }
});

test("UI-44 the owner turns a fruit off and on, and the shop follows", async ({ page }) => {
  await page.goto("/admin");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: /stock$/i }).click();
  const toggle = page.getByRole("switch", { name: "Dried Pineapple in stock" });
  await expect(toggle).toBeChecked();
  await toggle.click();
  try {
    await expect(toggle).not.toBeChecked();
    await expect(toggle).toHaveText("Out of stock");
    await expect(page.getByRole("status")).toHaveText("Dried Pineapple is out of stock. Customers cannot order it.");
    await page.goto("/");
    await expect(fruit(page, "Dried Pineapple")).toContainText("Out of stock");
    await expect(add(page, "Pineapple")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Three Fruit Discovery Pack" })).toBeVisible();
    await expect(page.locator(".discovery")).toContainText("Pineapple is out of stock now, so not included.");
    await page.getByRole("button", { name: "Add one of each" }).click();
    await expect(page.locator(".orderbar")).toContainText("3 packs, ₹450"); // 370 and 80 for delivery
    await page.goto("/fruit/dried-pineapple");
    await expect(page.getByText("Out of stock", { exact: true })).toBeVisible();
  } finally {
    await page.goto("/admin/packs");
    await toggle.click();
    await expect(toggle).toBeChecked();
    // A slip of the finger can be taken back at once.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(toggle).not.toBeChecked();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(toggle).toBeChecked();
  }
  await page.goto("/");
  await expect(add(page, "Pineapple")).toBeVisible();
});

test("UI-45 the owner adds an order photo, sends it on WhatsApp, and the customer sees it", async ({ page, request, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const headers = await signIn(request);
  const { order: o } = await (await order(request)).json();
  for (const [from, to] of [["pending", "paid"], ["paid", "shipped"]]) await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to } });
  await page.goto("/admin");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.goto(`/admin/orders/${o.code}`);
  const message = async () => new URL((await page.getByRole("link", { name: "Message on WhatsApp" }).getAttribute("href"))!).searchParams.get("text");
  expect(await message()).toBe(`Hello Test, this is Shree Products. Order ${o.code} has been sent by India Post.`); // the photo is optional

  await page.getByLabel("Private note").fill("typed first");
  await page.getByLabel("Add a photo").setInputFiles("e2e/fixtures/photo.jpg");
  await expect(page.getByRole("status")).toHaveText("Photo saved. Message on WhatsApp now includes it.");
  await expect(page.getByLabel("Private note")).toHaveValue("typed first");
  const link = /Have a look at your order: (http\S+\/photo\/[0-9a-f]{32})$/.exec((await message())!)![1]!;
  // A new order can have one too, and the owner can still type the UPI details at the end.
  const { order: fresh } = await (await order(request)).json();
  await page.goto(`/admin/orders/${fresh.code}`);
  await page.getByLabel("Add a photo").setInputFiles("e2e/fixtures/photo.jpg");
  await expect(page.getByRole("status")).toContainText("Photo saved.");
  expect(await message()).toMatch(/for payment\.\n\nHave a look at your order: \S+$/);
  await page.getByRole("button", { name: "Confirm order" }).click();
  await expect(page.getByRole("status")).toContainText("Order confirmed.");
  expect(await message()).toContain(`The total is ₹480.\n\nPlease pay by UPI to: shreeproducts@dummy\nOr open this to pay or scan the code: ${new URL(page.url()).origin}/pay/${fresh.code}/480\n\nHave a look at your order: `);
  await page.getByRole("button", { name: "Copy photo to paste in WhatsApp" }).click();
  await expect(page.getByRole("status")).toContainText("Photo copied.");
  expect(await page.evaluate(async () => (await navigator.clipboard.read())[0]!.types)).toContain("image/png");

  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Your order" })).toBeVisible();
  const shown = page.getByAltText("Your order");
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1000);
  await page.goto(`/track?order=${o.code}`);
  await page.getByLabel("Mobile number used for the order").fill("9876543210");
  await page.getByRole("button", { name: "Find my order" }).click();
  await expect(shown).toBeVisible();
});

test("UI-46 a review photo has time to arrive over a slow connection", async ({ page, request }) => {
  const headers = await signIn(request);
  const { order: o } = await (await order(request)).json();
  for (const [from, to] of [["pending", "paid"], ["paid", "shipped"], ["shipped", "delivered"]]) await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to } });
  await page.clock.install();
  await page.goto(`/track?order=${o.code}`);
  await page.getByLabel("Mobile number used for the order").fill("9876543210");
  await page.getByRole("button", { name: "Find my order" }).click();
  await page.getByLabel("5 stars").check();
  await page.getByLabel("First name").fill("Slow");
  await page.getByLabel("Add a photo").setInputFiles("e2e/fixtures/photo.jpg");
  await expect(page.getByAltText("The photo you chose")).toBeVisible();
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  await page.route("**/api/reviews", async (route) => {
    await arrived;
    await route.continue();
  });
  await page.getByRole("button", { name: "Send review" }).click();
  await expect(page.getByRole("button", { name: "Sending…" })).toBeVisible();
  await page.clock.runFor(60_000);
  await expect(page.getByRole("alert")).toHaveCount(0);
  arrive();
  await expect(page.locator(".review-form").getByRole("status")).toContainText("Thank you.");
});

test("UI-47 the payment page works only while the order waits for that amount", async ({ page, request }) => {
  const headers = await signIn(request);
  const { order: o } = await (await order(request)).json(); // ₹480
  const pay = `/pay/${o.code}/480`;
  const closed = async (path: string, why: string) => {
    for (const address of [path, `${path}.png`]) expect((await request.get(address)).status(), `${why}: ${address}`).toBe(404);
  };
  await closed(pay, "not confirmed yet");
  await request.post(`/api/admin/orders/${o.code}/confirm`, { headers, data: { totalPaise: o.totalPaise } });
  for (const path of [`/pay/${o.code}/1`, `/pay/${o.code}/0`, `/pay/${o.code}/4e2`, "/pay/SP-0101-AAAA/480"]) await closed(path, "wrong amount or order");

  const picture = await request.get(`${pay}.png`);
  expect(picture.headers()["content-type"]).toBe("image/png");
  expect(picture.headers()["cache-control"]).toBe("no-store");
  const html = await (await request.get(`/pay/${o.code.toLowerCase()}/480.00`)).text();
  expect(html).toContain(`${pay}.png"`);
  await page.goto(pay);
  await expect(page.getByRole("heading", { name: "Pay ₹480 by UPI" })).toBeVisible();
  await expect(page.getByText("This is only a test.")).toBeVisible();
  await expect(page.getByText("shreeproducts@dummy")).toBeVisible();
  await expect(page.getByAltText(/Code to scan/)).toBeVisible();
  expect(await page.locator(".pay-app").getAttribute("href")).toBe(`upi://pay?pa=shreeproducts@dummy&pn=Shree%20Products&am=480.00&cu=INR&tn=${o.code}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from: "pending", to: "paid" } });
  await closed(pay, "already paid");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Please don't pay here" })).toBeVisible();
  await expect(page.getByText("shreeproducts@dummy")).toHaveCount(0);
});

/** What Google Translate does: every piece of text is replaced by its own copy. */
const translatePage = (page: Page) =>
  page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    while (walker.nextNode()) if (!/SCRIPT|STYLE/.test(walker.currentNode.parentElement!.tagName)) texts.push(walker.currentNode as Text);
    for (const text of texts) {
      const copy = document.createElement("font");
      copy.textContent = text.data;
      text.replaceWith(copy);
    }
  });

test("UI-48 numbers and prices stay right on a page translated by Google", async ({ page }) => {
  await page.goto("/");
  await add(page, "Papaya").click();
  await translatePage(page);
  await page.getByRole("button", { name: "One more pack of Papaya" }).click();
  await expect(page.locator(".orderbar")).toContainText("2 packs, ₹380");
  await expect(page.locator(".bar .btn")).toContainText("2");
  await page.goto("/fruit/dried-papaya");
  await translatePage(page);
  await page.getByRole("button", { name: "One more pack of Papaya" }).click();
  await expect(page.locator(".with-delivery")).toContainText("Your order: 3 packs, ₹530");
  await expect(page.locator(".with-delivery")).toContainText("One more pack and delivery is free.");
  await page.goto("/cart");
  await translatePage(page);
  await page.getByRole("button", { name: "One more pack of Papaya" }).click();
  await expect(page.locator(".totals")).toContainText("Subtotal, 4 packs");
  await expect(page.locator(".panel .btn")).toHaveText("Checkout, ₹600");
  await expect(page.locator(".meter")).toContainText("Delivery is free on this order.");
});

test("UI-49 a page that cannot be shown says so instead of staying empty", async ({ page }) => {
  await page.route("**/assets/Admin-*.js", (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Please open this page again." })).toBeVisible();
  await page.unroute("**/assets/Admin-*.js");
  await page.getByRole("button", { name: "Open again" }).click();
  await expect(page.getByLabel("Password")).toBeVisible();
});

test("UI-50 saving one price keeps the others the owner has typed", async ({ page, request }) => {
  await page.goto("/admin");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: /stock$/i }).click();
  const [pineapple, papaya] = ["Dried Pineapple", "Dried Papaya"].map((name) => page.getByLabel(`Price of ${name} in rupees`));
  const save = (name: string) => page.locator(".ad-packs li").filter({ hasText: name }).getByRole("button", { name: "Save price" });
  await papaya!.fill("155");
  await pineapple!.fill("165");
  await save("Dried Pineapple").click();
  await expect(page.getByRole("status")).toHaveText("Dried Pineapple now costs ₹165.");
  await expect(papaya!).toHaveValue("155");
  await pineapple!.fill("160");
  await save("Dried Pineapple").click();
  await expect(page.getByRole("status")).toHaveText("Dried Pineapple now costs ₹160.");
  // A price changed in another window is not put back.
  const headers = await signIn(request);
  const papayaPrice = (pricePaise: number) => request.patch("/api/admin/variants/papaya-100g", { headers, data: { pricePaise } });
  await page.reload();
  await expect(papaya!).toHaveValue("150");
  await papayaPrice(15500);
  await pineapple!.fill("161");
  await save("Dried Pineapple").click();
  await expect(papaya!).toHaveValue("155");
  await papayaPrice(15000);
  await pineapple!.fill("160");
  await save("Dried Pineapple").click();
  await expect(papaya!).toHaveValue("150");
  // 160 typed as 1600 is asked about, and nothing is saved on "Cancel".
  let asked = "";
  page.once("dialog", (d) => {
    asked = d.message();
    void d.dismiss();
  });
  await pineapple!.fill("1600");
  await save("Dried Pineapple").click();
  expect(asked).toBe("Change Dried Pineapple from ₹160 to ₹1,600?");
  await page.reload();
  await expect(pineapple!).toHaveValue("160");
});

test("UI-53 title, description and link preview follow the visitor from page to page", async ({ page }) => {
  const head = () =>
    page.evaluate(() => ({
      title: document.title,
      description: document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content,
      og: ["og:title", "og:description", "og:url", "og:image"].map((p) => [...document.querySelectorAll<HTMLMetaElement>(`meta[property="${p}"]`)].map((m) => m.content).join("|")),
      robots: document.querySelector<HTMLMetaElement>('meta[name="robots"]')?.content,
      data: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => (JSON.parse(s.textContent!) as { "@type": string })["@type"]),
    }));
  await page.goto("/");
  await page.getByRole("link", { name: "Dried Papaya" }).first().click();
  for (const path of ["/fruit/dried-papaya", "/cart", "/track", "/"]) {
    if (path === "/cart") await page.getByRole("link", { name: /^Cart/ }).click();
    if (path === "/track") await page.getByRole("main").getByRole("link", { name: "Track your order" }).click();
    if (path === "/") await page.getByRole("link", { name: "Shree Phalamruta" }).first().click();
    await expect.poll(async () => (await head()).og[2]).toMatch(new RegExp(`${path}$`));
    const moved = await head();
    await page.reload();
    expect(moved, path).toEqual(await head()); // the same as when the page is opened directly
  }
});

test("UI-54 an empty cart offers the fruits, and the keyboard is never left behind", async ({ page }) => {
  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: "Your cart is empty." })).toBeVisible();
  await page.getByRole("button", { name: "Add Papaya" }).click();
  await expect(more(page, "Papaya")).toBeFocused();
  await expect(page.locator(".totals-total")).toContainText("₹230");
  await page.getByRole("button", { name: "Remove Papaya" }).click();
  await expect(page.getByRole("heading", { name: "Your cart is empty." })).toBeFocused();
});
