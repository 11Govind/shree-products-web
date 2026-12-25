// Customer journeys in a real browser at phone size (390 × 844).
import { expect, test, type Page } from "@playwright/test";
import { stubPhotos } from "./helpers";

const fruit = (page: Page, name: string) => page.getByRole("article", { name });
const add = (page: Page, short: string) => page.getByRole("button", { name: `Add ${short} to order` });
const more = (page: Page, short: string) => page.getByRole("button", { name: `One more pack of ${short}` });
const less = (page: Page, short: string) => page.getByRole("button", { name: `One pack less of ${short}` });

test.beforeEach(async ({ page }) => {
  await stubPhotos(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Dried with care");
  await expect(fruit(page, "Dried Chikku")).toBeVisible();
});

test("UI-01 shows all four fruits with photo, ingredients, pack, price and vegetarian mark", async ({ page }) => {
  for (const [name, ingredients, pack, price] of [
    ["Dried Banana (Sukeli)", "Banana.", "100 g", "₹120"],
    ["Dried Pineapple", "sugar, salt.", "100 g", "₹160"],
    ["Dried Papaya", "sugar.", "100 g", "₹150"],
    ["Dried Chikku", "Chikku.", "50 g", "₹100"],
  ] as const) {
    const card = fruit(page, name);
    await expect(card).toContainText(ingredients);
    await expect(card).toContainText(pack);
    await expect(card).toContainText(price);
    await expect(card.locator("img")).toHaveAttribute("src", /^https:\/\/shree-products\.com\/images\//);
    await expect(card.getByRole("img", { name: "Vegetarian" })).toHaveCount(1);
  }
  await expect(page.getByText("Delivery by India Post is ₹80. Free when you order 4 packs or more.")).toBeVisible();
});

test("UI-02 lists coming-soon fruit without buy buttons", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Coming next." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mango" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Mango/ })).toHaveCount(0);
});

