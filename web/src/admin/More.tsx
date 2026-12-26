// The smaller admin pages: reviews and numbers.
import { useCallback, useEffect, useState } from "react";
import type { Review } from "../../../shared/orders";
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
  const [saved, setSaved] = useState("");
  const change = (id: string, body: { status?: string; reply?: string; removePhoto?: boolean }, done: string) => {
    setProblem("");
    setSaved("");
    api<{ reviews: AdminReview[] }>(`/api/admin/reviews/${id}`, { method: "PATCH", body }).then((list) => {
      setData(list);
      setSaved(done);
    }, fail);
  };
  return (
    <>
      <div className="ad-head">
        <h1>Reviews</h1>
      </div>
      <p className="muted">Customers can review an order once you mark it delivered. A review shows in the shop only after you choose Show. You can reply, but not change their words.</p>
      <p role="status" className="ad-saved">
        {saved}
      </p>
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
            <ReviewList reviews={[r]} photos="/api/admin/reviews" />
            <form
              key={r.reply ?? ""}
              onSubmit={(e) => {
                e.preventDefault();
                change(r.id, { reply: String(new FormData(e.currentTarget).get("reply") ?? "") }, `Your reply to ${r.firstName} is saved.`);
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
                <button type="button" className="btn btn-small" onClick={() => change(r.id, { status: "approved" }, `The review by ${r.firstName} now shows in the shop.`)}>
                  Show
                </button>
              )}
              {r.status !== "rejected" && (
                <button type="button" className="ad-btn" onClick={() => change(r.id, { status: "rejected" }, `The review by ${r.firstName} is hidden from the shop.`)}>
                  Hide
                </button>
              )}
              {r.photo && (
                <button type="button" className="ad-btn" onClick={() => window.confirm("Delete this photo? The review stays.") && change(r.id, { removePhoto: true }, "The photo is deleted.")}>
                  Delete photo
                </button>
              )}
            </p>
          </li>
        ))}
      </ul>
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
