import type { APIRequestContext, Page } from "@playwright/test";
import { test as base } from "@playwright/test";

export const ADMIN_PASSWORD = "local-test-password"; // local test server only

/**
 * Each test is its own visitor, so limits per visitor do not leak between
 * tests. Only the local test server believes this header: in production
 * Cloudflare sets it itself.
 */
export const test = base.extend({
  extraHTTPHeaders: async ({}, use) => {
    const n = () => 1 + Math.floor(Math.random() * 250);
    await use({ "cf-connecting-ip": `10.${n()}.${n()}.${n()}` });
  },
});
export { expect } from "@playwright/test";

export const customer = {
  name: "Test Customer",
  phone: "+91 98765 43210",
  addressLine1: "12 Test Street",
  addressLine2: "Near the test temple",
  city: "Honnavar",
  state: "Karnataka",
  pincode: "581334",
};

export const order = (request: APIRequestContext, over: Record<string, unknown> = {}) =>
  request.post("/api/orders", {
    data: {
      clientKey: crypto.randomUUID(),
      lines: [{ sku: "banana-100g", quantity: 2 }, { sku: "pineapple-100g", quantity: 1 }],
      customer,
      expectedTotalPaise: 48000,
      ...over,
    },
  });

/** Signs in as the owner and returns the header that proves it. */
export async function signIn(request: APIRequestContext): Promise<{ cookie: string }> {
  const login = await request.post("/api/admin/login", { data: { password: ADMIN_PASSWORD } });
  return { cookie: login.headers()["set-cookie"]!.split(";")[0]! };
}

export async function fillCheckout(page: Page, name: string, phone: string, address = "1 Test Road"): Promise<void> {
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByLabel("PIN code").fill("581334");
  await page.getByLabel("House, street").fill(address);
  await page.getByLabel("Town or city").fill("Honnavar");
}
