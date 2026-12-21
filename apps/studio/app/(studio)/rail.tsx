"use client";
// The rail's built destinations, in ux §01's order: Marchés (the overview, F47 and F48), Catalogue
// (S02), Boutiques (S03), Demandes et offres (S05), Litiges (S04) and Paramètres (S14), each shown
// only to the roles that may read it (src/roles.ts; ux §01: "Hide actions outside the operator's
// role"). A destination's own pages are tabs above its pages' titles (./destination-tabs.tsx;
// handoff 4's part 2 notes, "Place des nouvelles pages"), so the rail lists the destinations alone.
// The link to the page you're on carries aria-current="page"; a page under it, "true"; a destination
// stays marked on every page of it, as F48 and F38 draw it.
import Link from "next/link";
import { usePathname } from "next/navigation";

import { placeOf } from "../../src/destinations.ts";
import { t } from "../../src/strings.ts";
import { Icon } from "../icons.tsx";

function current(pathname: string, href: string): "page" | "true" | undefined {
  if (pathname === href) return "page";
  return href !== "/" && pathname.startsWith(`${href}/`) ? "true" : undefined;
}

export function RailLinks({
  catalog,
  shops,
  requests,
  support,
  settings,
}: {
  readonly catalog: boolean;
  readonly shops: boolean;
  readonly requests: boolean;
  readonly support: boolean;
  /** Paramètres' first page the viewer may read (src/destinations.ts settingsPage), or null for none. */
  readonly settings: string | null;
}) {
  const pathname = usePathname();
  const inMarkets = placeOf(pathname)?.destination.key === "markets";
  return (
    <ul>
      <li>
        <Link
          href="/"
          prefetch={false}
          aria-current={current(pathname, "/")}
          data-section={inMarkets}
          className="rail-item"
        >
          <Icon name="markets" />
          {t("nav.markets")}
        </Link>
      </li>
      {catalog ? (
        <li>
          <Link
            href="/catalogue"
            prefetch={false}
            aria-current={current(pathname, "/catalogue")}
            data-section={pathname === "/catalogue" || pathname.startsWith("/catalogue/")}
            className="rail-item"
          >
            <Icon name="catalog" />
            {t("nav.catalog")}
          </Link>
        </li>
      ) : null}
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
      {requests ? (
        <li>
          <Link
            href="/demandes"
            prefetch={false}
            aria-current={current(pathname, "/demandes")}
            data-section={pathname === "/demandes" || pathname.startsWith("/demandes/")}
            className="rail-item"
          >
            <Icon name="requests" />
            {t("nav.requests")}
          </Link>
        </li>
      ) : null}
      {support ? (
        <li>
          <Link
            href="/litiges"
            prefetch={false}
            aria-current={current(pathname, "/litiges")}
            data-section={pathname === "/litiges" || pathname.startsWith("/litiges/")}
            className="rail-item"
          >
            <Icon name="disputes" />
            {t("nav.disputes")}
          </Link>
        </li>
      ) : null}
      {settings !== null ? (
        <li>
          <Link
            href={settings}
            prefetch={false}
            aria-current={current(pathname, "/parametres")}
            data-section={pathname === "/parametres" || pathname.startsWith("/parametres/")}
            className="rail-item"
          >
            <Icon name="settings" />
            {t("nav.settings")}
          </Link>
        </li>
      ) : null}
    </ul>
  );
}
