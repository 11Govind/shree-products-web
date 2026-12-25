import { useState } from "react";
import { whatsappOrderText } from "../../../shared/orders";
import { formatRupees } from "../../../shared/pricing";
import { loadLastOrder } from "../orderStorage";
import { WhatsApp } from "../parts";
import { Link } from "../router";
import { TrackPage } from "./Track";

export function ConfirmationPage({ code }: { code: string }) {
  const [last] = useState(() => loadLastOrder(code));
  if (!last) return <TrackPage code={code} />;
  const { receipt, customer } = last;
  return (
    <main className="page wrap">
      <p className="tick" aria-hidden="true">
        ✓
      </p>
      <h1>Thank you, {customer.name.split(" ")[0]}.</h1>
      <p className="lede">We have your order. Send it to us on WhatsApp too, and we can confirm it faster.</p>
      <p className="order-code">
        Order <strong className="num">{receipt.code}</strong>
      </p>
      <div className="close-actions">
        <WhatsApp className="btn" text={whatsappOrderText(receipt, customer)}>
          Send order on WhatsApp
        </WhatsApp>
        <Link className="text-link" href="/track">
          Track this order
        </Link>
      </div>
      <div className="two confirm">
        <section>
          <h2 className="h-small">What happens next</h2>
          <ol className="next">
            <li>We confirm your order on WhatsApp, and you pay by UPI.</li>
            <li>We pack your fruit in Honnavar and send it by India Post.</li>
            <li>You get the India Post tracking number to follow the parcel.</li>
          </ol>
        </section>
        <aside className="panel" aria-label="Order details">
          <ul className="summary-lines">
            {receipt.lines.map((line) => (
              <li key={line.sku}>
                <span>
                  {line.quantity} × {line.name}, {line.packLabel}
                </span>
                <span className="num">{formatRupees(line.unitPricePaise * line.quantity)}</span>
              </li>
            ))}
            <li>
              <span>Delivery by India Post</span>
              <span className="num">{receipt.deliveryPaise > 0 ? formatRupees(receipt.deliveryPaise) : "Free"}</span>
            </li>
            <li className="strong">
              <span>To pay by UPI</span>
              <span className="num">{formatRupees(receipt.totalPaise)}</span>
            </li>
          </ul>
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
