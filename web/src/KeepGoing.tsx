import { Component, type ReactNode } from "react";

/**
 * Without this, one error while drawing leaves an empty white page. It happens
 * when a part of the site was replaced by a new version, which opening the page
 * again fixes. The cart and the typed address are kept by the browser.
 */
export class KeepGoing extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page wrap narrow" role="alert">
        <h1>Please open this page again.</h1>
        <p className="lede">Something went wrong while showing it. Your cart is safe.</p>
        <button type="button" className="btn" onClick={() => location.reload()}>
          Open again
        </button>
      </main>
    );
  }
}
