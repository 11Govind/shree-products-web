// Confirming, cancelling, reviews, removing details, shop texts and counts.
import { readFileSync } from "node:fs";
import { ADMIN_PASSWORD, customer, expect, order, signIn, test } from "./helpers";

const track = { phone: customer.phone };

test("ORD-20 a customer can cancel until the owner confirms, and not after", async ({ request }) => {
  const headers = await signIn(request);
  const { order: a } = await (await order(request)).json();
  expect((await request.post("/api/orders/cancel", { data: { code: a.code, phone: "9000000000" } })).status()).toBe(404);
  const cancelled = await (await request.post("/api/orders/cancel", { data: { code: a.code, ...track } })).json();
  expect(cancelled).toMatchObject({ order: { status: "cancelled" }, canCancel: false });
  expect((await request.post("/api/orders/cancel", { data: { code: a.code, ...track } })).status()).toBe(200); // a second tap
  const seen = await (await request.get(`/api/admin/orders/${a.code}`, { headers })).json();
  expect(seen.history.filter((h: { to: string }) => h.to === "cancelled")).toHaveLength(1);
  expect(seen.history[0]).toMatchObject({ from: "pending", to: "cancelled", actor: "customer" });

  const clientKey = crypto.randomUUID();
  const { order: b } = await (await order(request, { clientKey })).json();
  expect((await request.post(`/api/admin/orders/${b.code}/confirm`, { headers, data: { totalPaise: b.totalPaise } })).status()).toBe(200);
  const late = await request.post("/api/orders/cancel", { data: { code: b.code, ...track } });
  expect(late.status()).toBe(409);
  expect((await late.json()).error).toContain("already confirmed");
  expect((await order(request, { clientKey, customer: { ...customer, addressLine1: "1 Late Lane" } })).status()).toBe(409);
  const now = await (await request.post("/api/orders/track", { data: { code: b.code, ...track } })).json();
  expect(now).toMatchObject({ confirmed: true, canCancel: false });
  expect(now.steps.map((s: { done: boolean }) => s.done)).toEqual([true, true, false, false, false, false]);
});

test("ORD-21 the owner and the customer acting together leave one clear result", async ({ request }) => {
  const headers = await signIn(request);
  for (let i = 0; i < 5; i++) {
    const { order: o } = await (await order(request)).json();
    const [cancel, confirm] = await Promise.all([
      request.post("/api/orders/cancel", { data: { code: o.code, ...track } }),
      request.post(`/api/admin/orders/${o.code}/confirm`, { headers, data: { totalPaise: o.totalPaise } }),
    ]);
    expect([cancel.status(), confirm.status()].sort()).toEqual([200, 409]);
    const saved = await (await request.get(`/api/admin/orders/${o.code}`, { headers })).json();
    expect(saved.status === "cancelled").toBe(saved.confirmedAt === null);
  }
});

test("ADM-20 the owner cannot confirm or mark paid a total that has just changed", async ({ request }) => {
  const headers = await signIn(request);
  const clientKey = crypto.randomUUID();
  const { order: o } = await (await order(request, { clientKey })).json();
  await order(request, { clientKey, lines: [{ sku: "papaya-100g", quantity: 1 }], expectedTotalPaise: 23000 });
  const stale = { totalPaise: o.totalPaise };
  expect((await request.post(`/api/admin/orders/${o.code}/confirm`, { headers, data: stale })).status()).toBe(409);
  expect((await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from: "pending", to: "paid", ...stale } })).status()).toBe(409);
  expect((await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from: "pending", to: "paid", totalPaise: 23000 } })).status()).toBe(200);
});

