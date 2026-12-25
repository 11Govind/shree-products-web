import { useState, type FormEvent } from "react";
import { STATUS_LABEL, type OrderStatus } from "../../../shared/orders";
import { formatRupees } from "../../../shared/pricing";
import { ApiError, trackOrder, type Tracking } from "../api";
import { PHONE_DISPLAY } from "../content";
import { Problem, WhatsApp } from "../parts";
import { usePageTitle } from "../router";
import { packCount } from "../shop";

const STEP_TEXT: Partial<Record<OrderStatus, string>> = {
  pending: "Order placed",
  paid: "Paid",
  processing: "Being packed in Honnavar",
  shipped: "Sent by India Post",
  delivered: "Delivered",
};
const NOW_TEXT: Record<OrderStatus, string> = {
  pending: "We have your order and will confirm it on WhatsApp.",
  paid: "Payment received. Packing is next.",
  processing: "We are packing your fruit.",
  shipped: "On its way with India Post.",
  delivered: "Your parcel has been delivered.",
  cancelled: "This order was cancelled.",
  refunded: "This order was refunded.",
};

const when = (at: string) => new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function TrackPage({ code: given = "" }: { code?: string }) {
  usePageTitle("Track your order | Shree Phalamrtha");
  const [code, setCode] = useState(given);
  const [phone, setPhone] = useState("");
  const [found, setFound] = useState<Tracking | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const find = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      setFound(await trackOrder(code, phone));
    } catch (error) {
      setFound(null);
      setProblem(error instanceof ApiError ? error.message : "Something went wrong. Please try again.");
    }
    setBusy(false);
  };

  return (
    <main className="page wrap">
      <h1>Track your order</h1>
      <div className="two">
        <form className="fields" onSubmit={(e) => void find(e)}>
          <div className="field">
            <label htmlFor="t-code">Order number</label>
            <input id="t-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="SP-1225-ABCD" autoCapitalize="characters" autoComplete="off" required maxLength={20} />
          </div>
          <div className="field">
            <label htmlFor="t-phone">Mobile number used for the order</label>
            <input id="t-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel-national" required maxLength={16} />
          </div>
          <Problem>{problem}</Problem>
          <button type="submit" className="btn" disabled={busy}>
            {busy ? "Looking…" : "Find my order"}
          </button>
        </form>
        {found && (
          <section className="panel" aria-live="polite" aria-label="Order status">
            <p className="muted num">
              {found.order.code} · {packCount(found.order.lines.reduce((n, l) => n + l.quantity, 0))} · {formatRupees(found.order.totalPaise)}
            </p>
            <h2>{found.order.status === "pending" ? "Order placed" : STATUS_LABEL[found.order.status]}</h2>
            <p>{NOW_TEXT[found.order.status]}</p>
            {found.closedAt === null && (
              <ol className="track">
                {found.steps.map((step) => (
                  <li key={step.status} className={step.done ? "done" : ""}>
                    <strong>{STEP_TEXT[step.status]}</strong>
                    {step.at && <span className="muted num">{when(step.at)}</span>}
                    {!step.done && <span className="sr">Not yet</span>}
                  </li>
                ))}
              </ol>
            )}
            {found.trackingNumber && (
              <p>
                India Post tracking no. <strong className="num">{found.trackingNumber}</strong>
                <br />
                <a className="text-link" href="https://www.indiapost.gov.in/" target="_blank" rel="noopener">
                  Open India Post
                </a>
              </p>
            )}
            <p className="muted">
              Going to {found.city}, {found.pincode}
            </p>
            <WhatsApp className="text-link" text={`Hello Shree Products, I have a question about order ${found.order.code}.`}>
              Something wrong? WhatsApp {PHONE_DISPLAY}
            </WhatsApp>
          </section>
        )}
      </div>
    </main>
  );
}
