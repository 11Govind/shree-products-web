// The first page after signing in: what waits for the owner, oldest worry first.
import { JOB_LABEL, LATE_AFTER_DAYS, type Job } from "../../../shared/orders";
import { daysSince } from "../../../shared/dates";
import { formatRupees } from "../../../shared/pricing";
import { Problem } from "../parts";
import { Link } from "../router";
import { count, useLoaded, Waiting, type PageProps } from "./common";

interface TodayData {
  day: string;
  jobs: Array<{ job: Job; n: number; oldest: string; late: number; paise: number }>;
  totals: { ordersToday: number; receivedToday: number; receivedMonth: number; deliveredMonth: number };
  reviews: { n: number; oldest: string | null };
  outOfStock: string[];
}

const TODO: Partial<Record<Job, [one: string, many: string, since: string]>> = {
  new: ["new order to confirm", "new orders to confirm", "placed"],
  awaiting: ["order waiting for payment", "orders waiting for payment", "confirmed"],
  paid: ["paid order to pack", "paid orders to pack", "paid"],
  processing: ["order being packed, to send", "orders being packed, to send", "paid"],
  shipped: ["parcel on the way", "parcels on the way", "sent"],
};

const ago = (at: string) => {
  const days = daysSince(at);
  return days === 0 ? "in the last day" : `${count(days, "day")} ago`;
};

export function Today({ signedOut }: PageProps) {
  const { data, problem, retry } = useLoaded<TodayData>("/api/admin/today", signedOut);
  if (!data) return <Waiting problem={problem} retry={retry} />;
  const { totals, reviews, outOfStock } = data;
  // Parcels on their way need nothing until they are late.
  const waiting = data.jobs.filter((j) => j.job !== "shipped" || j.late > 0);
  const quiet = waiting.length === 0 && reviews.n === 0 && outOfStock.length === 0;
  return (
    <>
      <div className="ad-head">
        <h1>Today</h1>
        <span className="muted">{new Date(`${data.day}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" })}</span>
        <div className="ad-tools">
          <button type="button" className="ad-btn" onClick={retry}>
            Refresh
          </button>
        </div>
      </div>
      <Problem>{problem}</Problem>
      <dl className="ad-tiles">
        <div>
          <dt>Orders today</dt>
          <dd className="num">{totals.ordersToday}</dd>
        </div>
        <div>
          <dt>Received today</dt>
          <dd className="num">{formatRupees(totals.receivedToday)}</dd>
        </div>
        <div>
          <dt>Received this month</dt>
          <dd className="num">{formatRupees(totals.receivedMonth)}</dd>
        </div>
        <div>
          <dt>Delivered this month</dt>
          <dd className="num">{totals.deliveredMonth}</dd>
        </div>
      </dl>
      <h2>Needs attention</h2>
      {quiet && <p className="ad-card">Nothing is waiting for you. New orders appear here.</p>}
      <ul className="ad-todo">
        {waiting.map(({ job, n, oldest, late, paise }) => {
          const [one, many, since] = TODO[job]!;
          const shown = job === "shipped" ? late : n;
          return (
            <li key={job}>
              <Link href={`/admin/orders?show=${job}&sort=old`}>
                <strong>{count(shown, one, many)}</strong>
                <span className="muted">
                  {job === "awaiting" && `${formatRupees(paise)} in all. `}
                  {n === 1 ? `It was ${since} ${ago(oldest)}.` : `The oldest was ${since} ${ago(oldest)}.`}
                </span>
                {late > 0 && <span className="ad-late">{job === "shipped" ? `Over ${count(LATE_AFTER_DAYS.shipped!, "day")}` : n === 1 ? "Late" : `${late} late`}</span>}
                <span className="sr"> Open {JOB_LABEL[job]}</span>
              </Link>
            </li>
          );
        })}
        {reviews.n > 0 && (
          <li>
            <Link href="/admin/reviews">
              <strong>{count(reviews.n, "review")} to check</strong>
              <span className="muted">The oldest was written {ago(reviews.oldest!)}.</span>
            </Link>
          </li>
        )}
        {outOfStock.length > 0 && (
          <li>
            <Link href="/admin/packs">
              <strong>{outOfStock.join(" and ")} out of stock</strong>
              <span className="muted">Customers cannot order {outOfStock.length === 1 ? "it" : "them"} now.</span>
            </Link>
          </li>
        )}
      </ul>
    </>
  );
}