test("PRI-01 removing details leaves the sale but no trace of the person", async ({ request }) => {
  const headers = await signIn(request);
  const who = { ...customer, name: "Zebra Person", phone: "9812345678", addressLine1: "77 Hidden Lane", city: "Kumta" };
  const { order: o } = await (await order(request, { customer: who })).json();
  const remove = () => request.post(`/api/admin/orders/${o.code}/remove-details`, { headers, data: {} });
  await request.patch(`/api/admin/orders/${o.code}`, { headers, data: { adminNote: "Zebra asked for a call" } });
  expect((await remove()).status()).toBe(409); // still open
  await request.post("/api/orders/cancel", { data: { code: o.code, phone: who.phone } });
  expect((await remove()).status()).toBe(200);
  // An order without an address cannot be opened again.
  expect((await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from: "cancelled", to: "pending" } })).status()).toBe(409);
  expect((await remove()).status()).toBe(409);

  const text = (await (await request.get(`/api/admin/orders/${o.code}`, { headers })).text()) + (await (await request.get("/api/admin/orders.csv", { headers })).text());
  for (const part of ["Zebra", "9812345678", "Hidden Lane", "Kumta"]) expect(text).not.toContain(part);
  expect(await (await request.get(`/api/admin/orders/${o.code}`, { headers })).json()).toMatchObject({ totalPaise: 48000, lines: [{ quantity: 2 }, { quantity: 1 }] });
  for (const phone of [who.phone, "", undefined]) expect((await request.post("/api/orders/track", { data: { code: o.code, phone } })).status()).toBe(404);
});

test("PRI-02 removing details also clears the parcel number and the name on a review", async ({ request }) => {
  const headers = await signIn(request);
  const { order: o } = await (await order(request)).json();
  for (const [from, to] of [["pending", "paid"], ["paid", "shipped"], ["shipped", "delivered"]]) {
    await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to, trackingNumber: "EK987654321IN" } });
  }
  await request.post("/api/reviews", { data: { code: o.code, ...track, slug: "dried-pineapple", rating: 5, firstName: "Quokka" } });
  expect((await request.post(`/api/admin/orders/${o.code}/remove-details`, { headers, data: {} })).status()).toBe(200);
  expect(await (await request.get(`/api/admin/orders/${o.code}`, { headers })).json()).toMatchObject({ trackingNumber: null, status: "delivered" });
  expect(await (await request.get("/api/admin/reviews", { headers })).text()).not.toContain("Quokka");
});

test("ADM-23 marking paid while the customer corrects the order never accepts an unseen total", async ({ request }) => {
  const headers = await signIn(request);
  for (let i = 0; i < 5; i++) {
    const clientKey = crypto.randomUUID();
    const { order: o } = await (await order(request, { clientKey })).json();
    const [paid, fixed] = await Promise.all([
      request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from: "pending", to: "paid", totalPaise: o.totalPaise } }),
      order(request, { clientKey, lines: [{ sku: "papaya-100g", quantity: 1 }], expectedTotalPaise: 23000 }),
    ]);
    const saved = await (await request.get(`/api/admin/orders/${o.code}`, { headers })).json();
    expect([saved.status, saved.totalPaise]).toEqual(paid.ok() ? ["paid", 48000] : ["pending", 23000]);
    expect(fixed.ok()).toBe(!paid.ok());
  }
});

test("REV-01 only a delivered order can be reviewed, once per fruit, and only approved reviews show", async ({ request }) => {
  const headers = await signIn(request);
  const { order: o } = await (await order(request)).json();
  const review = (over = {}) =>
    request.post("/api/reviews", { data: { code: o.code, ...track, slug: "dried-pineapple", rating: 4, text: "<img src=x onerror=alert(1)> Test text", firstName: "Test", ...over } });
  expect((await review()).status()).toBe(409);
  for (const [from, to] of [["pending", "paid"], ["paid", "shipped"], ["shipped", "delivered"]]) {
    await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to } });
  }
  expect((await review({ phone: "9000000000" })).status()).toBe(404);
  for (const bad of [{ rating: 0 }, { rating: 6 }, { rating: 4.5 }, { rating: "5" }, { firstName: " " }]) expect((await review(bad)).status()).toBe(400);
  expect((await review({ slug: "dried-chikku" })).status()).toBe(409); // not in this order
  expect((await review()).status()).toBe(201);
  expect((await review()).status()).toBe(409);

  const shown = async () => (await (await request.get("/api/reviews")).json()).reviews.filter((r: { slug: string }) => r.slug === "dried-pineapple");
  expect(await shown()).toHaveLength(0);
  const { reviews } = await (await request.get("/api/admin/reviews", { headers })).json();
  const mine = reviews.find((r: { code: string }) => r.code === o.code);
  const moderate = (data: unknown) => request.patch(`/api/admin/reviews/${mine.id}`, { headers, data });
  expect((await moderate({ status: "gone" })).status()).toBe(400);
  await moderate({ status: "approved", reply: "Thank you." });
  const [visible] = await shown();
  expect(visible).toMatchObject({ rating: 4, firstName: "Test", reply: "Thank you." });
  expect(JSON.stringify(visible)).not.toContain(o.code);
  const page = await (await request.get("/fruit/dried-pineapple")).text();
  expect(page).toContain('"aggregateRating":{"@type":"AggregateRating","ratingValue":"4.0","reviewCount":1}');
  await moderate({ status: "rejected" });
  expect(await shown()).toHaveLength(0);
});

