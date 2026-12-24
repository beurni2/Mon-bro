// A setting's history (studio §10.1, §10.3, §17): each change, newest first, with its reason, who made it
// and when. The newest has the way to undo it: a new preview of the opposite change, never the change
// itself.
import Link from "next/link";

import { t } from "../../../src/strings.ts";

/** "Ben · 2 décembre à 09:05"; "Opérateur" when the API doesn't name who made it. */
export const madeBy = (name: string | undefined, time: string): string =>
  t("change.by", { name: name ?? t("change.unnamed"), time });

export interface LoggedChange {
  readonly id: string;
  /** "Pissy · Active → Inactive". */
  readonly what: string;
  readonly why: string;
  /** Who made it, when the API names them. */
  readonly by: string | undefined;
  readonly time: string;
  /** The opposite change's preview; null when this one has none. */
  readonly inverse: string | null;
}

export function ChangeLog({
  caption,
  entries,
}: {
  readonly caption: string;
  readonly entries: readonly LoggedChange[];
}) {
  const undoes = entries.some((entry) => entry.inverse !== null);
  return (
    <table className="datatable worklist" role="table">
      <caption className="visually-hidden">{caption}</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">
            {t("change.log.what")}
          </th>
          <th scope="col" role="columnheader">
            {t("change.why")}
          </th>
          <th scope="col" role="columnheader">
            {t("change.log.who")}
          </th>
          {undoes ? (
            <th scope="col" role="columnheader">
              <span className="visually-hidden">{t("change.log.action")}</span>
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {entries.map((entry) => (
          <tr key={entry.id} role="row">
            <th scope="row" role="rowheader">
              {entry.what}
            </th>
            <td role="cell" data-label={t("change.why")}>
              {entry.why}
            </td>
            <td role="cell" data-label={t("change.log.who")}>
              {madeBy(entry.by, entry.time)}
            </td>
            {undoes ? (
              <td role="cell" className="open">
                {entry.inverse === null ? null : (
                  <Link className="link-button" href={entry.inverse} prefetch={false}>
                    {t("change.log.undo")}
                  </Link>
                )}
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
