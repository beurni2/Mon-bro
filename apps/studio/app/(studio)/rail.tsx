"use client";
// The rail's built destinations: Marchés, the section F47 and F48 mark, and under it the pages
// Stage 1 builds there: Géographie, and from Stage 2A S13's Usage IA, Recherches sans résultat and
// Catalogue et demande (the web lane's Stage 2A plan, slice 3; handoff 4's F11 to F17); then
// Catalogue, S02's proposals and merges (handoff 2's F32 to F37, F50 and F51); then Boutiques, S03's
// verification queue (F38 to F44); then Paramètres, with S14's Interrupteurs (F45, F46, F56) and
// Accès de l'équipe (F55) under it, and from Stage 2A S14's Modèles et consignes and Budget IA
// between them (the web lane's Stage 2A plan, slice 2); Demandes et offres, S05's reported requests
// (handoff 3's F09 to F11), after Boutiques; and Litiges, S04's buyer support (handoff 3's F01 to
// F06), before Paramètres, in ux §01's order. Each is shown only to the roles that may read it
// (src/roles.ts; ux §01: "Hide actions outside the operator's role"). The link to the page you're on
// carries aria-current="page"; a page under it, "true"; a section stays marked on every page of it,
// as F48 and F38 draw it.
import Link from "next/link";
import { usePathname } from "next/navigation";

import { t } from "../../src/strings.ts";
import { Icon } from "../icons.tsx";

function current(pathname: string, href: string): "page" | "true" | undefined {
  if (pathname === href) return "page";
  return href !== "/" && pathname.startsWith(`${href}/`) ? "true" : undefined;
}

export function RailLinks({
  geography,
  aiUsage,
  unmet,
  measures,
  catalog,
  shops,
  requests,
  support,
  switches,
  aiModels,
  aiBudget,
  team,
  settings,
}: {
  readonly geography: boolean;
  readonly aiUsage: boolean;
  readonly unmet: boolean;
  readonly measures: boolean;
  readonly catalog: boolean;
  readonly shops: boolean;
  readonly requests: boolean;
  readonly support: boolean;
  readonly switches: boolean;
  readonly aiModels: boolean;
  readonly aiBudget: boolean;
  readonly team: boolean;
  /** Paramètres' first page the viewer may read (src/roles.ts settingsPage). */
  readonly settings: string;
}) {
  const pathname = usePathname();
  const inMarkets =
    pathname === "/" ||
    pathname === "/geographie" ||
    pathname.startsWith("/geographie/") ||
    pathname.startsWith("/marches/");
  const markets = [
    { shown: geography, href: "/geographie", label: "nav.geography" },
    { shown: aiUsage, href: "/marches/usage-ia", label: "nav.aiUsage" },
    { shown: unmet, href: "/marches/recherches-sans-resultat", label: "nav.unmet" },
    { shown: measures, href: "/marches/catalogue-et-demande", label: "nav.measures" },
  ] as const;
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
        {markets.some(({ shown }) => shown) ? (
          <ul className="rail-sub">
            {markets.map(({ shown, href, label }) =>
              shown ? (
                <li key={href}>
                  <Link href={href} prefetch={false} aria-current={current(pathname, href)} className="rail-subitem">
                    {t(label)}
                  </Link>
                </li>
              ) : null,
            )}
          </ul>
        ) : null}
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
      {switches || aiModels || aiBudget || team ? (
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
          <ul className="rail-sub">
            {switches ? (
              <li>
                <Link
                  href="/parametres/interrupteurs"
                  prefetch={false}
                  aria-current={current(pathname, "/parametres/interrupteurs")}
                  className="rail-subitem"
                >
                  {t("nav.switches")}
                </Link>
              </li>
            ) : null}
            {aiModels ? (
              <li>
                <Link
                  href="/parametres/ia/modeles"
                  prefetch={false}
                  aria-current={current(pathname, "/parametres/ia/modeles")}
                  className="rail-subitem"
                >
                  {t("nav.aiModels")}
                </Link>
              </li>
            ) : null}
            {aiBudget ? (
              <li>
                <Link
                  href="/parametres/ia/budget"
                  prefetch={false}
                  aria-current={current(pathname, "/parametres/ia/budget")}
                  className="rail-subitem"
                >
                  {t("nav.aiBudget")}
                </Link>
              </li>
            ) : null}
            {team ? (
              <li>
                <Link
                  href="/parametres/droits"
                  prefetch={false}
                  aria-current={current(pathname, "/parametres/droits")}
                  className="rail-subitem"
                >
                  {t("nav.team")}
                </Link>
              </li>
            ) : null}
          </ul>
        </li>
      ) : null}
    </ul>
  );
}
