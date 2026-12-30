// À traiter (studio §5, FS-01; spec §19): where Studio opens. The queues the operator's roles can
// list, in their groups, one line each: its name, how many wait, and one action; then nothing else.
// The time is the API's answer's, and "Actualiser" asks again. Every state the page can be in is
// here: queues waiting, some or all of them empty, no queue for the roles, and the API not answering,
// which says when the queues were last read in this tab (./refreshed.tsx). A session the API no longer
// takes (401), or one with no Studio role left (403: the overview opens to any of the three), is
// signed out at /deconnexion, and the sign-in says why.
// Above the queues, one line when the month's AI spending crossed a threshold or stopped inference,
// with the way to the budget (FQ98: these alerts reach the founder in Studio alone; studio §5.1: "a
// finance or safety incident banner may appear once"). It shows only to the roles that may read the
// budget (FQ95), as the API sends it, and a line the contract doesn't allow is left out rather than
// guessed (src/ai.ts). One more, for administrators alone, when something Mon Bro does by itself is late (spec §33;
// src/service.ts), with the way to what waits.
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { spendingLine } from "../../../src/ai.ts";
import { allows } from "../../../src/roles.ts";
import { t } from "../../../src/page-strings.ts";
import { lateLine } from "../../../src/service.ts";
import { overview as askOverview } from "../../../src/viewer.ts";
import { workGroups, type QueueRow } from "../../../src/work.ts";
import { Icon } from "../../icons.tsx";
import { Simulation } from "../finances/simulation.tsx";
import { PageHead } from "../head.tsx";
import { LastRefreshed, Refreshed } from "./refreshed.tsx";

export const metadata: Metadata = { title: t("overview.title") };

function Queue({ row }: { readonly row: QueueRow }) {
  const title = t(row.title);
  return (
    <li className="work-row">
      <h3>{title}</h3>
      {row.waiting === 0 ? (
        <p className="secondary">{t("overview.nothing")}</p>
      ) : (
        <p className="work-count">
          {row.isSum ? formatAmount(row.waiting) : t("overview.waiting", { count: row.waiting })}
        </p>
      )}
      {row.link === null ? null : (
        <Link className="link-button" href={row.link.href} prefetch={false}>
          <span>
            {t(row.link.label)}
            <span className="visually-hidden">{t("overview.actionFor", { queue: title })}</span>
          </span>
          <Icon name="chevron" />
        </Link>
      )}
    </li>
  );
}

export default async function WorkPage() {
  const result = await askOverview();
  if (result === null) redirect("/connexion");
  if (!result.ok && result.kind === "error" && result.error.code === "UNAUTHENTICATED") {
    redirect("/deconnexion?motif=session");
  }
  if (!result.ok && result.kind === "error" && result.error.code === "FORBIDDEN") {
    redirect("/deconnexion?motif=refus");
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title={t("overview.title")}>
          <LastRefreshed />
        </PageHead>
        <section className="message critical" role="alert" aria-labelledby="unavailable">
          <h2 id="unavailable" className="card-lead">
            {t("overview.error.title")}
          </h2>
          {result.kind === "error" ? (
            <p className="secondary">{t("overview.error.reference", { reference: result.error.request_id })}</p>
          ) : null}
          <p className="secondary">{t("overview.error.help")}</p>
          <Link className="secondary-button" href="/a-traiter" prefetch={false}>
            {t("overview.error.retry")}
          </Link>
        </section>
      </>
    );
  }

  const overview = result.data;
  const groups = workGroups(overview.queues, overview.viewer_roles, overview.finance, overview.details_reports);
  const waiting = groups.some((group) => group.rows.some((row) => row.waiting > 0));
  const spending = allows(overview.viewer_roles, "getStudioAiBudget") ? spendingLine(overview.ai_spending) : null;
  const late = allows(overview.viewer_roles, "getStudioServiceHealth")
    ? lateLine(overview.late_since, overview.server_time)
    : null;
  const refreshed = formatDateTime(overview.server_time, { now: overview.server_time });
  return (
    <>
      <PageHead title={t("overview.title")}>
        <p>{t("overview.about")}</p>
        <div className="refreshed">
          <Refreshed words={t("overview.refreshed", { time: refreshed })} />
          <Link className="link-button" href="/a-traiter" prefetch={false}>
            {t("overview.refresh")}
          </Link>
        </div>
      </PageHead>
      {late === null ? null : (
        <section className="message critical one-line" aria-labelledby="late-work">
          <Icon name="warning" />
          <p id="late-work">{late}</p>
          <Link className="link-button" href="/reglages/ia/service" prefetch={false}>
            {t("service.line.link")}
          </Link>
        </section>
      )}
      {spending === null ? null : (
        <section className="message critical one-line" aria-labelledby="ai-spending">
          <Icon name="warning" />
          <p id="ai-spending">{spending.title}</p>
          <Link className="link-button" href="/reglages/ia/budget" prefetch={false}>
            {t("ai.line.link")}
          </Link>
        </section>
      )}
      {groups.length === 0 ? (
        <p>{t("overview.noQueue")}</p>
      ) : waiting ? (
        groups.map((group) => (
          <section key={group.key} className="work-group" aria-labelledby={`group-${group.key}`}>
            <h2 id={`group-${group.key}`}>{t(group.title)}</h2>
            <Simulation on={group.simulated} />
            <ul>
              {group.rows.map((row) => (
                <Queue key={row.queue} row={row} />
              ))}
            </ul>
          </section>
        ))
      ) : (
        <p className="strong">{t("overview.empty")}</p>
      )}
    </>
  );
}
