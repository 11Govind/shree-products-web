// How the shop is doing. Orders and money come from the orders themselves;
// visits are counted separately, and are never mixed with them.
import { useState } from "react";
import { addDays, daysBetween, indiaDay } from "../../../shared/dates";
import { formatRupees } from "../../../shared/pricing";
import { Problem } from "../parts";
import { count, useLoaded, Waiting, type PageProps } from "./common";

interface Summary {
  placed: number;
  paid: number;
  unpaid: number;
  cancelled: number;
  refunded: number;
  fruitPaise: number;
  deliveryPaise: number;
  refundPaise: number;
}
type Visit = "visit" | "home" | "fruit" | "add" | "cart" | "checkout" | "order";
interface Data {
  from: string;
  to: string;
  now: Summary;
  before: Summary;
  days: Array<{ day: string; orders: number; paise: number }>;
  fruits: Array<{ name: string; packLabel: string; packs: number; paise: number }>;
  customers: { first: number; again: number };
  speed: { toPay: number | null; toShip: number | null; toDeliver: number | null };
  visits: Partial<Record<Visit, number>>;
  /** The first day the newer steps were counted. */
  visitsSince: string | null;
}

const RANGES: Array<[label: string, from: (today: string) => string]> = [
  ["Last 7 days", (today) => addDays(today, -6)],
  ["Last 30 days", (today) => addDays(today, -29)],
  ["Last 90 days", (today) => addDays(today, -89)],
  ["This month", (today) => `${today.slice(0, 8)}01`],
  ["This year", (today) => `${today.slice(0, 5)}01-01`],
];

const VISITS: Array<[Visit, string]> = [
  ["visit", "Opened the shop"],
  ["home", "Saw the home page"],
  ["fruit", "Looked at a fruit"],
  ["add", "Added a pack"],
  ["cart", "Opened the cart"],
  ["checkout", "Opened checkout"],
  ["order", "Placed an order"],
];

const net = (s: Summary) => s.fruitPaise + s.deliveryPaise - s.refundPaise;
const short = (day: string, year = false) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short", ...(year && { year: "numeric" }) });
const length = (days: number | null) => (days === null ? "–" : days < 1 / 24 ? "under an hour" : days < 2 ? count(Math.round(days * 24), "hour") : `${days.toFixed(1)} days`);

