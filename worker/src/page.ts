// Sends each page as real HTML: its own title, description, sharing card and
// product data, plus readable content for when scripts are slow or blocked.
// The React app then takes over the same page.

import { ADDRESS, BRAND, FSSAI, HERO_SIZES, INSTAGRAM, INTRO, MAKER, PAGES, PHONE_DISPLAY, questions, sugarNote, TAGLINE, WHATSAPP } from "../../shared/facts";
import { formatRupees } from "../../shared/pricing";
import { deliveryRule, packsOf, priceList, type Catalogue, type Pack } from "../../shared/catalogue";
import { payPath, readPayPath, UPI_ID } from "../../shared/payment";
import { catalogue } from "./catalogue";
import type { Env } from "./http";
import { isAwaitingPayment } from "./orders";
import { photoResponse } from "./photo";

/** The only address search engines may list. Every other host, such as the preview, stays out. */
const LIVE_HOST = "shree-products.com";
export const isLive = (url: URL): boolean => url.hostname === LIVE_HOST;

const escape = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** JSON that cannot close the script element it sits in. */
const embed = (data: unknown): string => JSON.stringify(data).replace(/</g, "\\u003c");

interface Page {
  status: number;
  title: string;
  description: string;
  content: string;
  data: unknown[];
  /** Private pages are never listed, on any host. */
  listed: boolean;
  /** Loads the hero photo early, in the size the page will choose. */
  hero?: boolean;
  /** The picture in the preview when the link is shared, instead of the usual card. */
  picture?: { address: string; type: string; about: string };
}

function organisation(origin: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: MAKER,
    alternateName: BRAND,
    url: origin,
    logo: `${origin}/images/icon-512.png`,
    address: { "@type": "PostalAddress", streetAddress: "Anneramnkeri, Salkod Post", addressLocality: "Honnavar", addressRegion: "Karnataka", postalCode: "581334", addressCountry: "IN" },
    contactPoint: { "@type": "ContactPoint", telephone: "+91-78992-57995", contactType: "customer service" },
    sameAs: [INSTAGRAM],
  };
}

interface Stars {
  n: number;
  average: number;
}

const IMAGE: Record<string, string> = {
  "dried-banana-sukeli": "banana-900.webp",
  "dried-pineapple": "pineapple-900.webp",
  "dried-papaya": "papaya-900.webp",
  "dried-chikku": "chikku-pouch-800.jpg",
};

function productData(origin: string, { product: p, variant: v }: Pack, reviews: Stars | null) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${BRAND} ${p.name}, ${v.packLabel}`,
    description: `${p.shortDescription} Ingredients: ${p.ingredients.toLowerCase()}.`,
    ...(IMAGE[p.slug] && { image: `${origin}/images/${IMAGE[p.slug]}` }),
    sku: v.sku,
    brand: { "@type": "Brand", name: BRAND },
    offers: {
      "@type": "Offer",
      url: `${origin}/fruit/${p.slug}`,
      price: (v.pricePaise / 100).toFixed(2),
      priceCurrency: "INR",
      availability: `https://schema.org/${v.inStock ? "InStock" : "OutOfStock"}`,
    },
    // Only ever from approved reviews of delivered orders.
    ...(reviews && reviews.n > 0 && { aggregateRating: { "@type": "AggregateRating", ratingValue: reviews.average.toFixed(1), reviewCount: reviews.n } }),
  };
}

