// Orders and admin API: money, privacy and access control.
import { expect, test } from "@playwright/test";
import { ADMIN_PASSWORD, customer, order } from "./helpers";

test.describe("placing orders", () => {
  test("ORD-01 saves an order priced by the server", async ({ request }) => {
    const res = await order(request);
    expect(res.status()).toBe(201);
    const { order: o } = await res.json();
    expect(o.code).toMatch(/^SP-\d{4}-[A-HJKMNP-Z2-9]{4}$/);
    expect(o).toMatchObject({ status: "pending", subtotalPaise: 40000, deliveryPaise: 8000, totalPaise: 48000 });
  });
  test("ORD-02 the same key never creates a second order", async ({ request }) => {
    const clientKey = crypto.randomUUID();
    const replies = await Promise.all([1, 2, 3].map(() => order(request, { clientKey })));
    const codes = await Promise.all(replies.map(async (r) => (await r.json()).order.code));
    expect(new Set(codes).size).toBe(1);
  });
  test("ORD-03 a total the customer did not see is refused", async ({ request }) => {
    const res = await order(request, { expectedTotalPaise: 100 });
    expect(res.status()).toBe(409);
    expect((await res.json()).quote.totalPaise).toBe(48000);
  });
  test("ORD-04 bad details are refused field by field", async ({ request }) => {
    const res = await order(request, { customer: { ...customer, phone: "123", pincode: "0", state: "Nowhere" } });
    expect(res.status()).toBe(422);
    expect(Object.keys((await res.json()).fields).sort()).toEqual(["phone", "pincode", "state"]);
  });
  test("ORD-05 an empty cart is refused", async ({ request }) => {
    expect((await order(request, { lines: [], expectedTotalPaise: 0 })).status()).toBe(400);
  });
  test("ORD-06 tracking needs the right phone and hides personal details", async ({ request }) => {
    const { order: o } = await (await order(request)).json();
    const wrong = await request.post("/api/orders/track", { data: { code: o.code, phone: "9000000000" } });
    expect(wrong.status()).toBe(404);
    const right = await (await request.post("/api/orders/track", { data: { code: o.code, phone: "9876543210" } })).text();
    expect(right).toContain(o.code);
    expect(right).not.toContain("Test Street");
    expect(right).not.toContain("Test Customer");
    expect(right).not.toContain("9876543210");
  });
  test("SEC-20 another website cannot post orders", async ({ request }) => {
    const res = await request.post("/api/orders", { data: {}, headers: { origin: "https://example.com" } });
    expect(res.status()).toBe(403);
  });
});

test.describe("admin access", () => {
  for (const [method, path] of [
    ["GET", "session"], ["GET", "orders"], ["GET", "orders.csv"], ["GET", "orders/SP-0101-AAAA"], ["PATCH", "orders/SP-0101-AAAA"],
    ["POST", "orders/SP-0101-AAAA/status"], ["GET", "variants"], ["PATCH", "variants/banana-100g"],
  ] as const) {
    test(`SEC-21 ${method} ${path} needs a sign-in`, async ({ request }) => {
      const data = method === "GET" ? undefined : {};
      expect((await request.fetch(`/api/admin/${path}`, { method, data })).status()).toBe(401);
      const forged = await request.fetch(`/api/admin/${path}`, { method, data, headers: { cookie: `__Host-shree_admin=${"a".repeat(64)}` } });
      expect(forged.status()).toBe(401);
    });
  }

  test("SEC-22 the session cookie is hidden from scripts, and sign-out ends it", async ({ request }) => {
    const res = await request.post("/api/admin/login", { data: { password: ADMIN_PASSWORD } });
    const set = res.headers()["set-cookie"]!;
    for (const flag of ["HttpOnly", "Secure", "SameSite=Strict"]) expect(set).toContain(flag);
    const headers = { cookie: set.split(";")[0]! };
    expect((await request.get("/api/admin/orders", { headers })).status()).toBe(200);
    await request.post("/api/admin/logout", { data: {}, headers });
    expect((await request.get("/api/admin/orders", { headers })).status()).toBe(401);
  });

  test("ADM-01 status moves, history, conflicts, price and stock changes", async ({ request }) => {
    const login = await request.post("/api/admin/login", { data: { password: ADMIN_PASSWORD } });
    const headers = { cookie: login.headers()["set-cookie"]!.split(";")[0]! };
    const { order: o } = await (await order(request, { customer: { ...customer, name: "=1+1" } })).json();
    const move = (from: string, to: string, extra = {}) =>
      request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to, ...extra } });

    expect((await move("pending", "delivered")).status()).toBe(400);
    const paid = await (await move("pending", "paid", { paymentReference: "UTR123" })).json();
    expect(paid).toMatchObject({ status: "paid", paymentReference: "UTR123" });
    expect((await move("pending", "cancelled")).status()).toBe(409); // stale page
    const shipped = await (await move("paid", "shipped", { trackingNumber: "EK123456789IN" })).json();
    expect(shipped.history.map((h: { to: string }) => h.to)).toEqual(["shipped", "paid", "pending"]);

    const tracked = await (await request.post("/api/orders/track", { data: { code: o.code, phone: customer.phone } })).json();
    expect(tracked.trackingNumber).toBe("EK123456789IN");

    const csv = await (await request.get("/api/admin/orders.csv", { headers })).text();
    expect(csv).toContain(`"'=1+1"`); // not run as a spreadsheet formula

    const search = async (q: string) => (await (await request.get(`/api/admin/orders?q=${encodeURIComponent(q)}`, { headers })).json()).matching;
    expect(await search(o.code)).toBe(1);
    expect(await search("%")).toBe(0);

    const pack = (data: unknown) => request.patch("/api/admin/variants/chikku-50g", { headers, data });
    expect((await pack({ pricePaise: -5 })).status()).toBe(400);
    expect((await pack({ active: false })).status()).toBe(200);
    const soldOut = await order(request, { lines: [{ sku: "chikku-50g", quantity: 1 }], expectedTotalPaise: 18000 });
    expect(soldOut.status()).toBe(409);
    expect((await soldOut.json()).error).toBe("Dried Chikku is sold out for now.");
    expect((await pack({ active: true })).status()).toBe(200);
  });

  test("SEC-23 repeated wrong passwords are locked out", async ({ request }) => {
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await request.post("/api/admin/login", { data: { password: "wrong" } })).status());
    expect(codes[0]).toBe(401);
    expect(codes.at(-1)).toBe(429);
  });
});
