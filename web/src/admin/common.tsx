// Small things every admin page uses.
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { Problem } from "../parts";

export const when = (at: string) =>
  new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
export const day = (at: string) => new Date(at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
export const reason = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong. Please try again.");
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

/** Shows the sign-in page again when a request says the session has ended. */
export type SignedOut = (error: unknown) => boolean;
export interface PageProps {
  signedOut: SignedOut;
}

/** Loads what a page shows, and loads it again when the address or `retry` asks for it. */
export function useLoaded<T>(path: string, signedOut: SignedOut) {
  const [data, setData] = useState<T | null>(null);
  const [problem, setProblem] = useState("");
  const [tries, setTries] = useState(0);
  const fail = useCallback(
    (error: unknown) => {
      if (!signedOut(error)) setProblem(reason(error));
    },
    [signedOut],
  );
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal }).then(
      (loaded) => {
        setData(loaded);
        setProblem("");
      },
      (error: unknown) => {
        if (!controller.signal.aborted) fail(error);
      },
    );
    return () => controller.abort();
  }, [path, tries, fail]);
  return { data, setData, problem, setProblem, fail, retry: () => setTries((n) => n + 1) };
}

/** Until the first answer arrives: "Loading…", or what went wrong and a way to try again. */
export function Waiting({ problem, retry }: { problem: string; retry: () => void }) {
  if (!problem) return <p className="ad-empty">Loading…</p>;
  return (
    <div className="ad-empty">
      <Problem>{problem}</Problem>
      <button type="button" className="ad-btn" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

export function CopyButton({ text, children }: { text: string; children: string }) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(""), 2500);
    return () => clearTimeout(timer);
  }, [said]);
  const copy = () => navigator.clipboard.writeText(text).then(() => setSaid("Copied"), () => setSaid("Could not copy"));
  return (
    <button type="button" className="ad-btn" onClick={() => void copy()}>
      {said || children}
    </button>
  );
}

export interface Change {
  name: string;
  change: string;
  at: string;
}
export function Changes({ changes }: { changes: Change[] }) {
  if (changes.length === 0) return null;
  return (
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
  );
}
