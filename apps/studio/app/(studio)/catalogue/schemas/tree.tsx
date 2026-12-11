// F23's "Arbre des catégories": each category a link to its schema, its subcategories under it. The
// category shown is marked by a forest circle with a check and `aria-current`, so it reads by shape
// and not only by colour; a line under each name gives its entries and whether a draft waits.
import Link from "next/link";

import type { TreeNode } from "../../../../src/schemas.ts";
import { t } from "../../../../src/strings.ts";
import { Icon } from "../../../icons.tsx";

const entriesWords = (count: number) =>
  count === 0
    ? t("catalog.schemas.entriesNone")
    : count === 1
      ? t("catalog.schemas.entriesOne")
      : t("catalog.schemas.entriesMany", { count });

function Branch({ nodes, current }: { readonly nodes: readonly TreeNode[]; readonly current: string | null }) {
  return (
    <ul>
      {nodes.map((node) => {
        const here = node.id === current;
        const meta = node.draft
          ? `${entriesWords(node.entries)} · ${t("catalog.schemas.draftMark")}`
          : entriesWords(node.entries);
        return (
          <li key={node.id}>
            <Link
              href={`/catalogue/schemas/${encodeURIComponent(node.id)}`}
              prefetch={false}
              aria-current={here ? "page" : undefined}
            >
              <span className={here ? "tick" : "tick none"}>{here ? <Icon name="check" /> : null}</span>
              <span className="tree-text">
                <span className="tree-name">{node.name}</span>
                <span className="tree-meta">{meta}</span>
              </span>
            </Link>
            {node.children.length > 0 ? <Branch nodes={node.children} current={current} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function CategoryTree({
  nodes,
  current,
}: {
  readonly nodes: readonly TreeNode[] | null;
  readonly current: string | null;
}) {
  return (
    <section className="card" aria-labelledby="tree-title">
      <h2 id="tree-title" className="card-lead">
        {t("catalog.schemas.tree")}
      </h2>
      {nodes === null ? (
        <p className="secondary">{t("catalog.schemas.treeUnavailable")}</p>
      ) : (
        <nav className="tree" aria-labelledby="tree-title">
          <Branch nodes={nodes} current={current} />
        </nav>
      )}
    </section>
  );
}