test("UI-03 the cart shows totals and the free-delivery nudge", async ({ page }) => {
  await add(page, "Banana").click();
  await more(page, "Banana").click();
  await add(page, "Pineapple").click();
  await expect(page.locator(".orderbar")).toContainText("3 packs · ₹400");
  await page.getByRole("link", { name: "View cart and order" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  const total = page.getByRole("complementary", { name: "Order total" });
  await expect(total).toContainText("₹480");
  await expect(page.getByText("With a ₹100 pack your total goes from ₹480 to ₹500.")).toBeVisible();
  await add(page, "Chikku").click();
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

test("UI-07 a failed product request shows an error and can be retried", async ({ page }) => {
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
  for (const path of ["/", "/fruit/dried-papaya", "/cart", "/checkout", "/track", "/nope"]) {
    await page.goto(path);
    await expect(page.locator("h1")).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});

test("UI-09 the product page opens from the home page and Back returns", async ({ page }) => {
  await page.getByRole("link", { name: "More about papaya" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Dried Papaya" })).toBeVisible();
  await expect(page.getByText("Straight from the pack.")).toBeVisible();
  await page.goBack();
  await expect(fruit(page, "Dried Papaya")).toBeVisible();
});

test("UI-20 order from the home page to confirmation, then track it", async ({ page }) => {
  await page.getByRole("button", { name: "Add one of each: ₹530, free delivery" }).click();
  await page.getByRole("link", { name: "View cart and order" }).click();
  await page.getByRole("link", { name: "Checkout · ₹530" }).click();

  // Empty form: nothing is sent, the first problem is focused.
  await page.getByRole("button", { name: "Place order · ₹530" }).click();
  await expect(page.getByText("Please enter your name.")).toBeVisible();
  await expect(page.getByLabel("Full name")).toBeFocused();

  await page.getByLabel("Full name").fill("Asha Test");
  await page.getByLabel("Mobile number").fill("12345");
  await page.getByLabel("PIN code").fill("581334");
  await expect(page.getByText("Enter a 10-digit mobile number.")).toBeVisible();
  await page.getByLabel("Mobile number").fill("+91 98765 00001");
  await page.getByLabel("House, street").fill("1 Test Road");
  await page.getByLabel("Town or city").fill("Honnavar");
  await page.getByLabel("State").selectOption("Karnataka");
  await page.getByRole("button", { name: "Place order · ₹530" }).click();

  await expect(page).toHaveURL(/\/order\/SP-\d{4}-[A-Z2-9]{4}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Thank you, Asha.");
  const code = (await page.locator(".order-code strong").textContent())!;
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
  await expect(page.getByRole("region", { name: "Order status" })).toContainText("Order placed");
});

test("UI-21 losing the connection keeps the form, and trying again orders once", async ({ page }) => {
  await add(page, "Banana").click();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Retry Test");
  await page.getByLabel("Mobile number").fill("9876500002");
  await page.getByLabel("PIN code").fill("581334");
  await page.getByLabel("House, street").fill("1 Test Road");
  await page.getByLabel("Town or city").fill("Honnavar");
  await page.getByLabel("State").selectOption("Karnataka");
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
  await expect(page.locator(".order-code strong")).toHaveText(first);
});

test("UI-22 a lost reply, then leaving checkout and correcting the address, still makes one order", async ({ page }) => {
  await add(page, "Banana").click();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Correct Test");
  await page.getByLabel("Mobile number").fill("9876500003");
  await page.getByLabel("PIN code").fill("581334");
  await page.getByLabel("House, street").fill("1 Wrong Road");
  await page.getByLabel("Town or city").fill("Honnavar");
  await page.getByLabel("State").selectOption("Karnataka");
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
  await expect(page.locator(".order-code strong")).toHaveText(first);
  await expect(page.getByText("2 Right Road")).toBeVisible();

  // The next order is a new one.
  await page.goto("/");
  await add(page, "Papaya").click();
  await page.goto("/checkout");
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.locator(".order-code strong")).not.toHaveText(first);
});

test("UI-23 every page has its own title, and focus starts at its heading", async ({ page }) => {
  await page.getByRole("link", { name: "More about papaya" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveTitle("Dried Papaya, 100 g | Shree Phalamruta");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.goBack();
  await expect(page).toHaveTitle("Shree Phalamruta dried fruit, from Honnavar | Shree Products");
  for (const [path, title] of [["/cart", "Your cart"], ["/checkout", "Checkout"], ["/track", "Track your order"], ["/nope", "Page not found"]] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(`${title} | Shree Phalamruta`);
  }
});

test("UI-24 carts in two tabs stay the same", async ({ page, context }) => {
  const other = await context.newPage();
  await stubPhotos(other);
  await other.goto("/");
  await add(page, "Banana").click();
  await expect(other.locator(".orderbar")).toContainText("1 pack");
  await add(other, "Papaya").click();
  await expect(page.locator(".orderbar")).toContainText("2 packs · ₹270");
  await page.reload();
  await expect(page.locator(".orderbar")).toContainText("2 packs · ₹270");
});

test("UI-25 checkout says what sold out, and marks required fields", async ({ page }) => {
  await add(page, "Chikku").click();
  await page.goto("/checkout");
  for (const label of ["Full name", "Mobile number", "PIN code", "House, street", "Town or city", "State"]) {
    await expect(page.getByLabel(label)).toHaveAttribute("required", "");
  }
  await expect(page.getByLabel("Area, landmark (optional)")).not.toHaveAttribute("required", "");
  await page.route("**/api/products", async (route) => {
    const body = await (await route.fetch()).json();
    for (const p of body.products) if (p.slug === "dried-chikku") p.variants[0].inStock = false;
    await route.fulfill({ json: body });
  });
  await page.reload();
  await expect(page.getByRole("alert")).toHaveText("Dried Chikku is sold out for now.");
  await expect(page.getByText("Your cart is empty.")).toHaveCount(0);
});

test("UI-26 a server that never answers lets the customer try again", async ({ page }) => {
  await add(page, "Banana").click();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Slow Test");
  await page.getByLabel("Mobile number").fill("9876500004");
  await page.getByLabel("PIN code").fill("581334");
  await page.getByLabel("House, street").fill("1 Test Road");
  await page.getByLabel("Town or city").fill("Honnavar");
  await page.getByLabel("State").selectOption("Karnataka");
  await page.route("**/api/orders", () => undefined);
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.getByRole("alert")).toContainText("This is taking too long", { timeout: 20_000 });
  await page.unroute("**/api/orders");
  await page.getByRole("button", { name: /Place order/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Thank you, Slow.");
});

test("UI-27 Back returns to the same place after using Choose your packs", async ({ page }) => {
  await page.getByRole("link", { name: "Choose your packs" }).click();
  const more = page.getByRole("link", { name: "More about chikku" });
  await more.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800); // let smooth scrolling finish
  // Read at the click itself: Playwright may scroll a little to reach the link.
  await page.evaluate(() => addEventListener("click", () => sessionStorage.setItem("test.y", String(scrollY)), { capture: true, once: true }));
  await more.click();
  await expect(page.getByRole("heading", { level: 1, name: "Dried Chikku" })).toBeVisible();
  await page.goBack();
  await expect(fruit(page, "Dried Chikku")).toBeVisible();
  const clickedAt = await page.evaluate(() => Number(sessionStorage.getItem("test.y")));
  expect(clickedAt).toBeGreaterThan(1000);
  // Smooth scrolling takes about a second to get there; it must then stay.
  const offBy = () => page.evaluate((y) => Math.abs(scrollY - y), clickedAt);
  await expect.poll(offBy).toBeLessThan(5);
  await page.waitForTimeout(500);
  expect(await offBy()).toBeLessThan(5);

  // Links to a section still go there, also from another page.
  await page.goto("/track");
  await page.getByRole("link", { name: "Bulk orders" }).last().click();
  await expect(page.getByRole("heading", { name: "Buying in bulk?" })).toBeInViewport();
  // And so does an address with a section in it, opened directly.
  await page.goto("/cart");
  await page.goto("/?ref=instagram#questions");
  await expect(page.getByRole("heading", { name: "Questions people ask us." })).toBeInViewport();
});

test("UI-28 fast clicks are all counted while a second tab is open", async ({ page, context }) => {
  const other = await context.newPage();
  await stubPhotos(other);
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

test("UI-29 one of each can be cancelled, and packs chosen before it stay", async ({ page }) => {
  await add(page, "Banana").click();
  await more(page, "Banana").click();
  await page.getByRole("button", { name: /Add one of each/ }).click();
  await expect(page.locator(".orderbar")).toContainText("5 packs");
  const cancel = page.getByRole("button", { name: "Cancel one of each" });
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(page.locator(".orderbar")).toContainText("2 packs · ₹240");
  await expect(page.getByRole("button", { name: /Add one of each/ })).toBeFocused();

  // After a refresh it still works, taking one of every fruit out.
  await less(page, "Banana").click();
  await less(page, "Banana").click();
  await page.getByRole("button", { name: /Add one of each/ }).click();
  await page.reload();
  await page.getByRole("button", { name: "Cancel one of each" }).click();
  await expect(page.locator(".orderbar")).toHaveCount(0);
});
