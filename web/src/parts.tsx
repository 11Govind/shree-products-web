// Pieces used on more than one page.
//
// Google Translate replaces the text on a page with its own. Text that changes
// while a page is open must therefore be one string, or have a key, or the old
// number stays on the screen.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ADDRESS, BRAND, FSSAI, INSTAGRAM, KANNADA, MAKER, PHONE_DISPLAY, sugarNote, WHATSAPP } from "../../shared/facts";
import type { Pack, Product } from "../../shared/catalogue";
import { formatRupees, MAX_QUANTITY_PER_LINE, type Quote } from "../../shared/pricing";
import { waLink, type OrderLine, type Review } from "../../shared/orders";
import { BrandMark } from "./BrandMark";
import { MESSAGES, PHOTOS, STEPS, type Photo } from "./content";
import { shrinkPhoto } from "./photo";
import { Link } from "./router";
import { packCount, useShop } from "./shop";

export function WhatsApp({ text, className, children }: { text: string; className?: string; children: ReactNode }) {
  return (
    <a className={className} href={waLink(WHATSAPP, text)} target="_blank" rel="noopener">
      {children}
    </a>
  );
}

const SIZES = { bowl: { small: 480, large: 900, ratio: 1, ext: "webp" }, pouch: { small: 420, large: 800, ratio: 1090 / 800, ext: "jpg" }, still: { small: 500, large: 500, ratio: 1, ext: "jpg" } } as const;

/** `behind` shows the small photo, which the visitor has seen already, until the large one arrives. */
export function Picture({ photo, sizes, eager = false, decorative = false, behind = false }: { photo: Photo; sizes: string; eager?: boolean; decorative?: boolean; behind?: boolean }) {
  const [arrived, setArrived] = useState(false);
  const { small, large, ratio, ext } = SIZES[photo.kind];
  const set = (type: string) => [...new Set([small, large])].map((w) => `/images/${photo.file}-${w}.${type} ${w}w`).join(", ");
  return (
    <picture className={`pic pic-${photo.kind}`}>
      <source type="image/avif" srcSet={set("avif")} sizes={sizes} />
      <img
        src={`/images/${photo.file}-${large}.${ext}`}
        srcSet={set(ext)}
        sizes={sizes}
        alt={decorative ? "" : photo.alt}
        width={large}
        height={Math.round(large * ratio)}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : "auto"}
        onLoad={() => setArrived(true)}
        style={behind && !arrived ? { background: `image-set(url(/images/${photo.file}-${small}.avif) type("image/avif"), url(/images/${photo.file}-${small}.${ext}) type("image/${ext === "jpg" ? "jpeg" : ext}")) center / cover` } : undefined}
      />
    </picture>
  );
}

export const fruitColour = (slug: string): string => `tone-${PHOTOS[slug]?.colour ?? "banana"}`;

/** The main photo on the fruit's own colour. */
export function FruitPhoto({ slug, sizes, decorative }: { slug: string; sizes: string; decorative?: boolean }) {
  const photo = PHOTOS[slug]?.photos[0];
  return photo ? <Picture photo={photo} sizes={sizes} decorative={decorative} /> : null;
}

/** The small square photo beside a fruit's name. */
export function Thumb({ slug }: { slug: string }) {
  return (
    <span className={`thumb ${fruitColour(slug)}`}>
      <FruitPhoto slug={slug} sizes="96px" decorative />
    </span>
  );
}

export function KannadaName({ slug }: { slug: string }) {
  const name = KANNADA[slug];
  return name ? (
    <span className="kannada" lang="kn">
      {name}
    </span>
  ) : null;
}

export const SugarNote = ({ product }: { product: Product }) => <span className={`sugar${product.nothingAdded ? " sugar-none" : ""}`}>{sugarNote(product)}</span>;

/** "Add to order", then − 2 packs +. */
export function Quantity({ product, variant }: Pack) {
  const { cart, setQuantity } = useShop();
  const plus = useRef<HTMLButtonElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const n = cart[variant.sku] ?? 0;
  if (!variant.inStock) return <p className="soldout">Out of stock</p>;

  // Keep keyboard focus on the control that replaces the one just used.
  const change = (to: number) => {
    setQuantity(variant.sku, to);
    if (n === 0) requestAnimationFrame(() => plus.current?.focus({ preventScroll: true }));
    if (to === 0) requestAnimationFrame(() => add.current?.focus({ preventScroll: true }));
  };
  if (n === 0) {
    return (
      <button ref={add} type="button" className="btn btn-wide" aria-label={`Add to order: ${product.shortName}`} onClick={() => change(1)}>
        Add to order
      </button>
    );
  }
  return (
    <div>
      <div className="qty" role="group" aria-label={`${product.shortName} packs in your order`}>
        <button type="button" className="qty-btn" aria-label={`One pack less of ${product.shortName}`} onClick={() => change(n - 1)} />
        <output className="qty-n num">{packCount(n)}</output>
        <button
          ref={plus}
          type="button"
          className="qty-btn qty-plus"
          aria-label={`One more pack of ${product.shortName}`}
          disabled={n >= MAX_QUANTITY_PER_LINE}
          onClick={() => change(n + 1)}
        />
      </div>
      {n >= MAX_QUANTITY_PER_LINE && (
        <p className="qty-max">
          {MAX_QUANTITY_PER_LINE} packs is the most per order. For more, <Link href="/#bulk">ask about a bulk order</Link>.
        </p>
      )}
    </div>
  );
}

