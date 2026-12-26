// Paying by UPI: one page per order, with a code to scan. The order number and
// amount are in its address, and the Worker shows it only while that order waits
// for exactly that amount. The UPI ID is fixed here, never read from an address.
import { MAKER } from "./facts";

/** A made-up ID until the owner gives the real one. No bank uses "@dummy", so nothing can be paid to it. */
export const UPI_ID = "shreeproducts@dummy";
export const UPI_IS_TEST = UPI_ID.endsWith("@dummy");

export interface Payment {
  code: string;
  amountPaise: number;
}

const rupees = (paise: number): string => (paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2));

/** "/pay/SP-1226-Q7Y9/200" */
export const payPath = ({ code, amountPaise }: Payment): string => `/pay/${code}/${rupees(amountPaise)}`;

export function readPayPath(path: string): Payment | null {
  const found = /^\/pay\/(SP-[A-Z0-9]{4}-[A-Z0-9]{4})\/([1-9]\d{0,6}(?:\.\d{2})?)$/.exec(path);
  return found && { code: found[1]!, amountPaise: Math.round(Number(found[2]) * 100) };
}

/** What a UPI app opens, and what the code to scan holds. */
export const upiLink = ({ code, amountPaise }: Payment): string =>
  `upi://pay?pa=${UPI_ID}&pn=${encodeURIComponent(MAKER)}&am=${(amountPaise / 100).toFixed(2)}&cu=INR&tn=${code}`;
