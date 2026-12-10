// M02 · Vérification, from handoff 1's F24 to F29 (spec §18; ux §16): the owner's Boutique tab once
// the application is submitted. Two cards, never mixed (spec §18: approval and Plans d'offre
// eligibility are separate): "Vérification de la boutique · {status}" with Studio's reason or
// request and its time in branch time (T4), and "Plans d'offre · {status}" with its own line; then
// what each state adds: the requested items (F25), the Plans d'offre checks (F29), the activities the
// verification permits (F26, F27, F29), the application sent (F24).
// Left out, not dead ends (T53): "Demander un réexamen" (no appeal route: spec §19's appeal is
// Studio's), "Voir l'écart de stock" (M11, slice 6), "Compléter le profil de règlement" and F29's line
// asking for it (settlement, Stage 5), F28's decision card (Studio's reason is already in the
// status card). F25's resubmission is 5b's: the requested items are listed with the line that they
// can be sent from the app soon. F29's "Créer un Plan d'offre" stays disabled, as F29 draws it.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { StyleSheet } from "react-native";

import type { MerchantBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import { activityWord, itemWord, plansBody, plansState, statusWord, type Decided } from "../pro/words.ts";
import { Button } from "../ui/Button.tsx";
import { Card, Checks, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import type { IconName } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { ProStalePanel, type ProStale } from "./Pro.tsx";

const STATUS_ICON: Record<Decided, IconName> = {
  submitted: "clock",
  needs_information: "document",
  approved: "check",
  restricted: "warning",
  rejected: "warning",
};

/** Handoff 1's card edges: forest for the approval (F26), critical for a refusal or a restriction
 * (F27, F28), the control colour otherwise. */
const STATUS_EDGE: Record<Decided, "confirmed" | "warn" | undefined> = {
  submitted: undefined,
  needs_information: undefined,
  approved: "confirmed",
  restricted: "warn",
  rejected: "warn",
};

const PLANS_ICON = {
  not_started: "lock",
  pending: "clock",
  // F26 draws "Éligibles" with the clock: eligible, but the service isn't open yet.
  eligible: "clock",
  suspended: "lock",
  ineligible: "lock",
} as const;

export type VerificationProps = {
  header: ReactNode;
  merchant: MerchantBody & { verification: { status: Decided } };
  /** The active branch's zone, for "Dossier · Maison Awa · Gounghin". */
  zone: string;
  /** The server's now, for the dates (FQ29: the year only when it isn't this one). */
  now: string;
  onFile: () => void;
  onSupport: () => void;
  onOpenPro: () => void;
  /** Offline, read from the phone: the time of the last answer and "Réessayer" (T52). */
  stale?: ProStale | null | undefined;
};

function when(
  at: string | undefined,
  now: string,
  key: "verification.sent" | "verification.asked" | "verification.decided",
) {
  if (!at) return null;
  const date = new Date(at);
  return {
    text: tp(key, { when: formatDateTime(date, { now }) }),
    spoken: tp(key, { when: formatFullDateTime(date) }),
  };
}

export function Verification({ header, merchant, zone, now, onFile, onSupport, onOpenPro, stale }: VerificationProps) {
  const { verification, campaign_eligibility: eligibility } = merchant;
  const status = verification.status;
  const plans = plansState(status, eligibility);
  const pending = status === "approved" && plans === "pending";
  const title = pending ? tp("verification.title.approvedPending") : tp(`verification.title.${status}`);
  const body =
    status === "submitted" || status === "approved"
      ? tp(`verification.body.${status}`)
      : verification.reason?.trim()
        ? verification.reason
        : tp(`verification.body.${status}`);
  const date =
    status === "submitted"
      ? when(verification.submitted_at, now, "verification.sent")
      : status === "needs_information"
        ? when(verification.decided_at, now, "verification.asked")
        : status === "approved"
          ? null
          : when(verification.decided_at, now, "verification.decided");
  const file = tp("verification.file", { business: merchant.business_name, zone });
  const activities = verification.permitted_activities.map(activityWord);
  const showsActivities = status === "approved" || status === "restricted";
  return (
    <Screen
      testID={`verification-${status}`}
      tabbed
      header={header}
      dock={
        status === "approved" ? (
          <Button label={tp("verification.openPro")} onPress={onOpenPro} testID="verification-open-pro" />
        ) : undefined
      }
    >
      {stale ? <ProStalePanel stale={stale} id="verification" /> : null}
      <Txt variant="title">{title}</Txt>
      <StatusCard
        icon={STATUS_ICON[status]}
        title={tp("verification.card", { status: statusWord(status) })}
        edge={STATUS_EDGE[status]}
        testID="verification-status"
      >
        <Txt>{body}</Txt>
        {date ? (
          <Txt variant="sub" accessibilityLabel={date.spoken}>
            {date.text}
          </Txt>
        ) : status === "approved" ? (
          <Txt variant="sub">{file}</Txt>
        ) : null}
      </StatusCard>
      {status === "needs_information" && verification.requested_items.length > 0 ? (
        <Card testID="verification-requested">
          <Txt variant="section">{tp("verification.requested")}</Txt>
          {verification.requested_items.map((item) => (
            <Txt key={item}>{itemWord(item)}</Txt>
          ))}
          <Txt variant="sub">{tp("verification.requestedLater")}</Txt>
        </Card>
      ) : null}
      <StatusCard
        icon={PLANS_ICON[plans]}
        title={tp("verification.plans", { status: tp(`verification.plansStatus.${plans}`) })}
        testID="verification-plans"
      >
        <Txt>{plansBody(status, eligibility)}</Txt>
      </StatusCard>
      {pending ? (
        <Rows
          title={tp("verification.checks")}
          rows={(["settlement_identity", "operational_readiness", "paid_feature"] as const).map((check) => ({
            label: tp(`verification.check.${check}`),
            value: eligibility.missing.includes(check) ? tp("verification.checkWaiting") : tp("verification.checkDone"),
          }))}
          testID="verification-checks"
        />
      ) : null}
      {showsActivities ? (
        activities.length > 0 ? (
          <Checks title={tp("verification.activities")} items={activities} testID="verification-activities" />
        ) : (
          <Card testID="verification-activities">
            <Txt variant="section">{tp("verification.activities")}</Txt>
            <Txt>{tp("verification.noActivity")}</Txt>
          </Card>
        )
      ) : null}
      {status === "approved" && plans === "eligible" ? <Notice>{tp("verification.paidNote")}</Notice> : null}
      {pending ? (
        <>
          <Txt variant="sub">{file}</Txt>
          <Button
            kind="secondary"
            label={tp("verification.createPlan")}
            hint={tp("verification.createPlanHint")}
            disabled
            testID="verification-create-plan"
          />
        </>
      ) : null}
      {status === "submitted" ? (
        <Card testID="verification-sent">
          <Txt variant="section">{tp("verification.sentCard")}</Txt>
          <Txt>{tp("scope", { business: merchant.business_name, branch: zone })}</Txt>
          <Txt variant="sub">{tp("verification.sentCardLine")}</Txt>
        </Card>
      ) : null}
      {status !== "approved" ? (
        <>
          <Link label={tp("verification.seeFile")} onPress={onFile} style={styles.wide} testID="verification-file" />
          <Link
            label={tp("verification.support")}
            onPress={onSupport}
            style={styles.wide}
            testID="verification-support"
          />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // The links take the screen's width: a link only as wide as its words broke before its last word
  // on the emulator ("Voir mon / dossier").
  wide: { alignSelf: "stretch" },
});