const NUMBER = ["", "", "Two", "Three", "Four"];
/** "Banana, Pineapple and Papaya" */
const list = (names: string[]): string => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** One pack of every fruit that is in stock. Never adds a fruit twice, and undoing it keeps what the customer chose. */
export function DiscoveryPack() {
  const { catalogue, packs, cart, quote, addOneOfEach, together, undoOneOfEach } = useShop();
  const button = useRef<HTMLButtonElement>(null);
  const available = packs.filter((p) => p.variant.inStock);
  if (!catalogue || !quote || available.length < 2) return null;
  // The button just used is replaced, so keep keyboard focus on its successor.
  const swap = (change: () => void) => {
    change();
    requestAnimationFrame(() => button.current?.focus({ preventScroll: true }));
  };
  const { deliveryFeePaise, freeFromPacks } = catalogue.delivery;
  const sum = (some: Pack[]) => some.reduce((total, p) => total + p.variant.pricePaise, 0);
  const names = (some: Pack[]) => list(some.map((p) => p.product.shortName));
  const out = packs.filter((p) => !p.variant.inStock);
  const inCart = available.filter((p) => (cart[p.variant.sku] ?? 0) > 0);
  const toAdd = available.filter((p) => !inCart.includes(p));
  const free = Math.max(available.length, quote.packs + toAdd.length) >= freeFromPacks;
  const all = available.length === 2 ? "Both fruits" : `All ${(NUMBER[available.length] ?? String(available.length)).toLowerCase()} fruits`;
  return (
    <section id="discovery" className="discovery" aria-labelledby="discovery-title">
      <div className="discovery-text">
        <h2 id="discovery-title">{`${NUMBER[available.length] ?? "Mixed"} Fruit Discovery Pack`}</h2>
        <p>{`One pack each: ${list(available.map((p) => `${p.product.shortName} ${p.variant.packLabel}`.replaceAll(" ", "\u00a0")))}. A simple way to find the one you like.`}</p>
        {out.length > 0 && <p>{`${names(out)} ${out.length === 1 ? "is" : "are"} out of stock now, so not included.`}</p>}
        <p className="discovery-price">
          <strong className="num">{formatRupees(sum(available))}</strong> <span>{free ? "with free delivery" : `plus ${formatRupees(deliveryFeePaise)} delivery`}</span>
        </p>
        <div className="discovery-do">
          {toAdd.length > 0 ? (
            <>
              <button ref={button} type="button" className="btn btn-sun" onClick={() => swap(addOneOfEach)}>
                {inCart.length === 0 ? "Add one of each" : `Add ${names(toAdd)}, ${formatRupees(sum(toAdd))}`}
              </button>
              {inCart.length > 0 && <p>{`${names(inCart)} ${inCart.length === 1 ? "is" : "are"} in your cart already.`}</p>}
            </>
          ) : together.length > 0 ? (
            <>
              <p role="status">{`Added ${names(available.filter((p) => together.includes(p.variant.sku)))}.`}</p>
              <button ref={button} type="button" className="btn btn-line" onClick={() => swap(undoOneOfEach)}>
                Undo<span className="sr"> adding the discovery pack</span>
              </button>
            </>
          ) : (
            <>
              <p role="status">{`${all} are in your cart.`}</p>
              <Link className="btn btn-line" href="/cart">
                View cart
              </Link>
            </>
          )}
        </div>
      </div>
      <div className="discovery-photos" aria-hidden="true">
        {available.map((p) => (
          <FruitPhoto key={p.variant.sku} slug={p.product.slug} sizes="(min-width: 860px) 260px, 42vw" decorative />
        ))}
      </div>
    </section>
  );
}

