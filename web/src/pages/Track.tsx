import { useRef, useState, type FormEvent } from "react";
import { PAGES, PHONE_DISPLAY } from "../../../shared/facts";
import type { OrderStatus, TrackStep } from "../../../shared/orders";
import { formatRupees } from "../../../shared/pricing";
import { ApiError, cancelOrder, sendReview, trackOrder, type Tracking } from "../api";
import { MESSAGES } from "../content";
import { OrderCode, OrderLines, Problem, WhatsApp } from "../parts";
import { shrinkPhoto } from "../photo";
import { usePageTitle } from "../router";

const STEP_TEXT: Record<TrackStep, string> = {
  placed: "Order placed",
  confirmed: "Confirmed by us",
  paid: "Paid",
  processing: "Being packed in Honnavar",
  shipped: "Sent by India Post",
  delivered: "Delivered",
};
const NOW: Record<OrderStatus, [title: string, text: string]> = {
  pending: ["Waiting for us to confirm", "We have your order and will confirm it on WhatsApp."],
  paid: ["Paid", "We have your payment. Packing is next."],
  processing: ["Being packed", "We are packing your fruit."],
  shipped: ["On its way", "Your parcel is with India Post."],
  delivered: ["Delivered", "Your parcel has been delivered."],
  cancelled: ["Cancelled", "This order was cancelled."],
  refunded: ["Refunded", "This order was refunded."],
};
const AWAITING_PAYMENT: [string, string] = ["Confirmed, waiting for payment", "We have confirmed your order. Pay by UPI with the details we send on WhatsApp."];

const when = (at: string) => new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const reason = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong. Please try again.");

export function TrackPage({ code: given }: { code?: string }) {
  usePageTitle(PAGES["/track"]!.title);
  const [code, setCode] = useState(() => given ?? new URLSearchParams(location.search).get("order") ?? "");
  const [phone, setPhone] = useState("");
  const [found, setFound] = useState<Tracking | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const find = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      setFound(await trackOrder(code, phone));
    } catch (error) {
      setFound(null);
      setProblem(reason(error));
    }
    setBusy(false);
  };

  return (
    <main className="page wrap">
      <h1>Track your order</h1>
      <div className="two">
        <div>
          <form className="fields" onSubmit={(e) => void find(e)}>
            <div className="field">
              <label htmlFor="t-code">Order number</label>
              <input
                id="t-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                aria-describedby="t-code-help"
                autoCapitalize="characters"
                autoComplete="off"
                required
                maxLength={20}
              />
              <p id="t-code-help" className="hint">
                It looks like SP-1225-ABCD.
              </p>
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
          <div className="faq lost">
            <details>
              <summary>I can't find my order number</summary>
              <p>
                It is on the page you saw after ordering, and in the WhatsApp message if you sent us one. If you have neither,{" "}
                <WhatsApp text={MESSAGES.lost}>message us on WhatsApp</WhatsApp> from the number you ordered with and we will find it.
              </p>
            </details>
          </div>
        </div>
        {found && <Status key={found.order.code} found={found} phone={phone} update={setFound} />}
      </div>
    </main>
  );
}

function Status({ found, phone, update }: { found: Tracking; phone: string; update: (t: Tracking) => void }) {
  const { order } = found;
  // The mobile number that found this order, even if the form is changed later.
  const [usedPhone] = useState(phone);
  const [refused, setRefused] = useState("");
  const [title, text] = order.status === "pending" && found.confirmed ? AWAITING_PAYMENT : NOW[order.status];
  return (
    <section className="panel" aria-label="Order status">
      <OrderCode code={order.code} />
      <div aria-live="polite">
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
      {found.closedAt === null && (
        <ol className="track">
          {found.steps.map((step) => (
            <li key={step.step} className={step.done ? "done" : ""}>
              <strong>{STEP_TEXT[step.step]}</strong>
              {step.at && <span className="muted num">{when(step.at)}</span>}
              {!step.done && <span className="sr">Not yet</span>}
            </li>
          ))}
        </ol>
      )}
      {found.trackingNumber && (
        <p>
          India Post tracking number <strong className="num">{found.trackingNumber}</strong>
          <br />
          <a href="https://www.indiapost.gov.in/" target="_blank" rel="noopener">
            Follow it on the India Post website
          </a>
        </p>
      )}
      <OrderLines lines={order.lines}>
        <li className="strong">
          <span>Total {order.deliveryPaise > 0 ? "with delivery" : "with free delivery"}</span>
          <span className="num">{formatRupees(order.totalPaise)}</span>
        </li>
      </OrderLines>
      <p className="muted">
        Going to {found.city}, {found.pincode}
      </p>
      {(order.status === "pending" || order.status === "paid" || order.status === "processing") && (
        <p>
          <WhatsApp text={`Hello Shree Products, please change my order ${order.code}.\nNew address:\nNew mobile number:`}>Change the address or phone number</WhatsApp>
        </p>
      )}
      {found.canCancel && <Cancel code={order.code} phone={usedPhone} update={update} refused={setRefused} />}
      <Problem>{refused}</Problem>
      {found.reviewable.length > 0 && <Reviews found={found} phone={usedPhone} update={update} />}
      <p>
        Something wrong? <WhatsApp text={`Hello Shree Products, I have a question about order ${order.code}.`}>WhatsApp <span className="nowrap">{PHONE_DISPLAY}</span></WhatsApp>
      </p>
    </section>
  );
}

