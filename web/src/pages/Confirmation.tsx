import { useState } from "react";
import { BRAND } from "../../../shared/facts";
import { greetingName, whatsappOrderText } from "../../../shared/orders";
import { formatRupees } from "../../../shared/pricing";
import { loadLastOrder, type LastOrder } from "../orderStorage";
import { CopyText, OrderLines, WhatsApp } from "../parts";
import { Link } from "../router";
import { usePageTitle } from "../head";
import { TrackPage } from "./Track";

export function ConfirmationPage({ code }: { code: string }) {
  const [last] = useState(() => loadLastOrder(code));
  return last ? <ThankYou {...last} /> : <TrackPage code={code} />;
}

function ThankYou({ receipt, customer }: LastOrder) {
  usePageTitle(`Order ${receipt.code} | ${BRAND}`);
  return (
    <main className="page wrap">
      <h1>Thank you, {greetingName(customer.name)}.</h1>
      <p className="lede">Your order is placed. Send it to us on WhatsApp too, so we can confirm it quickly.</p>
      <p className="order-number">
        Order number <CopyText text={receipt.code} name="order number" />
      </p>
      <p className="muted">Keep this number. You need it, with your mobile number, to track or cancel the order.</p>
      <div className="actions">
        <WhatsApp className="btn" text={whatsappOrderText(receipt, customer)}>
          Send order on WhatsApp
        </WhatsApp>
        <Link className="text-link" href={`/track?order=${receipt.code}`}>
          Track or cancel this order
        </Link>
      </div>
      <div className="two confirm">
        <section>
          <h2 className="h-small">What happens next</h2>
          <ol className="next">
            <li>We confirm your order on WhatsApp. Until then you can cancel it on the tracking page.</li>
            <li>You pay by UPI.</li>
            <li>We pack your fruit in Honnavar and send it by India Post.</li>
            <li>You get the India Post tracking number to follow the parcel.</li>
          </ol>
        </section>
        <aside className="panel" aria-label="Order details">
          <OrderLines lines={receipt.lines}>
            <li>
              <span>Delivery by India Post</span>
              <span className="num">{receipt.deliveryPaise > 0 ? formatRupees(receipt.deliveryPaise) : "Free"}</span>
            </li>
            <li className="strong">
              <span>To pay by UPI</span>
              <span className="num">{formatRupees(receipt.totalPaise)}</span>
            </li>
          </OrderLines>
          <p>
            <strong>Delivering to</strong>
            <br />
            {[customer.name, customer.addressLine1, customer.addressLine2, customer.city, customer.state, customer.pincode].filter(Boolean).join(", ")}
          </p>
        </aside>
      </div>
    </main>
  );
}
