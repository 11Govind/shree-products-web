import { BRAND } from "../../../shared/facts";
import { Link } from "../router";
import { usePageTitle } from "../head";

export function NotFound() {
  usePageTitle(`Page not found | ${BRAND}`);
  return (
    <main className="page wrap narrow">
      <h1>We can't find that page.</h1>
      <p className="lede">The link may be old. The fruits are all on the home page.</p>
      <Link className="btn" href="/#fruits">
        See the fruits
      </Link>
    </main>
  );
}
