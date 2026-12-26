import { useEffect, useRef, useState } from "react";
import type { Pack } from "../../../shared/catalogue";
import { BRAND, FSSAI } from "../../../shared/facts";
import { formatRupees } from "../../../shared/pricing";
import { PHOTOS } from "../content";
import { count } from "../count";
import { DiscoveryPack, fruitColour, KannadaName, LoadState, Picture, Quantity, ReviewList, SugarNote, Thumb, WhatsApp } from "../parts";
import { useReviews } from "../reviews";
import { Link, movedInside } from "../router";
import { usePageTitle } from "../head";
import { packCount, useShop } from "../shop";
import { NotFound } from "./NotFound";

function Gallery({ slug }: { slug: string }) {
  const photos = PHOTOS[slug]?.photos ?? [];
  const [shown, setShown] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const [zoomed, setZoomed] = useState(false); // the large photo loads when asked for
  const photo = photos[shown];
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Start in the middle of the large photo.
    const el = area.current;
    if (zoomed && el) el.scrollTo((el.scrollWidth - el.clientWidth) / 2, (el.scrollHeight - el.clientHeight) / 2);
  }, [zoomed]);
  if (!photo) return null;
  return (
    <div className={`gallery ${fruitColour(slug)}`}>
      <button
        type="button"
        className="gallery-main"
        onClick={() => {
          dialog.current?.showModal();
          setZoomed(true);
        }}
      >
        <Picture key={photo.file} photo={photo} sizes="(min-width: 860px) 520px, 90vw" eager behind={movedInside || shown > 0} />
        <span className="gallery-zoom">Look closer</span>
      </button>
      {photos.length > 1 && (
        <div className="gallery-list" role="group" aria-label="Photos">
          {photos.map((p, i) => (
            <button key={p.file} type="button" aria-pressed={i === shown} aria-label={p.alt} onClick={() => setShown(i)}>
              <Picture photo={p} sizes="90px" decorative />
            </button>
          ))}
        </div>
      )}
      <dialog
        ref={dialog}
        className={`zoom ${fruitColour(slug)}`}
        aria-label="Photo, larger"
        onClose={() => setZoomed(false)}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <button type="button" className="btn btn-small" onClick={() => dialog.current?.close()}>
          Close
        </button>
        <div ref={area} className="zoom-photo" tabIndex={0} role="group" aria-label="Scroll to look around">
          {zoomed && <Picture photo={photo} sizes="1400px" />}
        </div>
      </dialog>
    </div>
  );
}

/** What this will cost delivered, before the cart is opened. */
function WithDelivery({ variant }: Pack) {
  const { catalogue, quote, cart } = useShop();
  if (!catalogue || !quote || !variant.inStock) return null;
  const { deliveryFeePaise, freeFromPacks } = catalogue.delivery;
  if ((cart[variant.sku] ?? 0) > 0) {
    return (
      <p className="with-delivery" aria-live="polite">
        <strong className="num">{`Your order: ${packCount(quote.packs)}, ${formatRupees(quote.totalPaise)}`}</strong>{" "}
        <span>{`${quote.delivery.kind === "free" ? "with free delivery." : "with delivery."} ${quote.nudge}`}</span>
      </p>
    );
  }
  return (
    <p className="with-delivery">
      <strong className="num">{formatRupees(variant.pricePaise + deliveryFeePaise)}</strong> for one pack with delivery. Order {freeFromPacks} packs or more, any fruit, and delivery is free.
    </p>
  );
}

export function ProductPage({ slug }: { slug: string }) {
  const { catalogue, packs } = useShop();
  const reviews = useReviews().filter((r) => r.slug === slug);
  const pack = packs.find((p) => p.product.slug === slug);
  usePageTitle(pack ? `${pack.product.name}, ${pack.variant.packLabel} | ${BRAND}` : catalogue ? `Page not found | ${BRAND}` : BRAND, catalogue);
  useEffect(() => {
    if (pack) count("fruit");
  }, [pack]);
  if (!catalogue) {
    return (
      <main className="page wrap">
        <LoadState />
      </main>
    );
  }
  if (!pack) return <NotFound />;
  const { product, variant } = pack;
  const others = packs.filter((p) => p !== pack);
  return (
    <main className="page wrap">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link href="/#fruits">All fruits</Link>
      </nav>
      <article className="product" aria-label={product.name}>
        <Gallery slug={slug} />
        <div className="product-text">
          <h1>{product.name}</h1>
          <KannadaName slug={slug} />
          <p className="lede">{product.shortDescription}</p>
          <p className="product-price num">
            <strong>{formatRupees(variant.pricePaise)}</strong> for {variant.packLabel}
          </p>
          <p>
            <SugarNote product={product} />
          </p>
          <div className="product-buy">
            <Quantity product={product} variant={variant} />
            <WithDelivery product={product} variant={variant} />
          </div>
          <p>
            <WhatsApp text={`Hello Shree Products, I have a question about ${product.name}.`}>Ask about this fruit on WhatsApp</WhatsApp>
          </p>
        </div>
      </article>

      <section className="split product-more" aria-labelledby="pack-title">
        <h2 id="pack-title">On the pack</h2>
        <dl className="facts">
          <div>
            <dt>Ingredients</dt>
            <dd>{product.ingredients}</dd>
          </div>
          <div>
            <dt>Net weight</dt>
            <dd className="num">{variant.packLabel}</dd>
          </div>
          <div>
            <dt>How to enjoy it</dt>
            <dd>{product.howToEnjoy}</dd>
          </div>
          <div>
            <dt>Storage and shelf life</dt>
            <dd>{product.storageNote}</dd>
          </div>
          <div>
            <dt>Delivery</dt>
            <dd>
              By India Post, anywhere in India. <Link href="/shipping">About delivery</Link>
            </dd>
          </div>
          <div>
            <dt>FSSAI No.</dt>
            <dd className="num">{FSSAI}</dd>
          </div>
        </dl>
      </section>

      {reviews.length > 0 && (
        <section className="split product-more" aria-labelledby="reviews-title">
          <h2 id="reviews-title">Reviews</h2>
          <ReviewList reviews={reviews} showFruit={false} />
        </section>
      )}

      <section className="others" aria-labelledby="others-title">
        <h2 id="others-title">The other fruits</h2>
        <ul>
          {others.map(({ product: p, variant: v }) => (
            <li key={v.sku}>
              <Link href={`/fruit/${p.slug}`}>
                <Thumb slug={p.slug} />
                <span>
                  <strong>{p.shortName}</strong>
                  <br />
                  <span className="num">{v.inStock ? `${formatRupees(v.pricePaise)} for ${v.packLabel}` : "Out of stock"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <DiscoveryPack />
    </main>
  );
}
