import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes } from "react";
import { PAGES } from "../../../shared/facts";
import { checkCustomer, INDIAN_STATES, type Customer, type CustomerField } from "../../../shared/orders";
import { stateForPincode } from "../../../shared/pincode";
import { formatRupees } from "../../../shared/pricing";
import { ApiError, placeOrder } from "../api";
import { MESSAGES } from "../content";
import { count } from "../count";
import { checkoutKey, loadDraft, loadSource, saveDraft, saveLastOrder } from "../orderStorage";
import { LoadState, OrderLines, Problem, Totals, WhatsApp } from "../parts";
import { Link, navigate } from "../router";
import { usePageTitle } from "../head";
import { soldOutText, useShop } from "../shop";

const FIELDS: CustomerField[] = ["name", "phone", "pincode", "addressLine1", "addressLine2", "city", "state"];

export function CheckoutPage() {
  const { catalogue, quote, soldOut, emptyCart, reload } = useShop();
  usePageTitle(PAGES["/checkout"]!.title);
  useEffect(() => count("checkout"), []);
  const [customer, setCustomer] = useState<Customer>(loadDraft);
  const [errors, setErrors] = useState<Partial<Record<CustomerField, string>>>({});
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const suggested = useRef("");

  useEffect(() => saveDraft(customer), [customer]);

  if (!catalogue || !quote) {
    return (
      <main className="page wrap">
        <h1>Checkout</h1>
        <LoadState />
      </main>
    );
  }
  if (quote.packs === 0) {
    return (
      <main className="page wrap narrow">
        <h1>Nothing to check out yet.</h1>
        {soldOut.length > 0 ? <Problem>{soldOutText(soldOut)}</Problem> : <p className="lede">Your cart is empty.</p>}
        <Link className="btn" href="/#fruits">
          {soldOut.length > 0 ? "Choose another fruit" : "Choose your packs"}
        </Link>
      </main>
    );
  }

  const set = (field: CustomerField, value: string) => {
    const next = { ...customer, [field]: value };
    // Fill in the state from the PIN code, but never over one the customer chose.
    if (field === "pincode" && (next.state === "" || next.state === suggested.current)) {
      suggested.current = stateForPincode(value);
      if (suggested.current) next.state = suggested.current;
    }
    setCustomer(next);
    if (errors[field]) setErrors((e) => ({ ...e, [field]: checkCustomer(next).errors[field] }));
  };
  const leave = (field: CustomerField) => {
    if (customer[field].trim()) setErrors((e) => ({ ...e, [field]: checkCustomer(customer).errors[field] }));
  };
  const showErrors = (found: Partial<Record<CustomerField, string>>) => {
    setErrors(found);
    const first = FIELDS.find((f) => found[f]);
    if (first) (form.current?.elements.namedItem(first) as HTMLElement | null)?.focus();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    const checked = checkCustomer(customer);
    if (Object.keys(checked.errors).length > 0) return showErrors(checked.errors);
    setSending(true);
    setProblem("");
    try {
      const { order } = await placeOrder({
        clientKey: checkoutKey(),
        lines: quote.lines.map(({ sku, quantity }) => ({ sku, quantity })),
        customer: checked.customer,
        expectedTotalPaise: quote.totalPaise,
        source: loadSource(),
      });
      count("order");
      saveLastOrder({ receipt: order, customer: checked.customer });
      navigate(`/order/${order.code}`, true);
      emptyCart();
    } catch (error) {
      setSending(false);
      setProblem(error instanceof ApiError ? error.message : "Something went wrong. Please try again.");
      if (error instanceof ApiError && error.status === 422) showErrors(error.fields);
      if (error instanceof ApiError && error.status === 409) await reload();
    }
  };

  const field = (name: CustomerField, label: string, props: InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) => (
    <div className={`field field-${name}`}>
      <label htmlFor={`c-${name}`}>{label}</label>
      <input
        id={`c-${name}`}
        name={name}
        value={customer[name]}
        onChange={(e) => set(name, e.target.value)}
        onBlur={() => leave(name)}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={`c-${name}-help`}
        required={name !== "addressLine2"}
        {...props}
      />
      <p id={`c-${name}-help`} className={errors[name] ? "error" : "hint"}>
        {errors[name] ?? hint}
      </p>
    </div>
  );

  return (
    <main className="page wrap">
      <p className="crumb">
        <Link href="/cart">Back to cart</Link>
      </p>
      <h1>Checkout</h1>
      <form ref={form} className="two" noValidate onSubmit={(e) => void submit(e)}>
        <div className="fields">
          <div>
            <h2 className="h-small">Your details</h2>
            <p className="hint">We need everything here unless it says optional.</p>
          </div>
          {field("name", "Full name", { autoComplete: "name", maxLength: 80 })}
          {field("phone", "Mobile number", { type: "tel", inputMode: "tel", autoComplete: "tel-national", maxLength: 24 }, "We confirm your order on WhatsApp on this number.")}
          <h2 className="h-small">Where to send it</h2>
          {field("pincode", "PIN code", { inputMode: "numeric", autoComplete: "postal-code", maxLength: 7 })}
          {field("addressLine1", "House, street", { autoComplete: "address-line1", maxLength: 200 })}
          {field("addressLine2", "Area, landmark (optional)", { autoComplete: "address-line2", maxLength: 200 })}
          <div className="field-pair">
            {field("city", "Town or city", { autoComplete: "address-level2", maxLength: 80 })}
            <div className="field">
              <label htmlFor="c-state">State</label>
              <select
                id="c-state"
                name="state"
                autoComplete="address-level1"
                required
                value={customer.state}
                onChange={(e) => set("state", e.target.value)}
                aria-invalid={errors.state ? true : undefined}
                aria-describedby="c-state-help"
              >
                <option value="">Choose…</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <p id="c-state-help" className="error">
                {errors.state}
              </p>
            </div>
          </div>
        </div>
        <aside className="panel" aria-label="Order summary">
          <OrderLines lines={quote.lines} />
          <Totals quote={quote} />
          {soldOut.length > 0 && <p>{soldOutText(soldOut)} Not part of this order.</p>}
          {quote.nudge && <p className="nudge">{quote.nudge}</p>}
          <ul className="assure">
            <li>Nothing to pay now.</li>
            <li>We reply on WhatsApp to confirm, then you pay by UPI.</li>
            <li>
              Your details are used only for this order. <Link href="/privacy">Privacy</Link>
            </li>
          </ul>
          <Problem>{problem}</Problem>
          <button type="submit" className="btn btn-wide" disabled={sending}>
            {sending ? "Placing your order…" : `Place order, ${formatRupees(quote.totalPaise)}`}
          </button>
          <WhatsApp className="text-link" text={MESSAGES.order}>
            Questions? Chat on WhatsApp
          </WhatsApp>
        </aside>
      </form>
    </main>
  );
}
