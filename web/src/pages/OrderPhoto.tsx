import { useState } from "react";
import { BRAND } from "../../../shared/facts";
import { Link } from "../router";
import { usePageTitle } from "../head";

/** The photo of an order, opened from the link in our WhatsApp message. */
export function OrderPhotoPage({ token }: { token: string }) {
  usePageTitle(`Your order | ${BRAND}`);
  const [gone, setGone] = useState(false);
  return (
    <main className="page wrap narrow">
      <h1>Your order</h1>
      {gone ? (
        <p className="lede">This photo is no longer here.</p>
      ) : (
        <>
          <p className="lede">A photo from us in Honnavar.</p>
          <img className="order-photo" src={`/photo/${token}.jpg`} alt="Your order" onError={() => setGone(true)} />
        </>
      )}
      <p>
        <Link className="btn" href="/track">
          Track your order
        </Link>
      </p>
    </main>
  );
}
