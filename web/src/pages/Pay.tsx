import { useState } from "react";
import { BRAND, MAKER } from "../../../shared/facts";
import { payPath, UPI_ID, UPI_IS_TEST, upiLink, type Payment } from "../../../shared/payment";
import { formatRupees } from "../../../shared/pricing";
import { CopyText, WhatsApp } from "../parts";
import { usePageTitle } from "../router";

/** Opened from the link in our WhatsApp message, once we have confirmed the order. */
export function PayPage({ payment }: { payment: Payment }) {
  const total = formatRupees(payment.amountPaise);
  const [code, setCode] = useState<"loading" | "shown" | "refused">("loading");
  usePageTitle(`Pay by UPI | ${BRAND}`);
  if (code === "refused") {
    return (
      <main className="page wrap narrow">
        <h1>Please don't pay here</h1>
        <p className="lede">We could not open this payment. The order may already be paid or cancelled. If your internet is weak, open the link again.</p>
        <p>
          Not sure? <WhatsApp text={`Hello ${MAKER}, I have a question about paying for order ${payment.code}.`}>Ask us on WhatsApp</WhatsApp>.
        </p>
      </main>
    );
  }
  return (
    <main className="page wrap narrow">
      <h1>Pay {total} by UPI</h1>
      <p className="lede">
        To {MAKER}, for order <span className="num nowrap">{payment.code}</span>.
      </p>
      <div className={code === "loading" ? "pay-waiting" : ""}>
        {UPI_IS_TEST && (
          <p className="test-note">
            <strong>This is only a test.</strong> The UPI ID is made up, so nothing can be paid yet.
          </p>
        )}
        <a className="btn pay-app" href={upiLink(payment)}>
          Open my UPI app
        </a>
        <p>Scan this code with any UPI app.</p>
        {/* The Worker sends the code only while the order waits for this amount. */}
        <img className="pay-code" src={`${payPath(payment)}.png`} alt={`Code to scan: ${total} to ${UPI_ID}`} width={280} height={280} onLoad={() => setCode("shown")} onError={() => setCode("refused")} />
        <p>Or pay to this UPI ID:</p>
        <CopyText text={UPI_ID} name="UPI ID" />
        <p className="pay-done">
          When you have paid, <WhatsApp text={`Hello ${MAKER}, I have paid ${total} for order ${payment.code}.`}>tell us on WhatsApp</WhatsApp> and we will start packing.
        </p>
      </div>
    </main>
  );
}
