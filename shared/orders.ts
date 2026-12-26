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

/** Moves the admin may make. The first one is the normal next step. */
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

/** What the admin calls an order: a new order and one waiting for payment are different jobs. */
export const statusName = (status: OrderStatus, confirmed: boolean): string => (status === "pending" && confirmed ? "Awaiting payment" : STATUS_LABEL[status]);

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

/** Accepts "+91 98765 43210", "098765 43210" and "9876543210". */
export function normalisePhone(value: unknown): string {
  const digits = clean(value).replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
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
    pincode: clean(raw.pincode).replace(/\s/g, ""),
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
