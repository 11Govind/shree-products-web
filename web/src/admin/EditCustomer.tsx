// Changing who an order goes to, after the customer asked for it on WhatsApp.
import { useState, type FormEvent } from "react";
import { INDIAN_STATES, type Customer, type CustomerField } from "../../../shared/orders";
import { api, ApiError } from "../api";
import { Problem } from "../parts";
import { reason, type SignedOut } from "./common";
import type { OrderDetail } from "./Order";

const FIELDS: Array<[CustomerField, label: string, max: number]> = [
  ["name", "Name", 80],
  ["phone", "Mobile number", 24],
  ["addressLine1", "House, street", 200],
  ["addressLine2", "Area, landmark", 200],
  ["city", "Town or city", 80],
  ["pincode", "PIN code", 7],
];

export function EditCustomer({ order, signedOut, onDone }: { order: OrderDetail; signedOut: SignedOut; onDone: (saved: OrderDetail | null) => void }) {
  const { name, phone, addressLine1, addressLine2, city, state, pincode } = order;
  const [form, setForm] = useState<Customer>({ name, phone, addressLine1, addressLine2, city, state, pincode });
  const [errors, setErrors] = useState<Partial<Record<CustomerField, string>>>({});
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem("");
    setErrors({});
    try {
      onDone(await api<OrderDetail>(`/api/admin/orders/${order.code}/customer`, { method: "PATCH", body: form }));
    } catch (error) {
      setBusy(false);
      if (signedOut(error)) return;
      if (error instanceof ApiError) setErrors(error.fields);
      setProblem(reason(error));
    }
  };
  return (
    <form className="fields" noValidate onSubmit={(e) => void save(e)}>
      {FIELDS.map(([field, label, max]) => (
        <div key={field} className="field">
          <label htmlFor={`e-${field}`}>{label}</label>
          <input
            id={`e-${field}`}
            value={form[field]}
            maxLength={max}
            autoComplete="off"
            aria-invalid={errors[field] ? true : undefined}
            aria-describedby={`e-${field}-error`}
            onChange={(e) => setForm({ ...form, [field]: e.target.value })}
          />
          <p id={`e-${field}-error`} className="error">
            {errors[field]}
          </p>
        </div>
      ))}
      <div className="field">
        <label htmlFor="e-state">State</label>
        <select id="e-state" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })}>
          {INDIAN_STATES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <Problem>{problem}</Problem>
      <div className="actions">
        <button type="submit" className="btn btn-small" disabled={busy}>
          Save customer
        </button>
        <button type="button" className="text-link" disabled={busy} onClick={() => onDone(null)}>
          Don't change
        </button>
      </div>
    </form>
  );
}
