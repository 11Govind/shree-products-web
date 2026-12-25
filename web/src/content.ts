// Photos and ready-written messages. Business facts live in shared/facts.ts.
export const MESSAGES = {
  order: "Hello Shree Products, I would like to place an order.",
  lost: "Hello Shree Products, I can't find my order number. My order was placed with this mobile number:",
};

export interface Photo {
  /** File name in /images, without size and type. */
  file: string;
  alt: string;
  kind: "bowl" | "pouch" | "still";
}

const STILLS: Record<"ripe" | "cut" | "trays" | "dryer", Photo> = {
  ripe: { file: "made-ripe", kind: "still", alt: "A bunch of bananas on a steel table, a gloved hand holding one hand of bananas" },
  cut: { file: "made-cut", kind: "still", alt: "A gloved hand slicing a peeled banana with a knife on a steel table" },
  trays: { file: "made-trays", kind: "still", alt: "Banana slices laid out across a perforated steel tray" },
  dryer: { file: "made-dryer", kind: "still", alt: "A gloved hand closing the door of a steel electric dehydrator" },
};

export const STEPS = [
  { photo: STILLS.ripe, title: "Bought ripe", text: "We buy the fruit ripe, from growers we know personally." },
  { photo: STILLS.cut, title: "Cut by hand", text: "Every piece is sliced by hand in our own small unit in Honnavar." },
  { photo: STILLS.trays, title: "Laid on trays", text: "The slices are laid out on trays, ready for drying." },
  { photo: STILLS.dryer, title: "Dried", text: "The trays go into an electric dehydrator in the same unit." },
];

/** The first photo is the one shown in lists. */
export const PHOTOS: Record<string, { colour: string; photos: [Photo, ...Photo[]] }> = {
  "dried-banana-sukeli": {
    colour: "banana",
    photos: [{ file: "banana", kind: "bowl", alt: "Dried banana rounds heaped in a glass bowl, seen from above" }, STILLS.cut, STILLS.trays],
  },
  "dried-pineapple": { colour: "pineapple", photos: [{ file: "pineapple", kind: "bowl", alt: "Dried pineapple rings in and around a glass bowl, seen from above" }] },
  "dried-papaya": { colour: "papaya", photos: [{ file: "papaya", kind: "bowl", alt: "Dried papaya strips heaped in a glass bowl, seen from above" }] },
  "dried-chikku": { colour: "chikku", photos: [{ file: "chikku-pouch", kind: "pouch", alt: "The front of the printed pouch of Dried Chikku, 50 g" }] },
};
