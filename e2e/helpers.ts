import type { APIRequestContext, Page } from "@playwright/test";

export const ADMIN_PASSWORD = "local-test-password"; // local test server only

/** The photos live on another site; tests use a plain stand-in. */
export const stubPhotos = (page: Page) =>
  page.route("https://shree-products.com/images/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1066"><rect width="1600" height="1066" fill="#d9b36a"/></svg>',
    }),
  );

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
