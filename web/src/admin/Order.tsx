// One order: what was bought, who by, and what to do next.
import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { ADDRESS_OPEN, JOB_LABEL, jobOf, NEXT_STATUSES, STATUS_LABEL, waLink, type OrderLine, type OrderStatus } from "../../../shared/orders";
import { formatRupees } from "../../../shared/pricing";
import { api, ApiError, PHOTO_TIMEOUT_MS } from "../api";
import { OrderLines, PhotoPicker, Problem } from "../parts";
import { copyPicture } from "../photo";
import { Link } from "../router";
import { CopyButton, count, day, reason, Waiting, when, type SignedOut } from "./common";
import { EditCustomer } from "./EditCustomer";
import { MESSAGES, messagesFor, messageText } from "./messages";
import { ParcelBadge, PaymentBadge, type OrderSummary } from "./Orders";

export interface OrderDetail extends Omit<OrderSummary, "packs" | "confirmed" | "since"> {
  confirmedAt: string | null;
  paidAt: string | null;
  refundedAt: string | null;
  refundReason: string | null;
  refundReference: string | null;
  detailsRemovedAt: string | null;
  orderPhoto: string | null;
  addressLine1: string;
  addressLine2: string;
  state: string;
  pincode: string;
  subtotalPaise: number;
  deliveryPaise: number;
  paymentReference: string | null;
  trackingNumber: string | null;
  adminNote: string;
  source: string | null;
  lines: OrderLine[];
  history: Array<{ from: OrderStatus | null; to: OrderStatus; note: string; actor: string; at: string }>;
  /** Everything this phone number has ordered, this order included. */
  customer: { orders: number; paid: number; spentPaise: number; lastOther: string | null } | null;
  sameReference: string[];
}

const ACTION: Record<OrderStatus, string> = {
  pending: "Move back to new",
  paid: "Mark as paid",
  processing: "Start packing",
  shipped: "Mark as shipped",
  delivered: "Mark as delivered",
  cancelled: "Cancel order",
  refunded: "Record a refund",
};
const MOVED: Record<OrderStatus, string> = { pending: "waiting for payment again", paid: "paid", processing: "being packed", shipped: "shipped", delivered: "delivered", cancelled: "cancelled", refunded: "refunded" };
const RANK: Partial<Record<OrderStatus, number>> = { pending: 0, paid: 1, processing: 2, shipped: 3, delivered: 4 };

/** The details the owner can type, as they are saved. */
const savedDetails = (o: OrderDetail) => ({ paymentReference: o.paymentReference ?? "", trackingNumber: o.trackingNumber ?? "", adminNote: o.adminNote });
type Details = ReturnType<typeof savedDetails>;

/** The steps of the order with the day each was reached. */
function Timeline({ order: o }: { order: OrderDetail }) {
  const packing = o.history.find((h) => h.to === "processing" && h.from !== "processing")?.at ?? null;
  // A refunded order had come as far as the step it was refunded at.
  const at = o.status === "refunded" ? o.history.find((h) => h.to === "refunded")?.from : o.status;
  const reached = (at && RANK[at]) ?? 0;
  const steps: Array<[name: string, at: string | null, done: boolean]> = [
    ["Placed", o.createdAt, true],
    ["Confirmed", o.confirmedAt, o.confirmedAt !== null],
    ["Paid", o.paidAt, o.paidAt !== null],
    ["Packing", reached >= 2 ? packing : null, reached >= 2],
    ["Shipped", o.shippedAt, reached >= 3],
    ["Delivered", o.deliveredAt, reached >= 4],
  ];
  const ended = o.status === "cancelled" || o.status === "refunded";
  const shown = ended ? steps.filter(([, , done]) => done) : steps;
  if (o.status === "cancelled") shown.push(["Cancelled", o.history.find((h) => h.to === "cancelled")?.at ?? null, true]);
  if (o.status === "refunded") shown.push([(o.refundPaise ?? 0) < o.totalPaise ? "Part refunded" : "Refunded", o.refundedAt, true]);
  return (
    <ol className="ad-steps">
      {shown.map(([name, at, done]) => (
        <li key={name} className={done ? "done" : undefined}>
          <strong>{name}</strong>
          <span className="muted num">{at ? day(at) : done ? "Skipped" : "Not yet"}</span>
        </li>
      ))}
    </ol>
  );
}

