// S02 / Vocabulaire (handoff 4's F18 and F19; ai §17; ADR-041; T9, T68): the approved local terms the
// request interpreter reads, rebuilt from its frames in slice 6.2c (docs/plans/stage-2a-web-frames.md):
// each term with its kind ("Synonyme", "Synonyme de valeur", "Phrase à clarifier"), what it stands for in
// the catalog or the categories a phrase is clarified between, its state, and "Ouvrir" to its page
// (./[id]). A search by the start of a phrase (`?recherche=`), its field the row's width as F18 draws it,
// and a filter by kind (`?type=`), sent as the page's address with no script, so Back keeps them; F18's
// "Nouveau terme" leads to ./nouveau, for the roles that may add one; pages follow the API's cursor
// (`?curseur=`), and one the API refuses (INVALID_REQUEST naming `cursor`) reads the first page. F18's
// note says a term makes no catalog version and no index, and that a product's own alias is its entry's,
// in one line beside its pictogram. The vocabulary is the administration's (the contract's roles):
// another role gets the refused state; a session the API no longer takes (401) is signed out at
// /deconnexion. Each field is picked (src/vocabulary.ts pickVocabularyPage; T9).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type VocabularyPageBody } from "../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../src/cookies.ts";
import { allows } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import {
  catalogWords,
  cursorOf,
  filtersOf,
  kindParam,
  KINDS,
  kindWords,
  pickVocabularyPage,
  SEARCH_MAX,
  statusWords,
  termHref,
  vocabularyHref,
  vocabularyPath,
  type VocabularyFilters,
} from "../../../../src/vocabulary.ts";
import { environmentBadge, viewerRoles } from "../../../../src/viewer.ts";
import { Icon } from "../../../icons.tsx";
import { CircleCard } from "../../circle-card.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";

export const metadata: Metadata = { title: t("vocabulary.title") };

const NO_FILTERS: VocabularyFilters = { kind: null, q: null };

