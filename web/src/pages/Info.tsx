// Our story and the policies. Everything here is either a published fact or
// what the software really does.
import type { ReactNode } from "react";
import { ADDRESS, BRAND, FSSAI, INSTAGRAM, MAKER, PAGES, PHONE_DISPLAY, TAGLINE, WHATSAPP } from "../../../shared/facts";
import { formatRupees } from "../../../shared/pricing";
import { MESSAGES } from "../content";
import { Address, LoadState, Steps, WhatsApp } from "../parts";
import { Link } from "../router";
import { usePageTitle } from "../head";
import { useShop } from "../shop";

function Info({ path, heading, children }: { path: string; heading: string; children: ReactNode }) {
  usePageTitle(PAGES[path]!.title);
  const { catalogue } = useShop();
  return (
    <main className="page wrap info">
      <h1>{heading}</h1>
      {catalogue ? children : <LoadState />}
    </main>
  );
}

const Ask = ({ children }: { children: ReactNode }) => <WhatsApp text="Hello Shree Products, I have a question.">{children}</WhatsApp>;

export function AboutPage() {
  return (
    <Info path="/about" heading="Our story">
      <p className="lede">
        {MAKER} is a family business in Honnavar, a town on the coast of Uttara Kannada in Karnataka. We dry fruit and sell it as {BRAND}.
      </p>
      <h2>How we make it</h2>
      <p>We buy the fruit ripe, from growers we know personally.</p>
      <Steps />
      <p>Then we pack it ourselves and send it by India Post to any address in India.</p>
      <h2>What goes in</h2>
      <p>
        Banana and chikku are only the fruit. We dry pineapple with sugar and salt, and papaya with sugar. We use no preservatives, no colour and no
        oil in any of them. The ingredients are on every pack and on every fruit's page here.
      </p>
      <h2>Where to find us</h2>
      <address>
        <Address />
      </address>
      <p>
        <WhatsApp text={MESSAGES.order}>Message us on WhatsApp</WhatsApp>, call <a href={`tel:+${WHATSAPP}`}>{PHONE_DISPLAY}</a>, or follow{" "}
        <a href={INSTAGRAM} target="_blank" rel="noopener">
          @_shree_products on Instagram
        </a>
        .
      </p>
      <p className="tagline">{TAGLINE}</p>
      <Link className="btn" href="/#fruits">
        See the four fruits
      </Link>
    </Info>
  );
}

export function ShippingPage() {
  const { catalogue } = useShop();
  return (
    <Info path="/shipping" heading="Delivery">
      <h2>What it costs</h2>
      {catalogue && (
        <p>
          {formatRupees(catalogue.delivery.deliveryFeePaise)} for an order of fewer than {catalogue.delivery.freeFromPacks} packs. Free for{" "}
          {catalogue.delivery.freeFromPacks} packs or more, in any mix of fruits.
        </p>
      )}
      <h2>Where we send</h2>
      <p>To any address in India, by India Post.</p>
      <h2>How long it takes</h2>
      <p>
        It depends on where you live. <Ask>Ask us on WhatsApp</Ask> with your PIN code before you order.
      </p>
      <h2>What happens after you order</h2>
      <ol>
        <li>We confirm your order on WhatsApp.</li>
        <li>You pay by UPI.</li>
        <li>We pack your fruit in Honnavar and hand it to India Post.</li>
        <li>
          You can follow each step on <Link href="/track">Track your order</Link>. The India Post tracking number appears there once your parcel is sent.
        </li>
      </ol>
    </Info>
  );
}

export function RefundsPage() {
  return (
    <Info path="/refunds" heading="Cancellations and refunds">
      <h2>Cancelling an order</h2>
      <p>
        Until we confirm your order, you can cancel it yourself. Open <Link href="/track">Track your order</Link>, enter your order number and mobile
        number, and choose Cancel this order. You have not paid at that point, so there is nothing to refund.
      </p>
      <p>
        Once we have confirmed it, <Ask>message us on WhatsApp</Ask> with your order number.
      </p>
      <h2>If something is wrong with your parcel</h2>
      <p>
        <Ask>Message us on WhatsApp</Ask> with your order number and a photo of the problem, and we will reply there.
      </p>
    </Info>
  );
}

export function PrivacyPage() {
  return (
    <Info path="/privacy" heading="Privacy">
      <h2>What we keep when you order</h2>
      <p>Your name, mobile number, delivery address, what you ordered, and the payment and parcel reference numbers. We use them only to make, send and look after your order.</p>
      <h2>Who else sees it</h2>
      <ul>
        <li>India Post gets the name, address and phone number on the parcel.</li>
        <li>WhatsApp carries the messages we send each other.</li>
        <li>Cloudflare runs this website and stores the orders for us.</li>
      </ul>
      <p>We do not sell your details or use them for advertising.</p>
      <h2>If we take a photo of your order</h2>
      <p>We may add a photo of your order. It shows on your tracking page, and at a private link that we send only to you.</p>
      <h2>If you write a review</h2>
      <p>We show the first name, stars, words and photo you send, after we have checked them. We remove hidden data from the photo, such as where it was taken.</p>
      <h2>In your browser</h2>
      <p>
        This site has no advertising or tracking cookies. Your browser remembers your cart, and the address you are typing until you order or close the
        tab. We count how many visits reach each step, without knowing who made them. To stop misuse, we keep a scrambled form of your internet address
        for a short time. An Instagram video loads only if you open it, and then Instagram's own rules apply.
      </p>
      <h2>Having your details removed</h2>
      <p>
        We keep them until you ask us to remove them. <Ask>Message us on WhatsApp</Ask> from the number you ordered with. Once your order is complete,
        we remove your name, phone and address, the photo of your order, and the name and photo on any review. We keep only what was sold, for how much, and the payment reference.
      </p>
      <Contact />
    </Info>
  );
}

export function TermsPage() {
  return (
    <Info path="/terms" heading="Terms">
      <h2>Who you buy from</h2>
      <p>
        {MAKER}, {ADDRESS.join(", ")}. FSSAI No. {FSSAI}.
      </p>
      <h2>Ordering and paying</h2>
      <p>
        Placing an order here is a request to buy. No money is taken on this site. The sale is agreed when we confirm the order on WhatsApp, and you then
        pay by UPI. If we cannot supply something, we will tell you before you pay.
      </p>
      <p>Prices are in Indian rupees. The total you see at checkout, with delivery, is the total you pay.</p>
      <h2>The food</h2>
      <p>
        Please read the ingredients before you eat it, above all if you have an allergy or need to avoid sugar or salt. The manufacture and expiry dates
        are printed on the pack.
      </p>
      <h2>Delivery, cancellations and refunds</h2>
      <p>
        See <Link href="/shipping">Delivery</Link> and <Link href="/refunds">Cancellations and refunds</Link>.
      </p>
      <Contact />
    </Info>
  );
}

function Contact() {
  return (
    <>
      <h2>Questions and complaints</h2>
      <p>
        <Ask>WhatsApp</Ask> or call <a href={`tel:+${WHATSAPP}`}>{PHONE_DISPLAY}</a>.
      </p>
    </>
  );
}