const breadcrumb = (origin: string, name: string, path: string) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` },
    { "@type": "ListItem", position: 2, name, item: `${origin}${path}` },
  ],
});

const contact = `<p>Order or ask on WhatsApp: <a href="https://wa.me/${WHATSAPP}">${PHONE_DISPLAY}</a></p>
<p>${MAKER}, ${ADDRESS.join(", ")}. FSSAI No. ${FSSAI}</p>`;

function home(shop: Catalogue, origin: string): Page {
  const packs = packsOf(shop);
  const faq = questions(`${priceList(packs)}. ${deliveryRule(shop.delivery)}`);
  return {
    status: 200,
    ...PAGES["/"]!,
    listed: true,
    hero: true,
    data: [
      organisation(origin),
      { "@context": "https://schema.org", "@type": "WebSite", name: BRAND, url: origin },
      { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
    ],
    content: `<h1>${TAGLINE}</h1><p>${INTRO}</p><h2>The four fruits</h2><ul>${packs
      .map(({ product: p, variant: v }) => `<li><a href="/fruit/${escape(p.slug)}">${escape(p.name)}</a>, ${formatRupees(v.pricePaise)} for ${escape(v.packLabel)}. Ingredients: ${escape(p.ingredients)}.</li>`)
      .join("")}</ul><p>${deliveryRule(shop.delivery)}</p>${contact}`,
  };
}

function fruit(shop: Catalogue, origin: string, slug: string, reviews: Stars | null): Page | null {
  const pack = packsOf(shop).find((x) => x.product.slug === slug);
  if (!pack) return null;
  const { product: p, variant: v } = pack;
  return {
    status: 200,
    title: `${p.name}, ${v.packLabel} | ${BRAND}`,
    description: `${p.shortDescription} Ingredients: ${p.ingredients.toLowerCase()}. ${formatRupees(v.pricePaise)} for ${v.packLabel}, delivered anywhere in India.`,
    listed: true,
    data: [productData(origin, pack, reviews), breadcrumb(origin, p.name, `/fruit/${p.slug}`)],
    content: `<h1>${escape(p.name)}</h1><p>${escape(p.shortDescription)} ${sugarNote(p)}.</p><p>${formatRupees(v.pricePaise)} for ${escape(v.packLabel)}. ${deliveryRule(shop.delivery)}</p><p>Ingredients: ${escape(p.ingredients)}.</p><p>${escape(p.storageNote)}</p>${contact}<p><a href="/">See all four fruits</a></p>`,
  };
}

const simple = (path: string, origin: string): Page => {
  const { title, description } = PAGES[path]!;
  const name = title.split(" | ")[0]!;
  return { status: 200, title, description, listed: description !== "", data: description ? [breadcrumb(origin, name, path)] : [], content: `<h1>${escape(name)}</h1><p>${escape(description || INTRO)}</p>${contact}` };
};

const notFound: Page = {
  status: 404,
  title: `Page not found | ${BRAND}`,
  description: "",
  listed: false,
  data: [],
  content: `<h1>We can't find that page.</h1><p><a href="/">See the four fruits</a></p>${contact}`,
};

/** The photo itself. Anyone with the link can see it, so the link is long and random. */
export async function orderPhoto(env: Env, token: string): Promise<Response> {
  const row = await env.DB.prepare("SELECT jpeg FROM order_photos WHERE token = ?1").bind(token).first<{ jpeg: string }>();
  if (!row) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const response = photoResponse(row.jpeg, "private, max-age=3600");
  response.headers.set("x-robots-tag", "noindex");
  return response;
}

async function resolve(env: Env, url: URL, shop: Catalogue): Promise<Page> {
  const path = url.pathname.replace(/(.)\/+$/, "$1");
  if (path === "/") return home(shop, url.origin);
  if (PAGES[path]) return simple(path, url.origin);
  if (/^\/admin(\/(packs|reviews|numbers|orders\/[A-Z0-9-]{1,20}))?$/.test(path)) {
    return { ...simple("/track", url.origin), title: "Shree admin", content: "<p>Loading…</p>" };
  }
  if (/^\/order\/[A-Z0-9-]{1,20}$/.test(path)) return simple("/track", url.origin);
  const slug = /^\/fruit\/([a-z0-9-]{1,60})$/.exec(path)?.[1];
  if (slug) {
    const reviews = await env.DB.prepare(
      "SELECT COUNT(*) AS n, AVG(r.rating) AS average FROM reviews r JOIN products p ON p.id = r.product_id WHERE p.slug = ?1 AND r.status = 'approved'",
    )
      .bind(slug)
      .first<Stars>();
    return fruit(shop, url.origin, slug, reviews) ?? notFound;
  }
  const token = /^\/photo\/([0-9a-f]{32})$/.exec(path)?.[1];
  if (token && (await env.DB.prepare("SELECT 1 FROM order_photos WHERE token = ?1").bind(token).first())) {
    const picture = `${url.origin}/photo/${token}.jpg`;
    return { status: 200, title: `Your order | ${BRAND}`, description: "A photo from us in Honnavar.", listed: false, data: [], picture: { address: picture, type: "image/jpeg", about: "Your order" }, content: `<h1>Your order</h1><p><img src="${picture}" alt="Your order"></p>${contact}` };
  }
  const payment = readPayPath(path);
  if (payment && (await isAwaitingPayment(env, payment))) {
    const total = formatRupees(payment.amountPaise);
    const picture = `${url.origin}${payPath(payment)}.png`;
    return {
      status: 200, title: `Pay ${total} by UPI | ${BRAND}`, description: `To ${MAKER}, for order ${payment.code}. Tap to pay, or scan the code.`, listed: false, data: [],
      picture: { address: picture, type: "image/png", about: "Code to scan" },
      content: `<h1>Pay ${total} by UPI</h1><p>To ${UPI_ID}, for order ${payment.code}.</p><p><img src="${picture}" width="280" height="280" alt="Code to scan"></p>${contact}`,
    };
  }
  return notFound;
}

