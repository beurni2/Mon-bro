"use client";
// The menu's areas (src/areas.ts), each opening on the first of its pages the operator's roles can
// read, and shown only when there is one (studio §3.1: "Do not display a queue, its count, record…
// to a person who may not access it"). Réglages stands below a rule. Words alone: À traiter and
// Assistance have no pictogram, and none may be drawn (T50). The area you're in is marked by its
// weight and its bar, with the colour (../frame.css), and by aria-current.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { use } from "react";

import { areaAt, areaHref, areaOf, AREAS, type Area } from "../../src/areas.ts";
import { t } from "../../src/strings.ts";
import { ViewerContext } from "./viewer-context.tsx";

function Areas({ areas }: { readonly areas: readonly Area[] }) {
  const { roles } = use(use(ViewerContext));
  const pathname = usePathname();
  const here = areaAt(pathname);
  return (
    <ul>
      {areas.map((area) => {
        const href = areaHref(area, roles);
        return href === null ? null : (
          <li key={area.key}>
            <Link
              href={href}
              prefetch={false}
              className="menu-item"
              aria-current={here !== area ? undefined : pathname === href ? "page" : "true"}
            >
              {t(area.name)}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Before the roles are known: À traiter alone, which every role of Studio's reads. */
export function MenuStart() {
  const work = areaOf("work");
  const here = areaAt(usePathname()) === work;
  return (
    <ul>
      <li>
        <Link href={work.href} prefetch={false} className="menu-item" aria-current={here ? "page" : undefined}>
          {t(work.name)}
        </Link>
      </li>
    </ul>
  );
}

export function Menu() {
  return (
    <>
      <Areas areas={AREAS.filter((area) => area.key !== "settings")} />
      <Areas areas={AREAS.filter((area) => area.key === "settings")} />
    </>
  );
}
