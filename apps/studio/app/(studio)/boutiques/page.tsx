// S03 / Boutiques (studio §7.1; spec §19; ux §19): every shop, as listStudioShops gives them, by name; or
// those in one state, and then those that wait for Studio come oldest first. A line a shop: its name,
// where its boutiques are, each under its own name (studio §7.1: never one's zone for another's), its
// state, when its dossier arrived, and one link, to its page (./[id]/): "Examiner" where it waits for a
// decision the operator may take. It's searched by the shop's or a boutique's name, or a whole id, and
// filtered by state and zone; the search, the choices and the API's cursor are in the address, and each
// shop's address carries them for the way back (src/areas.ts). A cursor the API no longer takes, or a
// page that has emptied, opens the first one. The zones are named from Studio's own list
// (listStudioLocalities); when it can't be read, the filter offers only the one the address names.
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// gets the refused state (spec §32).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type LocalityListBody, type ShopPageBody } from "../../../src/api.ts";
import { mockCookie, sessionState } from "../../../src/cookies.ts";
import { allows } from "../../../src/roles.ts";
import {
  branchLines,
  isFiltered,
  placeChoices,
  placeInShops,
  QUERY_MAX,
  shopHref,
  shopsHref,
  shopsPath,
  type ShopPlace,
  type ShopSummary,
  whereValue,
} from "../../../src/shops.ts";
import { t } from "../../../src/page-strings.ts";
import { decidable, STATUSES } from "../../../src/verification.ts";
import { viewerRoles } from "../../../src/viewer.ts";
import { Empty } from "../empty.tsx";
import { Lines } from "../facts.tsx";
import { Filters } from "../filters.tsx";
import { PageHead } from "../head.tsx";
import { PagesOfList } from "../pages-of-list.tsx";
import { Refused } from "../refused.tsx";
import { StatusPanel } from "../status.tsx";

export const metadata: Metadata = { title: t("shops.list.title") };

/** Where a shop's boutiques are: a line each, or one beside its label on a phone. */
function Branches({ shop, at }: { readonly shop: ShopSummary; readonly at: ShopPlace }) {
  const lines = branchLines(shop, at);
  return lines.length === 1 ? lines[0] : <Lines lines={lines} />;
}

export default async function ShopsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const at = placeInShops(await searchParams);
  const start = { ...at, cursor: null };
  const token = session.access_token;
  const mock = await mockCookie();
  const [result, places, roles] = await Promise.all([
    call<ShopPageBody>("listStudioShops", { method: "get", path: shopsPath(at), token, mock }),
    call<LocalityListBody>("listStudioLocalities", { method: "get", path: "/v1/studio/localities", token, mock }),
    viewerRoles(),
  ]);
  const title = t("shops.list.title");

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, with the same choices.
    if (at.cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(shopsHref(start));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioShops" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const where = whereValue(at.where);
  const choices = places.ok ? placeChoices(places.data) : [];
  // It stays over a list that couldn't be read, with what's being typed.
  const search = (none: boolean, failed = false) => (
    <Filters
      list="/boutiques"
      none={none}
      failed={failed}
      search={{ name: "q", label: t("shops.list.q"), value: at.q ?? "", maxLength: QUERY_MAX }}
      filters={[
        {
          name: "statut",
          label: t("shops.list.state"),
          value: at.status ?? "",
          choices: [
            { value: "", label: t("shops.list.stateAll") },
            ...STATUSES.map((status) => ({ value: status, label: t(`verification.status.${status}`) })),
          ],
        },
        ...(choices.length === 0 && where === ""
          ? []
          : [
              {
                name: "zone",
                label: t("shops.list.zone"),
                value: where,
                choices: [
                  { value: "", label: t("shops.list.zoneAll") },
                  ...choices,
                  // The one the list is filtered by, still shown and cleared when it can't be named.
                  ...(at.where === null || choices.some((choice) => choice.value === where)
                    ? []
                    : [{ value: where, label: at.where.id }]),
                ],
              },
            ]),
      ]}
    />
  );
  if (!result.ok) {
    return (
      <>
        <PageHead title={title} />
        {search(false, true)}
        <StatusPanel tone="critical" title={t("shops.list.unavailableTitle")} role="alert">
          {result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={shopsHref(at)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const { items, next_cursor: next, server_time: now } = result.data;
  // A page past the first with nothing on it: what it held has moved since. The list goes on from its
  // first page, never saying there is nothing.
  if (at.cursor !== null && items.length === 0) redirect(shopsHref(start));

  const when = (time: string) => formatDateTime(time, { now });
  const any = isFiltered(at);
  const waiting = at.status === "submitted" && at.q === null && at.where === null;
  const canDecide = roles === null || allows(roles, "decideVerification");
  return (
    <>
      <PageHead title={title}>
        <p className="secondary">{t("common.refreshed", { time: when(now) })}</p>
      </PageHead>
      {search(items.length === 0)}
      {items.length > 0 ? (
        <table className="datatable worklist" aria-label={t(any ? "shops.list.captionFiltered" : "shops.list.caption")}>
          <thead>
            <tr>
              <th scope="col">{t("shops.list.shop")}</th>
              <th scope="col">{t("shops.list.where")}</th>
              <th scope="col">{t("shops.list.state")}</th>
              <th scope="col">{t("shops.list.received")}</th>
              <th scope="col">
                <span className="visually-hidden">{t("shops.list.action")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((shop) => (
              <tr key={shop.id}>
                <th scope="row">
                  <span className="strong">{shop.business_name}</span>
                </th>
                <td data-label={t("shops.list.where")}>
                  <Branches shop={shop} at={at} />
                </td>
                <td data-label={t("shops.list.state")}>{t(`verification.status.${shop.verification.status}`)}</td>
                <td className="when" data-label={t("shops.list.received")}>
                  {shop.verification.submitted_at === undefined
                    ? t("shops.list.notSent")
                    : when(shop.verification.submitted_at)}
                </td>
                <td className="open">
                  <Link className="link-button" href={shopHref(shop.id, at)} prefetch={false}>
                    {/* Two shops may bear one name: the hidden words tell the links apart. */}
                    <span>
                      {t(canDecide && decidable(shop.verification.status) ? "shops.list.examine" : "shops.list.open")}
                      <span className="visually-hidden">
                        {" "}
                        {t("shops.list.which", { id: shop.id, name: shop.business_name })}
                      </span>
                    </span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : waiting ? (
        <Empty title={t("shops.list.waitingTitle")} words={t("shops.list.waiting")} clear="/boutiques" />
      ) : any ? (
        <Empty title={t("shops.list.filteredTitle")} words={t("shops.list.filtered")} clear="/boutiques" />
      ) : (
        <Empty title={t("shops.list.emptyTitle")} words={t("shops.list.empty")} />
      )}
      <PagesOfList
        next={next === undefined ? null : shopsHref({ ...at, cursor: next })}
        first={at.cursor === null ? null : shopsHref(start)}
      />
    </>
  );
}
