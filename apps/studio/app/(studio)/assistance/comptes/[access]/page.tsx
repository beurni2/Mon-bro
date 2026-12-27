// S04 / Compte (spec §19, §32; studio §8.3; T7, T9, T13): the account opened through the operator's own
// access, still masked: its state, until when the access lasts and for which case; its number's last
// digits, its zones, its active sessions; the access, with its reason and who opened it; and beside
// them what its case and the API's `allowed_actions` allow (src/support.ts requestsFor). Only the
// fields shown reach the page (src/support.ts pickAccount); what it shows instead of the account is
// ./account-read.tsx's.
import { formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";

import { t } from "../../../../../src/page-strings.ts";
import { accountStateWords, caseLine, requestsFor } from "../../../../../src/support.ts";
import { Icon } from "../../../../icons.tsx";
import { Facts } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { CopyButton } from "../../copy-button.tsx";
import { MaskedPhone, WithReferences } from "../../masked.tsx";
import { NotShown, readAccount } from "./account-read.tsx";

export const metadata: Metadata = { title: t("support.account.pageTitle") };

/** A case's page in S04 / Dossiers. */
const caseHref = (id: string) => `/assistance/dossiers/${encodeURIComponent(id)}`;

export default async function AccountPage({ params }: { readonly params: Promise<{ readonly access: string }> }) {
  const { access: accessId } = await params;
  const href = `/assistance/comptes/${encodeURIComponent(accessId)}`;
  const read = await readAccount(accessId);
  if (read.kind !== "ok") return <NotShown read={read} retry={href} />;
  const { account, access, allowed, serverTime: now } = read.opened;
  const when = (at: string) => formatDateTime(at, { now });
  const requests = requestsFor(access.case.kind, allowed);
  const others = account.cases.filter((c) => c.id !== access.case.id);
  const actions = [
    ...(requests.recovery ? [{ href: `${href}/recuperation`, name: t("support.account.recovery") }] : []),
    ...(requests.deletion ? [{ href: `${href}/suppression`, name: t("support.account.deletion") }] : []),
    { href: caseHref(access.case.id), name: t("support.account.toCase", { reference: access.case.reference }) },
  ];
  return (
    <>
      <PageHead title={<WithReferences text={t("support.account.title", { reference: account.reference })} />}>
        <div className="head-line">
          <p className="badge">{accountStateWords(account.state)}</p>
          <CopyButton reference={account.reference} named />
        </div>
        <p>{t("support.account.until", { time: when(access.expiresAt) })}</p>
      </PageHead>
      <div className="record">
        <div className="record-main">
          <section className="stack" aria-labelledby="account-title">
            <h2 id="account-title">{t("support.account.accountTitle")}</h2>
            <Facts
              facts={[
                { label: t("support.account.phone"), value: <MaskedPhone suffix={account.suffix} /> },
                {
                  label: t("support.account.zones"),
                  value: account.zones.length === 0 ? t("support.account.zonesNone") : account.zones.join(" · "),
                },
                { label: t("support.account.sessions"), value: account.activeSessions, figure: true },
                { label: t("support.account.created"), value: when(account.createdAt) },
                { label: t("support.account.payments"), value: t("support.account.paymentsValue") },
              ]}
            />
          </section>
          <section className="card" aria-labelledby="access-title">
            <h2 id="access-title">{t("support.account.accessTitle")}</h2>
            <Facts
              facts={[
                { label: t("support.account.case"), value: <WithReferences text={caseLine(access.case)} /> },
                {
                  label: t("support.account.reason"),
                  value: <span className="kept-text">{access.reason}</span>,
                  long: true,
                },
                {
                  label: t("support.account.opened"),
                  value:
                    access.openedBy === null
                      ? t("support.account.openedByTeam", { time: when(access.openedAt) })
                      : t("support.account.openedBy", { name: access.openedBy, time: when(access.openedAt) }),
                },
              ]}
            />
          </section>
          {others.length === 0 ? null : (
            <section className="card" aria-labelledby="cases-title">
              <h2 id="cases-title">{t("support.account.cases")}</h2>
              <ul className="plain-list">
                {others.map((c) => (
                  <li key={c.id}>
                    <Link className="link-button" href={caseHref(c.id)} prefetch={false}>
                      <WithReferences text={caseLine(c)} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("review.actions")}</h2>
          {requests.recovery || requests.deletion ? null : <p>{t("support.account.noActions")}</p>}
          <ul className="action-list">
            {actions.map((action) => (
              <li key={action.href}>
                <Link className="action-link" href={action.href} prefetch={false}>
                  <span>
                    <WithReferences text={action.name} />
                  </span>
                  <Icon name="chevron" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
