// S02 / Vocabulaire, one word (studio §4.4; ai §16.2, §17; ADR-041; T9, T51, T54): what it stands for,
// its history (who, when, why), and what can be done with it: change it (./modifier) or retire it
// (./flow.tsx). A word just added or saved is said once (`?cree=`, `?enregistre=`), and only when the
// word reads so: a new one is at version 1, a saved one past it. The page is the administration's (the
// contract's roles): another role gets the refused state; a session the API no longer takes (401) is
// signed out at /deconnexion; an address no word can have, and one the API doesn't find, show the same
// page (T7). Each field is picked (src/vocabulary.ts pickTermDetail; T9), and operators by name only.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { call, type VocabularyTermDetailBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { allows } from "../../../../../src/roles.ts";
import { t } from "../../../../../src/page-strings.ts";
import {
  actionWords,
  catalogWords,
  pickTermDetail,
  statusWords,
  termHref,
  termIdOf,
  termPath,
  vocabularyPlaceOf,
} from "../../../../../src/vocabulary.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import { Facts, Lines } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { NoTerm } from "../no-term.tsx";
import { TermActions } from "./flow.tsx";
import { unsent } from "./steps.ts";

export const metadata: Metadata = { title: t("vocabulary.term.pageTitle") };

export default async function VocabularyTermPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [asked, query] = await Promise.all([params, searchParams]);
  const id = termIdOf(asked.id);
  // An address no term can have reads as a term the API doesn't find (T7).
  if (id === null) return <NoTerm />;
  const place = vocabularyPlaceOf(query);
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

  if (!result.ok && result.kind === "error") {
    if (result.error.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
    if (result.error.code === "FORBIDDEN") {
      return (
        <>
          <PageHead title={t("refused.title")} />
          <Refused operation="getStudioVocabularyTerm" scope="page" roles={roles} reference={result.error.request_id} />
        </>
      );
    }
    if (result.error.code === "NOT_FOUND") return <NoTerm />;
  }
  const detail = result.ok ? pickTermDetail(result.data) : null;
  if (detail === null) {
    return (
      <>
        <PageHead title={t("vocabulary.term.pageTitle")} />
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
          <Link className="link-button" href={termHref(id, place)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const { term, changes } = detail;
  const now = (result.ok ? result.answeredAt : undefined) ?? term.savedAt;
  const when = (at: string) => formatDateTime(at, { now });
  const retired = term.status === "retired";
  const done =
    query["cree"] === "1" && term.version === 1
      ? "created"
      : query["enregistre"] === "1" && term.version > 1
        ? "saved"
        : null;
  return (
    <>
      <PageHead title={t("vocabulary.term.title", { phrase: term.phrase })}>
        <p className="head-line">
          <span className="badge">{statusWords(term.status)}</span>
        </p>
      </PageHead>
      <div className="record">
        <section className="record-main" aria-labelledby="what-title">
          <h2 id="what-title">{t("vocabulary.term.what")}</h2>
          {retired ? <p>{t("vocabulary.term.retired")}</p> : null}
          <Facts
            facts={[
              term.kind === "clarify"
                ? {
                    label: t("vocabulary.term.between"),
                    value: <Lines lines={term.categories.map((category) => category.name)} />,
                  }
                : { label: t("vocabulary.term.means"), value: catalogWords(term) },
            ]}
          />
        </section>
        <TermActions
          key={term.id}
          term={{ id: term.id, version: term.version, retired }}
          here={termHref(term.id, place)}
          edit={
            !retired && (roles === null || allows(roles, "updateStudioVocabularyTerm"))
              ? termHref(term.id, place, { below: "modifier" })
              : null
          }
          canRetire={roles === null || allows(roles, "retireStudioVocabularyTerm")}
          done={done === null ? null : t(`vocabulary.term.${done}Title`)}
          initial={unsent(term.id)}
        />
        <section className="record-history stack" aria-labelledby="history-title">
          <h2 id="history-title">{t("vocabulary.term.history")}</h2>
          {changes.length === 0 ? (
            <p>{t("vocabulary.term.historyEmpty")}</p>
          ) : (
            // Oldest first, as every record's history; the API gives the newest first.
            <ol className="history">
              {[...changes].reverse().map((change) => (
                <li key={change.version}>
                  <div className="history-head">
                    <h3>{actionWords(change.action)}</h3>
                    <p className="secondary">
                      {t("vocabulary.term.by", {
                        who: change.by ?? t("vocabulary.unnamed"),
                        when: when(change.at),
                      })}
                    </p>
                  </div>
                  <p className="kept-text">{change.reason}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}
