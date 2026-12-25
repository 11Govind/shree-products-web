import { formatRupees } from "../../../shared/pricing";
import { FSSAI } from "../content";
import { FruitPhoto, fruitColour, isPackPhoto, LoadState, Quantity, VegMark, WhatsApp } from "../parts";
import { Link } from "../router";
import { useShop } from "../shop";
import { PackFacts } from "./Home";
import { NotFound } from "./NotFound";

export function ProductPage({ slug }: { slug: string }) {
  const { catalogue, packs } = useShop();
  if (!catalogue) {
    return (
      <main className="page wrap">
        <LoadState />
      </main>
    );
  }
  const pack = packs.find((p) => p.product.slug === slug);
  if (!pack) return <NotFound />;
  const { product, variant } = pack;
  const others = packs.filter((p) => p !== pack);
  return (
    <main className="wrap page">
      <p className="crumb">
        <Link href="/#fruits">← All fruits</Link>
      </p>
      <article className={`product ${fruitColour(slug)}`}>
        <div className={`fruit-photo window${isPackPhoto(slug) ? " fruit-pack" : ""}`}>
          <FruitPhoto slug={slug} sizes="(min-width: 860px) 52vw, 100vw" eager />
          <VegMark />
        </div>
        <div className="product-label">
          {product.nothingAdded && <p className="tag">Nothing added</p>}
          <h1>{product.name}</h1>
          <p className="fruit-desc">{product.shortDescription}</p>
          <p className="product-price num">
            {formatRupees(variant.pricePaise)} <span>{variant.packLabel} pack</span>
          </p>
          <div className="fruit-buy">
            <Quantity product={product} variant={variant} />
            <WhatsApp className="text-link" text={`Hello Shree Products, I have a question about ${product.name}.`}>
              Ask about this fruit
            </WhatsApp>
          </div>
          <p className="note">
            Order {catalogue.delivery.freeFromPacks} or more packs, any fruit, and delivery is free. Otherwise{" "}
            {formatRupees(catalogue.delivery.deliveryFeePaise)} by India Post.
          </p>
        </div>
      </article>

      <section className={`product-more ${fruitColour(slug)}`}>
        <div>
          <h2>On the pack</h2>
          <PackFacts product={product} packLabel={variant.packLabel} price={formatRupees(variant.pricePaise)} />
          <dl className="contents facts">
            <div>
              <dt>Ingredients</dt>
              <dd>{product.ingredients}</dd>
            </div>
            <div>
              <dt>FSSAI No.</dt>
              <dd className="num">{FSSAI}</dd>
            </div>
          </dl>
        </div>
        <div className="faq">
          <details open>
            <summary>How to enjoy it</summary>
            <p>{product.howToEnjoy}</p>
          </details>
          <details open>
            <summary>Storage and shelf life</summary>
            <p>{product.storageNote}</p>
          </details>
          <details open>
            <summary>Delivery</summary>
            <p>Sent by India Post to any address in India.</p>
          </details>
        </div>
      </section>

      <section className="others" aria-labelledby="others-title">
        <h2 id="others-title">The other fruits</h2>
        <ul className="other-list">
          {others.map(({ product: p, variant: v }) => (
            <li key={v.sku}>
              <Link href={`/fruit/${p.slug}`}>
                <span className={`thumb${isPackPhoto(p.slug) ? " thumb-pack" : ""}`}>
                  <FruitPhoto slug={p.slug} sizes="(min-width: 860px) 30vw, 45vw" thumb />
                </span>
                <strong>{p.shortName}</strong>
                <span className="num">{v.inStock ? `${formatRupees(v.pricePaise)} · ${v.packLabel}` : "Sold out for now"}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
