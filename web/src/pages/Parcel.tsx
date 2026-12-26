import { useState } from "react";
import { BRAND } from "../../../shared/facts";
import { Link, usePageTitle } from "../router";

/** The photo of a packed parcel, opened from the link in our WhatsApp message. */
export function ParcelPage({ token }: { token: string }) {
  usePageTitle(`Your parcel | ${BRAND}`);
  const [gone, setGone] = useState(false);
  return (
    <main className="page wrap narrow">
      <h1>Your parcel</h1>
      {gone ? (
        <p className="lede">This photo is no longer here.</p>
      ) : (
        <>
          <p className="lede">Packed for you in Honnavar.</p>
          <img className="parcel-photo" src={`/parcel/${token}.jpg`} alt="Your packed parcel" onError={() => setGone(true)} />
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
