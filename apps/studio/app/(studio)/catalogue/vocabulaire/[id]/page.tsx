// S02 / Vocabulaire / Terme (handoff 4's F22; ai §16.2, §17; ADR-041; T6, T7, T9), rebuilt from its frame
// in slice 6.2c: "Terme · ventilo", its state and version; its kind and what it stands for in the catalog
// (or the categories a phrase is clarified between), with who saved it last and when; its history, newest
// first, each change with who, when and why (ai §16.2), a table of its own under the term's card; and
// beside them the retirement (./flow.tsx), for the roles that may retire, or the term retired. F22's
// "Modifier" leads to the term's change (./modifier), for the roles that may change it, while the term is
// in use; a term just created or changed (`?cree=1`, `?enregistre=1`, from ../term-actions.ts) says so
// once, with its version, who saved it and when, as the API reads it now. The vocabulary is the
// administration's: another role gets the refused state; a session the API no longer takes (401) is
// signed out at /deconnexion; a term the API doesn't find, or this account can't see, is "Terme
// introuvable" (T7). Each field is picked (src/vocabulary.ts pickTermDetail; T9): no operator's id
// reaches the page.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type VocabularyTermDetailBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/strings.ts";
import {
  actionWords,
  catalogWords,
  kindWords,
  pickTermDetail,
  statusWords,
  termHref,
  termIdOf,
  termPath,
} from "../../../../../src/vocabulary.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { Icon } from "../../../../icons.tsx";
import { CircleCard } from "../../../circle-card.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { ForgetDone } from "../../schemas/[id]/forget-done.tsx";
import { RetireFlow } from "./flow.tsx";
import { unsent } from "./steps.ts";

export const metadata: Metadata = { title: t("vocabulary.term.pageTitle") };

const LIST = "/catalogue/vocabulaire";

