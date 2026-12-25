// The home page, section for section as on the live site.
import { useEffect, useRef, useState } from "react";
import { formatRupees } from "../../../shared/pricing";
import type { Product } from "../api";
import { FSSAI, MESSAGES, PHONE_DISPLAY, PHOTO_BASE, WHATSAPP } from "../content";
import { FruitPhoto, fruitColour, isPackPhoto, LoadState, Quantity, Totals, VegMark, WhatsApp } from "../parts";
import { Link, scrollToHash } from "../router";
import { useShop } from "../shop";

const SLIDES = [
  { key: "papaya", name: "Papaya", alt: "Dried papaya strips heaped in a glass bowl, seen from above" },
  { key: "banana", name: "Banana", alt: "Dried banana rounds heaped in a glass bowl, seen from above" },
  { key: "pineapple", name: "Pineapple", alt: "Dried pineapple rings in and around a glass bowl, seen from above" },
] as const;

function Hero() {
  const [current, setCurrent] = useState(0);
  const [ready, setReady] = useState(false); // the other photos load after the first
  const [reduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [playing, setPlaying] = useState(!reduced);
  const [visible, setVisible] = useState(true);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (document.readyState === "complete") return setReady(true);
    const done = () => setReady(true);
    window.addEventListener("load", done, { once: true });
    return () => window.removeEventListener("load", done);
  }, []);
  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? true));
    if (box.current) seen.observe(box.current);
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    if (!ready || !playing || !visible) return;
    const timer = setInterval(() => !document.hidden && setCurrent((i) => (i + 1) % SLIDES.length), 3000);
    return () => clearInterval(timer);
  }, [ready, playing, visible]);

  const next = SLIDES[(current + 1) % SLIDES.length]!;
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-photo window" ref={box}>
        {SLIDES.map((slide, i) =>
          i === 0 || ready ? (
            <picture key={slide.key} className={`hero-slide${i === current ? " is-on" : ""}`} aria-hidden={i !== current}>
              <source
                type="image/avif"
                srcSet={`${PHOTO_BASE}/${slide.key}-hero-800.avif 800w, ${PHOTO_BASE}/${slide.key}-hero-1200.avif 1200w`}
                sizes="(min-width: 860px) 56vw, 100vw"
              />
              <img
                src={`${PHOTO_BASE}/${slide.key}-hero-800.jpg`}
                srcSet={`${PHOTO_BASE}/${slide.key}-hero-800.jpg 800w, ${PHOTO_BASE}/${slide.key}-hero-1200.jpg 1200w`}
                sizes="(min-width: 860px) 56vw, 100vw"
                alt={slide.alt}
                width={1200}
                height={900}
                fetchPriority={i === 0 ? "high" : "auto"}
              />
            </picture>
          ) : null,
        )}
        <VegMark />
        {ready && (
          <div className="hero-pick">
            <button
              type="button"
              className="hero-name"
              aria-label={`Photo: ${SLIDES[current]!.name}. Show ${next.name}.`}
              onClick={() => {
                setPlaying(false);
                setCurrent((i) => (i + 1) % SLIDES.length);
              }}
            >
              {SLIDES[current]!.name}
            </button>
            {!reduced && (
              <button
                type="button"
                className="hero-pause"
                aria-pressed={!playing}
                aria-label={playing ? "Stop changing photos" : "Start changing photos"}
                onClick={() => setPlaying((p) => !p)}
              />
            )}
          </div>
        )}
      </div>
      <div className="hero-label">
        <h1 className="ing" id="hero-title">
          <span className="ing-k">Dried with care,</span>{" "}
          <span className="ing-v">
            served
            <br />
            with love.
          </span>
        </h1>
        <p className="hero-facts">
          Shree Phalamruta dried fruit from Honnavar, Karnataka: banana (sukeli), pineapple, papaya and chikku. Cut by hand, with no
          preservatives, colour or oil.
        </p>
        <div className="hero-actions">
          <Link className="btn" href="/#fruits">
            Choose your packs
          </Link>
          <div className="hero-links">
            <WhatsApp className="text-link" text={MESSAGES.order}>
              Ask us on WhatsApp
            </WhatsApp>
            <Link href="/#bulk" className="text-link hero-bulk">
              Bulk orders
            </Link>
          </div>
        </div>
        <p className="marks">
          FSSAI No. <span className="num">{FSSAI}</span>
        </p>
      </div>
    </section>
  );
}

