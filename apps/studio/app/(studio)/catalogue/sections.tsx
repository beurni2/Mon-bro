// S02's pages, one link each (ux §01: a destination groups its work): the proposals' queue (Stage 1),
// the catalog's references, the category schemas, the shop types and the photo library (Stage 2,
// cat §3.1, §4). The page shown is marked, so a deep link keeps its place in Catalogue.
import Link from "next/link";

import { t } from "../../../src/strings.ts";

export function CatalogSections({
  current,
}: {
  readonly current: "proposals" | "references" | "schemas" | "types" | "photos";
}) {
  const links = [
    { key: "proposals", href: "/catalogue", label: t("catalog.entries.proposals") },
    { key: "references", href: "/catalogue/produits", label: t("catalog.entries.references") },
    { key: "schemas", href: "/catalogue/schemas", label: t("catalog.entries.schemasLink") },
    { key: "types", href: "/catalogue/types", label: t("catalog.entries.typesLink") },
    { key: "photos", href: "/catalogue/photos", label: t("photos.link") },
  ] as const;
  return (
    <nav aria-label={t("catalog.entries.sections")}>
      <ul className="chips">
        {links.map((link) => (
          <li key={link.key}>
            <Link
              className="chip"
              href={link.href}
              prefetch={false}
              aria-current={link.key === current ? "page" : undefined}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
