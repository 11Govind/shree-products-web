// API + database integration tests: real Worker, real (local) D1 seeded by
// the migrations. Expected values come from the live site's published prices.
import { connect } from "node:net";
import { expect, order, test } from "./helpers";

/** Sends the bytes as they are: normal clients tidy an address before sending it. */
function raw(base: string, head: string, body: string[] = []): Promise<string> {
  const { hostname, port, host } = new URL(base);
  return new Promise((resolve, reject) => {
    const socket = connect(Number(port), hostname);
    let answer = "";
    socket.on("data", (data) => (answer += data));
    socket.on("close", () => resolve(answer));
    socket.on("error", () => (answer ? resolve(answer) : reject(new Error("no answer"))));
    socket.write(`${head} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n${body.length ? "Transfer-Encoding: chunked\r\nContent-Type: application/json\r\n" : ""}\r\n`);
    for (const chunk of body) socket.write(chunk);
  });
}
const rawGet = (base: string, path: string) => raw(base, `GET ${path}`);
const rawChunks = (base: string, path: string, kilobytes: number) =>
  raw(base, `POST ${path}`, [...Array.from({ length: kilobytes / 10 }, () => `2800\r\n${"a".repeat(0x2800)}\r\n`), "0\r\n\r\n"]);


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

test.describe("what an order may contain", () => {
  test("API-11 one of each = ₹530 with free delivery", async ({ request }) => {
    const lines = ["banana-100g", "pineapple-100g", "papaya-100g", "chikku-50g"].map((sku) => ({ sku, quantity: 1 }));
    const { order: o } = await (await order(request, { lines, expectedTotalPaise: 53000 })).json();
    expect(o).toMatchObject({ totalPaise: 53000, deliveryPaise: 0 });
  });

  test("API-12 prices sent by the browser are ignored", async ({ request }) => {
    const res = await order(request, { lines: [{ sku: "banana-100g", quantity: 1, unitPricePaise: 1, amountPaise: 1 }], expectedTotalPaise: 20000 });
    expect((await res.json()).order).toMatchObject({ totalPaise: 20000, lines: [{ unitPricePaise: 12000 }] });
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
      const res = await order(request, { lines });
      expect(res.status()).toBe(400);
      expect(typeof (await res.json()).error).toBe("string");
    });
  }

  test("API-20 rejects invalid JSON with 400", async ({ request }) => {
    const res = await request.post("/api/orders", { data: "{bad", headers: { "content-type": "application/json" } });
    expect(res.status()).toBe(400);
  });

  test("API-21 rejects bodies over 8 KB with 413", async ({ request }) => {
    const res = await request.post("/api/orders", { data: { lines: [], pad: "x".repeat(20_000) } });
    expect(res.status()).toBe(413);
  });

  test("API-22 wrong method gets 405 with an Allow header", async ({ request }) => {
    const res = await request.get("/api/orders");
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

  test("SEO-02 the preview stays out of search engines, on every page", async ({ request }) => {
    for (const path of ["/", "/fruit/dried-papaya", "/about", "/admin", "/track"]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect(res.headers()["x-robots-tag"], path).toContain("noindex");
      expect(await res.text()).toContain('<meta name="robots" content="noindex">');
    }
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).not.toMatch(/^Disallow: \/$/m); // blocked pages would never show their "noindex"
    expect(robots).not.toContain("Sitemap");
    expect((await request.get("/sitemap.xml")).status()).toBe(404);
  });

  test("SEO-03 on shree-products.com the public pages can be listed, private ones cannot", async ({ request }) => {
    const headers = { host: "shree-products.com" };
    for (const path of ["/", "/fruit/dried-papaya", "/privacy"]) {
      const res = await request.get(path, { headers });
      expect(res.headers()["x-robots-tag"], path).toBeUndefined();
      expect(await res.text(), path).toContain(`<link rel="canonical" href="http://shree-products.com${path}">`);
    }
    for (const path of ["/admin", "/track", "/cart", "/checkout", "/order/SP-0101-AAAA"]) {
      expect((await request.get(path, { headers })).headers()["x-robots-tag"], path).toContain("noindex");
    }
    expect(await (await request.get("/robots.txt", { headers })).text()).toContain("Sitemap: ");
    const map = await (await request.get("/sitemap.xml", { headers })).text();
    expect(map).toContain("<loc>http://shree-products.com/fruit/dried-chikku</loc>");
    expect(map).not.toMatch(/admin|cart|checkout|track|mango/);
  });

  test("SEO-04 each page arrives with its own title, sharing card and readable content", async ({ request }) => {
    const html = await (await request.get("/fruit/dried-papaya")).text();
    expect(html).toContain("<title>Dried Papaya, 100 g | Shree Phalamruta</title>");
    expect(html).toContain('property="og:image"');
    expect(html).toContain("<h1>Dried Papaya</h1>");
    expect(html).toContain("Ingredients: Papaya, sugar.");
    const data = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]!));
    const product = data.find((d) => d["@type"] === "Product");
    expect(product.offers).toMatchObject({ price: "150.00", priceCurrency: "INR", availability: "https://schema.org/InStock" });
    expect(product.aggregateRating).toBeUndefined(); // no reviews, so no stars
    expect(data.some((d) => d["@type"] === "BreadcrumbList")).toBe(true);
    const card = await request.get("/images/share-card.jpg");
    expect(card.headers()["content-type"]).toBe("image/jpeg");
  });

  test("SEO-05 a page that does not exist answers 404 and still shows the shop", async ({ request }) => {
    for (const path of ["/nope", "/fruit/dried-mango", "/fruit/none", "/admin/nope", "/%3Cscript%3E"]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(404);
      expect(await res.text(), path).toContain('<div id="root">');
      expect(res.headers()["content-security-policy"], path).toContain("frame-ancestors 'none'");
    }
    expect((await request.post("/", { data: {} })).status()).toBe(405);
  });

  test("SEO-06 capital letters in an address still lead to the page", async ({ request }) => {
    for (const [from, to] of [["/Admin", "/admin"], ["/Fruit/Dried-Papaya?ref=a", "/fruit/dried-papaya?ref=a"], ["/order/sp-1225-abcd", "/order/SP-1225-ABCD"]]) {
      const res = await request.get(from!, { maxRedirects: 0 });
      expect(res.status(), from).toBe(301);
      expect(new URL(res.headers()["location"]!).pathname + new URL(res.headers()["location"]!).search).toBe(to);
      expect((await request.get(from!)).status(), from).toBe(200);
    }
  });

  test("SEC-30 no address on this site leads to another site", async ({ baseURL }) => {
    for (const path of ["//evil.example/ADMIN", "///evil.example/Admin", "/\\\\evil.example/ADMIN", "/%2F%2Fevil.example/ADMIN", "//EVIL.example", "/https://evil.example/A"]) {
      const answer = await rawGet(baseURL!, path);
      const to = /^location: (.*)$/im.exec(answer)?.[1]?.trim();
      if (to) expect(new URL(to, baseURL).host, `${path} -> ${to}`).toBe(new URL(baseURL!).host);
    }
  });

  test("SEC-31 a request that hides its size is cut off early", async ({ baseURL }) => {
    const answer = await rawChunks(baseURL!, "/api/orders/track", 2_000);
    expect(answer).toMatch(/^HTTP\/1\.1 413/);
  });

  test("API-30 visits are counted by known event only", async ({ request }) => {
    expect((await request.post("/api/count", { data: { event: "home" } })).status()).toBe(200);
    expect((await request.post("/api/count", { data: { event: "<b>" } })).status()).toBe(400);
  });
});
