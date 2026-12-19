// S14 / IA / Modèles et consignes (ai §12.1, §17; FQ59: Studio shows the model in use), built from
// the brand's components while handoff 4's part 2 has no frame (T50): the one active model per role
// (language, embedding, speech) with its provider and since when, then each mode's prompt and
// response-schema versions; the test adapter said as such, with no provider called and nothing
// spent. Read only: a change of model or prompt is a PR the founder approves, evaluated first
// (ADR-047). The answer is picked field by field (src/ai.ts `pickModels`, T9), and the contract
// carries no account id, token or endpoint (T57).
// A session the API no longer takes (401) is signed out at /deconnexion; a role the page lacks
// (403, admin only) shows the refused state and keeps the session (F47).
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { modeWords, pickModels, providerWords, roleWords } from "../../../../../src/ai.ts";
import { call, type AiModelsBody } from "../../../../../src/api.ts";
import { mockCookie, sessionState } from "../../../../../src/cookies.ts";
import { t } from "../../../../../src/strings.ts";
import { environmentBadge, viewerRoles } from "../../../../../src/viewer.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";

export const metadata: Metadata = { title: t("ai.models.title") };

export default async function ModelsPage() {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const mock = await mockCookie();
  const [result, roles, badge] = await Promise.all([
    call<AiModelsBody>("getStudioAiModels", {
      method: "get",
      path: "/v1/studio/ai/models",
      token: session.access_token,
      mock,
    }),
    viewerRoles(),
    environmentBadge(),
  ]);
  const head = { section: t("ai.models.section"), badge };

  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    return (
      <>
        <PageHead {...head} title={t("refused.title")} />
        <Refused operation="getStudioAiModels" scope="page" roles={roles} reference={result.error.request_id} />
      </>
    );
  }
  const view = result.ok ? pickModels(result.data) : null;
  if (view === null) {
    return (
      <>
        <PageHead {...head} title={t("ai.models.title")} />
        <StatusPanel tone="critical" title={t("ai.models.unavailableTitle")} role="alert">
          {!result.ok && result.kind === "error" ? (
            <>
              <p>{t("common.refusedRequest")}</p>
              <p className="secondary">{t("common.reference", { reference: result.error.request_id })}</p>
            </>
          ) : (
            <p>{t("common.unavailable")}</p>
          )}
          <p className="secondary">{t("common.help")}</p>
          <Link className="link-button" href="/parametres/ia/modeles" prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      </>
    );
  }

  const now = view.serverTime;
  return (
    <>
      <PageHead {...head} title={t("ai.models.title")}>
        <p className="secondary">{t("ai.models.subtitle")}</p>
        <p className="secondary">{t("common.refreshed", { time: formatDateTime(now, { now }) })}</p>
      </PageHead>
      {view.testAdapter ? (
        <StatusPanel tone="neutral" title={t("ai.models.testTitle")} role="status" titleId="test-adapter">
          <p>{t("ai.models.testBody")}</p>
        </StatusPanel>
      ) : null}
      <section aria-labelledby="models">
        <h2 id="models">{t("ai.models.modelsTitle")}</h2>
        {view.models.length === 0 ? (
          <p className="card">{t("ai.models.noModels")}</p>
        ) : (
          <table className="datatable" role="table" aria-labelledby="models">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  {t("ai.models.role")}
                </th>
                <th scope="col" role="columnheader">
                  {t("ai.models.provider")}
                </th>
                <th scope="col" role="columnheader">
                  {t("ai.models.model")}
                </th>
                <th scope="col" role="columnheader">
                  {t("ai.models.since")}
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {view.models.map((row) => (
                <tr key={row.role} role="row">
                  <th scope="row" role="rowheader">
                    {roleWords(row.role)}
                  </th>
                  <td role="cell" data-label={t("ai.models.provider")}>
                    {providerWords(row.provider)}
                  </td>
                  <td role="cell" data-label={t("ai.models.model")}>
                    <span className="code" translate="no">
                      {row.model}
                    </span>
                  </td>
                  <td role="cell" data-label={t("ai.models.since")}>
                    {formatDateTime(row.since, { now })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section aria-labelledby="prompts">
        <h2 id="prompts">{t("ai.models.promptsTitle")}</h2>
        {view.prompts.length === 0 ? (
          <p className="card">{t("ai.models.noPrompts")}</p>
        ) : (
          <table className="datatable" role="table" aria-labelledby="prompts">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  {t("ai.models.mode")}
                </th>
                <th scope="col" role="columnheader">
                  {t("ai.models.prompt")}
                </th>
                <th scope="col" role="columnheader">
                  {t("ai.models.response")}
                </th>
                <th scope="col" role="columnheader">
                  {t("ai.models.since")}
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {view.prompts.map((row) => (
                <tr key={row.mode} role="row">
                  <th scope="row" role="rowheader">
                    {modeWords(row.mode)}
                  </th>
                  <td role="cell" data-label={t("ai.models.prompt")}>
                    {t("ai.models.version", { version: String(row.promptVersion) })}
                  </td>
                  <td role="cell" data-label={t("ai.models.response")}>
                    {t("ai.models.version", { version: String(row.responseVersion) })}
                  </td>
                  <td role="cell" data-label={t("ai.models.since")}>
                    {formatDateTime(row.since, { now })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="card" aria-labelledby="read-only">
        <h2 id="read-only">{t("ai.models.readOnlyTitle")}</h2>
        <p>{t("ai.models.readOnly")}</p>
      </section>
    </>
  );
}
