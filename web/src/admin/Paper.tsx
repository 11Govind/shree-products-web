// Two things to print: a label for the parcel, and a bill to put inside.
import { ADDRESS, BRAND, FSSAI, MAKER, PHONE_DISPLAY } from "../../../shared/facts";
import { paymentName } from "../../../shared/orders";
import { formatRupees } from "../../../shared/pricing";
import { OrderLines } from "../parts";
import { Link } from "../router";
import { count, day, useLoaded, Waiting, type SignedOut } from "./common";
import type { OrderDetail } from "./Order";

export function Paper({ code, kind, signedOut }: { code: string; kind: "label" | "bill"; signedOut: SignedOut }) {
  const { data: o, problem, retry } = useLoaded<OrderDetail>(`/api/admin/orders/${code}`, signedOut);
  const packs = o?.lines.reduce((sum, l) => sum + l.quantity, 0) ?? 0;
  const to = o && !o.detailsRemovedAt && (
    <address>
      <strong>{o.name}</strong>
      <span>{o.addressLine1}</span>
      {o.addressLine2 && <span>{o.addressLine2}</span>}
      <span>
        {o.city}, {o.state}
      </span>
      <strong className="num">PIN {o.pincode}</strong>
      <span className="num">Phone +91 {o.phone}</span>
    </address>
  );
  const from = (
    <address>
      <strong>{MAKER}</strong>
      {ADDRESS.map((line) => (
        <span key={line}>{line}</span>
      ))}
      <span className="num">Phone {PHONE_DISPLAY}</span>
    </address>
  );
  return (
    <main className="ad-page ad-paper-page">
      <p className="ad-buttons ad-noprint">
        <Link className="ad-btn" href={`/admin/orders/${code}`}>
          Back to the order
        </Link>
        <button type="button" className="ad-btn" disabled={!o} onClick={() => window.print()}>
          Print
        </button>
      </p>
      {!o && <Waiting problem={problem} retry={retry} />}
      {o && kind === "label" && (
        <article className="ad-paper ad-label">
          <h1>To</h1>
          {to || <p>The customer details of this order were removed.</p>}
          <h2>From</h2>
          {from}
          <p className="num">
            Order {o.code}, {count(packs, "pack")}
          </p>
        </article>
      )}
      {o && kind === "bill" && (
        <article className="ad-paper">
          <h1>{BRAND}</h1>
          {from}
          <p className="num">FSSAI {FSSAI}</p>
          <h2 className="num">Bill for order {o.code}</h2>
          <p>Placed on {day(o.createdAt)}</p>
          {to}
          <OrderLines lines={o.lines}>
            <li>
              <span>Delivery</span>
              <span className="num">{o.deliveryPaise > 0 ? formatRupees(o.deliveryPaise) : "Free"}</span>
            </li>
            <li className="strong">
              <span>Total, {count(packs, "pack")}</span>
              <span className="num">{formatRupees(o.totalPaise)}</span>
            </li>
            {o.refundPaise && (
              <li>
                <span>Sent back</span>
                <span className="num">−{formatRupees(o.refundPaise)}</span>
              </li>
            )}
          </OrderLines>
          <p>
            <strong>{o.paidAt ? "Paid" : "Not paid"}</strong>
            {o.paidAt && ` on ${day(o.paidAt)}`}
            {o.paidAt && o.paymentReference && `, reference ${o.paymentReference}`}
          </p>
          {o.refundedAt && (
            <p>
              <strong>{paymentName(o)}</strong> on {day(o.refundedAt)}
            </p>
          )}
        </article>
      )}
    </main>
  );
}
