import { lazy, Suspense, useEffect } from "react";
import { count } from "./count";
import { AboutPage, PrivacyPage, RefundsPage, ShippingPage, TermsPage } from "./pages/Info";
import { OrderPhotoPage } from "./pages/OrderPhoto";
import { PayPage } from "./pages/Pay";
import { readPayPath } from "../../shared/payment";
import { rememberSource } from "./orderStorage";
import { CartPage } from "./pages/Cart";
import { CheckoutPage } from "./pages/Checkout";
import { ConfirmationPage } from "./pages/Confirmation";
import { Home } from "./pages/Home";
import { NotFound } from "./pages/NotFound";
import { ProductPage } from "./pages/Product";
import { TrackPage } from "./pages/Track";
import { Footer, Header, OrderBar } from "./parts";
import { useFocusOnNewPage, usePath } from "./router";
import { ShopProvider } from "./shop";

// Customers never download the back office.
const Admin = lazy(() => import("./admin/Admin"));

rememberSource();

function page(path: string) {
  if (path === "/") return <Home />;
  if (path === "/cart") return <CartPage />;
  if (path === "/checkout") return <CheckoutPage />;
  if (path === "/track") return <TrackPage />;
  if (path === "/about") return <AboutPage />;
  if (path === "/shipping") return <ShippingPage />;
  if (path === "/refunds") return <RefundsPage />;
  if (path === "/privacy") return <PrivacyPage />;
  if (path === "/terms") return <TermsPage />;
  const fruit = /^\/fruit\/([a-z0-9-]+)$/.exec(path);
  if (fruit) return <ProductPage key={fruit[1]} slug={fruit[1]!} />;
  const order = /^\/order\/([A-Z0-9-]+)$/.exec(path);
  if (order) return <ConfirmationPage key={order[1]} code={order[1]!} />;
  const photo = /^\/photo\/([0-9a-f]{32})$/.exec(path);
  if (photo) return <OrderPhotoPage key={photo[1]} token={photo[1]!} />;
  const payment = readPayPath(path);
  if (payment) return <PayPage payment={payment} />;
  return <NotFound />;
}

export function App() {
  const path = usePath().replace(/(.)\/+$/, "$1");
  useFocusOnNewPage(path);
  const admin = path === "/admin" || path.startsWith("/admin/");
  useEffect(() => {
    if (!admin) count("visit");
  }, [admin]);
  if (admin) {
    return (
      <Suspense fallback={<p className="wrap page">Loading…</p>}>
        <Admin path={path} />
      </Suspense>
    );
  }
  const shopping = path === "/" || path.startsWith("/fruit/");
  return (
    <ShopProvider>
      <Header path={path} />
      {page(path)}
      <Footer />
      {shopping && <OrderBar />}
    </ShopProvider>
  );
}
