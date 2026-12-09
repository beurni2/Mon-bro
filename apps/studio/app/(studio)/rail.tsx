"use client";
// The rail's built destinations: Marchés, the section F47 and F48 mark, and under it the pages
// Stage 1 builds there: Géographie; then Boutiques, S03's verification queue (handoff 2's F38 to
// F44). Each is shown only to the roles that may read it (src/roles.ts; ux §01: "Hide actions
// outside the operator's role"). The link to the page you're on carries aria-current="page"; a page
// under it, "true"; a section stays marked on every page of it, as F48 and F38 draw it.
import Link from "next/link";
import { usePathname } from "next/navigation";

import { t } from "../../src/strings.ts";
import { Icon } from "../icons.tsx";

function current(pathname: string, href: string): "page" | "true" | undefined {
  if (pathname === href) return "page";
  return href !== "/" && pathname.startsWith(`${href}/`) ? "true" : undefined;
}

export function RailLinks({ geography, shops }: { readonly geography: boolean; readonly shops: boolean }) {
  const pathname = usePathname();
  const inGeography = pathname === "/geographie" || pathname.startsWith("/geographie/");
  return (
    <ul>
      <li>
        <Link
          href="/"
          prefetch={false}
          aria-current={current(pathname, "/")}
          data-section={pathname === "/" || inGeography}
          className="rail-item"
        >
          <Icon name="markets" />
          {t("nav.markets")}
        </Link>
        {geography ? (
          <ul className="rail-sub">
            <li>
              <Link
                href="/geographie"
                prefetch={false}
                aria-current={current(pathname, "/geographie")}
                className="rail-subitem"
              >
                {t("nav.geography")}
              </Link>
            </li>
          </ul>
        ) : null}
      </li>
      {shops ? (
        <li>
          <Link
            href="/boutiques"
            prefetch={false}
            aria-current={current(pathname, "/boutiques")}
            data-section={pathname === "/boutiques" || pathname.startsWith("/boutiques/")}
            className="rail-item"
          >
            <Icon name="shops" />
            {t("nav.shops")}
          </Link>
        </li>
      ) : null}
    </ul>
  );
}
