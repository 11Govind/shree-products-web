// Ready-written WhatsApp messages. The owner picks one, changes it if needed,
// and sends it by hand: nothing is ever sent from here.
import { greetingName, type OrderLine, type OrderStatus } from "../../../shared/orders";
import { payPath, UPI_ID } from "../../../shared/payment";
import { formatRupees } from "../../../shared/pricing";

export interface Told {
  code: string;
  status: OrderStatus;
  name: string;
  confirmedAt: string | null;
  totalPaise: number;
  refundPaise: number | null;
  refundReference: string | null;
  trackingNumber: string | null;
  orderPhoto: string | null;
  lines: OrderLine[];
}

const items = (o: Told) => o.lines.map((l) => `${l.quantity} x ${l.name} (${l.packLabel})`).join(", ");
const total = (o: Told) => formatRupees(o.totalPaise);
const pay = (o: Told, origin: string) => `Please pay by UPI to: ${UPI_ID}\nOr open this to pay or scan the code: ${origin}${payPath({ code: o.code, amountPaise: o.totalPaise })}`;
const track = (o: Told, origin: string) => `${origin}/track?order=${o.code}`;

/** Which messages fit an order now, the usual one first. */
export function messagesFor(o: Told): Array<keyof typeof MESSAGES> {
  switch (o.status) {
    case "pending":
      return o.confirmedAt ? ["confirmed", "reminder", "blank"] : ["received", "blank"];
    case "paid":
    case "processing":
      return ["paid", "packed", "blank"];
    case "shipped":
      return ["shipped", "blank"];
    case "delivered":
      return ["delivered", "review", "blank"];
    case "cancelled":
      return ["cancelled", "blank"];
    case "refunded":
      return ["refunded", "blank"];
  }
}

export const MESSAGES = {
  received: { label: "Ask to confirm the order", text: (o: Told) => `Thank you for order ${o.code}: ${items(o)}. The total is ${total(o)}. Please reply to confirm and we will share the UPI details for payment.` },
  confirmed: { label: "Confirmed, with payment details", text: (o: Told, origin: string) => `Order ${o.code} is confirmed: ${items(o)}. The total is ${total(o)}.\n\n${pay(o, origin)}` },
  reminder: { label: "Payment reminder", text: (o: Told, origin: string) => `A reminder about order ${o.code}: ${items(o)}. We have not seen the payment of ${total(o)} yet.\n\n${pay(o, origin)}\n\nIf you have paid already, or do not want it any more, just tell us here.` },
  paid: { label: "Payment received", text: (o: Told) => `We have received ${total(o)} for order ${o.code}. We are packing it now.` },
  packed: { label: "Packed", text: (o: Told) => `Order ${o.code} is packed. We will send the tracking number once it is with India Post.` },
  shipped: { label: "Sent, with tracking number", text: (o: Told, origin: string) => `Order ${o.code} has been sent by India Post.${o.trackingNumber ? ` Tracking number: ${o.trackingNumber}. You can follow it on indiapost.gov.in, and see your order here: ${track(o, origin)}` : ""}` },
  delivered: { label: "Delivered", text: (o: Told) => `Order ${o.code} has been delivered. We hope you enjoy the fruit.` },
  review: { label: "Ask for a review", text: (o: Told, origin: string) => `We hope you liked the fruit from order ${o.code}. If you have a minute, please tell others what you thought. Open this and enter your mobile number: ${track(o, origin)}` },
  cancelled: { label: "Cancelled", text: (o: Told) => `Order ${o.code} is cancelled. You do not have to pay anything.` },
  refunded: {
    label: "Refund sent",
    text: (o: Told) => `We have sent ${formatRupees(o.refundPaise ?? o.totalPaise)} back to you for order ${o.code}.${o.refundReference ? ` UPI reference: ${o.refundReference}.` : ""}`,
  },
  blank: { label: "Something else", text: (o: Told) => `This is about order ${o.code}.` },
} satisfies Record<string, { label: string; text: (o: Told, origin: string) => string }>;

export function messageText(key: keyof typeof MESSAGES, o: Told, origin: string): string {
  // WhatsApp turns the first link in a message into a preview with the picture.
  const photo = o.orderPhoto && key !== "review" && key !== "cancelled" ? `\n\nHave a look at your order: ${origin}/photo/${o.orderPhoto}` : "";
  return `Hello ${greetingName(o.name)}, this is Shree Products. ${MESSAGES[key].text(o, origin)}${photo}`;
}
