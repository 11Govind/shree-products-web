// The list of orders. Searching, filtering and sorting happen on the server,
// 25 orders at a time, over all orders.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { addDays, daysSince, indiaDay } from "../../../shared/dates";
import { JOB_LABEL, JOBS, jobOf, LATE_AFTER_DAYS, parcelJob, paymentName, type Job, type OrderStatus } from "../../../shared/orders";
import { formatRupees } from "../../../shared/pricing";
import { api } from "../api";
import { Problem } from "../parts";
import { Link, navigate } from "../router";
import { count, reason, Waiting, when, type PageProps } from "./common";

export interface OrderSummary {
  code: string;
  status: OrderStatus;
  name: string;
  phone: string;
  city: string;
  totalPaise: number;
  refundPaise: number | null;
  packs: number;
  confirmed: boolean;
  createdAt: string;
  shippedAt: string | null;
  deliveredAt: string | null;
  since: string;
}
interface OrderList {
  orders: OrderSummary[];
  counts: Record<Job, number>;
  page: number;
  pages: number;
  matching: number;
}

type Period = "" | "today" | "7" | "30" | "month" | "days";
interface View {
  show: Job | "";
  q: string;
  period: Period;
  from: string;
  to: string;
  sort: "new" | "old" | "big";
  page: number;
}
const FIRST: View = { show: "", q: "", period: "", from: "", to: "", sort: "new", page: 1 };

// What the list showed last, so that going back from an order returns to the same place.
let last: { view: View; list: OrderList | null; scroll: number } = { view: FIRST, list: null, scroll: 0 };
export function forgetList(): void {
  last = { view: FIRST, list: null, scroll: 0 };
}

/** A link such as "/admin/orders?show=new&sort=old" opens that list. */
function start(): typeof last {
  const asked = new URLSearchParams(location.search);
  const show = JOBS.find((j) => j === asked.get("show"));
  if (!show && !asked.get("q")) return last;
  history.replaceState(null, "", location.pathname);
  last = { view: { ...FIRST, show: show ?? "", q: asked.get("q") ?? "", sort: asked.get("sort") === "old" ? "old" : "new" }, list: null, scroll: 0 };
  return last;
}

function dates({ period, from, to }: View): { from?: string; to?: string } {
  const today = indiaDay();
  if (period === "today") return { from: today, to: today };
  if (period === "7" || period === "30") return { from: addDays(today, 1 - Number(period)), to: today };
  if (period === "month") return { from: `${today.slice(0, 8)}01`, to: today };
  if (period === "days") return { ...(from && { from }), ...(to && { to }) };
  return {};
}

