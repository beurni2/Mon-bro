// What the draft of a product changes, on its page (./record.tsx) and where it's published
// (./publication.tsx).
import { t } from "../../../../../src/strings.ts";

/** What a draft changes from the published version, line by line, and that the rest of its identity
 * is kept (T64; CAT-07); null without both. */
export interface Changes {
  readonly lines: readonly string[];
  readonly kept: string | null;
}

export function ChangesList({ changes }: { readonly changes: Changes }) {
  return (
    <>
      {changes.lines.length === 0 ? (
        <p>{t("catalog.entries.entry.changesNone")}</p>
      ) : (
        <ul className="plain-list">
          {changes.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {changes.kept === null ? null : <p className="secondary">{changes.kept}</p>}
    </>
  );
}