export default async function VocabularyPage({
  searchParams,
}: {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const params = await searchParams;
  const filters = filtersOf(params);
  const cursor = cursorOf(params["curseur"]);
  const mock = await mockCookie();
  const [result, roles, badge] = await Promise.all([
    call<VocabularyPageBody>("listStudioVocabulary", {
      method: "get",
      path: vocabularyPath(filters, cursor),
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const head = { section: t("catalog.section"), badge };

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    // A page's cursor the API no longer takes (an old link): the first page, with the same filters.
    if (cursor !== null && result.error.code === "INVALID_REQUEST" && result.error.param === "cursor") {
      redirect(vocabularyHref(filters));
    }
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead {...head} title={t("refused.title")} />
          <Refused operation="listStudioVocabulary" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
  }
  const page = result.ok ? pickVocabularyPage(result.data) : null;
  if (page === null) {
    return (
      <>
        <PageHead {...head} title={t("vocabulary.title")} />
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
          {/* A search the API keeps refusing doesn't trap the page: the whole vocabulary is one link away. */}
          {filters.kind !== null || filters.q !== null ? (
            <Link className="link-button" href={vocabularyHref(NO_FILTERS)} prefetch={false}>
              {t("vocabulary.clear")}
            </Link>
          ) : null}
        </StatusPanel>
      </>
    );
  }

  const answeredAt = result.ok ? result.answeredAt : undefined;
  const any = filters.kind !== null || filters.q !== null;
  return (
    <>
      <PageHead {...head} title={t("vocabulary.title")}>
        {answeredAt === undefined ? null : (
          <p className="secondary">
            {t("common.refreshed", { time: formatDateTime(answeredAt, { now: answeredAt }) })}
          </p>
        )}
      </PageHead>
      <Filters filters={filters} any={any} />
      {roles === null || allows(roles, "createStudioVocabularyTerm") ? (
        <Link className="secondary-button wide-button" href="/catalogue/vocabulaire/nouveau" prefetch={false}>
          {t("vocabulary.newTerm")}
        </Link>
      ) : null}
      {page.items.length === 0 ? (
        <Empty any={any} later={cursor !== null} />
      ) : (
        // The roles keep the table's meaning for assistive technology when it stacks below 960
        // points (globals.css): F19's cards, the kind as a pair, what it stands for as a line, the
        // button the whole width; from 960, F18's "Ouvrir" fills its column.
        <table className="datatable cards pairs fill-change vocabulary" role="table">
          <caption className="visually-hidden">{t("vocabulary.caption")}</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t("vocabulary.colTerm")}
              </th>
              <th scope="col" role="columnheader">
                {t("vocabulary.colKind")}
              </th>
              <th scope="col" role="columnheader">
                {t("vocabulary.colCatalog")}
              </th>
              <th scope="col" role="columnheader">
                {t("vocabulary.colState")}
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {page.items.map((term) => (
              <tr key={term.id} role="row">
                <th scope="row" role="rowheader">
                  <span className="strong">{term.phrase}</span>
                </th>
                <td role="cell" data-label={t("vocabulary.colKind")}>
                  {kindWords(term.kind)}
                </td>
                {/* No column word on a phone: F19 writes what it stands for as a line of its own. */}
                <td role="cell">{catalogWords(term)}</td>
                {/* Nor here: the badge says the state (F19). */}
                <td role="cell" className="change">
                  <span className="cell-stack">
                    <span className="badges">
                      <span className="badge">{statusWords(term.status)}</span>
                    </span>
                    <Link className="secondary-button" href={termHref(term.id)} prefetch={false}>
                      {t("vocabulary.open")}
                      <span className="visually-hidden">{t("vocabulary.openFor", { phrase: term.phrase })}</span>
                    </Link>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page.next === null && cursor === null ? null : (
        <nav className="actions-row" aria-label={t("vocabulary.pages")}>
          {page.next === null ? null : (
            <Link className="link-button" href={vocabularyHref(filters, page.next)} prefetch={false}>
              {t("vocabulary.next")}
              <Icon name="chevron" />
            </Link>
          )}
          {cursor === null ? null : (
            <Link className="link-button" href={vocabularyHref(filters)} prefetch={false}>
              {t("vocabulary.first")}
            </Link>
          )}
        </nav>
      )}
      {/* F18's note: one line beside its pictogram. */}
      <section className="panel status neutral with-icon centred">
        <Icon name="info" />
        <p>{t("vocabulary.note")}</p>
      </section>
    </>
  );
}

/** F18's search and kind, as a GET form: the page's address carries them, with no script. */
function Filters({ filters, any }: { readonly filters: VocabularyFilters; readonly any: boolean }) {
  return (
    <div role="search" aria-label={t("vocabulary.search")}>
      <form method="get" action="/catalogue/vocabulaire" className="catalog-filters">
        <div className="field grow">
          <label htmlFor="filter-q" className="strong">
            {t("vocabulary.search")}
          </label>
          <div className="search-field">
            <Icon name="search" />
            <input
              id="filter-q"
              name="recherche"
              type="search"
              maxLength={SEARCH_MAX}
              placeholder={t("vocabulary.searchPlaceholder")}
              defaultValue={filters.q ?? ""}
              aria-describedby="filter-q-help"
            />
          </div>
          <p id="filter-q-help" className="secondary">
            {t("vocabulary.searchHelp")}
          </p>
        </div>
        <select
          name="type"
          className="select-input"
          aria-label={t("vocabulary.kindLabel")}
          defaultValue={filters.kind === null ? "" : kindParam(filters.kind)}
        >
          <option value="">{t("vocabulary.kindAll")}</option>
          {KINDS.map((kind) => (
            <option key={kind} value={kindParam(kind)}>
              {kindWords(kind)}
            </option>
          ))}
        </select>
        <button type="submit" className="secondary-button">
          {t("vocabulary.submit")}
        </button>
        {any ? (
          <Link className="link-button" href={vocabularyHref(NO_FILTERS)} prefetch={false}>
            {t("vocabulary.clear")}
          </Link>
        ) : null}
      </form>
    </div>
  );
}

function Empty({ any, later }: { readonly any: boolean; readonly later: boolean }) {
  // A later page with nothing left: the terms were all on the pages before.
  if (later) return <CircleCard id="empty" icon="check" tone="neutral" title={t("vocabulary.emptyLaterTitle")} />;
  if (any) {
    return (
      <CircleCard id="empty" icon="filter" tone="neutral" title={t("vocabulary.filteredTitle")}>
        <p>{t("vocabulary.filtered")}</p>
        <Link className="link-button" href={vocabularyHref(NO_FILTERS)} prefetch={false}>
          {t("vocabulary.clear")}
          <Icon name="chevron" />
        </Link>
      </CircleCard>
    );
  }
  return (
    <CircleCard id="empty" icon="catalog" tone="neutral" title={t("vocabulary.emptyTitle")}>
      <p>{t("vocabulary.empty")}</p>
    </CircleCard>
  );
}
