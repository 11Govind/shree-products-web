// Keeps what the page says about itself (title, description, link preview,
// structured data) right when a visitor moves on without a reload.
import { useEffect } from "react";
import type { Catalogue } from "../../shared/catalogue";
import { BRAND, PAGES, TAGLINE } from "../../shared/facts";
import { LIVE_HOST, pageMeta } from "../../shared/meta";

/** The page the Worker wrote the head for. It is right already, and may hold more, such as the stars of reviews. */
let served: string | null = location.pathname;

function meta(name: string, content: string | null): void {
  const key = name.startsWith("og:") ? "property" : "name";
  let tag = document.head.querySelector(`meta[${key}="${name}"]`);
  if (content === null) return tag?.remove();
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(key, name);
    document.head.append(tag);
  }
  tag.setAttribute("content", content);
}

export function usePageTitle(title: string, shop: Catalogue | null = null): void {
  useEffect(() => {
    document.title = title;
    if (location.pathname === served) return;
    served = null;
    const page = pageMeta(location.pathname, shop, location.origin);
    const address = location.origin + location.pathname;
    const description = page?.description || PAGES["/"]!.description;
    meta("description", description);
    meta("og:title", title);
    meta("og:description", description);
    meta("og:url", address);
    // Only a customer's order photo and the payment page have a picture of their own.
    meta("og:image", `${location.origin}/images/share-card.jpg`);
    meta("og:image:type", null);
    meta("og:image:alt", `${BRAND}. ${TAGLINE}`);

    const listed = location.hostname === LIVE_HOST && page?.listed === true;
    meta("robots", listed ? null : "noindex");
    for (const old of document.head.querySelectorAll('link[rel="canonical"], script[type="application/ld+json"]')) old.remove();
    if (listed) document.head.append(Object.assign(document.createElement("link"), { rel: "canonical", href: address }));
    for (const data of page?.data ?? []) document.head.append(Object.assign(document.createElement("script"), { type: "application/ld+json", textContent: JSON.stringify(data) }));
  }, [title, shop]);
}
