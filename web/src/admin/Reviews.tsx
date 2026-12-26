// Reviews wait here until the owner shows them. The customer's words and stars
// can never be changed.
import { useState } from "react";
import type { Review } from "../../../shared/orders";
import { api } from "../api";
import { Problem, ReviewList } from "../parts";
import { Link } from "../router";
import { Changes, count, useLoaded, Waiting, when, type Change, type PageProps } from "./common";

type State = "pending" | "approved" | "rejected";
interface AdminReview extends Review {
  status: State;
  code: string;
  moderatedAt: string | null;
}
interface ReviewData {
  reviews: AdminReview[];
  changes: Change[];
}

const STATE: Record<State, string> = { pending: "Waiting for you", approved: "Shown in the shop", rejected: "Hidden" };
const TAB: Record<State, string> = { pending: "Waiting", approved: "Shown", rejected: "Hidden" };
const STATES = ["pending", "approved", "rejected"] as const;
const REPLIES: Array<[label: string, text: (name: string) => string]> = [
  ["Thank them", (name) => `Thank you, ${name}. We are happy you liked it.`],
  ["Say sorry", (name) => `We are sorry, ${name}. Please message us on WhatsApp so that we can put this right.`],
];

export function Reviews({ signedOut }: PageProps) {
  const { data, setData, problem, setProblem, fail, retry } = useLoaded<ReviewData>("/api/admin/reviews", signedOut);
  const [picked, setPicked] = useState<State | "all" | null>(null);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  if (!data) return <Waiting problem={problem} retry={retry} />;

  const { reviews } = data;
  const number = (state: State) => reviews.filter((r) => r.status === state).length;
  const tab = picked ?? (number("pending") > 0 ? "pending" : "all");
  const list = tab === "all" ? reviews : reviews.filter((r) => r.status === tab);
  const change = async (id: string, body: { status?: string; reply?: string; removePhoto?: boolean }, done: string) => {
    setProblem("");
    setSaved("");
    setBusy(true);
    setPicked(tab); // the list stays the one the owner was looking at
    try {
      setData(await api<ReviewData>(`/api/admin/reviews/${id}`, { method: "PATCH", body }));
      setSaved(done);
    } catch (error) {
      fail(error);
    }
    setBusy(false);
  };
  const stars = [...new Set(reviews.map((r) => r.product))].map((product) => {
    const shown = reviews.filter((r) => r.product === product && r.status === "approved");
    return { product, n: shown.length, average: shown.reduce((sum, r) => sum + r.rating, 0) / shown.length };
  });
  return (
    <>
      <div className="ad-head">
        <h1>Reviews</h1>
      </div>
      {reviews.length === 0 && <p className="ad-empty">No reviews yet. Customers can review an order once you mark it delivered.</p>}
      {stars.some((s) => s.n > 0) && (
        <ul className="ad-stars">
          {stars.map(({ product, n, average }) => (
            <li key={product}>
              <strong>{product}</strong> <span className="num">{n > 0 ? `${average.toFixed(1)} out of 5, ${count(n, "review")} shown` : "none shown"}</span>
            </li>
          ))}
        </ul>
      )}
      {reviews.length > 0 && (
        <div className="ad-tabs" role="group" aria-label="Show reviews">
          {(["all", ...STATES] as const).map((state) => (
            <button key={state} type="button" aria-pressed={tab === state} onClick={() => setPicked(state)}>
              {state === "all" ? "All" : TAB[state]} <span className="num">{state === "all" ? reviews.length : number(state)}</span>
            </button>
          ))}
        </div>
      )}
      <div className={saved || problem ? "ad-toast" : undefined}>
        <p role="status" className="ad-saved">
          {saved}
        </p>
        <Problem>{problem}</Problem>
      </div>
      {reviews.length > 0 && list.length === 0 && <p className="ad-empty">{tab === "pending" ? "No reviews are waiting for you." : "No reviews here."}</p>}
      <ul className="ad-reviews">
        {list.map((r) => (
          <ReviewCard key={r.id} review={r} busy={busy} change={(body, done) => void change(r.id, body, done)} />
        ))}
      </ul>
      <Changes changes={data.changes} />
    </>
  );
}

function ReviewCard({ review: r, busy, change }: { review: AdminReview; busy: boolean; change: (body: { status?: string; reply?: string; removePhoto?: boolean }, done: string) => void }) {
  const [reply, setReply] = useState(r.reply ?? "");
  return (
    <li className="ad-card">
      <p>
        <span className={`badge badge-review-${r.status}`}>{STATE[r.status]}</span>{" "}
        <span className="muted num">
          Written {when(r.at)}, order <Link href={`/admin/orders/${r.code}`}>{r.code}</Link>
          {r.moderatedAt && `. You last changed it ${when(r.moderatedAt)}`}
        </span>
      </p>
      <ReviewList reviews={[r]} photos="/api/admin/reviews" />
      <div className="ad-buttons">
        {r.status !== "approved" && (
          <button type="button" className="btn btn-small" disabled={busy} onClick={() => change({ status: "approved" }, `The review by ${r.firstName} now shows in the shop.`)}>
            Show
          </button>
        )}
        {r.status !== "rejected" && (
          <button type="button" className="ad-btn" disabled={busy} onClick={() => change({ status: "rejected" }, `The review by ${r.firstName} is hidden from the shop.`)}>
            Hide
          </button>
        )}
        {r.photo && (
          <button type="button" className="ad-btn ad-danger" disabled={busy} onClick={() => window.confirm("Delete this photo? This cannot be undone. The review stays.") && change({ removePhoto: true }, "The photo is deleted.")}>
            Delete photo
          </button>
        )}
      </div>
      <form
        className="field"
        onSubmit={(e) => {
          e.preventDefault();
          change({ reply }, reply.trim() ? `Your reply to ${r.firstName} is saved.` : `Your reply to ${r.firstName} is removed.`);
        }}
      >
        <label htmlFor={`reply-${r.id}`}>Your reply, shown under the review (optional)</label>
        <textarea id={`reply-${r.id}`} rows={2} maxLength={500} value={reply} onChange={(e) => setReply(e.target.value)} />
        <div className="ad-buttons">
          <button type="submit" className="ad-btn" disabled={busy || reply.trim() === (r.reply ?? "")}>
            Save reply
          </button>
          {!reply &&
            REPLIES.map(([label, text]) => (
              <button key={label} type="button" className="ad-link" onClick={() => setReply(text(r.firstName))}>
                {label}
              </button>
            ))}
        </div>
      </form>
    </li>
  );
}
