import { useEffect, useState, type ReactNode } from "react";
import { INTRO, PAGES, questions, TAGLINE } from "../../../shared/facts";
import { formatRupees } from "../../../shared/pricing";
import { MESSAGES, PHOTOS, STEPS } from "../content";
import { count } from "../count";
import { DiscoveryPack, FruitPhoto, fruitColour, KannadaName, LoadState, Picture, Quantity, ReviewList, SugarNote, WhatsApp } from "../parts";
import { useReviews } from "../reviews";
import { Link, scrollToSection, usePageTitle } from "../router";
import { useShop } from "../shop";

function Hero() {
  const { quote, packs } = useShop();
  const cheapest = packs.filter((p) => p.variant.inStock).map((p) => p.variant.pricePaise);
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-inner">
        <div className="hero-text">
          <h1 id="hero-title">{TAGLINE}</h1>
          <p>{INTRO}</p>
          <div className="actions">
            <Link className="btn" href="/#fruits">
              Choose your packs
            </Link>
            {quote && cheapest.length > 0 && <span className="num">From {formatRupees(Math.min(...cheapest))} a pack</span>}
          </div>
        </div>
        <div className="hero-photo">
          <Picture photo={PHOTOS["dried-chikku"]!.photos[0]} sizes="(min-width: 860px) 250px, 40vw" eager />
          <Picture photo={PHOTOS["dried-papaya"]!.photos[0]} sizes="(min-width: 860px) 480px, 80vw" eager />
        </div>
      </div>
    </section>
  );
}

const POINTS = [
  ["No preservatives, colour or oil", "In any of the four fruits."],
  ["Cut by hand in Honnavar", "In our own small unit, by our family."],
  ["Every ingredient listed", "Where we add sugar or salt, we say so."],
] as const;

function Fruits() {
  const { catalogue, packs } = useShop();
  return (
    <section id="fruits" className="fruits" aria-labelledby="fruits-title">
      <div className="wrap fruits-head">
        <h2 id="fruits-title">Four fruits</h2>
        {catalogue && (
          <p>
            Delivery by India Post is {formatRupees(catalogue.delivery.deliveryFeePaise)}. Free when you order {catalogue.delivery.freeFromPacks} packs or more.
          </p>
        )}
        <LoadState />
      </div>
      <div className="tray">
        {packs.map(({ product, variant }) => (
          <article key={variant.sku} className={`tile ${fruitColour(product.slug)}`} aria-label={product.name}>
            <Link className="tile-photo" href={`/fruit/${product.slug}`} tabIndex={-1} aria-hidden="true">
              <FruitPhoto slug={product.slug} sizes="(min-width: 860px) 24vw, 46vw" decorative />
            </Link>
            <h3>
              <Link href={`/fruit/${product.slug}`}>
                {product.name}
              </Link>
            </h3>
            <KannadaName slug={product.slug} />
            <p className="tile-price num">
              <strong>{formatRupees(variant.pricePaise)}</strong> {variant.packLabel}
            </p>
            <p>
              <SugarNote product={product} />
            </p>
            <Quantity product={product} variant={variant} />
          </article>
        ))}
      </div>
    </section>
  );
}

function Reel({ id, title, children, note }: { id: string; title: string; children: ReactNode; note: string }) {
  const [open, setOpen] = useState(false); // nothing loads from Instagram until opened
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{children}</summary>
      <div className="reel">
        {open && <iframe title={title} src={`https://www.instagram.com/reel/${id}/embed`} allowFullScreen />}
        <p>
          {note}{" "}
          <a href={`https://www.instagram.com/reel/${id}/`} target="_blank" rel="noopener">
            Open in Instagram
          </a>
        </p>
      </div>
    </details>
  );
}

