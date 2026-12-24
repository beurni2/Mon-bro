"use client";
// Where a page stands in its area, above its title (src/areas.ts, `wayfinding`): the area's pages on
// a list, the way back on a page below one. From 768 points the pages are a row of tabs; below, the
// page's name opens their list, with no script. Drawn once by the frame (./layout.tsx), so it stays
// where it is from one page to the next.
// The way back finds the list as it was left (studio §3.3): its choices and its page, which the
// record's address carries, and where it was scrolled, which this visit remembers. The list itself is
// read afresh, never taken from the browser's memory: what was just decided has left it.
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { use, useEffect, useRef } from "react";

import { backTo, listAddress, wayfinding, type OpenPage } from "../../src/areas.ts";
import { t } from "../../src/strings.ts";
import { Icon } from "../icons.tsx";
import { ViewerContext } from "./viewer-context.tsx";

/** Where each page was left, by its address, for this visit: a page loaded whole forgets them. */
const leftAt = new Map<string, number>();

/** Runs `then` once the page is read: at once, or when what stands for it (./page-loading.tsx), too
 * short to be scrolled, gives way to it. Returns what gives up waiting. */
function onceRead(then: () => void): (() => void) | undefined {
  const reading = () => document.querySelector(".loading") !== null;
  if (!reading()) {
    then();
    return undefined;
  }
  const watch = new MutationObserver(() => {
    if (reading()) return;
    watch.disconnect();
    then();
  });
  watch.observe(document.body, { childList: true, subtree: true });
  return () => {
    watch.disconnect();
  };
}

/** Remembers where each page is scrolled, and takes a page reached by its way back to where it was. */
function useKeptPlace(here: string): (href: string) => void {
  // Its place is taken as the way back is pressed: a shorter page on the way there would move it.
  const returning = useRef<{ readonly to: string; readonly place: number } | null>(null);
  useEffect(() => {
    const keep = () => {
      leftAt.set(listAddress(location.pathname, new URLSearchParams(location.search)), window.scrollY);
    };
    window.addEventListener("scroll", keep, { passive: true });
    return () => {
      window.removeEventListener("scroll", keep);
    };
  }, []);
  useEffect(() => {
    // A page reached any other way starts where the browser put it; and a list whose page has emptied
    // answers with its first one, from the top.
    const back = returning.current;
    returning.current = null;
    if (back === null) {
      leftAt.set(here, window.scrollY);
      return undefined;
    }
    return onceRead(() => {
      window.scrollTo(0, back.to === here ? back.place : 0);
      leftAt.set(here, window.scrollY);
    });
  }, [here]);
  return (href) => {
    returning.current = { to: href, place: leftAt.get(href) ?? 0 };
  };
}

export function Wayfinding() {
  const pathname = usePathname();
  const query = new URLSearchParams(useSearchParams());
  const goBack = useKeptPlace(listAddress(pathname, query));
  const { roles } = use(use(ViewerContext));
  const way = wayfinding(pathname, roles);
  if (way === null) return null;
  if (way.kind === "back") {
    const href = backTo(way, query);
    return (
      <p className="way-back">
        <Link
          className="link-button"
          href={href}
          prefetch={false}
          scroll={false}
          onNavigate={() => {
            goBack(href);
          }}
        >
          <Icon name="chevron" />
          <span>
            <span className="visually-hidden">{t("nav.back")}</span>
            {t(way.label)}
          </span>
        </Link>
      </p>
    );
  }
  const area = t(way.area.name);
  const links = (className: string) => (
    <ul>
      {way.pages.map((page: OpenPage) => (
        <li key={page.key}>
          <Link
            className={className}
            href={page.href}
            prefetch={false}
            aria-current={page.key !== way.shown ? undefined : pathname === page.href ? "page" : "true"}
          >
            {t(page.label)}
          </Link>
        </li>
      ))}
    </ul>
  );
  const shown = way.pages.find((page) => page.key === way.shown);
  return (
    <>
      <nav className="tabs" aria-label={t("nav.pages", { area })}>
        {links("tab")}
      </nav>
      {/* Keyed by the address, so another page starts with its list closed. */}
      <details key={pathname} className="tabs-narrow">
        <summary>
          <span>
            <span className="secondary">{t("nav.inArea", { area })}</span>
            {shown === undefined ? null : t(shown.label)}
          </span>
          <Icon name="chevron" />
        </summary>
        <nav aria-label={t("nav.pages", { area })}>{links("menu-item")}</nav>
      </details>
    </>
  );
}