export function Orders({ signedOut }: PageProps) {
  const [opened] = useState(start);
  const [view, setView] = useState(opened.view);
  const [typed, setTyped] = useState(view.q);
  const [list, setList] = useState(opened.list);
  const [refresh, setRefresh] = useState(0);
  const [problem, setProblem] = useState("");
  const menu = useRef<HTMLDetailsElement>(null);
  // The menu closes with Escape and with a click anywhere else.
  useEffect(() => {
    const close = (event: Event) => {
      const open = menu.current?.open && menu.current;
      if (!open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        open.querySelector("summary")?.focus();
      } else if (open.contains(event.target as Node)) return;
      open.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  /** Any new choice starts at the first page again. */
  const choose = (change: Partial<View>) => setView((now) => ({ ...now, page: 1, ...change }));

  useLayoutEffect(() => {
    if (opened.list) window.scrollTo({ top: opened.scroll, behavior: "instant" });
  }, [opened]);
  useEffect(() => {
    if (typed === view.q) return;
    const timer = setTimeout(() => choose({ q: typed }), 300);
    return () => clearTimeout(timer);
  }, [typed, view.q]);
  useEffect(() => {
    last = { view, list, scroll: 0 };
  }, [view, list]);

  const { show, q, sort, page } = view;
  const filter = new URLSearchParams({ ...(show && { show }), ...(q && { q }), ...dates(view) });
  const query = new URLSearchParams([...filter, ["sort", sort], ["page", String(page)]]).toString();
  useEffect(() => {
    const controller = new AbortController();
    api<OrderList>(`/api/admin/orders?${query}`, { signal: controller.signal }).then(
      (data) => {
        // Orders may have moved on since: never stay on a page that no longer exists.
        if (data.page > data.pages) return setView((now) => ({ ...now, page: data.pages }));
        setList(data);
        setProblem("");
      },
      (error: unknown) => {
        if (!controller.signal.aborted && !signedOut(error)) setProblem(reason(error));
      },
    );
    return () => controller.abort();
  }, [query, refresh, signedOut]);

  const open = (code: string) => {
    last.scroll = window.scrollY;
    navigate(`/admin/orders/${code}`);
  };
  const all = list ? Object.values(list.counts).reduce((a, b) => a + b, 0) : 0;
  const filtered = q !== "" || view.period !== "";
  const tab = (value: Job | "", label: string, n: number) => (
    <button key={value} type="button" aria-pressed={show === value} onClick={() => choose({ show: value })}>
      {label} <span className="num">{n}</span>
    </button>
  );
  const download = (names: boolean) => `/api/admin/orders.csv?${new URLSearchParams([...filter, ...(names ? [] : [["names", "0"]])])}`;
  return (
    <>
      <div className="ad-head">
        <h1>Orders</h1>
        <div className="ad-tools">
          <button type="button" className="ad-btn" onClick={() => setRefresh((n) => n + 1)}>
            Refresh
          </button>
          <details ref={menu} className="ad-menu">
            <summary className="ad-btn">Download</summary>
            <div>
              <p className="muted">{list ? `${count(list.matching, "order")} in this list, as a file for Excel (CSV).` : "This list, as a file for Excel (CSV)."}</p>
              <a className="ad-btn" href={download(true)} download>
                With names and addresses
              </a>
              <a className="ad-btn" href={download(false)} download>
                Without them, to share
              </a>
            </div>
          </details>
        </div>
      </div>
      <div className="ad-tabs" role="group" aria-label="Show orders by status">
        {tab("", "All", all)}
        {JOBS.map((j) => tab(j, JOB_LABEL[j], list?.counts[j] ?? 0))}
      </div>
      <div className="ad-filters">
        <div className="field ad-search">
          <label htmlFor="a-q">Search orders</label>
          <input id="a-q" type="search" placeholder="Order number, name or phone" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="a-period">Placed</label>
          <select id="a-period" value={view.period} onChange={(e) => choose({ period: e.target.value as Period })}>
            <option value="">Any time</option>
            <option value="today">Today</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="month">This month</option>
            <option value="days">Choose days…</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="a-sort">Sort</label>
          <select id="a-sort" value={sort} onChange={(e) => choose({ sort: e.target.value as View["sort"] })}>
            <option value="new">Newest first</option>
            <option value="old">Oldest first</option>
            <option value="big">Largest total first</option>
          </select>
        </div>
        {view.period === "days" && (
          <>
            <div className="field">
              <label htmlFor="a-from">From</label>
              <input id="a-from" type="date" max={view.to || undefined} value={view.from} onChange={(e) => choose({ from: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="a-to">To</label>
              <input id="a-to" type="date" min={view.from || undefined} value={view.to} onChange={(e) => choose({ to: e.target.value })} />
            </div>
          </>
        )}
      </div>
      {!list && <Waiting problem={problem} retry={() => setRefresh((n) => n + 1)} />}
      {list && <Problem>{problem}</Problem>}
      {list && list.orders.length === 0 && (
        <p className="ad-empty">
          {all === 0 && !filtered ? "No orders yet. New orders from the shop appear here." : "No orders match."}{" "}
          {(filtered || show) && (
            <button
              type="button"
              className="ad-btn"
              onClick={() => {
                setTyped("");
                setView(FIRST);
              }}
            >
              Show all orders
            </button>
          )}
        </p>
      )}
      {list && list.orders.length > 0 && (
        <table className="ad-table">
          <thead>
            <tr>
              <th>Order</th>
              <th>Status</th>
              <th>Customer</th>
              <th>Payment</th>
              <th className="ad-right">Packs</th>
              <th className="ad-right">Total</th>
              <th>Placed</th>
            </tr>
          </thead>
          <tbody>
            {list.orders.map((o) => (
              <tr key={o.code} onClick={() => open(o.code)}>
                <td>
                  <Link
                    className="num"
                    href={`/admin/orders/${o.code}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      last.scroll = window.scrollY;
                    }}
                  >
                    {o.code}
                  </Link>
                </td>
                <td>
                  <ParcelBadge order={o} />
                  <Age status={o.status} confirmed={o.confirmed} since={o.since} />
                </td>
                <td>
                  {o.name}
                  <span className="muted">{o.city}</span>
                </td>
                <td>
                  <PaymentBadge order={o} />
                </td>
                <td className="num ad-right">
                  {o.packs}
                  <span className="ad-unit">{o.packs === 1 ? " pack" : " packs"}</span>
                </td>
                <td className="num ad-right">{formatRupees(o.totalPaise)}</td>
                <td className="num muted">{when(o.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {list && list.pages > 1 && (
        <p className="ad-pager">
          <button type="button" className="ad-btn" disabled={page <= 1} onClick={() => setView({ ...view, page: page - 1 })}>
            {sort === "new" ? "Newer" : "Previous"}
          </button>
          <span className="num">{`Page ${list.page} of ${list.pages}, ${list.matching} orders`}</span>
          <button type="button" className="ad-btn" disabled={page >= list.pages} onClick={() => setView({ ...view, page: page + 1 })}>
            {sort === "new" ? "Older" : "Next"}
          </button>
        </p>
      )}
    </>
  );
}

export function ParcelBadge({ order }: { order: Pick<OrderSummary, "status" | "confirmed" | "shippedAt" | "deliveredAt"> }) {
  const { job, name } = parcelJob(order);
  return <span className={`badge badge-${job}`}>{name}</span>;
}

export function PaymentBadge({ order }: { order: Pick<OrderSummary, "status" | "totalPaise" | "refundPaise"> }) {
  const name = paymentName(order);
  return <span className={`pay pay-${name.replace(" ", "-").toLowerCase()}`}>{name}</span>;
}

/** "3 days" beside an order that still needs something, in red once that is too long. */
export function Age({ status, confirmed, since }: { status: OrderStatus; confirmed: boolean; since: string }) {
  const late = LATE_AFTER_DAYS[jobOf(status, confirmed)];
  if (late === undefined || !since) return null;
  const days = daysSince(since);
  if (days < 1) return null;
  return <span className={days >= late ? "ad-age ad-late" : "ad-age muted"}>{count(days, "day")}</span>;
}
