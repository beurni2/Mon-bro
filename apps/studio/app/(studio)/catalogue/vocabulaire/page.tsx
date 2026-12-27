// S02 / Vocabulaire (studio §6.4; ai §17; ADR-041; T9, T68): the approved local words the request
// interpreter reads, each with what it stands for in the catalog: a category, an attribute's value, or
// the categories a buyer chooses between. The start of a phrase (`?recherche=`) and a kind (`?type=`)
// go in the page's address; pages follow the API's cursor (`?curseur=`), opaque to Studio, and one the
// API refuses (INVALID_REQUEST naming `cursor`) reads the first page. "Ajouter un mot" leads to
// ./nouveau, for the roles that may add one; a word is ./[id], whose address carries where it was
// opened from. The vocabulary is the administration's (the contract's roles): another role gets the
// refused state; a session the API no longer takes (401) is signed out at /deconnexion. Each field is
// picked (src/vocabulary.ts pickVocabularyPage; T9).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type VocabularyPageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/page-strings.ts";
import {
  catalogWords,
  kindParam,
  KINDS,
  kindWords,
  pickVocabularyPage,
  SEARCH_MAX,
  statusWords,
  termHref,
  vocabularyHref,
  vocabularyPath,
  vocabularyPlaceOf,
  type PickedTerm,
  type VocabularyPlace,
} from "../../../../src/vocabulary.ts";
import { viewerRoles } from "../../../../src/viewer.ts";
import { Empty } from "../../empty.tsx";
import { Filters } from "../../filters.tsx";
import { PageHead } from "../../head.tsx";
import { PagesOfList } from "../../pages-of-list.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";

export const metadata: Metadata = { title: t("vocabulary.title") };

const LIST = "/catalogue/vocabulaire";

export default async function VocabularyPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const place = vocabularyPlaceOf(await searchParams);
  const { filters, cursor } = place;
  const mock = await mockCookie();
  const [result, roles] = await Promise.all([
    call<VocabularyPageBody>("listStudioVocabulary", {
      method: "get",
      path: vocabularyPath(filters, cursor),
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
  ]);
  const title = t("vocabulary.title");
  const any = filters.kind !== null || filters.q !== null;

  if (!result.ok && result.kind === "error") {
    const { code, param, request_id: reference } = result.error;
    if (code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, with the same filters.
    if (cursor !== null && code === "INVALID_REQUEST" && param === "cursor") redirect(vocabularyHref(filters));
    if (code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="listStudioVocabulary" scope="page" roles={roles} reference={reference} />
        </>
      );
    }
  }
  const page = result.ok ? pickVocabularyPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead title={title} />
        <StatusPanel tone="critical" title={t("vocabulary.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={vocabularyHref(filters, cursor)} prefetch={false}>
            {t("common.retry")}
          </Link>
          {/* A search the API keeps refusing doesn't trap the page: the whole list is one link away. */}
          {any ? (
            <Link className="link-button" href={LIST} prefetch={false}>
              {t("filters.clear")}
            </Link>
          ) : null}
        </StatusPanel>
      </>
    );
  }

  const { items, next } = page;
  if (cursor !== null && items.length === 0) redirect(vocabularyHref(filters));
  const answeredAt = result.ok ? result.answeredAt : undefined;
  return (
    <>
      <PageHead title={title}>
        {/* "Dernière actualisation" from the answer read (T52). */}
        {answeredAt === undefined ? null : (
          <p className="secondary">
            {t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) })}
          </p>
        )}
        {roles === null || allows(roles, "createStudioVocabularyTerm") ? (
          <Link className="secondary-button head-action" href={`${LIST}/nouveau`} prefetch={false}>
            {t("vocabulary.new")}
          </Link>
        ) : null}
      </PageHead>
      <p>{t("vocabulary.about")}</p>
      {items.length === 0 && !any ? null : (
        <Filters
          list={LIST}
          none={items.length === 0}
          search={{
            name: "recherche",
            label: t("vocabulary.search"),
            value: filters.q ?? "",
            maxLength: SEARCH_MAX,
          }}
          filters={[
            {
              name: "type",
              label: t("vocabulary.type"),
              value: filters.kind === null ? "" : kindParam(filters.kind),
              choices: [
                { value: "", label: t("vocabulary.typeAll") },
                ...KINDS.map((kind) => ({ value: kindParam(kind), label: kindWords(kind) })),
              ],
            },
          ]}
        />
      )}
      {items.length > 0 ? (
        <Terms items={items} place={place} />
      ) : any ? (
        <Empty title={t("vocabulary.noneTitle")} words={t("vocabulary.none")} clear={LIST} />
      ) : (
        <Empty title={t("vocabulary.emptyTitle")} words={t("vocabulary.empty")} />
      )}
      <PagesOfList
        next={next === null ? null : vocabularyHref(filters, next)}
        first={cursor === null ? null : vocabularyHref(filters)}
      />
    </>
  );
}

function Terms({ items, place }: { readonly items: readonly PickedTerm[]; readonly place: VocabularyPlace }) {
  return (
    <table className="datatable worklist" aria-label={t("vocabulary.list")}>
      <thead>
        <tr>
          <th scope="col">{t("vocabulary.colPhrase")}</th>
          <th scope="col">{t("vocabulary.colMeaning")}</th>
          <th scope="col">{t("vocabulary.colStatus")}</th>
          <th scope="col">
            <span className="visually-hidden">{t("vocabulary.colAction")}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((term) => (
          <tr key={term.id}>
            <th scope="row">
              <span className="strong">{term.phrase}</span>
            </th>
            <td data-label={t("vocabulary.colMeaning")}>{catalogWords(term)}</td>
            <td data-label={t("vocabulary.colStatus")}>
              <span className="badge">{statusWords(term.status)}</span>
            </td>
            <td className="open">
              <Link className="link-button" href={termHref(term.id, place)} prefetch={false}>
                <span>
                  {t("vocabulary.open")}
                  <span className="visually-hidden"> {term.phrase}</span>
                </span>
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