test("ADM-22 numbers add up visits and paid orders", async ({ request }) => {
  const headers = await signIn(request);
  const read = async () => (await request.get("/api/admin/analytics", { headers })).json();
  const before = await read();
  await request.post("/api/count", { data: { event: "cart" } });
  const { order: o } = await (await order(request)).json();
  await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from: "pending", to: "paid" } });
  const after = await read();
  expect(after.visits.cart - (before.visits.cart ?? 0)).toBe(1);
  expect(after.now.placed - before.now.placed).toBe(1);
  expect(after.now.fruitPaise + after.now.deliveryPaise - before.now.fruitPaise - before.now.deliveryPaise).toBe(48000);
});

test("ADM-24 the owner can change the phone and address until the parcel is sent", async ({ request }) => {
  const headers = await signIn(request);
  const { order: o } = await (await order(request)).json();
  const change = (data: unknown) => request.patch(`/api/admin/orders/${o.code}/customer`, { headers, data });
  const bad = await change({ ...customer, phone: "123" });
  expect(bad.status()).toBe(422);
  expect(Object.keys((await bad.json()).fields)).toEqual(["phone"]);
  const saved = await (await change({ ...customer, phone: "9811100000", addressLine1: "5 New Road" })).json();
  expect(saved).toMatchObject({ phone: "9811100000", addressLine1: "5 New Road", totalPaise: 48000, status: "pending" });
  expect(saved.history[0]).toMatchObject({ note: "Name, phone or address changed", actor: "admin" });
  // Tracking now needs the new number.
  expect((await request.post("/api/orders/track", { data: { code: o.code, ...track } })).status()).toBe(404);
  expect((await request.post("/api/orders/track", { data: { code: o.code, phone: "9811100000" } })).status()).toBe(200);
  for (const [from, to] of [["pending", "paid"], ["paid", "shipped"]]) await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to } });
  expect((await change(customer)).status()).toBe(409);
});

test("ORD-22 from payment onwards nobody can cancel: not the customer, and not the owner", async ({ request }) => {
  const headers = await signIn(request);
  const { order: o } = await (await order(request)).json();
  const move = (from: string, to: string) => request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to } });
  const steps = ["pending", "paid", "processing", "shipped", "delivered"];
  for (let i = 1; i < steps.length; i++) {
    const status = steps[i]!;
    expect((await move(steps[i - 1]!, status)).status()).toBe(200);
    expect((await request.post("/api/orders/cancel", { data: { code: o.code, ...track } })).status(), `customer, ${status}`).toBe(409);
    expect((await move(status, "cancelled")).status(), `owner, ${status}`).toBe(400);
    const now = await (await request.post("/api/orders/track", { data: { code: o.code, ...track } })).json();
    expect(now, status).toMatchObject({ canCancel: false, order: { status } });
  }
  // Undoing back to unpaid does not let the customer cancel again.
  for (const [from, to] of [["delivered", "shipped"], ["shipped", "processing"], ["processing", "paid"], ["paid", "pending"]]) await move(from!, to!);
  expect((await request.post("/api/orders/cancel", { data: { code: o.code, ...track } })).status()).toBe(409);
});

