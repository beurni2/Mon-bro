// A version's attributes, in the order the forms ask for them: each with what answers it, and whether a
// variant can't be published without it. Stacks below 1024 points, each value after its column's word
// (globals.css, ".datatable").
import { answerWords, choicesLine, fitsLine, type PickedAttribute } from "../../../../../src/schemas.ts";
import { t } from "../../../../../src/page-strings.ts";

export function AttributeTable({
  attributes,
  labelledBy,
}: {
  readonly attributes: readonly PickedAttribute[];
  readonly labelledBy: string;
}) {
  return (
    // The roles keep the table's meaning for assistive technology when it stacks (globals.css).
    <table className="datatable" role="table" aria-labelledby={labelledBy}>
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">
            {t("catalog.schemas.colAttribute")}
          </th>
          <th scope="col" role="columnheader">
            {t("catalog.schemas.colAnswer")}
          </th>
          <th scope="col" role="columnheader">
            {t("catalog.schemas.required")}
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {attributes.map((attribute) => {
          const more = choicesLine(attribute) ?? fitsLine(attribute);
          return (
            <tr key={attribute.key} role="row">
              <th scope="row" role="rowheader">
                {attribute.label}
                {attribute.on_card ? <span className="cell-line secondary">{t("catalog.schemas.onCard")}</span> : null}
              </th>
              <td role="cell" data-label={t("catalog.schemas.colAnswer")}>
                <span className="block">{answerWords(attribute)}</span>
                {more === null ? null : <span className="cell-line secondary">{more}</span>}
              </td>
              <td role="cell" data-label={t("catalog.schemas.required")}>
                {t(attribute.required ? "catalog.schemas.yes" : "catalog.schemas.no")}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