function PastOrders({ order: { customer, phone } }: { order: OrderDetail }) {
  if (!customer) return null;
  if (customer.orders < 2 || !customer.lastOther) return <p className="muted">First order from this number.</p>;
  return (
    <p>
      <Link href={`/admin/orders?q=${phone}`}>{count(customer.orders, "order")} from this number</Link>
      <br />
      <span className="muted">
        {customer.paid > 0 ? `${customer.paid} paid, ${formatRupees(customer.spentPaise)} in all. ` : "None paid yet. "}
        The latest of the others: {day(customer.lastOther)}.
      </span>
    </p>
  );
}

/** A ready-written message that can be changed before WhatsApp opens with it. */
function Message({ order }: { order: OrderDetail }) {
  const id = useId();
  const choices = messagesFor(order);
  const [choice, setChoice] = useState(choices[0]!);
  const [own, setOwn] = useState<string | null>(null);
  const text = own ?? messageText(choice, order, location.origin);
  return (
    <section className="ad-card">
      <h2>WhatsApp message</h2>
      <div className="fields">
        <div className="field">
          <label htmlFor={`${id}m`}>Message</label>
          <select
            id={`${id}m`}
            value={choice}
            onChange={(e) => {
              setChoice(e.target.value as typeof choice);
              setOwn(null);
            }}
          >
            {choices.map((key) => (
              <option key={key} value={key}>
                {MESSAGES[key].label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}t`}>Text, change it if you like</label>
          <textarea id={`${id}t`} rows={4} maxLength={1500} value={text} onChange={(e) => setOwn(e.target.value)} />
        </div>
      </div>
      <div className="ad-buttons">
        <a className="btn btn-small" href={waLink(`91${order.phone}`, text)} target="_blank" rel="noopener">
          Message on WhatsApp
        </a>
        <CopyButton text={text}>Copy text</CopyButton>
      </div>
      <p className="muted">WhatsApp opens with this text. Nothing is sent until you press send there.</p>
    </section>
  );
}

function RefundForm({ totalPaise, busy, onCancel, onRefund }: { totalPaise: number; busy: boolean; onCancel: () => void; onRefund: (refund: { refundPaise: number; refundReason: string; refundReference: string }) => void }) {
  const id = useId();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = new FormData(event.currentTarget);
    onRefund({ refundPaise: Math.round(Number(typed.get("amount")) * 100), refundReason: String(typed.get("reason")), refundReference: String(typed.get("reference")) });
  };
  return (
    <form className="ad-refund fields" onSubmit={submit}>
      <h3>Record a refund</h3>
      <p className="muted">Send the money by UPI yourself first, then record it here.</p>
      <div className="field">
        <label htmlFor={`${id}a`}>Amount sent back, ₹</label>
        <input id={`${id}a`} name="amount" type="number" inputMode="decimal" min={1} max={totalPaise / 100} step={0.01} defaultValue={totalPaise / 100} required autoFocus />
      </div>
      <div className="field">
        <label htmlFor={`${id}r`}>Reason (optional)</label>
        <input id={`${id}r`} name="reason" maxLength={200} placeholder="One pack was damaged" autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor={`${id}u`}>UPI reference (optional)</label>
        <input id={`${id}u`} name="reference" maxLength={60} autoComplete="off" />
      </div>
      <div className="ad-buttons">
        <button type="submit" className="ad-btn ad-danger" disabled={busy}>
          Save the refund
        </button>
        <button type="button" className="ad-btn" onClick={onCancel}>
          Close
        </button>
      </div>
    </form>
  );
}

export function OrderPage({ code, signedOut }: { code: string; signedOut: SignedOut }) {
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [form, setForm] = useState<Details>({ paymentReference: "", trackingNumber: "", adminNote: "" });
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [refunding, setRefunding] = useState(false);

  /**
   * Every order that arrives from the server comes in here. A field that still
   * says what it said in `known` takes the saved text; anything else was typed
   * by the owner and stays. `known` is the form that was sent, or, when nothing
   * typed was sent, the details saved before.
   */
  const show = useCallback((o: OrderDetail, known?: Details) => {
    setOrder(o);
    const saved = savedDetails(o);
    setForm((now) => {
      const keep = (key: keyof Details) => (known && now[key] !== known[key] ? now[key] : saved[key]);
      return { paymentReference: keep("paymentReference"), trackingNumber: keep("trackingNumber"), adminNote: keep("adminNote") };
    });
  }, []);
  const load = useCallback(() => {
    setProblem("");
    api<OrderDetail>(`/api/admin/orders/${code}`).then((o) => show(o), (error: unknown) => {
      if (!signedOut(error)) setProblem(reason(error));
    });
  }, [code, show, signedOut]);
  useEffect(load, [load]);

  const run = async (request: () => Promise<OrderDetail>, message: string) => {
    setBusy(true);
    setProblem("");
    setSaved("");
    try {
      show(await request(), form);
      setSaved(message);
    } catch (error) {
      if (!signedOut(error)) setProblem(reason(error));
    }
    setBusy(false);
  };

  if (!order) return <Waiting problem={problem} retry={load} />;

  /** Only what was changed here is sent, so a second open window never puts old text back. */
  const typed = Object.fromEntries(Object.entries(form).filter(([key, value]) => value !== savedDetails(order)[key as keyof Details]));
  const toStatus = (to: OrderStatus, more: Record<string, unknown> = {}) =>
    api<OrderDetail>(`/api/admin/orders/${code}/status`, { method: "POST", body: { from: order.status, to, totalPaise: order.totalPaise, ...typed, ...more } });
  const move = (to: OrderStatus) => {
    const amount = formatRupees(order.totalPaise);
    if (to === "cancelled" && !window.confirm(`Cancel order ${order.code}? The customer sees this on their tracking page.`)) return;
    if (order.status === "pending" && to === "paid" && !form.paymentReference.trim() && !window.confirm(`Have you seen ${amount} arrive in your UPI app? No payment reference is typed.`)) return;
    if (to === "shipped" && order.status !== "delivered" && !form.trackingNumber.trim() && !window.confirm("No tracking number is typed. Mark as shipped anyway?")) return;
    void run(async () => {
      try {
        return await toStatus(to);
      } catch (error) {
        const others = error instanceof ApiError ? error.fields.paymentReference : undefined;
        if (!others || !window.confirm(`This UPI reference is already on ${others}. Was it one payment for both orders?`)) throw error;
        return toStatus(to, { sameReferenceOk: true });
      }
    }, `Order is now ${MOVED[to]}.`);
  };
  const confirmOrder = () =>
    run(() => api(`/api/admin/orders/${code}/confirm`, { method: "POST", body: { totalPaise: order.totalPaise, ...typed } }), "Order confirmed. Send the customer the UPI details.");
  const removeDetails = () => {
    if (!window.confirm(`Remove the name, phone and address from ${order.code}? This cannot be undone.`)) return;
    void run(() => api(`/api/admin/orders/${code}/remove-details`, { method: "POST", body: {} }), "Customer details removed.");
  };
  const savePhoto = async (photo: string) => {
    if (!photo && !window.confirm("Remove this photo? A link you have already sent will stop working.")) return;
    setBusy(true);
    setProblem("");
    setSaved("");
    try {
      show(await api<OrderDetail>(`/api/admin/orders/${code}/photo`, { method: "PUT", body: { photo: photo.split(",")[1] ?? null }, timeout: PHOTO_TIMEOUT_MS }), savedDetails(order));
      setSaved(photo ? "Photo saved. Message on WhatsApp now includes it." : "Photo removed. Its link no longer works.");
    } catch (error) {
      if (!signedOut(error)) setProblem(reason(error));
    }
    setBusy(false);
  };
  const copyPhoto = async () => {
    setProblem("");
    try {
      await copyPicture(`/photo/${order.orderPhoto}.jpg`);
      setSaved("Photo copied. Click in the WhatsApp chat and paste.");
    } catch {
      setProblem("This browser could not copy the photo. The link in the message still shows it.");
    }
  };
  const isNew = order.status === "pending" && order.confirmedAt === null;
  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(() => api(`/api/admin/orders/${code}`, { method: "PATCH", body: typed }), "Details saved.");
  };
  const next = order.detailsRemovedAt ? [] : NEXT_STATUSES[order.status];
  const canRefund = next.includes("refunded");
  const confirmed = order.confirmedAt !== null;
  const facts = { ...order, confirmed };
  const isBack = (to: OrderStatus) => (RANK[to] ?? 9) < (RANK[order.status] ?? 9);
  const input = (name: "paymentReference" | "trackingNumber", label: string, max: number) => (
    <div className="field">
      <label htmlFor={`a-${name}`}>{label}</label>
      <input id={`a-${name}`} value={form[name]} maxLength={max} autoComplete="off" onChange={(e) => setForm({ ...form, [name]: e.target.value })} />
    </div>
  );

  return (
    <>
      <p className="crumb">
        <Link href="/admin/orders">Back to orders</Link>
      </p>
      <div className="ad-head">
        <h1 className="num">{order.code}</h1>
        <ParcelBadge order={facts} />
        <PaymentBadge order={order} />
        <div className="ad-tools">
          <Link className="ad-btn" href={`/admin/orders/${code}/bill`}>
            Bill
          </Link>
          {!order.detailsRemovedAt && (
            <Link className="ad-btn" href={`/admin/orders/${code}/label`}>
              Address label
            </Link>
          )}
        </div>
      </div>
      <Timeline order={order} />
      <div className="ad-cols">
        <section className="ad-card">
          <h2>Items</h2>
          <OrderLines lines={order.lines}>
            <li>
              <span>Delivery</span>
              <span className="num">{order.deliveryPaise > 0 ? formatRupees(order.deliveryPaise) : "Free"}</span>
            </li>
            <li className="strong">
              <span>Total</span>
              <span className="num">{formatRupees(order.totalPaise)}</span>
            </li>
            {order.refundPaise && (
              <li>
                <span>
                  Sent back
                  {order.refundReason && <span className="muted">{order.refundReason}</span>}
                  {order.refundReference && <span className="muted">UPI reference {order.refundReference}</span>}
                </span>
                <span className="num">−{formatRupees(order.refundPaise)}</span>
              </li>
            )}
          </OrderLines>
        </section>
        <section className="ad-card">
          <h2>Customer</h2>
          {order.detailsRemovedAt ? (
            <p>Name, phone and address were removed on {when(order.detailsRemovedAt)}.</p>
          ) : editing ? (
            <EditCustomer
              order={order}
              signedOut={signedOut}
              onDone={(o) => {
                setEditing(false);
                if (!o) return;
                show(o, savedDetails(order));
                setSaved("Customer changed.");
              }}
            />
          ) : (
            <>
              <address>
                <strong>{order.name}</strong>
                <br />
                {order.addressLine1}
                {order.addressLine2 && (
                  <>
                    <br />
                    {order.addressLine2}
                  </>
                )}
                <br />
                {order.city}, {order.state} <span className="num">{order.pincode}</span>
                <br />
                <a className="num" href={`tel:+91${order.phone}`}>
                  +91 {order.phone}
                </a>
              </address>
              <PastOrders order={order} />
              {order.source && <p className="muted">Came from: {order.source}</p>}
              <div className="ad-buttons">
                <CopyButton text={[order.name, order.addressLine1, order.addressLine2, `${order.city}, ${order.state} ${order.pincode}`, `Phone: +91 ${order.phone}`].filter(Boolean).join("\n")}>Copy address</CopyButton>
                {ADDRESS_OPEN.includes(order.status) && (
                  <button type="button" className="ad-btn" disabled={busy} onClick={() => setEditing(true)}>
                    Edit name, phone or address
                  </button>
                )}
                {next.every((to) => to === "refunded" || isBack(to)) && (
                  <button type="button" className="ad-btn ad-danger" disabled={busy} onClick={removeDetails}>
                    Remove customer details
                  </button>
                )}
              </div>
            </>
          )}
        </section>
        <section className="ad-card ad-manage">
          <h2>Manage</h2>
          <form onSubmit={save} className="fields">
            {input("paymentReference", "UPI payment reference", 60)}
            {order.sameReference.length > 0 && (
              <p className="ad-warn">
                This reference is also on{" "}
                {order.sameReference.map((other, i) => (
                  <span key={other}>
                    {i > 0 && ", "}
                    <Link href={`/admin/orders/${other}`}>{other}</Link>
                  </span>
                ))}
                .
              </p>
            )}
            {input("trackingNumber", "India Post tracking number", 40)}
            {order.trackingNumber && (
              <div className="ad-buttons">
                <CopyButton text={order.trackingNumber}>Copy number</CopyButton>
                <a className="ad-btn" href="https://www.indiapost.gov.in/" target="_blank" rel="noopener">
                  Open India Post
                </a>
              </div>
            )}
            <div className="field">
              <label htmlFor="a-note">Private note</label>
              <textarea id="a-note" rows={3} maxLength={1000} value={form.adminNote} onChange={(e) => setForm({ ...form, adminNote: e.target.value })} />
            </div>
            <button type="submit" className="ad-btn" disabled={busy || Object.keys(typed).length === 0}>
              Save details
            </button>
          </form>
          <div className="ad-actions">
            {isNew && (
              <button type="button" disabled={busy} className="btn btn-wide" onClick={() => void confirmOrder()}>
                Confirm order
              </button>
            )}
            {order.status === "delivered" && <p className="ad-done">Delivered. This order is complete.</p>}
            {next.filter((to) => to !== "refunded").map((to, i) => (
              <button key={to} type="button" disabled={busy} className={i === 0 && !isNew && !isBack(to) ? "btn btn-wide" : to === "cancelled" ? "ad-btn ad-danger" : "ad-btn"} onClick={() => move(to)}>
                {isBack(to) ? `Undo: back to ${JOB_LABEL[jobOf(to, confirmed)].toLowerCase()}` : ACTION[to]}
              </button>
            ))}
            {next.length === 0 && <p className="muted">This order is closed.</p>}
          </div>
          <p role="status" className="ad-saved">
            {saved}
          </p>
          <Problem>{problem}</Problem>
          {!order.detailsRemovedAt && (
            <div className="ad-photo">
              <h3>Photo of the order (optional)</h3>
              <PhotoPicker
                photo={order.orderPhoto ? `/photo/${order.orderPhoto}.jpg` : ""}
                hint="It goes into the WhatsApp message as a link, and shows on the customer's tracking page. Add it at any step; a new photo replaces the old one. Leave out the address label."
                busy={busy}
                onChange={(photo) => void savePhoto(photo)}
              />
              {order.orderPhoto && "ClipboardItem" in window && (
                <button type="button" className="ad-btn" disabled={busy} onClick={() => void copyPhoto()}>
                  Copy photo to paste in WhatsApp
                </button>
              )}
            </div>
          )}
          {canRefund && !refunding && (
            <div className="ad-refund">
              <button type="button" className="ad-btn" disabled={busy} onClick={() => setRefunding(true)}>
                {ACTION.refunded}
              </button>
            </div>
          )}
          {canRefund && refunding && (
            <RefundForm
              totalPaise={order.totalPaise}
              busy={busy}
              onCancel={() => setRefunding(false)}
              onRefund={(refund) => {
                if (!window.confirm(`Have you sent ${formatRupees(refund.refundPaise)} back to the customer? This only records it, and cannot be undone.`)) return;
                void run(() => toStatus("refunded", refund), `${formatRupees(refund.refundPaise)} recorded as sent back.`);
              }}
            />
          )}
        </section>
        {!order.detailsRemovedAt && <Message key={`${order.status}${order.confirmedAt}`} order={order} />}
        <section className="ad-card">
          <h2>History</h2>
          <ol className="ad-history">
            {order.history.map((h, i) => (
              <li key={i}>
                <strong>{h.from === null ? "Order placed" : h.from === h.to ? h.note : `${STATUS_LABEL[h.from]} → ${STATUS_LABEL[h.to]}`}</strong>
                {h.from !== h.to && h.note && <span>{h.note}</span>}
                <span className="muted num">
                  {when(h.at)}, by {h.actor === "admin" ? "you" : `the ${h.actor}`}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