test("REV-02 a review photo is private until approved, has no location in it, and can be deleted", async ({ request }) => {
  const headers = await signIn(request);
  const photo = readFileSync("e2e/fixtures/small-with-location.jpg").toString("base64");
  const { order: o } = await (await order(request)).json();
  for (const [from, to] of [["pending", "paid"], ["paid", "shipped"], ["shipped", "delivered"]]) await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to } });
  const review = (over: object) => request.post("/api/reviews", { data: { code: o.code, ...track, rating: 5, firstName: "Test", slug: "dried-pineapple", photo, ...over } });
  expect((await review({ photo: Buffer.from("<svg onload=alert(1)>").toString("base64") })).status()).toBe(400);
  expect((await review({ photo: "A".repeat(500_000) })).status()).toBe(413);
  expect((await review({})).status()).toBe(201); // the refused ones did not use up the review

  const mine = async () => (await (await request.get("/api/admin/reviews", { headers })).json()).reviews.find((r: { code: string }) => r.code === o.code);
  const { id, photo: has } = await mine();
  expect(has).toBe(true);
  const shop = `/api/reviews/${id}/photo`;
  const own = `/api/admin/reviews/${id}/photo`;
  expect((await request.get(shop)).status()).toBe(404);
  const res = await request.get(own, { headers });
  expect(res.headers()["content-type"]).toBe("image/jpeg");
  expect((await res.body()).toString("latin1")).not.toMatch(/Exif|TestPhoneMaker/);

  const moderate = (data: object) => request.patch(`/api/admin/reviews/${id}`, { headers, data });
  await moderate({ status: "approved" });
  expect((await request.get(shop)).status()).toBe(200);
  await moderate({ removePhoto: true });
  expect(await mine()).toMatchObject({ photo: false, status: "approved" });
  expect((await request.get(shop)).status()).toBe(404);
  await moderate({ status: "rejected" });

  // Removing the customer's details removes their photo too.
  expect((await review({ slug: "dried-banana-sukeli" })).status()).toBe(201);
  const second = (await mine()).id;
  expect((await request.get(`/api/admin/reviews/${second}/photo`, { headers })).status()).toBe(200);
  await request.post(`/api/admin/orders/${o.code}/remove-details`, { headers, data: {} });
  expect((await request.get(`/api/admin/reviews/${second}/photo`, { headers })).status()).toBe(404);
});

test("PAR-01 an order photo has a private link that stops working when it is replaced or removed", async ({ request }) => {
  const headers = await signIn(request);
  const photo = readFileSync("e2e/fixtures/small-with-location.jpg").toString("base64");
  const { order: o } = await (await order(request)).json();
  const put = (value: unknown) => request.put(`/api/admin/orders/${o.code}/photo`, { headers, data: { photo: value } });
  expect((await put(Buffer.from("<svg/>").toString("base64"))).status()).toBe(400);
  expect((await put(undefined)).status()).toBe(400);

  const first = (await (await put(photo)).json()).orderPhoto;
  expect(first).toMatch(/^[0-9a-f]{32}$/);
  const picture = await request.get(`/photo/${first}.jpg`);
  expect(picture.headers()["content-type"]).toBe("image/jpeg");
  expect(picture.headers()["x-robots-tag"]).toBe("noindex");
  expect((await picture.body()).toString("latin1")).not.toMatch(/Exif|TestPhoneMaker/);
  const html = await (await request.get(`/photo/${first}`)).text();
  expect(html).toMatch(new RegExp(`property="og:image" content="[^"]*/photo/${first}.jpg"`));
  for (const secret of [o.code, customer.name, customer.addressLine1, "98765"]) expect(html).not.toContain(secret);
  const seen = await (await request.post("/api/orders/track", { data: { code: o.code, ...track } })).json();
  expect(seen.orderPhoto).toBe(first);

  const second = (await (await put(photo)).json()).orderPhoto;
  expect(second).not.toBe(first);
  expect((await request.get(`/photo/${first}.jpg`)).status()).toBe(404);
  expect((await request.get(`/photo/${first}`)).status()).toBe(404);
  const after = await (await put(null)).json();
  expect(after.orderPhoto).toBeNull();
  expect(after.history.slice(0, 3).map((h: { note: string }) => h.note)).toEqual(["Photo removed", "Photo added", "Photo added"]);
  expect((await request.get(`/photo/${second}.jpg`)).status()).toBe(404);

  // Removing the customer's details removes the photo too.
  const third = (await (await put(photo)).json()).orderPhoto;
  for (const [from, to] of [["pending", "paid"], ["paid", "processing"], ["processing", "shipped"], ["shipped", "delivered"], ["delivered", "refunded"]]) {
    expect((await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to } })).status()).toBe(200);
    expect((await put(photo)).status(), to).toBe(200); // at every step
  }
  await request.post(`/api/admin/orders/${o.code}/remove-details`, { headers, data: {} });
  expect((await request.get(`/photo/${third}.jpg`)).status()).toBe(404);
  expect((await put(photo)).status()).toBe(409);
});

