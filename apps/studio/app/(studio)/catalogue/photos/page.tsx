// S02 / Photothèque: the photo library (F25; cat §3.1, §4.1, §4.2; ADR-046; T9, T71), newest first,
// every state or one (`?etat=`, "Filtrer par état" as chips, Studio's queues' pattern; F25 draws a
// select), paged by the API's cursor (`?curseur=`), opaque to Studio. Each image a card: its square
// (./photo-square.tsx), its id, its state in Studio's words, the entry it's exact for or the first
// that shows it (else when it was sent), "Version N", "Droits · …" once recorded or to check, and
// "Examiner l’image". "Ajouter une photo" leads to the upload. The two empty states ux §19 tells
// apart, one at a time. F25's search ("Rechercher une entrée ou une image") isn't built: the contract
// lists the library by state only. "Dernière actualisation" from the answer's `Date` header: the page
// carries no `server_time` (T52). Only the fields shown reach the page (src/photos.ts pickPhotoPage).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks (403)
// shows the refused state and keeps the session.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type CatalogImagePageBody } from "../../../../src/api.ts";
import { storageOrigin } from "../../../../src/config.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import {
  cardEntry,
  libraryHref,
  libraryQuery,
  PHOTO_STATES,
  photoFilterOf,
  pickPhotoPage,
  rightsWords,
  stateWords,
  type Photo,
  type PhotoFilter,
} from "../../../../src/photos.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { Icon } from "../../../icons.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { CatalogSections } from "../sections.tsx";
import { PhotoSquare } from "./photo-square.tsx";

export const metadata: Metadata = { title: t("photos.library.title") };

/** The contract's cursor: 1 to 512 characters. Anything else reads the first page. */
function cursorOf(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

const photoHref = (id: string) => `/catalogue/photos/${encodeURIComponent(id)}`;

export default async function PhotoLibraryPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filter = photoFilterOf({ etat: params["etat"] });
  const cursor = cursorOf(params["curseur"]);
  const [result, roles, badge] = await Promise.all([
    call<CatalogImagePageBody>("listStudioCatalogImages", {
      method: "get",
      path: `/v1/studio/catalog-images${libraryQuery(filter, cursor)}`,
      token: session.access_token,
      mock: await mockCookie(),
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const section = t("catalog.section");
  const title = t("photos.library.title");

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead section={section} badge={badge} title={t("refused.title")} />
        <Refused operation="listStudioCatalogImages" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const page = result.ok ? pickPhotoPage(result.data, storageOrigin()) : null;
  const add =
    roles === null || allows(roles, "createStudioCatalogUpload") ? (
      <Link className="secondary-button" href="/catalogue/photos/nouvelle" prefetch={false}>
        {t("photos.library.add")}
      </Link>
    ) : null;
  if (page === null) {
    return (
      <>
        <PageHead section={section} badge={badge} title={title}>
          <p className="secondary">{t("photos.library.sub")}</p>
        </PageHead>
        <CatalogSections current="photos" />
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
          <div className="actions-row">
            <Link className="link-button" href={libraryHref(filter, cursor)} prefetch={false}>
              {t("common.retry")}
            </Link>
            {/* A page the API refused may be its cursor's: the first page asks without one. */}
            {cursor === null ? null : (
              <Link className="link-button" href={libraryHref(filter)} prefetch={false}>
                {t("photos.library.first")}
              </Link>
            )}
          </div>
        </StatusPanel>
      </>
    );
  }

  // The answer's Date header (T52); with none, no refresh line, and the newest image's own time only
  // as the reference the dates are written against.
  const answeredAt = result.ok ? result.answeredAt : undefined;
  const now = answeredAt ?? page.items[0]?.uploadedAt ?? null;
  const refreshed =
    answeredAt === undefined ? null : t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) });
  const states: readonly PhotoFilter[] = [{ state: null }, ...PHOTO_STATES.map((state) => ({ state }))];
  return (
    <>
      <PageHead section={section} badge={badge} title={title}>
        <p className="secondary">{t("photos.library.sub")}</p>
        {refreshed === null ? null : <p className="secondary">{refreshed}</p>}
      </PageHead>
      <CatalogSections current="photos" />
      <div className="actions-row">{add}</div>
      <nav aria-labelledby="by-state" className="filter-set">
        <p id="by-state" className="secondary">
          {t("photos.library.byState")}
        </p>
        <ul className="chips">
          {states.map((choice) => {
            const on = choice.state === filter.state;
            return (
              <li key={choice.state ?? "all"}>
                <Link
                  className="chip"
                  href={libraryHref(choice)}
                  prefetch={false}
                  aria-current={on ? "page" : undefined}
                >
                  {on ? <Icon name="check" /> : null}
                  {choice.state === null ? t("photos.library.all") : stateWords(choice.state)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {page.items.length === 0 ? (
        filter.state === null ? (
          <section className="card neutral" aria-labelledby="empty">
            <div className="with-circle">
              <span className="circle">
                <Icon name="photo" />
              </span>
              <h2 id="empty" className="card-lead">
                {t("photos.library.emptyTitle")}
              </h2>
            </div>
            <p>{t("photos.library.empty")}</p>
            {add}
          </section>
        ) : (
          <section className="card neutral" aria-labelledby="empty">
            <div className="with-circle">
              <span className="circle">
                <Icon name="filter" />
              </span>
              <h2 id="empty" className="card-lead">
                {t("photos.library.filteredTitle")}
              </h2>
            </div>
            <p>{t("photos.library.filtered")}</p>
            <Link className="link-button" href={libraryHref({ state: null })} prefetch={false}>
              {t("photos.library.clear")}
              <Icon name="chevron" />
            </Link>
          </section>
        )
      ) : (
        <ul className="photogrid" aria-label={t("photos.library.list")}>
          {page.items.map((photo) => (
            <PhotoCard key={photo.id} photo={photo} now={now ?? photo.uploadedAt} />
          ))}
        </ul>
      )}
      {page.next === null && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("photos.library.pages")}>
          {page.next === null ? null : (
            <Link className="link-button" href={libraryHref(filter, page.next)} prefetch={false}>
              {t("photos.library.next")}
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href={libraryHref(filter)} prefetch={false}>
              {t("photos.library.first")}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

/** F25's card: the square, the id, the state, what it shows, its version and its rights. */
function PhotoCard({ photo, now }: { readonly photo: Photo; readonly now: string }) {
  const entry = cardEntry(photo);
  const rights =
    photo.rights !== null
      ? t("photos.library.rightsLine", { rights: rightsWords(photo.rights) })
      : photo.state === "to_review"
        ? t("photos.library.rightsToCheck")
        : null;
  const headingId = `photo-${photo.id}`;
  return (
    <li className="card photocard">
      <PhotoSquare photo={photo} />
      <h2 id={headingId} className="card-lead code">
        {photo.id}
      </h2>
      <p>
        <span className="badge">{stateWords(photo.state)}</span>
      </p>
      <p>
        {entry === null
          ? t("photos.library.uploaded", { when: formatDateTime(photo.uploadedAt, { now }) })
          : entry.title}
      </p>
      <p className="secondary">{t("photos.library.version", { number: photo.version })}</p>
      {rights === null ? null : <p className="secondary">{rights}</p>}
      <Link className="link-button" href={photoHref(photo.id)} prefetch={false}>
        {t("photos.library.examine")}
        <span className="visually-hidden"> {photo.id}</span>
        <Icon name="chevron" />
      </Link>
    </li>
  );
}