export default async function VocabularyTermPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const id = termIdOf((await params).id);
  const environment = await environmentBadge();
  // An address no term can have reads as a term the API doesn't find (T7).
  if (id === null) return <TermNotFound head={{ section: t("catalog.section"), badge: environment }} />;
  const mock = await mockCookie();
  const [result, roles] = await Promise.all([
    call<VocabularyTermDetailBody>("getStudioVocabularyTerm", {
      method: "get",
      path: termPath(id),
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
  ]);
  const head = { section: t("catalog.section"), badge: environment };

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead {...head} title={t("refused.title")} />
          <Refused operation="getStudioVocabularyTerm" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
    if (result.error.code === "NOT_FOUND") return <TermNotFound head={head} />;
  }
  const detail = result.ok ? pickTermDetail(result.data) : null;
  if (detail === null) {
    return (
      <>
        <PageHead {...head} title={t("vocabulary.term.pageTitle")} />
        <StatusPanel tone="critical" title={t("vocabulary.term.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href={termHref(id)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const { term, changes } = detail;
  const answeredAt = result.ok ? result.answeredAt : undefined;
  const now = answeredAt ?? term.savedAt;
  const when = (at: string) => formatDateTime(at, { now });
  const who = (name: string | null) => name ?? t("vocabulary.unnamed");
  const retirer = roles === null || allows(roles, "retireStudioVocabularyTerm");
  const changer = term.status === "active" && (roles === null || allows(roles, "updateStudioVocabularyTerm"));
  // A term just created or saved, as ../term-actions.ts leads here: said once (ForgetDone takes the
  // address back), and only when the term reads so: a new term is at version 1, a saved one past it.
  const asked = await searchParams;
  const saved =
    asked["cree"] === "1" && term.version === 1
      ? "created"
      : asked["enregistre"] === "1" && term.version > 1
        ? "saved"
        : null;
  return (
    <>
      <PageHead {...head} title={t("vocabulary.term.title", { phrase: term.phrase })}>
        <p className="secondary">
          {t("vocabulary.term.line", { status: statusWords(term.status), version: String(term.version) })}
        </p>
        {answeredAt === undefined ? null : (
          <p className="secondary">{t("common.refreshed", { time: when(answeredAt) })}</p>
        )}
      </PageHead>
      {saved === null ? null : (
        <StatusPanel
          tone="neutral"
          role="status"
          titleId="saved-title"
          title={t(saved === "created" ? "vocabulary.term.createdTitle" : "vocabulary.term.savedTitle")}
        >
          <p>
            {t("vocabulary.term.savedLine", {
              version: String(term.version),
              who: who(term.savedBy),
              when: when(term.savedAt),
            })}
          </p>
          <ForgetDone href={termHref(term.id)} />
        </StatusPanel>
      )}
      <div className="recordgrid">
        <div className="stack">
          <section className="card" aria-labelledby="term-details">
            <h2 id="term-details" className="visually-hidden">
              {t("vocabulary.term.detailsTitle")}
            </h2>
            <dl className="rows">
              <div className="row">
                <dt>{t("vocabulary.term.kind")}</dt>
                <dd>{kindWords(term.kind)}</dd>
              </div>
              <div className="row">
                <dt>{t(term.kind === "clarify" ? "vocabulary.term.choices" : "vocabulary.term.catalog")}</dt>
                <dd>{catalogWords(term)}</dd>
              </div>
              <div className="row">
                <dt>{t("vocabulary.term.saved")}</dt>
                <dd>{t("vocabulary.term.savedBy", { who: who(term.savedBy), when: when(term.savedAt) })}</dd>
              </div>
            </dl>
            {changer ? (
              <Link className="secondary-button wide-button" href={`${termHref(term.id)}/modifier`} prefetch={false}>
                {t("vocabulary.term.edit")}
                <span className="visually-hidden">{t("vocabulary.openFor", { phrase: term.phrase })}</span>
              </Link>
            ) : null}
          </section>
          {/* F22's history: the table alone under the term's card, its title for assistive technology;
              a card with its title when there's no change to list. */}
          <section className={changes.length === 0 ? "card" : undefined} aria-labelledby="term-history">
            <h2 id="term-history" className={changes.length === 0 ? "card-lead" : "visually-hidden"}>
              {t("vocabulary.term.historyTitle")}
            </h2>
            {changes.length === 0 ? (
              <p className="secondary">{t("vocabulary.term.historyEmpty")}</p>
            ) : (
              <table className="datatable" role="table">
                <caption className="visually-hidden">{t("vocabulary.term.historyCaption")}</caption>
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader">
                      {t("vocabulary.term.colWho")}
                    </th>
                    <th scope="col" role="columnheader">
                      {t("vocabulary.term.colReason")}
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {changes.map((change) => (
                    <tr key={change.version} role="row">
                      <th scope="row" role="rowheader">
                        {who(change.by)}
                        <span className="cell-line secondary">{when(change.at)}</span>
                        <span className="cell-line secondary">
                          {t("vocabulary.term.change", {
                            action: actionWords(change.action),
                            version: String(change.version),
                          })}
                        </span>
                      </th>
                      <td role="cell" data-label={t("vocabulary.term.colReason")} className="kept-text">
                        {change.reason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
        {retirer || term.status === "retired" ? (
          <RetireFlow
            key={term.id}
            term={{ id: term.id, version: term.version, phrase: term.phrase, retired: term.status === "retired" }}
            roles={roles}
            initial={unsent(term.id)}
          />
        ) : null}
      </div>
    </>
  );
}

/** A term the API doesn't find, or an address no term can have: one page for both (T7). */
function TermNotFound({ head }: { readonly head: { readonly section: string; readonly badge: string | null } }) {
  return (
    <>
      <PageHead {...head} title={t("vocabulary.term.notFoundTitle")} />
      <CircleCard id="not-found" icon="info" tone="neutral" title={t("vocabulary.term.notFoundTitle")}>
        <p>{t("vocabulary.term.notFound")}</p>
        <Link className="link-button" href={LIST} prefetch={false}>
          {t("vocabulary.term.back")}
          <Icon name="chevron" />
        </Link>
      </CircleCard>
    </>
  );
}
