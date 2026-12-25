// Business facts and photo addresses, exactly as published on the live site.
export const WHATSAPP = "917899257995";
export const PHONE_DISPLAY = "+91 78992 57995";
export const FSSAI = "21226166000007";
export const INSTAGRAM = "https://instagram.com/_shree_products";

export const MESSAGES = {
  order: "Hello Shree Products, I would like to place an order.",
  bulk: "Hello Shree Products, I would like to ask about a bulk order.\nFruit:\nQuantity:\nNeeded by:\nTown:",
};

// The preview shows the photos straight from the live site. Before this build
// replaces it, run `npm run snapshot:live`, copy the images into
// web/public/images and change this to "/images".
export const PHOTO_BASE = "https://shree-products.com/images";

export interface FruitPhoto {
  key: string;
  alt: string;
  /** The printed pouch instead of a bowl photo. */
  pack?: boolean;
}

export const PHOTOS: Record<string, FruitPhoto> = {
  "dried-banana-sukeli": { key: "banana", alt: "Dried banana rounds heaped in a glass bowl, seen from above" },
  "dried-pineapple": { key: "pineapple", alt: "Dried pineapple rings in and around a glass bowl, seen from above" },
  "dried-papaya": { key: "papaya", alt: "Dried papaya strips heaped in a glass bowl, seen from above" },
  "dried-chikku": { key: "chikku", alt: "The printed pouch of Shree Phalamruta Dried Chikku, 50 g", pack: true },
};