/** Fruits not in the cart yet, each with an Add button. */
export function AddFruits() {
  const { packs, cart, setQuantity } = useShop();
  return (
    <ul className="suggest">
      {packs
        .filter((p) => p.variant.inStock && !(cart[p.variant.sku] ?? 0))
        .map(({ product, variant }) => (
          <li key={variant.sku}>
            <Thumb slug={product.slug} />
            <span>
              <Link href={`/fruit/${product.slug}`}>{product.shortName}</Link>
              <br />
              <span className="muted num">
                {formatRupees(variant.pricePaise)} for {variant.packLabel}
              </span>
            </span>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                setQuantity(variant.sku, 1);
                // This button goes away: go on at the pack it added.
                requestAnimationFrame(() => document.querySelector<HTMLElement>(`[aria-label="One more pack of ${product.shortName}"]`)?.focus({ preventScroll: true }));
              }}
            >
              Add<span className="sr"> {product.shortName}</span>
            </button>
          </li>
        ))}
    </ul>
  );
}

/** Chooses one photo and makes it small. `photo` is shown beside the buttons; onChange("") means removed. */
export function PhotoPicker({ photo, hint, busy = false, onChange, onOpening }: { photo: string; hint: string; busy?: boolean; onChange: (photo: string) => void; onOpening?: (opening: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState("");
  const choose = async (file: File | undefined) => {
    if (!file) return;
    const working = (now: boolean) => {
      setOpening(now);
      onOpening?.(now);
    };
    setProblem("");
    working(true);
    try {
      onChange(await shrinkPhoto(file));
    } catch {
      setProblem("This photo could not be opened. Please try another one, or a screenshot of it.");
    }
    working(false);
  };
  return (
    <div className="field">
      <p id={id} className="hint">
        {hint}
      </p>
      <div className="add-photo">
        {photo && <img src={photo} alt="The photo you chose" width={88} height={88} />}
        <label className="btn btn-small btn-line">
          {opening ? "Opening…" : busy ? "Please wait…" : photo ? "Change the photo" : "Add a photo"}
          <input
            ref={input}
            type="file"
            className="sr"
            accept="image/*"
            aria-describedby={id}
            disabled={busy || opening}
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = ""; // so the same photo can be chosen again
            }}
          />
        </label>
        {photo && (
          <button
            type="button"
            className="text-link"
            disabled={busy}
            onClick={() => {
              onChange("");
              input.current?.focus();
            }}
          >
            Remove photo
          </button>
        )}
      </div>
      <Problem>{problem}</Problem>
    </div>
  );
}

/** Rows such as "2 × Dried Banana (Sukeli), 100 g   ₹240", then any extra rows. */
export function OrderLines({ lines, children }: { lines: OrderLine[]; children?: ReactNode }) {
  return (
    <ul className="summary-lines">
      {lines.map((line) => (
        <li key={line.sku}>
          <span>{`${line.quantity} × ${line.name}, ${line.packLabel}`}</span>
          <span className="num">{formatRupees(line.unitPricePaise * line.quantity)}</span>
        </li>
      ))}
      {children}
    </ul>
  );
}

/** An order number or UPI ID, with a button that copies it. */
export function CopyText({ text, name }: { text: string; name: string }) {
  const number = useRef<HTMLElement>(null);
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(""), 4000);
    return () => clearTimeout(timer);
  }, [said]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setSaid("Copied");
    } catch {
      // Some in-app browsers do not allow copying: select it, ready to copy by hand.
      if (number.current) getSelection()?.selectAllChildren(number.current);
      setSaid("Selected. Now choose Copy.");
    }
  };
  return (
    <span className="copy-text">
      <strong ref={number} className="num">
        {text}
      </strong>
      <button type="button" className="btn btn-small btn-line" onClick={() => void copy()}>
        Copy<span className="sr"> {name}</span>
      </button>
      <span role="status">{said}</span>
    </span>
  );
}

/** Who makes the fruit, and where. Goes inside an <address>. */
export function Address() {
  return (
    <>
      {MAKER}
      <br />
      {ADDRESS[0]}
      <br />
      {ADDRESS[1]}
      <br />
      FSSAI No. <span className="num">{FSSAI}</span>
    </>
  );
}

