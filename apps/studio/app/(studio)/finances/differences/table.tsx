// The differences in a table (S12; ux §20): on « Différences », and on the statement that showed them. A line says how the
// two sides differ and what moved, each side's sum, the day, and who follows it.
import Link from "next/link";

import {
  differenceHref,
  kindWords,
  movementWords,
  sideWords,
  type DifferenceRow,
} from "../../../../src/differences.ts";
import { t } from "../../../../src/page-strings.ts";
import { dayWords } from "../../../../src/usage.ts";

export function DifferencesTable({
  caption,
  items,
  hrefOf = ({ id }) => differenceHref(id),
  shows,
  when,
}: {
  readonly caption: string;
  readonly items: readonly DifferenceRow[];
  /** A difference's address, with the list it's opened from. */
  readonly hrefOf?: (item: DifferenceRow) => string;
  /** Where each stands, unless the list says it; the day, for differences of several; who follows each, while they're
   * to settle. */
  readonly shows: { readonly state: boolean; readonly day: boolean; readonly following: boolean };
  readonly when: (at: string) => string;
}) {
  return (
    <table className="datatable worklist" aria-label={caption}>
      <thead>
        <tr>
          <th scope="col">{t("differences.list.colWhat")}</th>
          <th scope="col">{t("differences.list.colReference")}</th>
          <th scope="col">{t("differences.list.colOurs")}</th>
          <th scope="col">{t("differences.list.colPartner")}</th>
          {shows.day ? <th scope="col">{t("differences.list.colDay")}</th> : null}
          {shows.following ? <th scope="col">{t("differences.list.colFollow")}</th> : null}
          <th scope="col">
            <span className="visually-hidden">{t("differences.list.colAction")}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id}>
            <th scope="row">
              <span className="strong">{kindWords(item)}</span>
              <span className="cell-line secondary">{movementWords(item)}</span>
            </th>
            <td data-label={t("differences.list.colReference")}>
              <span className="reference">{item.reference}</span>
              {item.state === "open" || !shows.state ? null : (
                <span className="cell-line secondary">{t(`differences.state.${item.state}`)}</span>
              )}
            </td>
            <td className="figure" data-label={t("differences.list.colOurs")}>
              {sideWords(item.ours)}
              {item.ours?.onlyAsked === true ? (
                <span className="cell-line secondary">{t("differences.page.onlyAsked")}</span>
              ) : null}
            </td>
            <td className="figure" data-label={t("differences.list.colPartner")}>
              {sideWords(item.partner)}
            </td>
            {shows.day ? (
              <td className="when" data-label={t("differences.list.colDay")}>
                {dayWords(item.day)}
              </td>
            ) : null}
            {shows.following ? (
              <td data-label={t("differences.list.colFollow")}>
                <FollowedBy item={item} when={when} />
              </td>
            ) : null}
            <td className="open">
              <Link className="link-button" href={hrefOf(item)} prefetch={false}>
                <span>
                  {t("differences.list.view")}
                  <span className="visually-hidden">
                    {" "}
                    {t("differences.list.viewFor", { reference: item.reference })}
                  </span>
                </span>
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FollowedBy({
  item: { following },
  when,
}: {
  readonly item: DifferenceRow;
  readonly when: (at: string) => string;
}) {
  if (following === null) return t("refunds.list.noOne");
  return (
    <>
      {following.by === "" ? t("refunds.list.team") : following.by}
      {following.nextLookAt === null ? null : (
        <span className="cell-line secondary">{t("refunds.list.look", { when: when(following.nextLookAt) })}</span>
      )}
    </>
  );
}
