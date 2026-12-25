// M02 · Vérification, from handoff 1's F24 to F29 (spec §18; ux §16): the owner's Boutique tab once
// the application is submitted. Two cards, never mixed (spec §18: approval and Plans d'offre
// eligibility are separate): "Vérification de la boutique · {status}" with Studio's reason or
// request and its time in branch time (T4), and "Plans d'offre · {status}" with its own line; then
// what each state adds: the requested items (F25), the Plans d'offre checks (F29), the activities the
// verification permits (F26, F27, F29), the application sent (F24).
// Left out, not dead ends (T53): "Demander un réexamen" (no appeal route: spec §19's appeal is
// Studio's), "Voir l'écart de stock" (M11, slice 6), "Compléter le profil de règlement" and F29's line
// asking for it (settlement, Stage 5), F28's decision card (Studio's reason is already in the
// status card). F29's "Créer un Plan d'offre" stays disabled, as F29 draws it.
// F25 (`resend`): what Studio asked for that the app can send again, as F25 draws it: "Adresse de
// retrait" as a field, "Pièce demandée" with each piece, the photo card ("Ajouter une photo
// lisible"), a card for each document, and "Renvoyer les éléments demandés" in the dock. What the app
// can't change yet (the business's name, number or categories, the zone, the hours) stays listed
// with the line that it can be sent from the app soon (T53). As handoff 4's part 6 draws it (F04), a
// piece chosen is no longer listed as asked for, the ways out are text buttons, and while it's all
// sent « Voir mon dossier » is held and support's isn't offered.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import type { MerchantBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import { activityWord, itemWord, plansBody, plansState, statusWord, type Decided } from "../pro/words.ts";
import { Button } from "../ui/Button.tsx";
import { Card, Checks, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { color, radius } from "../ui/theme.ts";
import type { IconName } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { Txt } from "../ui/Txt.tsx";
import {
  DocumentCard,
  PhotoCard,
  type DocumentCardProps,
  type DocumentKind,
  type PhotoCardProps,
} from "./Attachments.tsx";
import { Dock, InvitationCards, ProStalePanel, type InvitationCard, type ProStale } from "./Pro.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

/** The items F25 can send again; anything else Studio asks for is said to come later. */
export const RESENDABLE = ["branch_address", "branch_photo", "identity_document", "branch_document"] as const;

/** F25's fields: what Studio asked for that the app sends again. */
export type ResendProps = {
  /** "Adresse de retrait", when Studio asked for it. */
  address?: { value: string; onChange: (text: string) => void; error?: string | undefined } | undefined;
  /** The photo card, when Studio asked for the façade's photo; `replace` when the branch had one. */
  photo?: (Omit<PhotoCardProps, "testID" | "disabled" | "requested" | "goesWith"> & { replace: boolean }) | undefined;
  documents: readonly Omit<DocumentCardProps, "testID" | "disabled" | "goesWith">[];
  busy: boolean;
  offline: boolean;
  onSend: () => void;
  refusal?: string | undefined;
  stopped?: Stopped | null | undefined;
};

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
  /** The server's now, for the dates (FQ29: the year only when it isn't this one). */
  now: string;
  onFile: () => void;
  onSupport: () => void;
  onOpenPro: () => void;
  /** M07 · Mes produits (slice 3a), before the stock. */
  onProducts?: (() => void) | undefined;
  /** M11 · Stock de la boutique, for the active branch (slice 6). */
  onStock?: (() => void) | undefined;
  /** M08 · Confirmer mes prix, with `confirm_prices` at the active branch (Stage 3). */
  onPrices?: (() => void) | undefined;
  /** M19 · Assistance, once the shop has a case this person may read (Stage 4, slice 6a). */
  onCases?: (() => void) | undefined;
  /** M20 · Fiche de la boutique, with `manage_branches` at the active branch (slice 7a). */
  onFiche?: (() => void) | undefined;
  /** M20's further branch, for the business's owner (slice 7a). */
  onAddBranch?: (() => void) | undefined;
  /** M21 · Équipe de la boutique, with `manage_staff` at the active branch (slice 7b). */
  onTeam?: (() => void) | undefined;
  /** Invitations waiting for this person at another business (M21, F20). */
  invitations?: readonly InvitationCard[] | undefined;
  onInvitation?: ((id: string) => void) | undefined;
  /** What's shown couldn't be read again: the time of its last answer and "Réessayer" (T52). */
  stale?: ProStale | null | undefined;
  /** F25's fields and dock, for the owner while Studio asks for information. */
  resend?: ResendProps | undefined;
};

/** "Pièce demandée": each piece Studio asked for and not chosen yet, and what to do for the photo
 * (F25; none left once each is chosen, as handoff 4's part 6 draws it, F04). */
function Pieces({ resend }: { resend: ResendProps }) {
  const photo = resend.photo && resend.photo.state !== "chosen" ? resend.photo : undefined;
  const lines = [
    ...(photo ? [tp(photo.replace ? "resend.photoReplace" : "resend.photoAdd")] : []),
    ...resend.documents
      .filter((one) => !one.chosen)
      .map((one) => tp("resend.documentAdd", { kind: tp(`attach.kind.${one.kind}`) })),
  ];
  if (lines.length === 0) return null;
  return (
    <View style={styles.stack}>
      <Txt variant="strong">{tp(lines.length > 1 ? "resend.pieces" : "resend.piece")}</Txt>
      <Card style={styles.piece} testID="verification-pieces">
        {lines.map((line) => (
          <Txt key={line}>{line}</Txt>
        ))}
      </Card>
      {photo ? <Txt variant="sub">{tp("resend.photoLine")}</Txt> : null}
    </View>
  );
}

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

