// The back office: orders and packs, for the owner only. Every request is
// checked by the Worker; hiding this page is not what protects the data.
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ADDRESS_OPEN, greetingName, NEXT_STATUSES, ORDER_STATUSES, STATUS_LABEL, statusName, waLink, type OrderLine, type OrderStatus } from "../../../shared/orders";
import { payPath, UPI_ID } from "../../../shared/payment";
import { formatRupees } from "../../../shared/pricing";
import { api, ApiError, PHOTO_TIMEOUT_MS } from "../api";
import { BrandMark } from "../BrandMark";
import { OrderLines, PhotoPicker, Problem } from "../parts";
import { copyPicture } from "../photo";
import { Link, navigate } from "../router";
import { usePageTitle } from "../head";
import { EditCustomer } from "./EditCustomer";
import { Numbers, ReviewsAdmin } from "./More";
import "./admin.css";

interface OrderSummary {
  code: string;
  status: OrderStatus;
  name: string;
  phone: string;
  city: string;
  totalPaise: number;
  packs: number;
  confirmed: boolean;
  createdAt: string;
}
interface OrderList {
  orders: OrderSummary[];
  counts: Record<OrderStatus, number>;
  page: number;
  pages: number;
  matching: number;
}
export interface OrderDetail extends Omit<OrderSummary, "packs" | "confirmed"> {
  confirmedAt: string | null;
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
}
interface PackRow {
  sku: string;
  name: string;
  packLabel: string;
  pricePaise: number;
  active: boolean;
}

interface PackList {
  variants: PackRow[];
  changes: Array<{ name: string; change: string; at: string }>;
}

export const when = (at: string) =>
  new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
export const reason = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong. Please try again.");

export type SignedOut = (error: unknown) => boolean;

const PAGES = [
  ["/admin", "Orders", Orders],
  ["/admin/packs", "Prices and stock", Packs],
  ["/admin/reviews", "Reviews", ReviewsAdmin],
  ["/admin/numbers", "Numbers", Numbers],
] as const;

