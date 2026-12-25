// A small router: page paths plus #section links, no dependency needed.
import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from "react";

const CHANGED = "shree:navigate";

export function navigate(to: string, replace = false): void {
  if (replace) history.replaceState(null, "", to);
  else history.pushState(null, "", to);
  window.dispatchEvent(new Event(CHANGED));
}

export function usePath(): string {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    let last = location.pathname;
    const update = () => {
      setPath(location.pathname);
      if (location.hash) requestAnimationFrame(scrollToHash);
      else if (location.pathname !== last) window.scrollTo({ top: 0, behavior: "instant" });
      last = location.pathname;
    };
    const back = () => setPath((last = location.pathname));
    window.addEventListener(CHANGED, update);
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener(CHANGED, update);
      window.removeEventListener("popstate", back);
    };
  }, []);
  return path;
}

export function scrollToHash(): void {
  const id = location.hash.slice(1);
  if (id) document.getElementById(id)?.scrollIntoView();
}

export function Link({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const go = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(href);
  };
  return <a href={href} onClick={go} {...rest} />;
}