/** "Pineapple, sugar, salt" as the live site sets it: the fruit large, the rest small. */
export function IngredientHeading({ product, as: Tag = "h3" }: { product: Product; as?: "h1" | "h3" }) {
  const [first, ...rest] = product.ingredients.split(", ");
  return (
    <Tag className="ing">
      <span className="ing-k">Ingredients:</span> <span className="ing-v">{rest.length > 0 ? `${first},` : `${first}.`}</span>{" "}
      {rest.length > 0 && <span className="ing-plus">{rest.join(", ")}.</span>}
    </Tag>
  );
}

function Fruits() {
  const { catalogue, packs, cart, addOneOfEach } = useShop();
  const available = packs.filter((p) => p.variant.inStock);
  const eachTotal = available.reduce((sum, p) => sum + p.variant.pricePaise, 0);
  const hasEach = available.length > 0 && available.every((p) => (cart[p.variant.sku] ?? 0) > 0);
  return (
    <section id="fruits" className="section fruits" aria-labelledby="fruits-title">
      <div className="wrap">
        <h2 id="fruits-title">Four fruits. Every ingredient listed.</h2>
        <LoadState />
        {catalogue && (
          <>
            <p className="lede fruits-note">
              Delivery by India Post is {formatRupees(catalogue.delivery.deliveryFeePaise)}. Free when you order {catalogue.delivery.freeFromPacks}{" "}
              packs or more.
            </p>
            {available.length > 1 && (
              <button type="button" className="btn each" disabled={hasEach} onClick={addOneOfEach}>
                {hasEach
                  ? "One of each is in your order"
                  : `Add one of each: ${formatRupees(eachTotal)}${available.length >= catalogue.delivery.freeFromPacks ? ", free delivery" : ""}`}
              </button>
            )}
          </>
        )}
        {packs.map(({ product, variant }) => (
          <article key={variant.sku} className={`fruit ${fruitColour(product.slug)}`} aria-label={product.name}>
            <Link
              className={`fruit-photo window${isPackPhoto(product.slug) ? " fruit-pack" : ""}`}
              href={`/fruit/${product.slug}`}
              aria-label={`${product.name}: photos and details`}
            >
              <FruitPhoto slug={product.slug} sizes="(min-width: 860px) 52vw, 100vw" />
              <VegMark />
            </Link>
            <div className="fruit-label">
              <IngredientHeading product={product} />
              <p className="fruit-desc">{product.shortDescription}</p>
              <div className="fruit-buy">
                <PackFacts product={product} packLabel={variant.packLabel} price={formatRupees(variant.pricePaise)} />
                <Quantity product={product} variant={variant} />
                <Link className="text-link" href={`/fruit/${product.slug}`}>
                  More about {product.shortName.toLowerCase()}
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function PackFacts({ product, packLabel, price }: { product: Product; packLabel: string; price: string }) {
  return (
    <dl className="pack">
      <div>
        <dt>On the pack</dt>
        <dd className="pack-name">{product.name}</dd>
      </div>
      <div>
        <dt>Net weight</dt>
        <dd className="pack-v num">{packLabel}</dd>
      </div>
      <div>
        <dt>Price</dt>
        <dd className="num">{price}</dd>
      </div>
    </dl>
  );
}

function OrderSection() {
  const { quote } = useShop();
  const has = quote !== null && quote.packs > 0;
  return (
    <section id="order" className="close" aria-labelledby="order-title">
      <div className="wrap">
        <h2 id="order-title">{has ? "Your order." : "Order here, or by message."}</h2>
        {has ? (
          <div className="close-order">
            <ul className="summary-lines">
              {quote.lines.map((line) => (
                <li key={line.sku}>
                  <span>
                    {line.quantity} × {line.name}, {line.packLabel}
                  </span>
                  <span className="num">{formatRupees(line.amountPaise)}</span>
                </li>
              ))}
            </ul>
            <Totals quote={quote} />
            {quote.nudge && <p className="nudge">{quote.nudge}</p>}
            <div className="close-actions">
              <Link className="btn btn-invert" href="/checkout">
                Checkout
              </Link>
              <Link className="text-link" href="/cart">
                Change packs
              </Link>
            </div>
          </div>
        ) : (
          <>
            <p>Add packs above and your order appears here. Or message us what you want. We reply on WhatsApp, take payment by UPI and send it by India Post.</p>
            <div className="close-actions">
              <WhatsApp className="btn btn-invert" text={MESSAGES.order}>
                Message us on WhatsApp
              </WhatsApp>
              <a className="text-link" href={`tel:+${WHATSAPP}`}>
                Call <span className="num">{PHONE_DISPLAY}</span>
              </a>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

const STEPS = [
  ["made-ripe", "Bought ripe", "We buy the fruit ripe, from growers we know personally.", "A bunch of ripe bananas on a steel table, a gloved hand holding one hand of bananas"],
  ["made-cut", "Cut by hand", "Every piece is sliced by hand in our own small unit in Honnavar, Karnataka.", "A gloved hand slicing a peeled banana with a knife on a steel table"],
  ["made-trays", "Laid on trays", "The slices are laid out on trays, ready for drying.", "Banana slices laid out across a perforated steel tray"],
  ["made-dryer", "Dried", "The trays go into an electric dehydrator in the same unit.", "A gloved hand closing the door of a steel electric dehydrator"],
] as const;

function Reel({ id, title, children, note }: { id: string; title: string; children: React.ReactNode; note: string }) {
  const [open, setOpen] = useState(false); // nothing loads from Instagram until opened
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span>{children}</span>
      </summary>
      <div className="reel">
        {open && <iframe title={title} src={`https://www.instagram.com/reel/${id}/embed`} allowFullScreen />}
        <p>
          {note}{" "}
          <a className="text-link" href={`https://www.instagram.com/reel/${id}/`} target="_blank" rel="noopener">
            Open in Instagram
          </a>
        </p>
      </div>
    </details>
  );
}

function Questions() {
  const { catalogue, packs } = useShop();
  const prices = packs.map(({ product, variant }) => `${product.shortName} ${formatRupees(variant.pricePaise)} (${variant.packLabel})`).join(", ");
  const list: Array<[string, string]> = [
    ["Is anything added?", "Banana and chikku are only the fruit, with nothing added. Pineapple has added sugar and salt. Papaya has added sugar. We use no preservatives, no colour and no oil in any of them."],
    ...(catalogue && prices
      ? [["What does it cost?", `${prices}. Delivery is ${formatRupees(catalogue.delivery.deliveryFeePaise)}, and free when you order ${catalogue.delivery.freeFromPacks} packs or more.`] as [string, string]]
      : []),
    ["How long does it keep?", "Six months from the date it was made. The manufacture and expiry dates are printed on every pack. Keep the pack closed, in a cool and dry place. Once it is opened, use it within 7 days."],
    ["How do I order?", "Choose your packs on this page, open your cart and fill in your address. You get an order number, and we reply on WhatsApp to confirm it and take payment by UPI."],
    ["Where do you deliver?", "Anywhere in India. We send orders by India Post."],
    ["How should I eat it?", "Straight from the pack. It is also good chopped into curd, muesli or kheer."],
    ["Do you take bulk orders?", "Yes. Message us on WhatsApp with the fruit and the quantity you need."],
  ];
  return (
    <section id="questions" className="section questions" aria-labelledby="questions-title">
      <div className="wrap questions-grid">
        <h2 id="questions-title">Questions people ask us.</h2>
        <div className="faq">
          {list.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Home() {
  const { catalogue, packs, comingSoon } = useShop();
  // Section links such as /#bulk land correctly once the fruits have loaded.
  useEffect(scrollToHash, [catalogue]);
  return (
    <main id="top">
      <Hero />
      <Fruits />
      <OrderSection />

      <section id="nothing" className="section nothing" aria-labelledby="nothing-title">
        <div className="wrap nothing-grid">
          <div>
            <h2 id="nothing-title">Everything that goes into each pack.</h2>
            <p className="lede">
              Banana and chikku are only the fruit. Pineapple is dried with sugar and salt, papaya with sugar. No preservatives, no colour and no oil
              in any of them.
            </p>
          </div>
          <dl className="contents">
            {packs.map(({ product, variant }) => (
              <div key={variant.sku}>
                <dt>{product.shortName}</dt>
                <dd>{product.ingredients}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {comingSoon.length > 0 && (
        <section id="soon" className="section soon" aria-labelledby="soon-title">
          <div className="wrap">
            <h2 id="soon-title">Coming next.</h2>
            <p className="lede">Not for sale yet. Message us and we will tell you when each one is ready.</p>
            <ul className="soon-list">
              {comingSoon.map((p) => (
                <li key={p.slug} className="soon-item">
                  <h3 className="soon-name">{p.shortName}</h3>
                  <p>{p.shortDescription}</p>
                  <WhatsApp className="text-link" text={`Hello Shree Products, please tell me when ${p.name.toLowerCase()} is available.`}>
                    Tell me when it's ready
                  </WhatsApp>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section id="made" className="section made" aria-labelledby="made-title">
        <div className="wrap">
          <h2 id="made-title">Made by our family, start to finish.</h2>
          <div className="faq reels">
            <Reel id="Dev-BSYv-IG" title="Instagram reel: how we cut and dry banana" note="Filmed in our unit.">
              Watch a batch of banana being cut and laid out to dry. <span className="reel-len">37 seconds</span>
            </Reel>
          </div>
          <ol className="steps">
            {STEPS.map(([file, title, body, alt]) => (
              <li key={file}>
                <picture>
                  <source type="image/avif" srcSet={`${PHOTO_BASE}/${file}.avif`} />
                  <img src={`${PHOTO_BASE}/${file}.jpg`} alt={alt} width={500} height={500} loading="lazy" />
                </picture>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ol>
          <p className="steps-after">
            Then we pack it ourselves and send it by India Post to any address in India. The photos are stills from our film of a banana batch.
          </p>
        </div>
      </section>

      <section id="seen" className="section seen" aria-labelledby="seen-title">
        <div className="wrap questions-grid">
          <div>
            <h2 id="seen-title">Seen on Instagram.</h2>
            <p className="lede">Two creators tried the range. Both reels were made together with us.</p>
          </div>
          <div className="faq reels">
            <Reel id="DgKvY_myBy8" title="Instagram reel: @kumarhegdearts" note="Collab reel with @kumarhegdearts.">
              <strong>@kumarhegdearts</strong> finds us in Honnavar. Kannada, with English subtitles. <span className="reel-len">1 minute</span>
            </Reel>
            <Reel id="DgSgbMRTVh_" title="Instagram reel: @rashmi___bhaskar" note="Collab reel with @rashmi___bhaskar.">
              <strong>@rashmi___bhaskar</strong> tastes all four fruits. <span className="reel-len">1 minute</span>
            </Reel>
          </div>
        </div>
      </section>

      <Questions />

      <section id="bulk" className="section bulk" aria-labelledby="bulk-title">
        <div className="wrap">
          <h2 id="bulk-title">Buying in bulk?</h2>
          <p>We take bulk orders. Send us the fruit and the quantity you need, and we will reply with what we can do.</p>
          <WhatsApp className="btn" text={MESSAGES.bulk}>
            Ask about a bulk order
          </WhatsApp>
        </div>
      </section>
    </main>
  );
}
