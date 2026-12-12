// S04 / Compte (handoff 3's F04; spec §19, §32; T7, T9, T13): the account opened through the
// operator's own access, still masked: the access (its case, its reason, who opened it and when,
// until when), the account (its reference to copy, "+226 •• •• •• 27", its state, its zones, its
// active sessions, its cases), and the requests its case and the API's `allowed_actions` allow
// (src/support.ts requestsFor; handoff 3's D1: the case's own). The access's case and each of the
// account's cases link to their page in S04 / Dossiers ("Revenir au dossier"). Only the fields shown
// reach the page (src/support.ts pickAccount); what it shows instead of the account is
// ./account-read.tsx's.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";

import { t } from "../../../../../src/strings.ts";
import { accountStateWords, caseKindWords, caseLine, caseStateWords, requestsFor } from "../../../../../src/support.ts";
import { environmentBadge } from "../../../../../src/viewer.ts";
import { Icon } from "../../../../icons.tsx";
import { CircleCard } from "../../../circle-card.tsx";
import { PageHead } from "../../../head.tsx";
import { CopyButton } from "../../copy-button.tsx";
import { MaskedPhone, WithReferences } from "../../masked.tsx";
import { NotShown, readAccount } from "./account-read.tsx";

export const metadata: Metadata = { title: t("support.account.pageTitle") };

/** A case's page in S04 / Dossiers. */
const caseHref = (id: string) => `/litiges/dossiers/${encodeURIComponent(id)}`;

export default async function AccountPage({ params }: { readonly params: Promise<{ readonly access: string }> }) {
  const { access } = await params;
  const href = `/litiges/comptes/${encodeURIComponent(access)}`;
  const read = await readAccount(access);
  if (read.kind !== "ok") return <NotShown read={read} retry={href} />;
  const { opened } = read;
  const badge = await environmentBadge();
  const now = opened.serverTime;
  const when = (at: string) => formatDateTime(at, { now });
  const requests = requestsFor(opened.access.case.kind, opened.allowed);
  return (
    <>
      <PageHead section={t("support.section")} badge={badge} title={t("support.account.title")}>
        <p className="secondary">
          <WithReferences
            text={t("support.account.sub", {
              reference: opened.account.reference,
              case: opened.access.case.reference,
            })}
          />
        </p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <section className="card confirmed stack" aria-labelledby="access-title">
            <h2 id="access-title" className="card-lead">
              <WithReferences text={t("support.account.accessTitle", { reference: opened.access.case.reference })} />
            </h2>
            <p className="secondary">
              {t("support.account.accessCase", {
                kind: caseKindWords(opened.access.case.kind),
                state: caseStateWords(opened.access.case.state),
              })}
            </p>
            <p className="kept-text">{t("support.account.accessReason", { reason: opened.access.reason })}</p>
            <p className="secondary">
              {opened.access.openedBy === null
                ? t("support.account.openedByTeam", { time: when(opened.access.openedAt) })
                : t("support.account.openedBy", { name: opened.access.openedBy, time: when(opened.access.openedAt) })}
            </p>
            <p className="strong">{t("support.account.until", { time: when(opened.access.expiresAt) })}</p>
            <Link className="link-button" href={caseHref(opened.access.case.id)} prefetch={false}>
              {t("support.account.backToCase")}
              <Icon name="chevron" />
            </Link>
          </section>
          <section className="card stack" aria-labelledby="account-title">
            <h2 id="account-title" className="card-lead">
              <WithReferences text={t("support.account.accountTitle", { reference: opened.account.reference })} />
            </h2>
            <dl className="rows">
              <div className="row">
                <dt>{t("support.account.reference")}</dt>
                <dd>
                  <span className="reference">{opened.account.reference}</span>{" "}
                  <CopyButton reference={opened.account.reference} />
                </dd>
              </div>
              <div className="row">
                <dt>{t("support.account.phone")}</dt>
                <dd>
                  <MaskedPhone suffix={opened.account.suffix} />
                </dd>
              </div>
              <div className="row">
                <dt>{t("support.account.state")}</dt>
                <dd>{accountStateWords(opened.account.state)}</dd>
              </div>
              <div className="row">
                <dt>{t("support.account.zones")}</dt>
                <dd>
                  {opened.account.zones.length === 0
                    ? t("support.account.zonesNone")
                    : opened.account.zones.join(" · ")}
                </dd>
              </div>
              <div className="row">
                <dt>{t("support.account.sessions")}</dt>
                <dd>{opened.account.activeSessions}</dd>
              </div>
              <div className="row">
                <dt>{t("support.account.created")}</dt>
                <dd>{when(opened.account.createdAt)}</dd>
              </div>
            </dl>
            <h3 className="strong">{t("support.account.cases")}</h3>
            <ul className="plain-list">
              {opened.account.cases.map((c) => (
                <li key={c.id}>
                  <Link className="link-button" href={caseHref(c.id)} prefetch={false}>
                    <WithReferences text={caseLine(c)} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="stack">
          <section className="card stack" aria-labelledby="actions-title">
            <h2 id="actions-title" className="card-lead">
              {t("support.account.actionsTitle")}
            </h2>
            {requests.recovery ? (
              <Link className="secondary-button wide-button" href={`${href}/recuperation`} prefetch={false}>
                {t("support.account.recovery")}
              </Link>
            ) : null}
            {requests.deletion ? (
              <Link className="secondary-button wide-button" href={`${href}/suppression`} prefetch={false}>
                {t("support.account.deletion")}
              </Link>
            ) : null}
            {requests.recovery || requests.deletion ? null : <p>{t("support.account.noActions")}</p>}
            <p className="notice inline-icon">
              <Icon name="info" />
              <span>{t("support.account.limited")}</span>
            </p>
          </section>
          <CircleCard id="payments-title" icon="lock" tone="neutral" title={t("support.account.paymentsTitle")}>
            <p>{t("support.account.payments")}</p>
          </CircleCard>
          <Link className="link-button" href="/litiges" prefetch={false}>
            {t("support.account.back")}
          </Link>
        </div>
      </div>
    </>
  );
}
