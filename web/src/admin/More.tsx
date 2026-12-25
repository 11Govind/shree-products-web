// The smaller admin pages: reviews, shop details and numbers.
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Review, ShopText } from "../../../shared/orders";
import { formatRupees } from "../../../shared/pricing";
import { api } from "../api";
import { Problem, ReviewList } from "../parts";
import { Link } from "../router";
import { reason, when, type SignedOut } from "./Admin";

interface AdminReview extends Review {
  status: "pending" | "approved" | "rejected";
  code: string;
}

/** Loads one admin page's data and turns failures into a message. */
function useLoaded<T>(path: string, signedOut: SignedOut) {
  const [data, setData] = useState<T | null>(null);
  const [problem, setProblem] = useState("");
  const fail = useCallback(
    (error: unknown) => {
      if (!signedOut(error)) setProblem(reason(error));
    },
    [signedOut],
  );
  useEffect(() => {
    api<T>(path).then(setData, fail);
  }, [path, fail]);
  return { data, setData, problem, setProblem, fail };
}

const STATE = { pending: "Waiting for you", approved: "Shown in the shop", rejected: "Hidden" };

export function ReviewsAdmin({ signedOut }: { signedOut: SignedOut }) {
  const { data, setData, problem, setProblem, fail } = useLoaded<{ reviews: AdminReview[] }>("/api/admin/reviews", signedOut);
  const change = (id: string, body: { status?: string; reply?: string }) => {
    setProblem("");
    api<{ reviews: AdminReview[] }>(`/api/admin/reviews/${id}`, { method: "PATCH", body }).then(setData, fail);
  };
  return (
    <>
      <div className="ad-head">
        <h1>Reviews</h1>
      </div>
      <p className="muted">Customers can review an order once you mark it delivered. A review shows in the shop only after you choose Show. You can reply, but not change their words.</p>
      <Problem>{problem}</Problem>
      {data?.reviews.length === 0 && <p className="ad-empty">No reviews yet.</p>}
      <ul className="ad-reviews">
        {data?.reviews.map((r) => (
          <li key={r.id} className="ad-card">
            <p>
              <strong>{STATE[r.status]}</strong>{" "}
              <span className="muted num">
                {when(r.at)}, order <Link href={`/admin/orders/${r.code}`}>{r.code}</Link>
              </span>
            </p>
            <ReviewList reviews={[r]} />
            <form
              key={r.reply ?? ""}
              onSubmit={(e) => {
                e.preventDefault();
                change(r.id, { reply: String(new FormData(e.currentTarget).get("reply") ?? "") });
              }}
            >
              <label htmlFor={`reply-${r.id}`}>Your reply (optional)</label>
              <input id={`reply-${r.id}`} name="reply" defaultValue={r.reply ?? ""} maxLength={500} autoComplete="off" />
              <button type="submit" className="ad-btn">
                Save reply
              </button>
            </form>
            <p className="ad-tools">
              {r.status !== "approved" && (
                <button type="button" className="btn btn-small" onClick={() => change(r.id, { status: "approved" })}>
                  Show
                </button>
              )}
              {r.status !== "rejected" && (
                <button type="button" className="ad-btn" onClick={() => change(r.id, { status: "rejected" })}>
                  Hide
                </button>
              )}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}

export function ShopDetails({ signedOut }: { signedOut: SignedOut }) {
  const { data, setData, problem, setProblem, fail } = useLoaded<ShopText>("/api/admin/shop", signedOut);
  const [saved, setSaved] = useState("");
  const save = (event: FormEvent) => {
    event.preventDefault();
    setProblem("");
    setSaved("");
    api<ShopText>("/api/admin/shop", { method: "PATCH", body: data }).then((text) => {
      setData(text);
      setSaved("Saved. The shop shows it from the next page someone opens.");
    }, fail);
  };
  const field = (name: keyof ShopText, label: string, hint: string, long = false) => {
    const props = { id: `d-${name}`, value: data?.[name] ?? "", maxLength: 2000, "aria-describedby": `d-${name}-hint` };
    return (
      <div className="field">
        <label htmlFor={`d-${name}`}>{label}</label>
        {long ? (
          <textarea {...props} rows={4} onChange={(e) => data && setData({ ...data, [name]: e.target.value })} />
        ) : (
          <input {...props} onChange={(e) => data && setData({ ...data, [name]: e.target.value })} />
        )}
        <p id={`d-${name}-hint`} className="hint">
          {hint}
        </p>
      </div>
    );
  };
  return (
    <>
      <div className="ad-head">
        <h1>Shop details</h1>
      </div>
      <p className="muted">These texts appear on the shop's pages exactly as you write them. Leave one empty and the page asks people to message you instead.</p>
      {data && (
        <form className="fields ad-shop" onSubmit={save}>
          {field("deliveryTime", "How long delivery takes", "For example, how soon you send an order and how many days it usually takes. Shown on the Delivery page, on every fruit's page and in the questions.", true)}
          {field("returnsPolicy", "What you do when something is wrong with a parcel", "For example, when you send a new pack or give the money back, and how soon someone must tell you. Shown on the Cancellations and refunds page.", true)}
          {field("grievanceName", "Name of the person for complaints", "Shown on the Privacy and Terms pages.")}
          {field("grievanceContact", "How to reach them", "Phone number or email address. This will be public.")}
          <button type="submit" className="btn">
            Save
          </button>
        </form>
      )}
      <p role="status" className="ad-saved">
        {saved}
      </p>
      <Problem>{problem}</Problem>
    </>
  );
}

interface NumbersData {
  since: string;
  events: Partial<Record<"home" | "fruit" | "add" | "cart" | "checkout", number>>;
  orders: { placed: number; paid: number; takingsPaise: number };
}

export function Numbers({ signedOut }: { signedOut: SignedOut }) {
  const { data, problem } = useLoaded<NumbersData>("/api/admin/numbers", signedOut);
  const rows: Array<[string, number]> = data
    ? [
        ["Opened the home page", data.events.home ?? 0],
        ["Looked at a fruit", data.events.fruit ?? 0],
        ["Added a pack", data.events.add ?? 0],
        ["Opened the cart", data.events.cart ?? 0],
        ["Opened checkout", data.events.checkout ?? 0],
        ["Placed an order", data.orders.placed],
        ["Paid", data.orders.paid],
      ]
    : [];
  const most = Math.max(1, ...rows.map(([, n]) => n));
  return (
    <>
      <div className="ad-head">
        <h1>Numbers</h1>
      </div>
      <Problem>{problem}</Problem>
      {data && (
        <>
          <p className="muted">
            The last 30 days. Each visit counts once per step. No one is identified, and visitors who ask not to be tracked are left out, so the visit numbers are a little low.
          </p>
          <table className="ad-numbers">
            <tbody>
              {rows.map(([label, n]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td className="num">{n.toLocaleString("en-IN")}</td>
                  <td aria-hidden="true">
                    <meter max={most} value={n} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Paid orders in this time add up to <strong className="num">{formatRupees(data.orders.takingsPaise)}</strong>, with delivery.
          </p>
        </>
      )}
    </>
  );
}
