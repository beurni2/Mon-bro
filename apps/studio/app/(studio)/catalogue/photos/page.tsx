// S02 / Photothèque (studio §6.4; cat §3.1, §4.1, §4.2; ADR-046; T9, T71): the catalog's photos, newest
// first, every state or one (`?etat=`), paged by the API's cursor (`?curseur=`), opaque to Studio. Each
// a line: its thumbnail once approved, the product it shows, its state, when it was sent. "Ajouter une
// photo" leads to the upload. A photo is ./[id], whose address carries where it was opened from. The
// contract lists the library by state only, so there is no search. Only the fields shown reach the page
// (src/photos.ts pickPhotoPage). A session the API no longer takes (401) is signed out at /deconnexion;
// a role the page lacks (403) shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogImagePageBody } from "../../../../src/api.ts";
import { storageOrigin } from "../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  cardEntry,
  choiceOf,
  kindWords,
  libraryHref,
  libraryQuery,
  PHOTO_STATES,
  photoHref,
  photoPlaceOf,
  pickPhotoPage,
  stateWords,
  type Photo,
  type PhotoPlace,
} from "../../../../src/photos.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/page-strings.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { Empty } from "../../empty.tsx";
import { Filters } from "../../filters.tsx";
import { PageHead } from "../../head.tsx";
import { PagesOfList } from "../../pages-of-list.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { ChoiceImage } from "./photo-choice.tsx";

export const metadata: Metadata = { title: t("photos.library.title") };

export default async function PhotoLibraryPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const place = photoPlaceOf(await searchParams);
  const { filter, cursor } = place;
  const [result, roles] = await Promise.all([
    call<CatalogImagePageBody>("listStudioCatalogImages", {
      method: "get",
      path: `/v1/studio/catalog-images${libraryQuery(filter, cursor)}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
  ]);
  const title = t("photos.library.title");

  if (!result.ok && result.kind === "error") {
    const { code, param, request_id: reference } = result.error;
    if (code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, with the same filter.
    if (cursor !== null && code === "INVALID_REQUEST" && param === "cursor") redirect(libraryHref(filter));
    if (code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioCatalogImages" scope="page" roles={roles} reference={reference} />
        </>
      );
    }
  }
  const page = result.ok ? pickPhotoPage(result.data, storageOrigin()) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={title} />
        <StatusPanel tone="critical" title={t("photos.library.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={libraryHref(filter, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const { items, next } = page;
  if (cursor !== null && items.length === 0) redirect(libraryHref(filter));
  const answeredAt = result.ok ? result.answeredAt : undefined;
  const when = (at: string) => formatDateTime(at, { now: answeredAt ?? at });
  const list = libraryHref({ state: null });
  return (
    <>
      <PageHead title={title}>
        {/* "Dernière actualisation" from the answer read (T52). */}
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
        {roles === null || allows(roles, "createStudioCatalogUpload") ? (
          <Link className="secondary-button head-action" href="/catalogue/photos/nouvelle" prefetch={false}>
            {t("photos.library.add")}
          </Link>
        ) : null}
      </PageHead>
      {items.length === 0 && filter.state === null ? null : (
        <Filters
          list={list}
          none={items.length === 0}
          filters={[
            {
              name: "etat",
              label: t("photos.library.state"),
              value: filter.state ?? "",
              choices: [
                { value: "", label: t("photos.library.all") },
                ...PHOTO_STATES.map((state) => ({ value: state, label: stateWords(state) })),
              ],
            },
          ]}
        />
      )}
      {items.length > 0 ? (
        <Photos items={items} place={place} when={when} />
      ) : filter.state === null ? (
        <Empty title={t("photos.library.emptyTitle")} words={t("photos.library.empty")} />
      ) : (
        <Empty title={t("photos.library.noneTitle")} words={t("photos.library.none")} clear={list} />
      )}
      <PagesOfList
        next={next === null ? null : libraryHref(filter, next)}
        first={cursor === null ? null : libraryHref(filter)}
      />
    </>
  );
}

function Photos({
  items,
  place,
  when,
}: {
  readonly items: readonly Photo[];
  readonly place: PhotoPlace;
  readonly when: (at: string) => string;
}) {
  return (
    <table className="datatable worklist" aria-label={t("photos.library.list")}>
      <thead>
        <tr>
          <th scope="col">{t("photos.library.colPhoto")}</th>
          <th scope="col">{t("photos.library.state")}</th>
          <th scope="col">{t("photos.library.colSent")}</th>
          <th scope="col">
            <span className="visually-hidden">{t("photos.library.colAction")}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((photo) => {
          const product = cardEntry(photo)?.title ?? null;
          const sent = when(photo.uploadedAt);
          return (
            <tr key={photo.id}>
              <th scope="row">
                <span className="photo-line">
                  <ChoiceImage choice={{ thumb: choiceOf(photo)?.thumb ?? null }} size={48} />
                  <span>
                    <span className="block">{product ?? t("photos.library.noProduct")}</span>
                    {photo.kind === null ? null : <span className="block secondary">{kindWords(photo.kind)}</span>}
                  </span>
                </span>
              </th>
              <td data-label={t("photos.library.state")}>
                <span className="badge">{stateWords(photo.state)}</span>
              </td>
              <td data-label={t("photos.library.colSent")}>{sent}</td>
              <td className="open">
                <Link className="link-button" href={photoHref(photo.id, place)} prefetch={false}>
                  <span>
                    {t("photos.library.open")}
                    <span className="visually-hidden">
                      {" "}
                      {product === null
                        ? t("photos.library.openNone", { when: sent })
                        : t("photos.library.openWhat", { product, when: sent })}
                    </span>
                  </span>
                </Link>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
