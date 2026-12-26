// Tells the server that a step was reached: once per tab, no visitor id, no
// cookie. Skipped when the browser asks sites not to track.
const seen = new Set<string>();

export function count(event: "visit" | "home" | "fruit" | "add" | "cart" | "checkout" | "order"): void {
  if (seen.has(event)) return;
  seen.add(event);
  if (navigator.doNotTrack === "1" || (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl) return;
  try {
    if (sessionStorage.getItem(`shree.seen.${event}`)) return;
    sessionStorage.setItem(`shree.seen.${event}`, "1");
  } catch {
    // Storage blocked: counted once per page load instead.
  }
  void fetch("/api/count", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ event }) }).catch(() => undefined);
}