export function Verification({
  header,
  merchant,
  now,
  onFile,
  onSupport,
  onOpenPro,
  onProducts,
  onStock,
  onPrices,
  onCases,
  onFiche,
  onAddBranch,
  onTeam,
  invitations,
  onInvitation,
  stale,
  resend,
}: VerificationProps) {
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
  const activities = verification.permitted_activities.map(activityWord);
  const showsActivities = status === "approved" || status === "restricted";
  const asking = status === "needs_information" ? resend : undefined;
  /** What Studio asked for that this screen can't send: all of it without F25's fields. */
  const later = verification.requested_items.filter(
    (item) => !asking || !(RESENDABLE as readonly string[]).includes(item),
  );
  return (
    <Screen
      testID={`verification-${status}`}
      tabbed
      header={header}
      dock={
        status === "approved" ? (
          <Button label={tp("verification.openPro")} onPress={onOpenPro} testID="verification-open-pro" />
        ) : asking ? (
          <Dock>
            <Offline offline={asking.offline} />
            <Button
              label={tp("resend.send")}
              onPress={asking.onSend}
              busy={asking.busy}
              busyLabel={tp("resend.busy")}
              disabled={asking.offline && !asking.busy}
              testID="verification-resend"
            />
          </Dock>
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
        ) : null}
      </StatusCard>
      {asking ? (
        <>
          {asking.address ? (
            <TextField
              label={tp("resend.address")}
              value={asking.address.value}
              onChange={asking.address.onChange}
              error={asking.address.error}
              maxLength={200}
              autoComplete="street-address"
              textContentType="fullStreetAddress"
              editable={!asking.busy}
              testID="verification-address"
            />
          ) : null}
          <Pieces resend={asking} />
          {asking.photo ? (
            <PhotoCard
              {...asking.photo}
              requested
              goesWith="request"
              disabled={asking.busy || asking.offline}
              testID="verification-photo"
            />
          ) : null}
          {asking.documents.map((document) => (
            <DocumentCard
              key={document.kind}
              {...document}
              goesWith="request"
              disabled={asking.busy || asking.offline}
              testID={`verification-document-${document.kind satisfies DocumentKind}`}
            />
          ))}
        </>
      ) : null}
      {status === "needs_information" && later.length > 0 ? (
        <Card testID="verification-requested">
          <Txt variant="section">{tp("verification.requested")}</Txt>
          {later.map((item) => (
            <Txt key={item}>{itemWord(item)}</Txt>
          ))}
          <Txt variant="sub">{tp(asking ? "resend.later" : "verification.requestedLater")}</Txt>
        </Card>
      ) : null}
      {asking ? <Problems stopped={asking.stopped} refusal={asking.refusal} id="verification" /> : null}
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
          <Txt variant="sub">{tp("verification.sentCardLine")}</Txt>
        </Card>
      ) : null}
      {asking ? (
        <>
          <Button
            kind="text"
            label={tp("verification.seeFile")}
            onPress={onFile}
            disabled={asking.busy}
            testID="verification-file"
          />
          {asking.busy ? null : (
            <Button kind="text" label={tp("verification.support")} onPress={onSupport} testID="verification-support" />
          )}
        </>
      ) : status !== "approved" ? (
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
      {onFiche ? (
        <Link label={tp("storefront.link")} onPress={onFiche} chevron style={styles.wide} testID="verification-fiche" />
      ) : null}
      {onTeam ? (
        <Link label={tp("staff.entry")} onPress={onTeam} chevron style={styles.wide} testID="verification-team" />
      ) : null}
      {onAddBranch ? (
        <Link
          label={tp("storefront.addBranch")}
          onPress={onAddBranch}
          chevron
          style={styles.wide}
          testID="verification-add-branch"
        />
      ) : null}
      {onProducts ? (
        <Link
          label={tp("products.entry")}
          onPress={onProducts}
          chevron
          style={styles.wide}
          testID="verification-products"
        />
      ) : null}
      {onStock ? (
        <Link label={tp("stock.entry")} onPress={onStock} chevron style={styles.wide} testID="verification-stock" />
      ) : null}
      {onPrices ? (
        <Link label={tp("prices.entry")} onPress={onPrices} chevron style={styles.wide} testID="verification-prices" />
      ) : null}
      {onCases ? (
        <Link label={tp("cases.title")} onPress={onCases} chevron style={styles.wide} testID="verification-cases" />
      ) : null}
      <InvitationCards invitations={invitations} onOpen={onInvitation} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  // F25's "Pièce demandée" box: the field's look, its edge in the critical colour (`.field.invalid`).
  piece: { borderColor: color.critical, borderRadius: radius.control },
  // The links take the screen's width: a link only as wide as its words broke before its last word
  // on the emulator ("Voir mon / dossier").
  wide: { alignSelf: "stretch" },
});
