// Business facts, as published on shree-products.com and confirmed by the
// owner. Used by the shop, by the pages sent to search engines, and in tests.
export const BRAND = "Shree Phalamruta";
export const MAKER = "Shree Products";
export const WHATSAPP = "917899257995";
export const PHONE_DISPLAY = "+91 78992 57995";
export const FSSAI = "21226166000007";
export const INSTAGRAM = "https://instagram.com/_shree_products";
export const ADDRESS = ["Anneramnkeri, Salkod Post, Honnavar", "Uttara Kannada, Karnataka 581334"] as const;
export const TAGLINE = "Dried with care, served with love.";
export const INTRO = "Banana, pineapple, papaya and chikku, cut by hand and dried by our family in Honnavar, on the Karnataka coast.";

/** Fruit names in Kannada, by product. */
export const KANNADA: Record<string, string> = {
  "dried-banana-sukeli": "ಬಾಳೆಹಣ್ಣು",
  "dried-pineapple": "ಅನಾನಸ್",
  "dried-papaya": "ಪಪ್ಪಾಯಿ",
  "dried-chikku": "ಚಿಕ್ಕು",
};

interface Named {
  ingredients: string;
}
/** "Contains added sugar and salt", read from the ingredient list so the two can never disagree. */
export function sugarNote(product: Named): string {
  const added = product.ingredients.split(", ").slice(1);
  return added.length === 0 ? "No added sugar" : `Added ${added.join(" and ")}`;
}

/** Page addresses with their own title and description. */
export const PAGES: Record<string, { title: string; description: string }> = {
  "/": { title: `${BRAND} | Dried fruit from Honnavar`, description: "Dried banana (sukeli), pineapple, papaya and chikku, cut by hand in Honnavar, Karnataka. No preservatives, colour or oil. Delivered anywhere in India." },
  "/about": { title: `Our story | ${BRAND}`, description: "How our family in Honnavar, Karnataka buys, cuts and dries fruit in one small unit." },
  "/shipping": { title: `Delivery | ${BRAND}`, description: "How Shree Phalamruta dried fruit is sent by India Post, and what delivery costs." },
  "/refunds": { title: `Cancellations and refunds | ${BRAND}`, description: "How to cancel an order, and what to do if something is wrong with your parcel." },
  "/privacy": { title: `Privacy | ${BRAND}`, description: "What we keep when you order from Shree Products, why, and how to have it removed." },
  "/terms": { title: `Terms | ${BRAND}`, description: "The terms for ordering dried fruit from Shree Products." },
  "/cart": { title: `Your cart | ${BRAND}`, description: "" },
  "/checkout": { title: `Checkout | ${BRAND}`, description: "" },
  "/track": { title: `Track your order | ${BRAND}`, description: "" },
};

/** The hero photo is asked for early by the Worker, so both must agree on its size. */
export const HERO_SIZES = "(min-width: 860px) 420px, 74vw";

export interface Question {
  q: string;
  a: string;
}

/** `cost` is the price list with the delivery rule; empty leaves that question out. */
export function questions(cost: string, deliveryTime: string): Question[] {
  return [
    { q: "Is anything added?", a: "Banana and chikku are only the fruit, with nothing added. Pineapple has added sugar and salt. Papaya has added sugar. We use no preservatives, no colour and no oil in any of them." },
    ...(cost ? [{ q: "What does it cost?", a: cost }] : []),
    { q: "How long does it keep?", a: "Six months from the date it was made. The manufacture and expiry dates are printed on every pack. Keep the pack closed, in a cool and dry place. Once it is opened, use it within 7 days." },
    { q: "How do I order and pay?", a: "Choose your packs, fill in your address and place the order. Nothing is paid on this site. We confirm on WhatsApp, and you pay by UPI." },
    { q: "Where do you deliver?", a: `Anywhere in India, by India Post.${deliveryTime ? ` ${deliveryTime}` : ""}` },
    { q: "How should I eat it?", a: "Straight from the pack. It is also good chopped into curd, muesli or kheer." },
    { q: "Can I cancel an order?", a: "Yes, until we confirm it. Open Track order, enter your order number and mobile number, and choose Cancel this order. After that, message us on WhatsApp." },
  ];
}
