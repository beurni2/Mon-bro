// M02 / Vérification d'une boutique ajoutée (docs/plans/app-address-check.md; spec §18; FQ146): the
// owner's Boutique tab at an address added after the business's file was sent, until Studio has checked
// it. It's M02's look for the business (src/screens/Verification.tsx), about this one address:
// - à envoyer: what Studio will look at (the address, the zone, the hours, the façade's photo), to check
//   and correct, then « Envoyer pour vérification »;
// - en examen: when it was sent;
// - informations demandées: Studio's words, what it asks for, « Renvoyer les éléments demandés »;
// - refusée: Studio's reason, and adding the shop again.
// Until it's approved one line says what it means: no request comes to it, and its products and its
// stock can be prepared.
import type { ReactNode } from "react";

import type { BranchCheckBody } from "../api/shapes.ts";
import { tp } from "../copy/index.ts";
import { Notice, StatusCard } from "../ui/Card.tsx";
import type { IconName } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { InvitationCards, ProStalePanel, type InvitationCard, type ProStale } from "./Pro.tsx";
import { Problems } from "./Register.tsx";
import { Leave, WaysOn, type Ways } from "./ShopMenu.tsx";
import { Answers, SendDock, when, type ResendProps } from "./Verification.tsx";

/** Approved, the address is the business's like the others: Boutique shows M02 for the business. */
export type OpenCheck = BranchCheckBody & { state: Exclude<BranchCheckBody["state"], "approved"> };

const ICON: Record<OpenCheck["state"], IconName> = {
  to_send: "document",
  submitted: "clock",
  needs_information: "document",
  rejected: "warning",
};

export type AddressCheckProps = {
  header: ReactNode;
  check: OpenCheck;
  /** The server's now, for the dates. */
  now: string;
  /** What to answer and send, while it's the owner's turn. */
  answers?: ResendProps | undefined;
  /** The business's own file waits for an answer too, given from this branch ("Maison Awa · Gounghin"). */
  fileAt?: string | undefined;
  onSupport: () => void;
  invitations?: readonly InvitationCard[] | undefined;
  onInvitation?: ((id: string) => void) | undefined;
  stale?: ProStale | null | undefined;
} & Ways;

export function AddressCheck(props: AddressCheckProps) {
  const { header, check, now, answers, fileAt, onSupport, invitations, onInvitation, stale, ...ways } = props;
  const { state } = check;
  const refused = state === "rejected";
  const said = state === "needs_information" || refused ? check.reason?.trim() : undefined;
  const date =
    state === "submitted"
      ? when(check.submitted_at, now, "verification.sent")
      : state === "needs_information"
        ? when(check.decided_at, now, "verification.asked")
        : refused
          ? when(check.decided_at, now, "verification.decided")
          : null;
  return (
    <Screen
      testID={`address-check-${state}`}
      tabbed
      header={header}
      dock={
        answers ? (
          <SendDock resend={answers} {...(state === "to_send" ? { label: tp("addressCheck.send") } : {})} />
        ) : undefined
      }
    >
      {stale ? <ProStalePanel stale={stale} id="address-check" /> : null}
      <Txt variant="title">{tp(`addressCheck.title.${state}`)}</Txt>
      <StatusCard
        icon={ICON[state]}
        title={tp("verification.card", { status: tp(`addressCheck.status.${state}`) })}
        edge={refused ? "warn" : undefined}
        testID="address-check-status"
      >
        <Txt>{said ? said : tp(`addressCheck.body.${state}`)}</Txt>
        {date ? (
          <Txt variant="sub" accessibilityLabel={date.spoken}>
            {date.text}
          </Txt>
        ) : null}
      </StatusCard>
      {answers ? (
        <>
          <Answers resend={answers} first={state === "to_send"} goesWith="check" />
          <Problems stopped={answers.stopped} refusal={answers.refusal} id="verification" />
        </>
      ) : null}
      <Notice testID="address-check-meanwhile">{tp(refused ? "addressCheck.again" : "addressCheck.meanwhile")}</Notice>
      {fileAt ? <Notice testID="address-check-file">{tp("addressCheck.fileAsked", { branch: fileAt })}</Notice> : null}
      {refused ? <WaysOn onAddBranch={ways.onAddBranch} onCases={ways.onCases} /> : <WaysOn {...ways} />}
      {answers?.busy ? null : (
        <Link label={tp("verification.support")} onPress={onSupport} testID="address-check-support" />
      )}
      <InvitationCards invitations={invitations} onOpen={onInvitation} />
      <Leave onLeave={ways.onLeave} />
    </Screen>
  );
}