test("ADM-25 the owner finds an order by a phone or order number copied from WhatsApp", async ({ request }) => {
  const headers = await signIn(request);
  const phone = "9812345678";
  const { order: o } = await (await order(request, { customer: { ...customer, phone } })).json();
  for (const q of [phone, "+91 98123 45678", "098123 45678", o.code.toLowerCase(), `Order number ${o.code}`, o.code.replaceAll("-", "")]) {
    const found = await (await request.get(`/api/admin/orders?q=${encodeURIComponent(q)}`, { headers })).json();
    expect(found.orders.map((x: { code: string }) => x.code), q).toContain(o.code);
    expect(found.matching, q).toBeLessThan(5);
  }
  const csv = await (await request.get("/api/admin/orders.csv", { headers })).text();
  const inIndia = new Date(Date.parse(o.createdAt) + 330 * 60_000).toISOString().slice(0, 16).replace("T", " ");
  expect(csv).toContain(`"${o.code}","${inIndia}"`);
});

test("ADM-26 a refund is never the next step: it is apart, asks first and needs a clear yes", async ({ page, request }) => {
  const headers = await signIn(request);
  const { order: o } = await (await order(request)).json();
  for (const [from, to] of [["pending", "paid"], ["paid", "shipped"], ["shipped", "delivered"]]) await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to } });
  await page.goto("/admin");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.goto(`/admin/orders/${o.code}`);
  await expect(page.getByText("Delivered. This order is complete.")).toBeVisible();
  await expect(page.locator(".ad-actions .btn")).toHaveCount(0); // no big button after the last step
  await page.getByRole("button", { name: "Record a refund" }).click();
  await expect(page.getByLabel("Amount sent back, ₹")).toHaveValue("480");
  await page.getByLabel("Amount sent back, ₹").fill("120");
  await page.getByLabel("Reason (optional)").fill("One pack was damaged");
  await page.getByLabel("UPI reference (optional)").fill("BACK1");
  const save = page.getByRole("button", { name: "Save the refund" });
  page.once("dialog", (d) => void d.dismiss());
  await save.click();
  await expect(page.locator(".pay")).toHaveText("Paid");
  page.once("dialog", (d) => {
    expect(d.message()).toContain("Have you sent ₹120 back to the customer?");
    void d.accept();
  });
  await save.click();
  await expect(page.locator(".pay")).toHaveText("Part refunded");
  await expect(page.locator(".badge")).toHaveText("Delivered"); // the parcel has not moved
  await expect(page.locator(".ad-steps strong")).toHaveText(["Placed", "Confirmed", "Paid", "Packing", "Shipped", "Delivered", "Part refunded"]);
  await expect(page.getByText("One pack was damaged")).toBeVisible();
  await expect(page.getByLabel("Text, change it if you like")).toHaveValue(`Hello Test, this is Shree Products. We have sent ₹120 back to you for order ${o.code}. UPI reference: BACK1.`);
});

