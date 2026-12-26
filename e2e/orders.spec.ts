// Orders and admin API: money, privacy and access control.

import { ADMIN_PASSWORD, customer, expect, order, test } from "./helpers";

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
  test("ORD-07 trying again with corrected details updates the one order", async ({ request }) => {
    const clientKey = crypto.randomUUID();
    const first = (await (await order(request, { clientKey })).json()).order;
    const fixed = { ...customer, phone: "9876511111", addressLine1: "99 Correct Road" };
    const again = await order(request, { clientKey, customer: fixed, lines: [{ sku: "papaya-100g", quantity: 1 }], expectedTotalPaise: 23000 });
    const { order: second } = await again.json();
    expect(second).toMatchObject({ code: first.code, totalPaise: 23000 });
    expect(second.lines).toHaveLength(1);

    const login = await request.post("/api/admin/login", { data: { password: ADMIN_PASSWORD } });
    const headers = { cookie: login.headers()["set-cookie"]!.split(";")[0]! };
    const saved = await (await request.get(`/api/admin/orders/${first.code}`, { headers })).json();
    expect(saved).toMatchObject({ addressLine1: "99 Correct Road", phone: "9876511111", totalPaise: 23000 });

    // Once the owner has acted on it, the customer can no longer change it.
    await request.post(`/api/admin/orders/${first.code}/status`, { headers, data: { from: "pending", to: "paid" } });
    const late = await order(request, { clientKey, customer: { ...fixed, addressLine1: "1 Late Lane" }, lines: [{ sku: "papaya-100g", quantity: 1 }], expectedTotalPaise: 23000 });
    expect(late.status()).toBe(409);
    expect((await late.json()).error).toContain(first.code);
    const kept = await (await request.get(`/api/admin/orders/${first.code}`, { headers })).json();
    expect(kept).toMatchObject({ addressLine1: "99 Correct Road", totalPaise: 23000 });
    expect(kept.lines).toHaveLength(1);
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
    ["POST", "orders/SP-0101-AAAA/confirm"], ["PATCH", "orders/SP-0101-AAAA/customer"], ["PUT", "orders/SP-0101-AAAA/photo"], ["POST", "orders/SP-0101-AAAA/remove-details"], ["GET", "reviews"],
    ["PATCH", "reviews/00000000-0000-0000-0000-000000000000"], ["GET", "reviews/00000000-0000-0000-0000-000000000000/photo"], ["GET", "analytics"], ["GET", "today"],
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
    expect((await soldOut.json()).error).toBe("Dried Chikku is out of stock.");
    expect((await pack({ active: true })).status()).toBe(200);
  });

  test("ADM-02 undo keeps the placed time, and price changes are logged", async ({ request }) => {
    const login = await request.post("/api/admin/login", { data: { password: ADMIN_PASSWORD } });
    const headers = { cookie: login.headers()["set-cookie"]!.split(";")[0]! };
    const { order: o } = await (await order(request)).json();
    for (const [from, to] of [["pending", "paid"], ["paid", "pending"]]) {
      expect((await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to } })).status()).toBe(200);
    }
    const tracked = await (await request.post("/api/orders/track", { data: { code: o.code, phone: customer.phone } })).json();
    expect(tracked.steps[0].at).toBe(o.createdAt);

    const price = async (pricePaise: number) =>
      (await (await request.patch("/api/admin/variants/banana-100g", { headers, data: { pricePaise } })).json()).changes[0].change;
    expect(await price(13000)).toBe("Price ₹120 → ₹130");
    expect(await price(12000)).toBe("Price ₹130 → ₹120");
  });

  test("SEC-23 repeated wrong passwords are locked out", async ({ request }) => {
    // Sent together, so a check made before counting would let them all in.
    const tries = await Promise.all(
      Array.from({ length: 40 }, (_, i) => request.post("/api/admin/login", { data: { password: `wrong-${i}` } }).then((r) => r.status())),
    );
    expect(tries.filter((s) => s === 401)).toHaveLength(10);
    expect(tries.filter((s) => s === 429)).toHaveLength(30);
    expect((await request.post("/api/admin/login", { data: { password: ADMIN_PASSWORD } })).status()).toBe(429);
  });
});
