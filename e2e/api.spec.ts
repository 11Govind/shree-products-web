// API + database integration tests: real Worker, real (local) D1 seeded by
// the migrations. Expected values come from the live site's published prices.
import { expect, test } from "@playwright/test";

const quote = (request: import("@playwright/test").APIRequestContext, lines: unknown) =>
  request.post("/api/cart/quote", { data: { lines } });

test.describe("catalogue", () => {
  test("API-01 health check", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  test("API-02 lists the four fruits with published prices and packs", async ({ request }) => {
    const res = await request.get("/api/products");
    expect(res.status()).toBe(200);
    const body = await res.json();
    const active = body.products.filter((p: { status: string }) => p.status === "active");
    const summary = active.map((p: { name: string; ingredients: string; variants: Array<{ sku: string; packLabel: string; pricePaise: number; inStock: boolean }> }) => ({
      name: p.name,
      ingredients: p.ingredients,
      ...p.variants[0],
    }));
    expect(summary).toEqual([
      { name: "Dried Banana (Sukeli)", ingredients: "Banana", sku: "banana-100g", packLabel: "100 g", weightG: 100, pricePaise: 12000, inStock: true },
      { name: "Dried Pineapple", ingredients: "Pineapple, sugar, salt", sku: "pineapple-100g", packLabel: "100 g", weightG: 100, pricePaise: 16000, inStock: true },
      { name: "Dried Papaya", ingredients: "Papaya, sugar", sku: "papaya-100g", packLabel: "100 g", weightG: 100, pricePaise: 15000, inStock: true },
      { name: "Dried Chikku", ingredients: "Chikku", sku: "chikku-50g", packLabel: "50 g", weightG: 50, pricePaise: 10000, inStock: true },
    ]);
    expect(body.delivery).toEqual({ deliveryFeePaise: 8000, freeFromPacks: 4 });
  });

  test("API-03 coming-soon items are listed without anything to buy", async ({ request }) => {
    const body = await (await request.get("/api/products")).json();
    const soon = body.products.filter((p: { status: string }) => p.status === "coming_soon");
    expect(soon.map((p: { shortName: string }) => p.shortName)).toEqual(["Mango", "Jackfruit", "Pineapple jam"]);
    for (const p of soon) expect(p.variants).toEqual([]);
  });

  test("API-04 HEAD on a GET endpoint succeeds", async ({ request }) => {
    const res = await request.head("/api/products");
    expect(res.status()).toBe(200);
  });
});

test.describe("cart quote", () => {
  test("API-10 example cart from the designs: 2 banana + 1 pineapple = ₹480", async ({ request }) => {
    const body = await (await quote(request, [{ sku: "banana-100g", quantity: 2 }, { sku: "pineapple-100g", quantity: 1 }])).json();
    expect(body).toMatchObject({ packs: 3, subtotalPaise: 40000, delivery: { kind: "fee", amountPaise: 8000 }, totalPaise: 48000 });
    expect(body.nudge).toBe("One more pack and delivery is free. With a ₹100 pack your total goes from ₹480 to ₹500.");
  });

  test("API-11 one of each = ₹530 with free delivery", async ({ request }) => {
    const body = await (
      await quote(request, ["banana-100g", "pineapple-100g", "papaya-100g", "chikku-50g"].map((sku) => ({ sku, quantity: 1 })))
    ).json();
    expect(body).toMatchObject({ packs: 4, totalPaise: 53000, delivery: { kind: "free" }, nudge: "" });
  });

  test("API-12 prices sent by the browser are ignored", async ({ request }) => {
    const body = await (await quote(request, [{ sku: "banana-100g", quantity: 1, unitPricePaise: 1, amountPaise: 1 }])).json();
    expect(body.lines[0].unitPricePaise).toBe(12000);
    expect(body.totalPaise).toBe(20000);
  });

  test("API-13 empty cart has no delivery charge", async ({ request }) => {
    const body = await (await quote(request, [])).json();
    expect(body).toMatchObject({ packs: 0, totalPaise: 0, delivery: { kind: "none" } });
  });

  for (const [id, lines, why] of [
    ["API-14", [{ sku: "banana-1kg", quantity: 1 }], "unknown sku"],
    ["API-15", [{ sku: "x' OR 1=1 --", quantity: 1 }], "SQL-like sku"],
    ["API-16", [{ sku: "banana-100g", quantity: 21 }], "more than 20 packs"],
    ["API-17", [{ sku: "banana-100g", quantity: -1 }], "negative quantity"],
    ["API-18", [{ sku: "banana-100g", quantity: 1.5 }], "fractional quantity"],
    ["API-19", "banana", "lines not an array"],
  ] as const) {
    test(`${id} rejects ${why} with 400`, async ({ request }) => {
      const res = await quote(request, lines);
      expect(res.status()).toBe(400);
      expect(typeof (await res.json()).error).toBe("string");
    });
  }

  test("API-20 rejects invalid JSON with 400", async ({ request }) => {
    const res = await request.post("/api/cart/quote", { data: "{bad", headers: { "content-type": "application/json" } });
    expect(res.status()).toBe(400);
  });

  test("API-21 rejects bodies over 8 KB with 413", async ({ request }) => {
    const res = await request.post("/api/cart/quote", { data: { lines: [], pad: "x".repeat(20_000) } });
    expect(res.status()).toBe(413);
  });

  test("API-22 wrong method gets 405 with an Allow header", async ({ request }) => {
    const res = await request.get("/api/cart/quote");
    expect(res.status()).toBe(405);
    expect(res.headers()["allow"]).toBe("POST");
  });

  test("API-23 unknown API path gets 404 JSON", async ({ request }) => {
    const res = await request.get("/api/orders/123");
    expect(res.status()).toBe(404);
    expect(res.headers()["content-type"]).toContain("application/json");
  });
});

test.describe("headers and static files", () => {
  test("SEC-01 pages carry the same security headers as the live site", async ({ request }) => {
    const h = (await request.get("/")).headers();
    expect(h["content-security-policy"]).toContain("default-src 'self'");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["permissions-policy"]).toContain("camera=()");
  });

  test("SEC-02 API responses are not readable cross-origin (no CORS header)", async ({ request }) => {
    const res = await request.get("/api/products", { headers: { origin: "https://evil.example" } });
    expect(res.headers()["access-control-allow-origin"]).toBeUndefined();
  });

  test("SEC-03 API responses carry nosniff and frame protection", async ({ request }) => {
    const h = (await request.get("/api/products")).headers();
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-frame-options"]).toBe("DENY");
  });

  test("SEO-01 a missing static file returns 404, not the app page", async ({ request }) => {
    const res = await request.get("/fonts/does-not-exist.woff2");
    expect(res.status()).toBe(404);
  });

  test("SEO-02 robots.txt is served as text and blocks indexing before go-live", async ({ request }) => {
    const res = await request.get("/robots.txt");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/plain");
    expect(await res.text()).toContain("Disallow: /");
  });

  test("SEO-03 app routes still load the app, with security headers", async ({ request }) => {
    const res = await request.get("/shop/dried-banana-sukeli");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/html");
    expect(await res.text()).toContain('<div id="root">');
    expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(res.headers()["x-frame-options"]).toBe("DENY");
  });

  test("SEO-04 the CSP in _headers and in the Worker are identical", async ({ request }) => {
    const page = (await request.get("/")).headers()["content-security-policy"];
    const route = (await request.get("/shop/x")).headers()["content-security-policy"];
    expect(route).toBe(page);
  });
});