test("ADM-27 going back from an order returns to the same search and page of the list", async ({ page, request }) => {
  const headers = await signIn(request);
  for (let i = 0; i < 27; i++) expect((await order(request, { customer: { ...customer, name: "Pager Test" } })).ok()).toBe(true);
  await page.goto("/admin");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: /^Orders/ }).click();
  const menu = page.locator(".ad-menu");
  await menu.locator("summary").click();
  await expect(page.getByRole("link", { name: "Without them, to share" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Without them, to share" })).toBeHidden();
  await page.getByLabel("Search orders").fill("pager test");
  const pager = page.locator(".ad-pager");
  await expect(pager).toContainText("Page 1 of 2, 27 orders");
  await expect(page.locator(".ad-table tbody tr")).toHaveCount(25);
  await page.getByRole("button", { name: "Older" }).click();
  await expect(pager).toContainText("Page 2 of 2, 27 orders");
  const rows = page.locator(".ad-table tbody tr a");
  await expect(rows).toHaveCount(2);
  const codes = await rows.allTextContents();
  await rows.first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(codes[0]!);
  await page.getByRole("link", { name: "Back to orders" }).click();
  await expect(page.getByLabel("Search orders")).toHaveValue("pager test");
  await expect(pager).toContainText("Page 2 of 2");
  // Orders that leave the list never leave the owner on an empty page.
  for (const code of codes) await request.post(`/api/admin/orders/${code}/status`, { headers, data: { from: "pending", to: "cancelled" } });
  await page.getByRole("button", { name: /^New \d/ }).click();
  await expect(rows).toHaveCount(25);
});

test("ADM-28 a refund is checked on the server: never more than was paid, never twice", async ({ request }) => {
  const headers = await signIn(request);
  const { order: o } = await (await order(request)).json();
  const move = (from: string, to: string, more = {}) => request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to, ...more } });
  expect((await move("pending", "refunded", { refundPaise: 1000 })).status()).toBe(400); // nothing was paid
  await move("pending", "paid");
  for (const refundPaise of [48001, 0, -100, 12.5, "120"]) expect((await move("paid", "refunded", { refundPaise })).status(), String(refundPaise)).toBe(400);
  const both = await Promise.all([move("paid", "refunded", { refundPaise: 12000 }), move("paid", "refunded", { refundPaise: 12000 })]);
  expect(both.map((r) => r.status()).sort()).toEqual([200, 409]);
  const saved = await (await request.get(`/api/admin/orders/${o.code}`, { headers })).json();
  expect(saved).toMatchObject({ status: "refunded", refundPaise: 12000, totalPaise: 48000 });
  expect(saved.history[0].note).toBe("₹120 sent back");
});

test("ADM-29 the same UPI reference on a second order is questioned", async ({ page, request }) => {
  const headers = await signIn(request);
  const [a, b] = [(await (await order(request)).json()).order, (await (await order(request)).json()).order];
  const data = { from: "pending", to: "paid", paymentReference: `UTR-${a.code}` };
  expect((await request.post(`/api/admin/orders/${a.code}/status`, { headers, data })).status()).toBe(200);
  expect((await request.post(`/api/admin/orders/${b.code}/status`, { headers, data })).status()).toBe(409);
  await page.goto("/admin");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.goto(`/admin/orders/${b.code}`);
  const asked: string[] = [];
  page.on("dialog", (d) => {
    asked.push(d.message());
    void (asked.length < 3 ? d.dismiss() : d.accept());
  });
  await page.getByRole("button", { name: "Mark as paid" }).click(); // no reference typed: asks, and stops
  await expect(page.locator(".pay")).toHaveText("Not paid");
  await page.getByLabel("UPI payment reference").fill(data.paymentReference);
  await page.getByRole("button", { name: "Mark as paid" }).click();
  await expect(page.getByRole("alert")).toHaveText(`This UPI reference is already on ${a.code}.`);
  await page.getByRole("button", { name: "Mark as paid" }).click();
  await expect(page.locator(".pay")).toHaveText("Paid");
  await expect(page.locator(".ad-warn")).toContainText(a.code);
  expect(asked[0]).toContain("Have you seen ₹480 arrive");
  expect(asked[2]).toContain("Was it one payment for both orders?");
});

