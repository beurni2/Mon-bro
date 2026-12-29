// The switches in a table (studio §10.3): each feature where a switch is set, from the widest scope to the
// narrowest, then its state, since when, and the change it offers. A feature with no switch anywhere has
// its line too: it's closed everywhere. The AI workflows have the same table without "Où": each is
// switched for Mon Bro as a whole.
import { t } from "../../../../src/switch-strings.ts";
import { pickValue, type FeatureKey, type Pick } from "../../../../src/switches.ts";
import { featureName } from "./words.ts";

export interface SwitchLine {
  /** Its own among the table's: the feature and the scope's id, since two shops may bear one name. */
  readonly id: string;
  readonly key: FeatureKey;
  /** "Zone · Pissy · Ouagadougou"; null where it's switched for Mon Bro as a whole. */
  readonly where: string | null;
  readonly state: string;
  /** When it was last changed, in words; null with no switch set. */
  readonly since: string | null;
  /** The change it offers, and what it's called apart from the others; null when there is none. */
  readonly offer: { readonly pick: Pick; readonly scope: string } | null;
}

export function SwitchTable({
  caption,
  feature,
  lines,
  canChange,
  pending,
}: {
  readonly caption: string;
  /** The first column's name. */
  readonly feature: string;
  readonly lines: readonly SwitchLine[];
  readonly canChange: boolean;
  readonly pending: boolean;
}) {
  const placed = lines.some((line) => line.where !== null);
  return (
    // The roles keep the table's meaning for assistive technology when it stacks below 1024 points
    // (globals.css).
    <table className="datatable worklist" role="table">
      <caption className="visually-hidden">{caption}</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">
            {feature}
          </th>
          {placed ? (
            <th scope="col" role="columnheader">
              {t("switches.table.where")}
            </th>
          ) : null}
          <th scope="col" role="columnheader">
            {t("switches.table.state")}
          </th>
          <th scope="col" role="columnheader">
            {t("switches.table.since")}
          </th>
          {canChange ? (
            <th scope="col" role="columnheader">
              <span className="visually-hidden">{t("switches.table.change")}</span>
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {lines.map(({ id, key, where, state, since, offer }) => (
          <tr key={id} role="row">
            <th scope="row" role="rowheader">
              {featureName(key)}
            </th>
            {placed ? (
              <td role="cell" data-label={t("switches.table.where")}>
                {where}
              </td>
            ) : null}
            <td role="cell" data-label={t("switches.table.state")}>
              {state}
            </td>
            {since === null ? (
              <td role="cell" />
            ) : (
              <td role="cell" className="when" data-label={t("switches.table.since")}>
                {since}
              </td>
            )}
            {canChange ? (
              <td role="cell" className="open">
                {offer === null ? null : (
                  <button
                    type="submit"
                    name="pick"
                    value={pickValue(offer.pick)}
                    className="link-button"
                    disabled={pending}
                  >
                    {t(offer.pick.enabled ? "switches.do.on" : "switches.do.off")}
                    <span className="visually-hidden">
                      {" "}
                      {t("switches.table.which", { feature: featureName(key), scope: offer.scope })}
                    </span>
                  </button>
                )}
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
