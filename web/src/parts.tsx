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

export function Picture({ photo, sizes, eager = false, decorative = false }: { photo: Photo; sizes: string; eager?: boolean; decorative?: boolean }) {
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

/** One pack of each fruit, with a way to take it back. */
export function DiscoveryPack() {
  const { catalogue, packs, cart, addOneOfEach, cancelOneOfEach } = useShop();
  const button = useRef<HTMLButtonElement>(null);
  const available = packs.filter((p) => p.variant.inStock);
  if (!catalogue || available.length < 2) return null;
  // The button just used is replaced, so keep keyboard focus on its successor.
  const swap = (change: () => void) => {
    change();
    requestAnimationFrame(() => button.current?.focus({ preventScroll: true }));
  };
  const { deliveryFeePaise, freeFromPacks } = catalogue.delivery;
  const total = available.reduce((sum, p) => sum + p.variant.pricePaise, 0);
  const free = available.length >= freeFromPacks;
  const has = available.every((p) => (cart[p.variant.sku] ?? 0) > 0);
  return (
    <section id="discovery" className="discovery" aria-labelledby="discovery-title">
      <div className="discovery-text">
        <h2 id="discovery-title">{available.length === 4 ? "Four Fruit Discovery Pack" : "One pack of each fruit"}</h2>
        <p>
          {available.map((p) => `${p.product.shortName} ${p.variant.packLabel}`).join(", ")}. One pack of each, so you can find the one you like.
        </p>
        <p className="discovery-price">
          <strong className="num">{formatRupees(total)}</strong> {free ? "with free delivery" : `plus ${formatRupees(deliveryFeePaise)} delivery`}
        </p>
        {has ? (
          <div className="discovery-done">
            <p role="status">One of each is in your order.</p>
            <button ref={button} type="button" className="btn btn-line" onClick={() => swap(cancelOneOfEach)}>
              Cancel<span className="sr"> one of each</span>
            </button>
          </div>
        ) : (
          <button ref={button} type="button" className="btn btn-sun" onClick={() => swap(addOneOfEach)}>
            Add one of each
          </button>
        )}
      </div>
      <div className="discovery-photos" aria-hidden="true">
        {available.map((p) => (
          <FruitPhoto key={p.variant.sku} slug={p.product.slug} sizes="(min-width: 860px) 260px, 42vw" decorative />
        ))}
      </div>
    </section>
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
