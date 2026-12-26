// A small router: page paths plus #section links, no dependency needed.
import { useEffect, useRef, useState, type AnchorHTMLAttributes, type MouseEvent } from "react";

const CHANGED = "shree:navigate";

// The section of the page a link asked for, such as "fruits" in "/#fruits".
// It is kept here and not in the address: with a #section in the address, the
// browser jumps to it on Back instead of returning to where the visitor was.
let section = location.hash.slice(1);
if (section) history.replaceState(null, "", location.pathname + location.search);

export function navigate(to: string, replace = false): void {
  const [path = "/", asked = ""] = to.split("#");
  section = asked;
  if (!(asked && path === location.pathname)) {
    if (replace) history.replaceState(null, "", path);
    else history.pushState(null, "", path);
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function usePath(): string {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    let last = location.pathname;
    const update = () => {
      setPath(location.pathname);
      if (section) requestAnimationFrame(() => scrollToSection());
      else if (location.pathname !== last) window.scrollTo({ top: 0, behavior: "instant" });
      last = location.pathname;
    };
    const back = () => {
      section = "";
      setPath((last = location.pathname));
    };
    window.addEventListener(CHANGED, update);
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener(CHANGED, update);
      window.removeEventListener("popstate", back);
    };
  }, []);
  return path;
}

function scrollToSection(behavior: ScrollBehavior = "auto"): void {
  const target = section ? document.getElementById(section) : null;
  if (!target) return;
  target.scrollIntoView({ behavior });
  focusOn(target);
}

/**
 * Goes to the section in the address a page was opened with, such as
 * "/#questions". Safari moves back to the top while a page is still loading,
 * so this goes there again once it has loaded, unless the visitor has moved.
 */
export function useOpenedSection(ready: boolean): void {
  useEffect(() => {
    if (!ready || !section) return;
    if (document.readyState === "complete") return scrollToSection();
    scrollToSection("instant");
    const stop = new AbortController();
    const again = () => requestAnimationFrame(() => stop.signal.aborted || scrollToSection("instant"));
    window.addEventListener("load", again, { once: true, signal: stop.signal });
    for (const moved of ["wheel", "touchstart", "keydown"]) window.addEventListener(moved, () => stop.abort(), { once: true, passive: true, signal: stop.signal });
    return () => stop.abort();
  }, [ready]);
}

function focusOn(target: HTMLElement): void {
  if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
  target.focus({ preventScroll: true });
}

/** After moving to another page, starts keyboard and screen-reader users at its heading. */
export function useFocusOnNewPage(path: string): void {
  const last = useRef(path);
  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    const heading = document.querySelector<HTMLElement>("main h1") ?? document.querySelector<HTMLElement>("main");
    if (heading && !section) focusOn(heading);
  }, [path]);
}

export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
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
