// F23's table of a schema version's attributes: Attribut (its label, its key, whether the catalog's
// cards show it), Type et unité (with a choice list's choices), Requis · comparaison. It stacks below
// 1024 points, each value after its column's word (globals.css, ".datatable").
import { choicesLine, ruleWords, typeWords, type PickedVersion } from "../../../../../src/schemas.ts";
import { t } from "../../../../../src/strings.ts";

export function SchemaTable({ version, draft }: { readonly version: PickedVersion; readonly draft: boolean }) {
  const caption = draft
    ? t("catalog.schemas.captionDraft", { number: version.number })
    : t("catalog.schemas.captionPublished", { number: version.number });
  return (
    <section className="stack" aria-labelledby="schema-title">
      <h2 id="schema-title" className="card-lead">
        {caption}
      </h2>
      {version.attributes.length === 0 ? (
        <p className="notice">{t("catalog.schemas.noAttributes")}</p>
      ) : (
        // The roles keep the table's meaning for assistive technology when it stacks below 1024
        // points (globals.css).
        <table className="datatable" role="table" aria-labelledby="schema-title">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t("catalog.schemas.colAttribute")}
              </th>
              <th scope="col" role="columnheader">
                {t("catalog.schemas.colType")}
              </th>
              <th scope="col" role="columnheader">
                {t("catalog.schemas.colRule")}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {version.attributes.map((attribute) => {
              const choices = choicesLine(attribute);
              return (
                <tr key={attribute.key} role="row">
                  <th scope="row" role="rowheader">
                    {attribute.label}
                    <span className="cell-line secondary">{t("catalog.schemas.key", { key: attribute.key })}</span>
                    {attribute.on_card ? (
                      <span className="cell-line secondary">{t("catalog.schemas.onCard")}</span>
                    ) : null}
                  </th>
                  <td role="cell" data-label={t("catalog.schemas.colType")}>
                    {typeWords(attribute)}
                    {choices === null ? null : <span className="cell-line secondary">{choices}</span>}
                  </td>
                  <td role="cell" data-label={t("catalog.schemas.colRule")}>
                    {ruleWords(attribute)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="secondary">{t("catalog.schemas.legend")}</p>
    </section>
  );
}
