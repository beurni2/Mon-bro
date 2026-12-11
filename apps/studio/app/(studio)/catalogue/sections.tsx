// S02's pages, one link each (ux §01: a destination groups its work): the proposals' queue (Stage 1),
// the catalog's references and the category schemas (Stage 2, cat §3.1). The page shown is marked, so
// a deep link keeps its place in Catalogue.
import Link from "next/link";

import { t } from "../../../src/strings.ts";

export function CatalogSections({ current }: { readonly current: "proposals" | "references" | "schemas" }) {
  const links = [
    { key: "proposals", href: "/catalogue", label: t("catalog.entries.proposals") },
    { key: "references", href: "/catalogue/produits", label: t("catalog.entries.references") },
    { key: "schemas", href: "/catalogue/schemas", label: t("catalog.entries.schemasLink") },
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
