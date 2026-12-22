"use client";
// A destination's pages above the page's title (docs/plans/stage-2a-web-frames.md, part 6.1;
// handoff 4's part 2 notes, "Place des nouvelles pages", and the tabs every frame of parts 2, 7 and
// 8 draws): from 960 points a row of tabs, the page shown outlined as parts 7 and 8 draw it; below,
// "Rubriques de <destination>", the same pages in a list and "Afficher", a form Studio's server
// answers with the page chosen (app/rubrique/route.ts), so it works before the page's scripts and
// never moves while the operator goes through the list (WCAG 3.2.2). The pages come from
// src/destinations.ts, each for the roles that may read it; the roles come from the layout as a
// promise (./viewer-context.tsx), so neither the page nor its skeleton waits for them. The tab of the page
// shown is "page"; on a page below it (a job, a case, a history), "true", as the rail marks its
// destinations. Nothing for a destination with one page shown, for a page the viewer's roles don't
// read (its refusal leads back), or outside the four destinations with pages. In a skeleton
// (`bone`), the same row's place, so the title doesn't move when the page comes.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { use, useId } from "react";

import { pagesFor, placeOf } from "../../src/destinations.ts";
import { t } from "../../src/strings.ts";
import { ViewerContext } from "./viewer-context.tsx";

export function DestinationTabs({ bone = false }: { readonly bone?: boolean }) {
  const pathname = usePathname();
  const id = useId();
  const place = placeOf(pathname);
  if (place === null) return null;
  const pages = pagesFor(place.destination, use(use(ViewerContext)).roles);
  const shown = pages.find((page) => page.key === place.page.key);
  if (pages.length < 2 || shown === undefined) return null;
  if (bone) {
    return (
      <>
        <div className="page-tabs" aria-hidden="true">
          <ul>
            {pages.map((page) => (
              <li key={page.key}>
                <span className="bone tab" />
              </li>
            ))}
          </ul>
        </div>
        <div className="page-picker" aria-hidden="true">
          <div className="page-picker-form">
            <span className="bone short" />
            <span className="bone field" />
          </div>
        </div>
      </>
    );
  }
  const label = t("nav.pages", { destination: t(place.destination.name) });
  return (
    <>
      <nav className="page-tabs" aria-label={label}>
        <ul>
          {pages.map((page) => (
            <li key={page.key}>
              <Link
                className="page-tab"
                href={page.href}
                prefetch={false}
                aria-current={page !== shown ? undefined : pathname === page.href ? "page" : "true"}
              >
                {t(page.label)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <nav className="page-picker" aria-label={label}>
        <form method="get" action="/rubrique" className="page-picker-form">
          <label htmlFor={`${id}-page`} className="strong">
            {label}
          </label>
          <div className="page-picker-row">
            <select id={`${id}-page`} name="page" className="select-input" defaultValue={shown.href} autoComplete="off">
              {pages.map((page) => (
                <option key={page.key} value={page.href}>
                  {t(page.label)}
                </option>
              ))}
            </select>
            <button type="submit" className="secondary-button">
              {t("nav.show")}
            </button>
          </div>
        </form>
      </nav>
    </>
  );
}