export default function Admin({ path }: { path: string }) {
  const [session, setSession] = useState<"checking" | "in" | "out">("checking");
  const [setup, setSetup] = useState("");
  const order = /^\/admin\/orders\/([A-Z0-9-]+)$/.exec(path);
  const [here, title, Page] = PAGES.find(([href]) => href === path) ?? PAGES[0];
  usePageTitle(`${order ? order[1] : title} | Shree admin`);

  useEffect(() => {
    api("/api/admin/session").then(
      () => setSession("in"),
      (error: unknown) => {
        if (error instanceof ApiError && error.status !== 401) setSetup(error.message);
        setSession("out");
      },
    );
  }, []);

  const signedOut: SignedOut = useCallback((error) => {
    const out = error instanceof ApiError && error.status === 401;
    if (out) setSession("out");
    return out;
  }, []);

  if (session === "checking") return <p className="ad-page">Loading…</p>;
  if (session === "out") return <Login setup={setup} onDone={() => setSession("in")} />;

  const leave = () => {
    view = FIRST_VIEW;
    void api("/api/admin/logout", { method: "POST", body: {} }).finally(() => setSession("out"));
  };
  return (
    <>
      <header className="ad-bar">
        <Link href="/admin" className="brand">
          <span className="brand-mark">
            <BrandMark size={28} />
          </span>
          <span>Shree admin</span>
        </Link>
        <nav aria-label="Admin">
          {PAGES.map(([href, label]) => (
            <Link key={href} href={href} aria-current={href === here ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        <button type="button" className="ad-out" onClick={leave}>
          Sign out
        </button>
      </header>
      <main className="ad-page">
        {order ? <Detail key={order[1]} code={order[1]!} signedOut={signedOut} /> : <Page signedOut={signedOut} />}
      </main>
    </>
  );
}

function Login({ setup, onDone }: { setup: string; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState(setup);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api("/api/admin/login", { method: "POST", body: { password } });
      onDone();
    } catch (error) {
      setProblem(reason(error));
      setBusy(false);
    }
  };
  return (
    <main className="ad-login">
      <BrandMark size={44} />
      <h1>Shree admin</h1>
      <form onSubmit={(e) => void submit(e)}>
        <div className="field">
          <label htmlFor="a-pass">Password</label>
          <input id="a-pass" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <Problem>{problem}</Problem>
        <button type="submit" className="btn btn-wide" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}

/** What the list showed last, so that going back from an order returns to the same place. */
const FIRST_VIEW = { status: "" as OrderStatus | "", search: "", page: 1 };
let view = FIRST_VIEW;

function Orders({ signedOut }: { signedOut: SignedOut }) {
  const [status, setStatus] = useState(view.status);
  const [typed, setTyped] = useState(view.search);
  const [search, setSearch] = useState(view.search);
  const [page, setPage] = useState(view.page);
  const [refresh, setRefresh] = useState(0);
  const [list, setList] = useState<OrderList | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (typed === search) return;
    const timer = setTimeout(() => {
      setSearch(typed);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [typed, search]);
  useEffect(() => {
    view = { status, search, page };
  }, [status, search, page]);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page: String(page), ...(status && { status }), ...(search && { q: search }) });
    api<OrderList>(`/api/admin/orders?${query}`, { signal: controller.signal }).then(
      (data) => {
        // Orders may have moved on since: never stay on a page that no longer exists.
        if (page > data.pages) return setPage(data.pages);
        setList(data);
        setProblem("");
      },
      (error: unknown) => {
        if (!controller.signal.aborted && !signedOut(error)) setProblem(reason(error));
      },
    );
    return () => controller.abort();
  }, [status, search, page, refresh, signedOut]);

  const all = list ? Object.values(list.counts).reduce((a, b) => a + b, 0) : 0;
  const tab = (value: OrderStatus | "", label: string, count: number) => (
    <button
      key={value}
      type="button"
      aria-pressed={status === value}
      onClick={() => {
        setStatus(value);
        setPage(1);
      }}
    >
      {label} <span className="num">{count}</span>
    </button>
  );
  return (
    <>
      <div className="ad-head">
        <h1>Orders</h1>
        <div className="ad-tools">
          <button type="button" className="ad-btn" onClick={() => setRefresh((n) => n + 1)}>
            Refresh
          </button>
          <a className="ad-btn" href="/api/admin/orders.csv" download>
            Download all (CSV)
          </a>
        </div>
      </div>
      <div className="ad-tabs" role="group" aria-label="Show orders by status">
        {tab("", "All", all)}
        {ORDER_STATUSES.map((s) => tab(s, s === "pending" ? "New and unpaid" : STATUS_LABEL[s], list?.counts[s] ?? 0))}
      </div>
      <div className="field ad-search">
        <label htmlFor="a-q" className="sr">
          Search orders
        </label>
        <input id="a-q" type="search" placeholder="Search by order number, name or phone" value={typed} onChange={(e) => setTyped(e.target.value)} />
      </div>
      <Problem>{problem}</Problem>
      {list && list.orders.length === 0 && <p className="ad-empty">{all === 0 ? "No orders yet. New orders from the shop appear here." : "No orders match."}</p>}
      {list && list.orders.length > 0 && (
        <table className="ad-table">
          <thead>
            <tr>
              <th>Order</th>
              <th>Status</th>
              <th>Customer</th>
              <th>Packs</th>
              <th>Total</th>
              <th>Placed</th>
            </tr>
          </thead>
          <tbody>
            {list.orders.map((o) => (
              <tr key={o.code} onClick={() => navigate(`/admin/orders/${o.code}`)}>
                <td>
                  <Link className="num" href={`/admin/orders/${o.code}`} onClick={(e) => e.stopPropagation()}>
                    {o.code}
                  </Link>
                </td>
                <td>
                  <Badge status={o.status} confirmed={o.confirmed} />
                </td>
                <td>
                  {o.name}
                  <span className="muted">{o.city}</span>
                </td>
                <td className="num">
                  {o.packs}
                  <span className="ad-unit">{o.packs === 1 ? " pack" : " packs"}</span>
                </td>
                <td className="num">{formatRupees(o.totalPaise)}</td>
                <td className="num muted">{when(o.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {list && list.pages > 1 && (
        <p className="ad-pager">
          <button type="button" className="ad-btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Newer
          </button>
          <span className="num">
            {`Page ${list.page} of ${list.pages}, ${list.matching} orders`}
          </span>
          <button type="button" className="ad-btn" disabled={page >= list.pages} onClick={() => setPage(page + 1)}>
            Older
          </button>
        </p>
      )}
    </>
  );
}

const Badge = ({ status, confirmed }: { status: OrderStatus; confirmed: boolean }) => (
  <span className={`badge badge-${status === "pending" && confirmed ? "confirmed" : status}`}>{statusName(status, confirmed)}</span>
);

const ACTION: Record<OrderStatus, string> = {
  pending: "Move back to new",
  paid: "Mark as paid",
  processing: "Start packing",
  shipped: "Mark as shipped",
  delivered: "Mark as delivered",
  cancelled: "Cancel order",
  refunded: "Record a refund",
};
const RANK: Partial<Record<OrderStatus, number>> = { pending: 0, paid: 1, processing: 2, shipped: 3, delivered: 4 };

/** A ready-written WhatsApp message for where the order is now. */
function customerMessage(o: OrderDetail): string {
  const hello = `Hello ${greetingName(o.name)}, this is Shree Products.`;
  const total = formatRupees(o.totalPaise);
  const items = o.lines.map((l) => `${l.quantity} x ${l.name} (${l.packLabel})`).join(", ");
  // WhatsApp turns the first link in a message into a preview with the picture.
  const photo = o.orderPhoto ? `\n\nHave a look at your order: ${location.origin}/photo/${o.orderPhoto}` : "";
  switch (o.status) {
    case "pending":
      return o.confirmedAt
        ? `${hello} Order ${o.code} is confirmed: ${items}. The total is ${total}.\n\nPlease pay by UPI to: ${UPI_ID}\nOr open this to pay or scan the code: ${location.origin}${payPath({ code: o.code, amountPaise: o.totalPaise })}${photo}`
        : `${hello} Thank you for order ${o.code}: ${items}. The total is ${total}. Please reply to confirm and we will share the UPI details for payment.${photo}`;
    case "paid":
    case "processing":
      return `${hello} We have received ${total} for order ${o.code}. We are packing it now.${photo}`;
    case "shipped":
      return `${hello} Order ${o.code} has been sent by India Post.${o.trackingNumber ? ` Tracking number: ${o.trackingNumber}.` : ""}${photo}`;
    case "delivered":
      return `${hello} Order ${o.code} has been delivered. We hope you enjoy the fruit.${photo}`;
    default:
      return `${hello} This is about order ${o.code}.${photo}`;
  }
}

function Detail({ code, signedOut }: { code: string; signedOut: SignedOut }) {
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [form, setForm] = useState({ paymentReference: "", trackingNumber: "", adminNote: "" });
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  const show = useCallback((o: OrderDetail) => {
    setOrder(o);
    setForm({ paymentReference: o.paymentReference ?? "", trackingNumber: o.trackingNumber ?? "", adminNote: o.adminNote });
  }, []);
  useEffect(() => {
    api<OrderDetail>(`/api/admin/orders/${code}`).then(show, (error: unknown) => {
      if (!signedOut(error)) setProblem(reason(error));
    });
  }, [code, show, signedOut]);

  const run = async (request: () => Promise<OrderDetail>, message: string) => {
    setBusy(true);
    setProblem("");
    setSaved("");
    try {
      show(await request());
      setSaved(message);
    } catch (error) {
      if (!signedOut(error)) setProblem(reason(error));
    }
    setBusy(false);
  };

  if (!order) return problem ? <Problem>{problem}</Problem> : <p>Loading…</p>;

  const move = (to: OrderStatus) => {
    if (to === "cancelled" && !window.confirm(`${ACTION[to]}: ${order.code}?`)) return;
    if (to === "refunded" && !window.confirm(`Have you sent ${formatRupees(order.totalPaise)} back to the customer? This only records it, and cannot be undone.`)) return;
    void run(
      () => api(`/api/admin/orders/${code}/status`, { method: "POST", body: { from: order.status, to, totalPaise: order.totalPaise, ...form } }),
      `Order is now ${statusName(to, order.confirmedAt !== null).toLowerCase()}.`,
    );
  };
  const confirmOrder = () =>
    run(() => api(`/api/admin/orders/${code}/confirm`, { method: "POST", body: { totalPaise: order.totalPaise, ...form } }), "Order confirmed. Send the customer the UPI details.");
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
      // Only the order is replaced: details typed above stay as they are.
      setOrder(await api<OrderDetail>(`/api/admin/orders/${code}/photo`, { method: "PUT", body: { photo: photo.split(",")[1] ?? null }, timeout: PHOTO_TIMEOUT_MS }));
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
    void run(() => api(`/api/admin/orders/${code}`, { method: "PATCH", body: form }), "Details saved.");
  };
  const next = order.detailsRemovedAt ? [] : NEXT_STATUSES[order.status];
  const canRefund = next.includes("refunded");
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
        <Link href="/admin">Back to orders</Link>
      </p>
      <div className="ad-head">
        <h1 className="num">{order.code}</h1>
        <Badge status={order.status} confirmed={order.confirmedAt !== null} />
        <span className="muted num">Placed {when(order.createdAt)}</span>
      </div>
      <div className="ad-cols">
        <div className="ad-col">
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
                  setOrder(o); // details typed in Manage stay as they are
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
                {order.source && <p className="muted">Came from: {order.source}</p>}
                <a className="btn btn-small" href={waLink(`91${order.phone}`, customerMessage(order))} target="_blank" rel="noopener">
                  Message on WhatsApp
                </a>
                {ADDRESS_OPEN.includes(order.status) && (
                  <button type="button" className="ad-btn ad-remove" disabled={busy} onClick={() => setEditing(true)}>
                    Edit name, phone or address
                  </button>
                )}
                {next.every((to) => to === "refunded" || isBack(to)) && (
                  <button type="button" className="ad-btn ad-remove" disabled={busy} onClick={removeDetails}>
                    Remove customer details
                  </button>
                )}
              </>
            )}
          </section>
          <section className="ad-card">
            <h2>History</h2>
            <ol className="ad-history">
              {order.history.map((h, i) => (
                <li key={i}>
                  <strong>{h.from === null ? "Order placed" : h.from === h.to ? h.note : `${STATUS_LABEL[h.from]} → ${STATUS_LABEL[h.to]}`}</strong>
                  {h.from !== h.to && h.note && <span>{h.note}</span>}
                  <span className="muted num">
                    {when(h.at)}, by {h.actor}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <section className="ad-card ad-manage">
          <h2>Manage</h2>
          <form onSubmit={save} className="fields">
            {input("paymentReference", "UPI payment reference", 60)}
            {input("trackingNumber", "India Post tracking number", 40)}
            <div className="field">
              <label htmlFor="a-note">Private note</label>
              <textarea id="a-note" rows={3} maxLength={1000} value={form.adminNote} onChange={(e) => setForm({ ...form, adminNote: e.target.value })} />
            </div>
            <button type="submit" className="ad-btn" disabled={busy}>
              Save details
            </button>
          </form>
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
          <div className="ad-actions">
            {isNew && (
              <button type="button" disabled={busy} className="btn btn-wide" onClick={() => void confirmOrder()}>
                Confirm order
              </button>
            )}
            {order.status === "delivered" && <p className="ad-done">Delivered. This order is complete.</p>}
            {next.filter((to) => to !== "refunded").map((to, i) => (
              <button key={to} type="button" disabled={busy} className={i === 0 && !isNew && !isBack(to) ? "btn btn-wide" : "ad-btn"} onClick={() => move(to)}>
                {isBack(to) ? `Undo: back to ${statusName(to, order.confirmedAt !== null).toLowerCase()}` : ACTION[to]}
              </button>
            ))}
            {next.length === 0 && <p className="muted">This order is closed.</p>}
          </div>
          <p role="status" className="ad-saved">
            {saved}
          </p>
          <Problem>{problem}</Problem>
          {canRefund && (
            <div className="ad-refund">
              <p className="muted">Money sent back to the customer? Send it by UPI yourself, then record it here.</p>
              <button type="button" className="ad-btn" disabled={busy} onClick={() => move("refunded")}>
                {ACTION.refunded}
              </button>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function Packs({ signedOut }: { signedOut: SignedOut }) {
  const [packs, setPacks] = useState<PackRow[] | null>(null);
  const [changes, setChanges] = useState<PackList["changes"]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");

  /** `savedPrice` is the pack whose price was just saved. A price typed for any other pack stays. */
  const show = useCallback(({ variants, changes }: PackList, savedPrice = "") => {
    setPacks(variants);
    setChanges(changes);
    setPrices((typed) => Object.fromEntries(variants.map((v) => [v.sku, (v.sku !== savedPrice && typed[v.sku]) || String(v.pricePaise / 100)])));
  }, []);
  useEffect(() => {
    api<PackList>("/api/admin/variants").then((list) => show(list), (error: unknown) => {
      if (!signedOut(error)) setProblem(reason(error));
    });
  }, [show, signedOut]);

  const change = async (pack: PackRow, body: { pricePaise?: number; active?: boolean }, done: string) => {
    setProblem("");
    setMessage("");
    try {
      show(await api(`/api/admin/variants/${pack.sku}`, { method: "PATCH", body }), body.pricePaise === undefined ? "" : pack.sku);
      setMessage(done);
    } catch (error) {
      if (!signedOut(error)) setProblem(reason(error));
    }
  };
  return (
    <>
      <div className="ad-head">
        <h1>Prices and stock</h1>
      </div>
      <p className="muted">Turn a fruit off when you run out: the shop then shows it as out of stock. Changes show within about a minute. Orders already placed keep their price.</p>
      <ul className="ad-packs">
        {packs?.map((p) => (
          <li key={p.sku} className="ad-card">
            <strong>
              {p.name}, {p.packLabel}
            </strong>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void change(p, { pricePaise: Math.round(Number(prices[p.sku]) * 100) }, `${p.name} now costs ₹${prices[p.sku]}.`);
              }}
            >
              <label htmlFor={`p-${p.sku}`}>Price ₹</label>
              <input
                id={`p-${p.sku}`}
                type="number"
                min={1}
                max={10000}
                step={1}
                required
                aria-label={`Price of ${p.name} in rupees`}
                value={prices[p.sku] ?? ""}
                onChange={(e) => setPrices({ ...prices, [p.sku]: e.target.value })}
              />
              <button type="submit" className="ad-btn" disabled={Number(prices[p.sku]) * 100 === p.pricePaise}>
                Save price
              </button>
            </form>
            <button
              type="button"
              role="switch"
              aria-checked={p.active}
              aria-label={`${p.name} in stock`}
              className="ad-switch"
              onClick={() => void change(p, { active: !p.active }, `${p.name} is ${p.active ? "out of stock. Customers cannot order it" : "in stock again"}.`)}
            >
              <span aria-hidden="true">{p.active ? "In stock" : "Out of stock"}</span>
            </button>
          </li>
        ))}
      </ul>
      <p role="status" className="ad-saved">
        {message}
      </p>
      <Problem>{problem}</Problem>
      {changes.length > 0 && (
        <section className="ad-changes">
          <h2>Recent changes</h2>
          <ol className="ad-history">
            {changes.map((c, i) => (
              <li key={i}>
                <strong>
                  {c.name}: {c.change}
                </strong>
                <span className="muted num">{when(c.at)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