test("ADM-30 the list, the download and Analytics agree for the same days", async ({ request }) => {
  const headers = await signIn(request);
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const { order: o } = await (await order(request, { customer: { ...customer, name: "Ledger Test" } })).json();
  await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from: "pending", to: "paid", paymentReference: o.code } });
  await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from: "paid", to: "refunded", refundPaise: 10000 } });
  const days = `from=${today}&to=${today}`;
  const csv = await (await request.get(`/api/admin/orders.csv?${days}`, { headers })).text();
  const rows = csv.trim().split("\r\n").map((line) => line.split('","').map((cell) => cell.replace(/^\ufeff?"|"$/g, "")));
  const column = (name: string) => rows[0]!.indexOf(name);
  const paid = rows.slice(1).filter((r) => r[column("Payment")] !== "Not paid");
  const sum = (name: string) => Math.round(100 * paid.reduce((total, r) => total + Number(r[column(name)]), 0));
  const { now, days: byDay } = await (await request.get(`/api/admin/analytics?${days}`, { headers })).json();
  const list = await (await request.get(`/api/admin/orders?${days}`, { headers })).json();
  expect(now.placed).toBe(rows.length - 1);
  expect(list.matching).toBe(rows.length - 1);
  expect([now.fruitPaise, now.deliveryPaise, now.refundPaise]).toEqual([sum("Subtotal"), sum("Delivery"), sum("Refund")]);
  expect(byDay[0].paise).toBe(sum("Total") - sum("Refund"));

  const only = async (query: string) => (await (await request.get(`/api/admin/orders?q=ledger&${query}`, { headers })).json()).matching;
  expect(await only(`from=${today}`)).toBe(1);
  expect(await only("from=2030-01-01")).toBe(0);
  expect(await only("show=refunded")).toBe(1);
  expect(await only("show=paid")).toBe(0);
  expect(await only("show=refunded'--&from=1'&sort=code;--")).toBe(1); // nonsense is ignored
  const nameless = await (await request.get(`/api/admin/orders.csv?q=ledger&names=0`, { headers })).text();
  expect(nameless).toContain(o.code);
  for (const secret of ["Ledger", "9876543210", "Test Street", "581334"]) expect(nameless).not.toContain(secret);
  for (const bad of ["from=2026-02-30&to=2026-03-01", "from=2026-05-01&to=2026-04-01", "from=2001-01-01&to=2026-01-01"]) {
    expect((await request.get(`/api/admin/analytics?${bad}`, { headers })).status(), bad).toBe(400);
  }
});

test("ADM-31 a second open window never puts old details back", async ({ page, context, request }) => {
  const { order: o } = await (await order(request)).json();
  await page.goto("/admin");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await page.goto(`/admin/orders/${o.code}`);
  const second = await context.newPage();
  await second.goto(`/admin/orders/${o.code}`);
  await second.getByLabel("India Post tracking number").fill("EK9IN");
  await second.getByRole("button", { name: "Save details" }).click();
  await expect(second.getByRole("status")).toHaveText("Details saved.");
  await page.getByLabel("Private note").fill("Ring the bell");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByLabel("India Post tracking number")).toHaveValue("EK9IN");
  await expect(page.getByLabel("Private note")).toHaveValue("Ring the bell");

  // Also when the first window only changed the address or the photo in between.
  for (const [i, change] of [
    async () => {
      await page.getByRole("button", { name: "Edit name, phone or address" }).click();
      await page.getByRole("button", { name: "Save customer" }).click();
      await expect(page.getByRole("status")).toHaveText("Customer changed.");
    },
    async () => {
      await page.getByLabel("Add a photo").setInputFiles("e2e/fixtures/photo.jpg");
      await expect(page.getByRole("status")).toContainText("Photo saved.");
    },
  ].entries()) {
    await second.getByLabel("India Post tracking number").fill(`EK1${i}IN`);
    await second.getByRole("button", { name: "Save details" }).click();
    await expect(second.getByRole("button", { name: "Save details" })).toBeDisabled();
    await expect(second.getByRole("status")).toHaveText("Details saved.");
    await page.getByLabel("Private note").fill(`Typed ${i}`);
    await change();
    await expect(page.getByLabel("Private note")).toHaveValue(`Typed ${i}`);
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByRole("status")).toHaveText("Details saved.");
    await expect(page.getByLabel("India Post tracking number")).toHaveValue(`EK1${i}IN`);
  }
});

