// Prices, and which fruits can be ordered.
import { useCallback, useEffect, useState } from "react";
import { formatRupees } from "../../../shared/pricing";
import { api } from "../api";
import { Problem, Thumb } from "../parts";
import { Changes, reason, Waiting, when, type Change, type PageProps } from "./common";

interface PackRow {
  sku: string;
  slug: string;
  name: string;
  packLabel: string;
  pricePaise: number;
  active: boolean;
  changedAt: string | null;
}
interface PackList {
  variants: PackRow[];
  changes: Change[];
}

export function Packs({ signedOut }: PageProps) {
  const [packs, setPacks] = useState<PackRow[] | null>(null);
  const [changes, setChanges] = useState<Change[]>([]);
  const [undo, setUndo] = useState<PackRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");

  /** `savedPrice` is the pack whose price was just saved. A price typed for any other pack stays; one that was not touched follows the shop. */
  const show = useCallback(({ variants, changes }: PackList, before: PackRow[] = [], savedPrice = "") => {
    setPacks(variants);
    setChanges(changes);
    setPrices((now) =>
      Object.fromEntries(
        variants.map(({ sku, pricePaise }) => {
          const old = before.find((v) => v.sku === sku);
          const typed = old && sku !== savedPrice && now[sku] !== String(old.pricePaise / 100);
          return [sku, typed ? (now[sku] ?? "") : String(pricePaise / 100)];
        }),
      ),
    );
  }, []);
  const load = useCallback(() => {
    setProblem("");
    api<PackList>("/api/admin/variants").then((list) => show(list), (error: unknown) => {
      if (!signedOut(error)) setProblem(reason(error));
    });
  }, [show, signedOut]);
  useEffect(load, [load]);

  const change = async (pack: PackRow, body: { pricePaise?: number; active?: boolean }, done: string) => {
    setProblem("");
    setMessage("");
    setUndo(null);
    setBusy(true);
    try {
      show(await api(`/api/admin/variants/${pack.sku}`, { method: "PATCH", body }), packs ?? [], body.pricePaise === undefined ? "" : pack.sku);
      setMessage(done);
      if (body.active !== undefined) setUndo({ ...pack, active: body.active });
    } catch (error) {
      if (!signedOut(error)) setProblem(reason(error));
    }
    setBusy(false);
  };
  const stock = (p: PackRow) => change(p, { active: !p.active }, `${p.name} is ${p.active ? "out of stock. Customers cannot order it" : "in stock again"}.`);
  const savePrice = (p: PackRow) => {
    const pricePaise = Math.round(Number(prices[p.sku]) * 100);
    // 150 typed as 1500 or 15 is a slip worth asking about.
    const far = pricePaise > p.pricePaise * 1.5 || pricePaise < p.pricePaise / 1.5;
    if (far && !window.confirm(`Change ${p.name} from ${formatRupees(p.pricePaise)} to ${formatRupees(pricePaise)}?`)) return;
    void change(p, { pricePaise }, `${p.name} now costs ${formatRupees(pricePaise)}.`);
  };
  if (!packs) return <Waiting problem={problem} retry={load} />;
  const inStock = packs.filter((p) => p.active).length;
  return (
    <>
      <div className="ad-head">
        <h1>Prices and stock</h1>
      </div>
      <p className="muted">
        {inStock === packs.length ? "All fruits are in stock." : `${inStock} of ${packs.length} fruits are in stock.`} Changes show in the shop within about a minute. Orders already placed keep their price.
      </p>
      <ul className="ad-packs">
        {packs.map((p) => (
          <li key={p.sku} className="ad-card">
            <Thumb slug={p.slug} />
            <div className="ad-pack">
              <strong>{p.name}</strong>
              <span className="muted">Pack of {p.packLabel}</span>
              <span className="muted">{p.changedAt ? `Changed ${when(p.changedAt)}` : "Never changed"}</span>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                savePrice(p);
              }}
            >
              <label htmlFor={`p-${p.sku}`}>Price ₹</label>
              <input
                id={`p-${p.sku}`}
                type="number"
                inputMode="numeric"
                min={1}
                max={10000}
                step={1}
                required
                aria-label={`Price of ${p.name} in rupees`}
                value={prices[p.sku] ?? ""}
                onChange={(e) => setPrices({ ...prices, [p.sku]: e.target.value })}
              />
              <button type="submit" className="ad-btn" disabled={busy || Number(prices[p.sku]) * 100 === p.pricePaise}>
                Save price
              </button>
            </form>
            <button type="button" role="switch" aria-checked={p.active} aria-label={`${p.name} in stock`} className="ad-switch" disabled={busy} onClick={() => void stock(p)}>
              <span aria-hidden="true">{p.active ? "In stock" : "Out of stock"}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className={message || problem ? "ad-toast" : undefined}>
        <p role="status" className="ad-saved">
          {message}
        </p>
        <Problem>{problem}</Problem>
        {undo && (
          <button type="button" className="ad-btn" disabled={busy} onClick={() => void stock(undo)}>
            Undo
          </button>
        )}
      </div>
      <Changes changes={changes} />
    </>
  );
}