interface Bar {
  key: string;
  label: string;
  orders: number;
  paise: number;
}
/** One bar per day, week or month, so that there are never more than about 31. Days without orders are shown too. */
function bars({ from, to, days }: Data): { bars: Bar[]; each: "day" | "week" | "month" } {
  const length = daysBetween(from, to);
  const each = length <= 31 ? "day" : length <= 190 ? "week" : "month";
  const found = new Map(days.map((d) => [d.day, d]));
  const out: Bar[] = [];
  for (let day = from, i = 0; day <= to; day = addDays(day, 1), i++) {
    const starts = each === "day" || i === 0 || (each === "week" ? i % 7 === 0 : day.endsWith("-01"));
    if (starts) out.push({ key: day, label: each === "month" ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", month: "short", year: "numeric" }) : each === "week" ? `Week from ${short(day)}` : short(day), orders: 0, paise: 0 });
    const bar = out.at(-1)!;
    bar.orders += found.get(day)?.orders ?? 0;
    bar.paise += found.get(day)?.paise ?? 0;
  }
  return { bars: out, each };
}

export function Analytics({ signedOut }: PageProps) {
  const today = indiaDay();
  const [range, setRange] = useState(1);
  const [own, setOwn] = useState({ from: addDays(today, -29), to: today });
  const { from, to } = range < 0 ? own : { from: RANGES[range]![1](today), to: today };
  const valid = from !== "" && to !== "" && from <= to;
  const { data, problem, retry } = useLoaded<Data>(valid ? `/api/admin/analytics?from=${from}&to=${to}` : "", signedOut);
  return (
    <>
      <div className="ad-head">
        <h1>Analytics</h1>
      </div>
      <div className="ad-filters">
        <div className="field">
          <label htmlFor="n-range">Orders placed in</label>
          <select id="n-range" value={range} onChange={(e) => setRange(Number(e.target.value))}>
            {RANGES.map(([label], i) => (
              <option key={label} value={i}>
                {label}
              </option>
            ))}
            <option value={-1}>Choose days…</option>
          </select>
        </div>
        {range < 0 && (
          <>
            <div className="field">
              <label htmlFor="n-from">From</label>
              <input id="n-from" type="date" max={own.to || today} value={own.from} onChange={(e) => setOwn({ ...own, from: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="n-to">To</label>
              <input id="n-to" type="date" min={own.from || undefined} max={today} value={own.to} onChange={(e) => setOwn({ ...own, to: e.target.value })} />
            </div>
          </>
        )}
      </div>
      {!valid && <p className="ad-empty">Choose a first day and a last day after it.</p>}
      {data ? <Problem>{problem}</Problem> : valid && <Waiting problem={problem} retry={retry} />}
      {data && valid && <Report data={data} />}
    </>
  );
}

function Report({ data }: { data: Data }) {
  const { now, before } = data;
  const days = daysBetween(data.from, data.to);
  /** Compared only when there is something to compare with. */
  const than = (a: number, b: number, show: (n: number) => string) => (before.placed === 0 ? null : <dd className="muted num">{`${show(b)} in the ${count(days, "day")} before`}</dd>);
  const plain = (n: number) => n.toLocaleString("en-IN");
  const tile = (name: string, value: (s: Summary) => number, show = plain) => (
    <div>
      <dt>{name}</dt>
      <dd className="num">{show(value(now))}</dd>
      {than(value(now), value(before), show)}
    </div>
  );
  const share = (n: number) => (now.placed === 0 ? "" : ` (${Math.round((100 * n) / now.placed)}%)`);
  const money: Array<[string, string]> = [
    ["Fruit sold (gross sales)", formatRupees(now.fruitPaise)],
    ["Delivery charges", `+ ${formatRupees(now.deliveryPaise)}`],
    ["Sent back to customers", `− ${formatRupees(now.refundPaise)}`],
  ];
  return (
    <>
      <p className="muted">{days === 1 ? short(data.from, true) : `${short(data.from, true)} to ${short(data.to, true)}`}, by the day the order was placed. The orders list and its download show the same orders for the same days.</p>
      <dl className="ad-tiles">
        {tile("Orders placed", (s) => s.placed)}
        {tile("Paid orders", (s) => s.paid)}
        {tile("Net sales", net, formatRupees)}
        {tile("Average paid order", (s) => (s.paid === 0 ? 0 : Math.round((s.fruitPaise + s.deliveryPaise) / s.paid / 100) * 100), formatRupees)}
      </dl>
      <SalesChart data={data} />
      <div className="ad-two">
        <section className="ad-card">
          <h2>Money</h2>
          <table className="ad-numbers">
            <tbody>
              {money.map(([name, value]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td className="num">{value}</td>
                </tr>
              ))}
              <tr className="strong">
                <th scope="row">Net sales</th>
                <td className="num">{formatRupees(net(now))}</td>
              </tr>
            </tbody>
          </table>
          <p className="muted">Only orders you marked as paid. Unpaid and cancelled orders are not money, so they are left out.</p>
        </section>
        <section className="ad-card">
          <h2>Best sellers</h2>
          {data.fruits.length === 0 ? (
            <p className="muted">No paid orders in these days.</p>
          ) : (
            <table className="ad-numbers">
              <thead>
                <tr>
                  <th>Fruit</th>
                  <th className="ad-right">Packs</th>
                  <th className="ad-right">Sales</th>
                </tr>
              </thead>
              <tbody>
                {data.fruits.map((f) => (
                  <tr key={`${f.name}${f.packLabel}`}>
                    <th scope="row">
                      {f.name}, {f.packLabel}
                    </th>
                    <td className="num">{plain(f.packs)}</td>
                    <td className="num">{formatRupees(f.paise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="muted">Packs in paid orders, before any refund.</p>
        </section>
        <section className="ad-card">
          <h2>What happened to the orders</h2>
          <table className="ad-numbers">
            <tbody>
              {(
                [
                  ["Paid", `${plain(now.paid)}${share(now.paid)}`],
                  ["Refunded, in full or in part", `${plain(now.refunded)}${share(now.refunded)}`],
                  ["Not paid yet", `${plain(now.unpaid)}${share(now.unpaid)}`],
                  ["Cancelled", `${plain(now.cancelled)}${share(now.cancelled)}`],
                  ["First paid order from a number", plain(data.customers.first)],
                  ["Repeat orders", plain(data.customers.again)],
                  ["From order to payment", length(data.speed.toPay)],
                  ["From payment to post", length(data.speed.toShip)],
                  ["In the post", length(data.speed.toDeliver)],
                ] as const
              ).map(([name, value]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td className="num">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">Refunded orders are also counted in Paid. Repeat orders are found by phone number, so orders whose customer details you removed are left out. Times are averages.</p>
        </section>
        <section className="ad-card">
          <h2>Visits to the shop</h2>
          <table className="ad-numbers">
            <tbody>
              {VISITS.map(([key, name]) => (
                <tr key={key}>
                  <th scope="row">{name}</th>
                  <td className="num">{plain(data.visits[key] ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            Do not compare these with the orders above. Each step counts once per browser tab, visitors who ask not to be tracked are left out, and many people open a fruit directly without the home page. {data.visitsSince ? `“Opened the shop” and “Placed an order” are counted since ${short(data.visitsSince, true)}. ` : ""}No one is identified.
          </p>
        </section>
      </div>
    </>
  );
}

function SalesChart({ data }: { data: Data }) {
  const { bars: all, each } = bars(data);
  const most = Math.max(...all.map((b) => b.paise));
  const [at, setAt] = useState<string | null>(null);
  const shown = all.find((b) => b.key === at) ?? all.reduce((a, b) => (b.paise > a.paise ? b : a));
  const title = `Net sales by ${each}`;
  return (
    <section className="ad-card ad-chart">
      <h2>{title}</h2>
      {most <= 0 ? (
        <p className="muted">No net sales in these days.</p>
      ) : (
        <>
          <p className="num" aria-hidden="true">
            <strong>{formatRupees(shown.paise)}</strong> {shown.label}
            {at === null && `, the best ${each}`}. {count(shown.orders, "order")} placed.
          </p>
          <div className="ad-bars" aria-hidden="true" onPointerLeave={() => setAt(null)}>
            {all.map((b) => (
              <div key={b.key} className={b.key === shown.key ? "on" : undefined} onPointerEnter={() => setAt(b.key)} onPointerDown={() => setAt(b.key)}>
                <i style={{ height: `${Math.max(0, (100 * b.paise) / most)}%` }} />
              </div>
            ))}
          </div>
          <p className="ad-axis muted num" aria-hidden="true">
            <span>{all[0]!.label}</span>
            {all.length > 1 && <span>{all.at(-1)!.label}</span>}
          </p>
          <details>
            <summary>Show as a table</summary>
            <table className="ad-numbers">
              <caption className="sr">{title}</caption>
              <thead>
                <tr>
                  <th>{each[0]!.toUpperCase() + each.slice(1)}</th>
                  <th className="ad-right">Orders</th>
                  <th className="ad-right">Net sales</th>
                </tr>
              </thead>
              <tbody>
                {all.map((b) => (
                  <tr key={b.key}>
                    <th scope="row">{b.label}</th>
                    <td className="num">{b.orders}</td>
                    <td className="num">{formatRupees(b.paise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