function Cancel({ code, phone, update, refused }: { code: string; phone: string; update: (t: Tracking) => void; refused: (why: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const keep = useRef<HTMLButtonElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  // Focus moves to the safe answer, so pressing Enter twice cannot cancel an order.
  const ask = (open: boolean) => {
    setAsking(open);
    requestAnimationFrame(() => (open ? keep : start).current?.focus());
  };
  const cancel = async () => {
    setBusy(true);
    setProblem("");
    try {
      update(await cancelOrder(code, phone));
    } catch (error) {
      setBusy(false);
      if (!(error instanceof ApiError && error.status === 409)) return setProblem(reason(error));
      // We confirmed it a moment ago: say so, and show where it is now.
      refused(error.message);
      await trackOrder(code, phone).then(update, () => undefined);
    }
  };
  return (
    <div className="cancel">
      {asking ? (
        <>
          <p id="cancel-ask">
            <strong>Cancel order {code}?</strong> You have not paid, so nothing needs refunding.
          </p>
          <div className="actions">
            <button type="button" className="btn btn-small" disabled={busy} onClick={() => void cancel()}>
              {busy ? "Cancelling…" : "Yes, cancel it"}
            </button>
            <button ref={keep} type="button" className="text-link" aria-describedby="cancel-ask" disabled={busy} onClick={() => ask(false)}>
              Keep my order
            </button>
          </div>
        </>
      ) : (
        <button ref={start} type="button" className="btn btn-small btn-line" onClick={() => ask(true)}>
          Cancel this order
        </button>
      )}
      <Problem>{problem}</Problem>
    </div>
  );
}

function Reviews({ found, phone, update }: { found: Tracking; phone: string; update: (t: Tracking) => void }) {
  const left = found.reviewable.filter((p) => !p.reviewed);
  const [slug, setSlug] = useState(left[0]?.slug ?? "");
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [firstName, setFirstName] = useState("");
  const [photo, setPhoto] = useState("");
  const [opening, setOpening] = useState(false);
  const add = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  const [thanks, setThanks] = useState("");
  const [busy, setBusy] = useState(false);
  const current = left.find((p) => p.slug === slug) ?? left[0];

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem("");
    setOpening(true);
    try {
      setPhoto(await shrinkPhoto(file));
    } catch {
      setProblem("This photo could not be opened. Please try another one, or a screenshot of it.");
    }
    setOpening(false);
  };
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !current) return;
    if (rating === 0) return setProblem("Choose 1 to 5 stars.");
    setBusy(true);
    setProblem("");
    try {
      update(await sendReview({ code: found.order.code, phone, slug: current.slug, rating, text, firstName, ...(photo && { photo: photo.split(",")[1] }) }));
      setThanks(`Thank you. Your review of ${current.name} will show after we have checked it.`);
      setRating(0);
      setText("");
      setPhoto("");
    } catch (error) {
      setProblem(reason(error));
    }
    setBusy(false);
  };
  return (
    <div className="review-form">
      <h3>How was the fruit?</h3>
      <p role="status">{thanks}</p>
      {current && (
        <form className="fields" onSubmit={(e) => void send(e)}>
          <div className="field">
            <label htmlFor="r-fruit">Fruit</label>
            <select id="r-fruit" value={current.slug} onChange={(e) => setSlug(e.target.value)}>
              {left.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <fieldset className="rate">
            <legend>Stars</legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className={n <= rating ? "on" : ""}>
                <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} />
                <span className="sr">
                  {n} {n === 1 ? "star" : "stars"}
                </span>
              </label>
            ))}
          </fieldset>
          <div className="field">
            <label htmlFor="r-text">Your review (optional)</label>
            <textarea id="r-text" rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="field">
            <p id="r-photo-hint" className="hint">
              You can add one photo of the fruit. Please leave out faces and addresses.
            </p>
            <div className="add-photo">
              {photo && <img src={photo} alt="The photo you chose" width={88} height={88} />}
              <label className="btn btn-small btn-line">
                {opening ? "Opening…" : photo ? "Change the photo" : "Add a photo"}
                <input
                  ref={add}
                  type="file"
                  className="sr"
                  accept="image/*"
                  aria-describedby="r-photo-hint"
                  onChange={(e) => {
                    void choose(e.target.files?.[0]);
                    e.target.value = ""; // so the same photo can be chosen again
                  }}
                />
              </label>
              {photo && (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    setPhoto("");
                    add.current?.focus();
                  }}
                >
                  Remove photo
                </button>
              )}
            </div>
          </div>
          <div className="field">
            <label htmlFor="r-name">First name, shown with your review</label>
            <input id="r-name" value={firstName} maxLength={40} required autoComplete="given-name" onChange={(e) => setFirstName(e.target.value)} />
          </div>
          <Problem>{problem}</Problem>
          <button type="submit" className="btn btn-small" disabled={busy || opening}>
            {busy ? "Sending…" : "Send review"}
          </button>
        </form>
      )}
    </div>
  );
}
