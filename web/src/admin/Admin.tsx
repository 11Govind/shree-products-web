// The back office: orders and packs, for the owner only. Every request is
// checked by the Worker; hiding this page is not what protects the data.
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../api";
import { BrandMark } from "../BrandMark";
import { usePageTitle } from "../head";
import { Problem } from "../parts";
import { Link } from "../router";
import { Analytics } from "./Analytics";
import { reason, type SignedOut } from "./common";
import { OrderPage } from "./Order";
import { forgetList, Orders } from "./Orders";
import { Packs } from "./Packs";
import { Paper } from "./Paper";
import { Reviews } from "./Reviews";
import { Today } from "./Today";
import "./admin.css";

const PAGES = [
  ["/admin", "Today", Today],
  ["/admin/orders", "Orders", Orders],
  ["/admin/packs", "Prices and stock", Packs],
  ["/admin/reviews", "Reviews", Reviews],
  ["/admin/analytics", "Analytics", Analytics],
] as const;

export default function Admin({ path }: { path: string }) {
  const [session, setSession] = useState<"checking" | "in" | "out">("checking");
  const [setup, setSetup] = useState("");
  const [waiting, setWaiting] = useState<Record<string, number>>({});
  const [, code, paper] = /^\/admin\/orders\/([A-Z0-9-]+)(?:\/(label|bill))?$/.exec(path) ?? [];
  const address = code ? "/admin/orders" : path === "/admin/numbers" ? "/admin/analytics" : path; // its old address
  const [here, title, Page] = PAGES.find(([href]) => href === address) ?? PAGES[0];
  usePageTitle(`${code ?? title} | Shree admin`);

  const signedOut: SignedOut = useCallback((error) => {
    const out = error instanceof ApiError && error.status === 401;
    if (out) setSession("out");
    return out;
  }, []);

  // Asked again on every page, so the numbers in the menu keep up.
  useEffect(() => {
    api<{ orders: number; reviews: number }>("/api/admin/session").then(
      ({ orders, reviews }) => {
        setWaiting({ "/admin/orders": orders, "/admin/reviews": reviews });
        setSession("in");
      },
      (error: unknown) => {
        if (signedOut(error)) return;
        if (session !== "checking") return; // a weak connection does not sign anyone out
        setSetup(reason(error));
        setSession("out");
      },
    );
  }, [path, session, signedOut]);

  if (session === "checking") return <p className="ad-page">Loading…</p>;
  if (session === "out") return <Login setup={setup} onDone={() => setSession("in")} />;

  const leave = () => {
    forgetList();
    void api("/api/admin/logout", { method: "POST", body: {} }).finally(() => setSession("out"));
  };
  if (code && paper) return <Paper key={path} code={code} kind={paper as "label" | "bill"} signedOut={signedOut} />;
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
              <span>
                {label === "Prices and stock" ? (
                  <>
                    <span className="ad-long">Prices and </span>stock
                  </>
                ) : (
                  label
                )}
              </span>
              {(waiting[href] ?? 0) > 0 && (
                <span className="ad-count num">
                  {waiting[href]}
                  <span className="sr"> waiting</span>
                </span>
              )}
            </Link>
          ))}
        </nav>
        <button type="button" className="ad-out" onClick={leave}>
          Sign out
        </button>
      </header>
      <main className="ad-page">
        {code ? <OrderPage key={code} code={code} signedOut={signedOut} /> : <Page signedOut={signedOut} />}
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