export async function renderPage(request: Request, env: Env, url: URL): Promise<Response> {
  const shell = await env.ASSETS.fetch(new Request(new URL("/", url)));
  let page: Page;
  let shop: Catalogue | null = null;
  try {
    shop = await catalogue(env);
    page = await resolve(env, url, shop);
  } catch (error) {
    // The database is unavailable: still send the app, which explains and retries.
    console.error("page_error", url.pathname, String(error));
    page = { ...notFound, status: 503, title: PAGES["/"]!.title, content: `<h1>${TAGLINE}</h1><p>${INTRO}</p>${contact}` };
  }
  const live = isLive(url);
  const listed = live && page.listed && page.status === 200;
  const address = `${url.origin}${url.pathname === "/" ? "/" : url.pathname.replace(/\/+$/, "")}`;
  const description = page.description || PAGES["/"]!.description;
  const meta = (name: string, content: string) => `<meta ${name.startsWith("og:") ? "property" : "name"}="${name}" content="${escape(content)}">`;
  const head = [
    ...(listed ? [`<link rel="canonical" href="${escape(address)}">`] : [meta("robots", "noindex")]),
    meta("og:type", "website"),
    meta("og:site_name", BRAND),
    meta("og:locale", "en_IN"),
    meta("og:title", page.title),
    meta("og:description", description),
    meta("og:url", address),
    ...(page.picture
      ? [meta("og:image", page.picture.address), meta("og:image:type", page.picture.type), meta("og:image:alt", page.picture.about)]
      : [
          meta("og:image", `${url.origin}/images/share-card.jpg`),
          meta("og:image:width", "1200"),
          meta("og:image:height", "630"),
          meta("og:image:alt", `${BRAND}. ${TAGLINE}`),
        ]),
    meta("twitter:card", "summary_large_image"),
    ...(page.hero
      ? [`<link rel="preload" as="image" type="image/avif" imagesrcset="/images/papaya-480.avif 480w, /images/papaya-900.avif 900w" imagesizes="${HERO_SIZES}" fetchpriority="high">`]
      : []),
    ...page.data.map((d) => `<script type="application/ld+json">${embed(d)}</script>`),
    ...(shop && !url.pathname.startsWith("/admin") ? [`<script type="application/json" id="shop-data">${embed(shop)}</script>`] : []),
  ].join("\n");

  const response = new HTMLRewriter()
    .on("title", { element: (e) => void e.setInnerContent(page.title) })
    .on('meta[name="description"]', { element: (e) => void e.setAttribute("content", description) })
    .on("head", { element: (e) => void e.append(head, { html: true }) })
    .on("#root", { element: (e) => void e.setInnerContent(`<main class="boot wrap">${page.content}</main>`, { html: true }) })
    .transform(shell);
  const headers = new Headers(response.headers);
  for (const name of ["etag", "last-modified", "content-length"]) headers.delete(name);
  // Prices are inside the page, so browsers check for a newer one every time.
  headers.set("cache-control", "no-cache");
  if (!listed) headers.set("x-robots-tag", "noindex, nofollow");
  else headers.delete("x-robots-tag");
  return new Response(request.method === "HEAD" ? null : response.body, { status: page.status, headers });
}

/** The preview may be read, so that its "noindex" is seen, but is never listed. */
export function robots(url: URL): Response {
  const lines = isLive(url)
    ? ["User-agent: *", "Allow: /", "Disallow: /admin", "Disallow: /api/", "Disallow: /order/", "", `Sitemap: ${url.origin}/sitemap.xml`]
    : ["User-agent: *", "Allow: /", "Disallow: /api/", "Disallow: /images/"];
  return new Response(`${lines.join("\n")}\n`, { headers: { "content-type": "text/plain; charset=utf-8" } });
}

export async function sitemap(env: Env, url: URL): Promise<Response> {
  if (!isLive(url)) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const paths = [...Object.entries(PAGES).filter(([, p]) => p.description).map(([path]) => path), ...packsOf(await catalogue(env)).map((p) => `/fruit/${p.product.slug}`)];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${url.origin}${p}</loc></url>`).join("\n")}\n</urlset>\n`;
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8" } });
}
