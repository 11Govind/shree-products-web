
import { ADMIN_PASSWORD, expect, order, test } from "./helpers";

test("ADM-10 the owner signs in and takes an order from new to delivered", async ({ page, request }) => {
  const { order: o } = await (await order(request)).json();
  await page.goto("/admin");
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("That password is not right.");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.getByRole("link", { name: /new orders? to confirm/ }).click();
  await expect(page.getByRole("button", { name: /^New \d/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Search orders").fill(o.code);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("link", { name: o.code }).click();
  await expect(page.getByText("12 Test Street")).toBeVisible();
  const wa = page.getByRole("link", { name: "Message on WhatsApp" });
  await expect(wa).toHaveAttribute("href", /wa\.me\/919876543210/);

  await page.getByLabel("Private note").fill("Typed before confirming");
  await page.getByRole("button", { name: "Edit name, phone or address" }).click();
  await page.getByLabel("PIN code").fill("12");
  await page.getByRole("button", { name: "Save customer" }).click();
  await expect(page.getByText("Enter a 6-digit PIN code.")).toBeVisible();
  await page.getByLabel("PIN code").fill("577401");
  await page.getByLabel("House, street").fill("8 Changed Street");
  await page.getByRole("button", { name: "Save customer" }).click();
  await expect(page.getByText("8 Changed Street")).toBeVisible();
  await page.getByRole("button", { name: "Confirm order" }).click();
  await expect(page.getByRole("status")).toContainText("Order confirmed.");
  await expect(page.getByText("Awaiting payment")).toBeVisible();
  await expect(page.getByLabel("Private note")).toHaveValue("Typed before confirming");
  expect(decodeURIComponent((await wa.getAttribute("href"))!)).toContain(`Order ${o.code} is confirmed`);
  await page.getByLabel("UPI payment reference").fill(`UTR-${o.code}`);
  await page.getByLabel("Private note").fill("Call after 6pm");
  await page.getByRole("button", { name: "Mark as paid" }).click();
  await expect(page.getByRole("status")).toHaveText("Order is now paid.");
  await expect(page.getByLabel("Private note")).toHaveValue("Call after 6pm"); // typed but not saved first
  // On a weak connection the owner types on while the step before is still being saved.
  await page.route("**/status", async (route) => {
    await new Promise((done) => setTimeout(done, 700));
    await route.continue();
  });
  await page.getByRole("button", { name: "Start packing" }).click();
  await page.getByLabel("India Post tracking number").fill("EK1IN");
  await expect(page.getByRole("status")).toHaveText("Order is now being packed.");
  await expect(page.getByLabel("India Post tracking number")).toHaveValue("EK1IN");
  await page.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(page.getByText("Changed: tracking number")).toBeVisible();
  await page.getByRole("button", { name: "Mark as delivered" }).click();
  await expect(page.getByRole("status")).toHaveText("Order is now delivered.");
  await page.reload();
  await expect(page.getByText("Shipped → Delivered")).toBeVisible();
  await expect(page.getByLabel("Private note")).toHaveValue("Call after 6pm");

  await page.getByRole("link", { name: /stock$/i }).click();
  await page.getByLabel("Price of Dried Papaya in rupees").fill("155");
  await page.getByRole("listitem").filter({ hasText: "Dried Papaya" }).getByRole("button", { name: "Save price" }).click();
  await expect(page.getByRole("status")).toHaveText("Dried Papaya now costs ₹155.");
  await page.getByLabel("Price of Dried Papaya in rupees").fill("150");
  await page.getByRole("listitem").filter({ hasText: "Dried Papaya" }).getByRole("button", { name: "Save price" }).click();
  await expect(page.getByRole("status")).toHaveText("Dried Papaya now costs ₹150.");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByLabel("Password")).toBeVisible();
});
