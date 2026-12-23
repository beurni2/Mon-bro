"use client";
// Where a page stands in its area, above its title (src/areas.ts, `wayfinding`): the area's pages on
// a list, the way back on a page below one. From 768 points the pages are a row of tabs; below, the
// page's name opens their list, with no script. Drawn once by the frame (./layout.tsx), so it stays
// where it is from one page to the next.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { use } from "react";

import { wayfinding, type OpenPage } from "../../src/areas.ts";
import { t } from "../../src/strings.ts";
import { Icon } from "../icons.tsx";
import { ViewerContext } from "./viewer-context.tsx";

export function Wayfinding() {
  const pathname = usePathname();
  const { roles } = use(use(ViewerContext));
  const way = wayfinding(pathname, roles);
  if (way === null) return null;
  if (way.kind === "back") {
    return (
      <p className="way-back">
        <Link className="link-button" href={way.href} prefetch={false}>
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
