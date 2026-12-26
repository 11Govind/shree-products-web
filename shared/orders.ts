// Order rules shared by the shop, the admin and the Worker.
import { formatRupees } from "./pricing";

export const ORDER_STATUSES = ["pending", "paid", "processing", "shipped", "delivered", "cancelled", "refunded"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "New",
  paid: "Paid",
  processing: "Packing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

/** Moves the admin may make. The first one is the normal next step, except after delivery, which is the end; a refund is never a step. */
export const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  pending: ["paid", "cancelled"],
  paid: ["processing", "shipped", "refunded", "pending"],
  processing: ["shipped", "refunded", "paid"],
  shipped: ["delivered", "refunded", "processing"],
  delivered: ["refunded", "shipped"],
  cancelled: ["pending"],
  refunded: [],
};

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === "string" && (ORDER_STATUSES as readonly string[]).includes(value);
}

/** The name, phone and address can be changed until the parcel is sent. */
export const ADDRESS_OPEN: readonly OrderStatus[] = ["pending", "paid", "processing"];

export const canMove = (from: OrderStatus, to: OrderStatus): boolean => NEXT_STATUSES[from].includes(to);

/** The steps a customer sees on the tracking page, in order. */
export const TRACK_STEPS = ["placed", "confirmed", "paid", "processing", "shipped", "delivered"] as const;
export type TrackStep = (typeof TRACK_STEPS)[number];

/** The owner's lists of orders. A new order and one waiting for payment are the same status, but different jobs. */
export const JOBS = ["new", "awaiting", "paid", "processing", "shipped", "delivered", "cancelled", "refunded"] as const;
export type Job = (typeof JOBS)[number];

export const JOB_LABEL: Record<Job, string> = {
  new: "New",
  awaiting: "Awaiting payment",
  paid: "To pack",
  processing: "Packing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

export const jobOf = (status: OrderStatus, confirmed: boolean): Job => (status === "pending" ? (confirmed ? "awaiting" : "new") : status);

/** After this many days in the same place, an order is pointed out to the owner. */
export const LATE_AFTER_DAYS: Partial<Record<Job, number>> = { new: 1, awaiting: 3, paid: 2, processing: 2, shipped: 10 };

/** Where the money is, apart from where the parcel is. */
export function paymentName(o: { status: OrderStatus; totalPaise: number; refundPaise: number | null }): "Not paid" | "Paid" | "Part refunded" | "Refunded" {
  if (o.status === "refunded") return (o.refundPaise ?? o.totalPaise) < o.totalPaise ? "Part refunded" : "Refunded";
  return o.status === "pending" || o.status === "cancelled" ? "Not paid" : "Paid";
}

/** Where the parcel is. A refund does not move it. */
export function parcelJob(o: { status: OrderStatus; confirmed: boolean; shippedAt: string | null; deliveredAt: string | null }): { job: Job; name: string } {
  const job = jobOf(o.status, o.confirmed);
  if (job !== "refunded") return { job, name: JOB_LABEL[job] };
  return { job, name: o.deliveredAt ? "Delivered" : o.shippedAt ? "Shipped" : "Not sent" };
}

export interface Review {
  id: string;
  slug: string;
  product: string;
  rating: number;
  text: string;
  firstName: string;
  reply: string | null;
  photo: boolean;
  at: string;
}

export const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh",
  "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra",
  "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
  "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
];

export interface Customer {
  name: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
}
export type CustomerField = keyof Customer;

const clean = (value: unknown): string =>
  typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim() : "";

/** Digits typed on an Indian-language keyboard, such as Kannada ೫೮೧, as 0 to 9. The Unicode blocks are 128 apart. */
export const plainDigits = (text: string): string => text.replace(/(?=[\u0900-\u0d7f])\p{Nd}/gu, (d) => String((d.charCodeAt(0) - 0x966) % 0x80));

/** Accepts "+91 98765 43210", "0091 98765 43210", "098765 43210" and "9876543210". */
export const normalisePhone = (value: unknown): string =>
  plainDigits(clean(value)).replace(/\D/g, "").replace(/^0*(?:91)?0*(?=[6-9]\d{9}$)/, "");

/** Finds an order number however it was typed or pasted: "sp1226 q7y9", "Order number SP-1226-Q7Y9". */
export function readOrderCode(value: unknown): string | null {
  const found = /SP\W*(\d{4})\W*([A-Z0-9]{4})(?![A-Z0-9])/.exec(plainDigits(clean(value)).toUpperCase());
  return found && `SP-${found[1]}-${found[2]}`;
}

/** What to call a customer: "Asha" for "Asha Rao", but the whole name for "K. S. Rao" or "Dr. Anand". */
export function greetingName(name: string): string {
  const first = name.split(" ")[0]!;
  return /^(?:(?:\p{L}\.?){1,2}|(?:\p{L}\.)+|(?:mr|mrs|ms|miss|dr|prof|smt|shri|sri)\.?)$/iu.test(first) ? name : first;
}

export function checkCustomer(input: unknown): { customer: Customer; errors: Partial<Record<CustomerField, string>> } {
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const customer: Customer = {
    name: clean(raw.name),
    phone: normalisePhone(raw.phone),
    addressLine1: clean(raw.addressLine1),
    addressLine2: clean(raw.addressLine2),
    city: clean(raw.city),
    state: clean(raw.state),
    pincode: plainDigits(clean(raw.pincode)).replace(/\s/g, ""),
  };
  const errors: Partial<Record<CustomerField, string>> = {};
  if (customer.name.length < 1 || customer.name.length > 80) errors.name = "Please enter your name.";
  if (!/^[6-9]\d{9}$/.test(customer.phone)) errors.phone = "Enter a 10-digit mobile number.";
  if (customer.addressLine1.length < 3 || customer.addressLine1.length > 200) errors.addressLine1 = "Please enter the house and street.";
  if (customer.addressLine2.length > 200) errors.addressLine2 = "Please keep this under 200 letters.";
  if (customer.city.length < 2 || customer.city.length > 80) errors.city = "Please enter the town or city.";
  if (!INDIAN_STATES.includes(customer.state)) errors.state = "Choose your state.";
  if (!/^[1-9]\d{5}$/.test(customer.pincode)) errors.pincode = "Enter a 6-digit PIN code.";
  return { customer, errors };
}

export interface OrderLine {
  sku: string;
  name: string;
  packLabel: string;
  unitPricePaise: number;
  quantity: number;
}

export interface Receipt {
  code: string;
  status: OrderStatus;
  createdAt: string;
  lines: OrderLine[];
  subtotalPaise: number;
  deliveryPaise: number;
  totalPaise: number;
}

/** The order as a WhatsApp message, in the live site's wording. */
export function whatsappOrderText(receipt: Receipt, customer: Customer): string {
  const address = [customer.addressLine1, customer.addressLine2, customer.city, customer.state].filter(Boolean).join(", ");
  return [
    `New order ${receipt.code}`,
    "",
    ...receipt.lines.map((l) => `${l.quantity} x ${l.name} (${l.packLabel}): ${formatRupees(l.unitPricePaise * l.quantity)}`),
    "",
    `Subtotal: ${formatRupees(receipt.subtotalPaise)}`,
    `Delivery: ${receipt.deliveryPaise > 0 ? formatRupees(receipt.deliveryPaise) : "free"}`,
    `Total: ${formatRupees(receipt.totalPaise)}`,
    "",
    `Name: ${customer.name}`,
    `Phone: ${customer.phone}`,
    `Address: ${address}`,
    `Pincode: ${customer.pincode}`,
  ].join("\n");
}

export const waLink = (number: string, text: string): string => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
