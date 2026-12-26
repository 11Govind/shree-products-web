// What each page tells search engines and link previews. The Worker writes it
// into the page it sends; the shop updates it when a visitor moves to another
// page without a reload.
import { deliveryRule, packsOf, priceList, type Catalogue, type Pack } from "./catalogue";
import { BRAND, INSTAGRAM, MAKER, PAGES, questions } from "./facts";
import { formatRupees } from "./pricing";

/** The only address search engines may list. Every other host, such as the preview, stays out. */
export const LIVE_HOST = "shree-products.com";

export interface Meta {
  title: string;
  description: string;
  /** Private pages are never listed, on any host. */
  listed: boolean;
  /** Structured data (schema.org). */
  data: unknown[];
}

export interface Stars {
  n: number;
  average: number;
}

const organisation = (origin: string) => ({
  "@context": "https://schema.org",
  "@type": "Organization",
  name: MAKER,
  alternateName: BRAND,
  url: origin,
  logo: `${origin}/images/icon-512.png`,
  address: { "@type": "PostalAddress", streetAddress: "Anneramnkeri, Salkod Post", addressLocality: "Honnavar", addressRegion: "Karnataka", postalCode: "581334", addressCountry: "IN" },
  contactPoint: { "@type": "ContactPoint", telephone: "+91-78992-57995", contactType: "customer service" },
  sameAs: [INSTAGRAM],
});

const IMAGE: Record<string, string> = {
  "dried-banana-sukeli": "banana-900.webp",
  "dried-pineapple": "pineapple-900.webp",
  "dried-papaya": "papaya-900.webp",
  "dried-chikku": "chikku-pouch-800.jpg",
};

const productData = (origin: string, { product: p, variant: v }: Pack, reviews: Stars | null) => ({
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
});

const breadcrumb = (origin: string, name: string, path: string) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` },
    { "@type": "ListItem", position: 2, name, item: `${origin}${path}` },
  ],
});

/** Null for a page that is not in the shop's own list, such as an order or a wrong address. */
export function pageMeta(path: string, shop: Catalogue | null, origin: string, reviews: Stars | null = null): Meta | null {
  if (path === "/") {
    const faq = questions(shop ? `${priceList(packsOf(shop))}. ${deliveryRule(shop.delivery)}` : "");
    return {
      ...PAGES["/"]!,
      listed: true,
      data: [
        organisation(origin),
        { "@context": "https://schema.org", "@type": "WebSite", name: BRAND, url: origin },
        { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
      ],
    };
  }
  const page = PAGES[path];
  if (page) {
    const listed = page.description !== "";
    return { ...page, listed, data: listed ? [breadcrumb(origin, page.title.split(" | ")[0]!, path)] : [] };
  }
  const pack = shop && packsOf(shop).find((x) => `/fruit/${x.product.slug}` === path);
  if (!pack) return null;
  const { product: p, variant: v } = pack;
  return {
    title: `${p.name}, ${v.packLabel} | ${BRAND}`,
    description: `${p.shortDescription} Ingredients: ${p.ingredients.toLowerCase()}. ${formatRupees(v.pricePaise)} for ${v.packLabel}, delivered anywhere in India.`,
    listed: true,
    data: [productData(origin, pack, reviews), breadcrumb(origin, p.name, path)],
  };
}