test("ADM-32 the label and the bill show this order, and only to the owner", async ({ page, request }) => {
  const { order: o } = await (await order(request)).json();
  await page.goto(`/admin/orders/${o.code}/label`);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await expect(page.getByText("12 Test Street")).toHaveCount(0);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator(".ad-label")).toContainText("PIN 581334");
  await expect(page.locator(".ad-label")).toContainText(`Order ${o.code}, 3 packs`);
  await page.getByRole("link", { name: "Back to the order" }).click();
  await page.getByRole("link", { name: "Bill" }).click();
  await expect(page.locator(".ad-paper")).toContainText("Not paid");
  await expect(page.locator(".ad-paper .strong")).toContainText("₹480");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
});

test("ADM-33 what a review decision was, and when, is kept", async ({ request }) => {
  const headers = await signIn(request);
  const { order: o } = await (await order(request)).json();
  for (const [from, to] of [["pending", "paid"], ["paid", "shipped"], ["shipped", "delivered"]]) await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from, to } });
  await request.post("/api/reviews", { data: { code: o.code, phone: "9876543210", slug: "dried-pineapple", rating: 4, text: "Kept as written", firstName: "Logtest" } });
  const mine = (list: { reviews: Array<{ id: string; firstName: string; text: string; reply: string | null }> }) => list.reviews.find((r) => r.firstName === "Logtest")!;
  const { id } = mine(await (await request.get("/api/admin/reviews", { headers })).json());
  const change = async (data: unknown) => request.patch(`/api/admin/reviews/${id}`, { headers, data });
  expect((await change({ text: "Changed", rating: 1 })).status()).toBe(400); // the customer's own words cannot be touched
  await change({ status: "approved", reply: "Thank you" });
  const after = await (await change({ status: "rejected" })).json();
  expect(after.changes.slice(0, 2).map((c: { name: string; change: string }) => `${c.name}: ${c.change}`)).toEqual(["Logtest on Dried Pineapple: Hidden", "Logtest on Dried Pineapple: Shown in the shop, Reply saved"]);
  expect(mine(after)).toMatchObject({ text: "Kept as written", reply: "Thank you" });
});

test("ADM-34 Today counts what waits, and a weak connection offers to try again", async ({ page, request }) => {
  const headers = await signIn(request);
  const today = async () => (await request.get("/api/admin/today", { headers })).json();
  const jobs = (t: { jobs: Array<{ job: string; n: number }> }, job: string) => t.jobs.find((j) => j.job === job)?.n ?? 0;
  const before = await today();
  const { order: o } = await (await order(request)).json();
  let now = await today();
  expect(jobs(now, "new") - jobs(before, "new")).toBe(1);
  expect(now.totals.ordersToday - before.totals.ordersToday).toBe(1);
  await request.post(`/api/admin/orders/${o.code}/status`, { headers, data: { from: "pending", to: "paid" } });
  now = await today();
  expect(jobs(now, "paid") - jobs(before, "paid")).toBe(1);
  expect(now.totals.receivedToday - before.totals.receivedToday).toBe(48000);

  await page.goto("/admin");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.route("**/api/admin/today", (route) => route.abort());
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("No connection.");
  await page.unroute("**/api/admin/today");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Needs attention" })).toBeVisible();
});