/** How a batch is made, with stills from the owner's film. */
export function Steps() {
  return (
    <ol className="steps">
      {STEPS.map(({ photo, title, text }) => (
        <li key={title}>
          <Picture photo={photo} sizes="(min-width: 860px) 360px, 110px" />
          <div>
            <h3>{title}</h3>
            <p>{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** An error message read out as soon as it appears. Shows nothing when empty. */
export function Problem({ children }: { children: string }) {
  if (!children) return null;
  return (
    <p className="problem" role="alert">
      {children}
    </p>
  );
}

export function Totals({ quote }: { quote: Quote }) {
  return (
    <dl className="totals">
      <div>
        <dt>{`Subtotal, ${packCount(quote.packs)}`}</dt>
        <dd className="num">{formatRupees(quote.subtotalPaise)}</dd>
      </div>
      <div>
        <dt>Delivery by India Post</dt>
        <dd className="num">{quote.delivery.kind === "fee" ? formatRupees(quote.delivery.amountPaise) : "Free"}</dd>
      </div>
      <div className="totals-total">
        <dt>Total</dt>
        <dd className="num">{formatRupees(quote.totalPaise)}</dd>
      </div>
    </dl>
  );
}

export function ReviewList({ reviews, showFruit = true, photos = "/api/reviews" }: { reviews: Review[]; showFruit?: boolean; photos?: string }) {
  return (
    <ul className="reviews">
      {reviews.map((r) => (
        <li key={r.id}>
          <span className="stars" role="img" aria-label={`${r.rating} out of 5 stars`}>
            {"★".repeat(r.rating)}
            {"☆".repeat(5 - r.rating)}
          </span>
          {r.text && <blockquote>{r.text}</blockquote>}
          {r.photo && (
            <a className="review-photo" href={`${photos}/${r.id}/photo`} target="_blank" rel="noopener">
              <img src={`${photos}/${r.id}/photo`} alt={`${r.product}, photo by ${r.firstName}`} width={160} height={160} loading="lazy" />
            </a>
          )}
          <p>
            <strong>{r.firstName}</strong>
            {showFruit && `, on ${r.product}`}
          </p>
          {r.reply && (
            <p className="review-reply">
              <strong>{MAKER}:</strong> {r.reply}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

const MENU = [
  ["/#fruits", "Fruits"],
  ["/about", "Our story"],
  ["/#bulk", "Bulk orders"],
  ["/#questions", "Questions"],
  ["/track", "Track order"],
] as const;

export function Header({ path }: { path: string }) {
  const { quote, catalogue } = useShop();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [path]);
  const n = quote?.packs ?? 0;
  const links = MENU.map(([href, label]) => (
    <Link key={href} href={href} aria-current={path === href ? "page" : undefined} onClick={() => setOpen(false)}>
      {label}
    </Link>
  ));
  return (
    <>
      {catalogue && (
        <section className="announce" aria-label="Free delivery">
          Free delivery anywhere in India on {catalogue.delivery.freeFromPacks} packs or more
        </section>
      )}
      <header
        className="bar"
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !open) return;
          setOpen(false);
          toggle.current?.focus();
        }}
      >
        <div className="bar-inner">
          <Link href="/" className="brand" aria-label={`${BRAND}, home`}>
            <span className="brand-mark">
              <BrandMark size={30} />
            </span>
            <span>{BRAND}</span>
          </Link>
          <nav className="bar-links" aria-label="Main">
            {links}
          </nav>
          <Link className="btn btn-sun btn-small" href="/cart">
            Cart
            {n > 0 && (
              <span key={n} className="num">
                {" "}
                ({n}
                <span className="sr"> {n === 1 ? "pack" : "packs"}</span>)
              </span>
            )}
          </Link>
          <button ref={toggle} type="button" className="menu-btn" aria-expanded={open} aria-controls="menu" onClick={() => setOpen((o) => !o)}>
            Menu
          </button>
        </div>
        <nav id="menu" className="menu" aria-label="Menu" hidden={!open}>
          {links}
        </nav>
      </header>
    </>
  );
}

export function OrderBar() {
  const { quote } = useShop();
  if (!quote || quote.packs === 0) return null;
  return (
    <section className="orderbar" aria-label="Your order so far">
      <div className="orderbar-inner">
        <p className="num" aria-live="polite">
          <strong>{`${packCount(quote.packs)}, ${formatRupees(quote.totalPaise)}`}</strong>{" "}
          <span>{quote.delivery.kind === "free" ? "with free delivery" : "with delivery"}</span>
        </p>
        <Link href="/cart" className="btn btn-sun btn-small">
          View cart
        </Link>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap footer-inner">
        <div>
          <p className="footer-name">{BRAND}</p>
          <address>
            Made and sold by <Address />
          </address>
        </div>
        <nav aria-label="Contact">
          <h2>Talk to us</h2>
          <WhatsApp text={MESSAGES.order}>WhatsApp</WhatsApp>
          <a className="num" href={`tel:+${WHATSAPP}`}>
            Call {PHONE_DISPLAY}
          </a>
          <a href={INSTAGRAM} target="_blank" rel="noopener">
            Instagram
          </a>
          <Link href="/#bulk">Bulk orders</Link>
        </nav>
        <nav aria-label="Help and policies">
          <h2>Help</h2>
          <Link href="/track">Track or cancel an order</Link>
          <Link href="/shipping">Delivery</Link>
          <Link href="/refunds">Cancellations and refunds</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
        <p className="footer-copy">© {MAKER}</p>
      </div>
    </footer>
  );
}

export function LoadState() {
  const { catalogue, error, reload } = useShop();
  if (error && !catalogue) {
    return (
      <div className="load-error" role="alert">
        <p>{error}</p>
        <button type="button" className="btn" onClick={() => void reload()}>
          Try again
        </button>
      </div>
    );
  }
  return catalogue ? null : <p className="lede">Loading the fruits…</p>;
}