function Story() {
  return (
    <section id="made" className="story" aria-labelledby="made-title">
      <div className="wrap">
        <div className="story-head">
          <h2 id="made-title">Made by our family, start to finish</h2>
          <p>
            We buy the fruit, cut it, dry it and pack it ourselves in Honnavar. These photos are from our film of a banana batch.{" "}
            <Link href="/about">Read our story</Link>
          </p>
        </div>
        <ol className="steps">
          {STEPS.map(({ photo, title, text }) => (
            <li key={title}>
              <Picture photo={photo} sizes="(min-width: 860px) 270px, 44vw" />
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <div className="faq">
          <Reel id="Dev-BSYv-IG" title="Instagram reel: how we cut and dry banana" note="Filmed in our unit.">
            Watch a batch of banana being cut and laid out, 37 seconds
          </Reel>
        </div>
      </div>
    </section>
  );
}

function Said() {
  const reviews = useReviews();
  return (
    <section id="seen" className="section" aria-labelledby="seen-title">
      <div className="wrap split">
        <div>
          <h2 id="seen-title">{reviews.length > 0 ? "What people say" : "Seen on Instagram"}</h2>
          <p className="lede">
            {reviews.length > 0 ? "Reviews come only from people whose order was delivered." : "Two creators tried the range. Both reels were made together with us."}
          </p>
        </div>
        <div>
          {reviews.length > 0 && (
            <>
              <ReviewList reviews={reviews.slice(0, 4)} />
              <p className="reels-note">Two creators also tried the range. Both reels were made together with us.</p>
            </>
          )}
          <div className="faq">
            <Reel id="DgKvY_myBy8" title="Instagram reel: @kumarhegdearts" note="Made together with @kumarhegdearts.">
              @kumarhegdearts finds us in Honnavar. Kannada with English subtitles, 1 minute
            </Reel>
            <Reel id="DgSgbMRTVh_" title="Instagram reel: @rashmi___bhaskar" note="Made together with @rashmi___bhaskar.">
              @rashmi___bhaskar tastes all four fruits, 1 minute
            </Reel>
          </div>
        </div>
      </div>
    </section>
  );
}

function ComingSoon() {
  const { comingSoon } = useShop();
  if (comingSoon.length === 0) return null;
  return (
    <section id="soon" className="section soon" aria-labelledby="soon-title">
      <div className="wrap">
        <h2 id="soon-title">Coming next</h2>
        <p className="lede">Not for sale yet. Ask us, and we will message you when it is ready.</p>
        <ul className="soon-list">
          {comingSoon.map((p) => (
            <li key={p.slug}>
              <h3>{p.shortName}</h3>
              <p>{p.shortDescription}</p>
              <WhatsApp text={`Hello Shree Products, please tell me when ${p.name.toLowerCase()} is available.`}>
                Tell me when it's ready<span className="sr">: {p.shortName}</span>
              </WhatsApp>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Bulk() {
  const { packs } = useShop();
  const [ask, setAsk] = useState({ fruit: "", quantity: "", when: "", town: "" });
  const field = (name: "quantity" | "when" | "town", label: string, placeholder: string) => (
    <div className="field">
      <label htmlFor={`b-${name}`}>{label}</label>
      <input id={`b-${name}`} value={ask[name]} placeholder={placeholder} maxLength={80} autoComplete="off" onChange={(e) => setAsk({ ...ask, [name]: e.target.value })} />
    </div>
  );
  const message = ["Hello Shree Products, I would like to ask about a bulk order.", `Fruit: ${ask.fruit || "to decide"}`, `Quantity: ${ask.quantity}`, `Needed by: ${ask.when}`, `Town: ${ask.town}`].join("\n");
  return (
    <section id="bulk" className="section bulk" aria-labelledby="bulk-title">
      <div className="wrap split">
        <div>
          <h2 id="bulk-title">Buying in bulk?</h2>
          <p className="lede">For a shop, an event or gifts. Tell us what you need, and we will reply on WhatsApp with what we can do.</p>
        </div>
        <div className="bulk-form" role="group" aria-label="Bulk order details">
          <div className="field">
            <label htmlFor="b-fruit">Fruit</label>
            <select id="b-fruit" value={ask.fruit} onChange={(e) => setAsk({ ...ask, fruit: e.target.value })}>
              <option value="">Not decided yet</option>
              {packs.map((p) => (
                <option key={p.variant.sku}>{p.product.name}</option>
              ))}
              <option>A mix of fruits</option>
            </select>
          </div>
          {field("quantity", "How much", "For example 5 kg or 50 packs")}
          {field("when", "Needed by", "For example 20 January")}
          {field("town", "Town", "Where to send it")}
          <WhatsApp className="btn" text={message}>
            Send on WhatsApp
          </WhatsApp>
        </div>
      </div>
    </section>
  );
}

function Questions() {
  const { catalogue, packs } = useShop();
  const prices = packs.map(({ product, variant }) => `${product.shortName} ${formatRupees(variant.pricePaise)} (${variant.packLabel})`).join(", ");
  const delivery = catalogue
    ? `Delivery is ${formatRupees(catalogue.delivery.deliveryFeePaise)}, and free when you order ${catalogue.delivery.freeFromPacks} packs or more.`
    : "";
  return (
    <section id="questions" className="section" aria-labelledby="questions-title">
      <div className="wrap split">
        <div>
          <h2 id="questions-title">Questions people ask us</h2>
          <p className="lede">
            Something else? <WhatsApp text={MESSAGES.order}>Ask us on WhatsApp</WhatsApp>
          </p>
        </div>
        <div className="faq">
          {questions(prices, delivery, catalogue?.shop.deliveryTime ?? "").map(({ q, a }) => (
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
  const { catalogue } = useShop();
  usePageTitle(PAGES["/"]!.title);
  useEffect(() => count("home"), []);
  // Section links such as /#bulk land correctly once the fruits have loaded.
  useEffect(scrollToSection, [catalogue]);
  return (
    <main id="top">
      <Hero />
      <ul className="points wrap">
        {POINTS.map(([title, text]) => (
          <li key={title}>
            <strong>{title}</strong>
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <Fruits />
      <div className="wrap">
        <DiscoveryPack />
      </div>
      <Story />
      <Said />
      <ComingSoon />
      <Bulk />
      <Questions />
    </main>
  );
}
