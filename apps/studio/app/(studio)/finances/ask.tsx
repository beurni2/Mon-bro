"use client";
// « Vérifier le statut » with a reason, on the pages of a refund (S10) and of a payout (S11; spec §17, §19; studio
// §9.2; T34, T41): the form that asks the partner about one instruction, and what came of asking. The question
// moves no money, so it's asked without a check, and the partner's own word alone never reads as done.
import { useState, type ReactNode, type SyntheticEvent } from "react";

import { partnerWords, type PartnerStatus, type Reply } from "../../../src/payments.ts";
import { t } from "../../../src/strings.ts";
import { Doing } from "../../interrupted.tsx";
import { ReasonField } from "../reason-field.tsx";
import { StatusPanel } from "../status.tsx";

export function AskForm({
  action,
  onSubmit,
  about,
  hidden,
  kept,
  lacking,
  pending,
  sending,
}: {
  readonly action: (form: FormData) => void;
  readonly onSubmit: (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => void;
  /** What the partner is asked, and that no money moves. */
  readonly about: string;
  /** What the form is about: the record, by its id. */
  readonly hidden: ReactNode;
  /** The reason typed for a press that wasn't done. */
  readonly kept: string;
  /** The last press lacked its reason. */
  readonly lacking: boolean;
  readonly pending: boolean;
  /** This form's own press is on its way. */
  readonly sending: boolean;
}) {
  const [reason, setReason] = useState(kept);
  return (
    <form action={action} onSubmit={onSubmit} className="stack" aria-labelledby="ask-title" noValidate>
      <h2 id="ask-title">{t("payments.check.title")}</h2>
      <p>{about}</p>
      {hidden}
      <ReasonField
        form="check"
        label={t("refunds.reason.label")}
        help={t("refunds.reason.help")}
        missing={t("refunds.reason.missing")}
        value={reason}
        required
        invalid={lacking}
        onChange={setReason}
      />
      <button type="submit" className="primary" disabled={pending}>
        <Doing pending={sending} busy={t("payments.check.asking")}>
          {t("payments.check.submit")}
        </Doing>
      </button>
    </form>
  );
}

export function AskedPanel({
  reply,
  said,
  confirmed,
  nothingToAsk,
  whatNext,
  goesOn = false,
  children,
}: {
  readonly reply: Reply;
  /** What the partner last said of it. */
  readonly said: PartnerStatus | null;
  /** Mon Bro itself holds it as done: the partner's word alone may be about another sum (T34). */
  readonly confirmed: boolean;
  /** Why there was nothing to ask, in the record's words. */
  readonly nothingToAsk: string;
  /** What comes next when it never had the instruction, sentence by sentence (T41); none when the page says so already. */
  readonly whatNext: readonly string[];
  /** The server goes on asking by itself, and what's next waits for that: nobody is told to press again. */
  readonly goesOn?: boolean;
  readonly children?: ReactNode;
}) {
  const words = {
    answered: [
      said === null ? t("payments.check.answered") : t("payments.check.answeredSaid", { said: partnerWords(said) }),
      ...(said === "not_received" ? whatNext : []),
    ],
    unreachable: [
      t("payments.check.unreachable"),
      t(goesOn ? "payments.page.stillAsking" : "payments.check.unreachableBody"),
    ],
    asked_recently: [t("payments.check.asked_recently"), ...(goesOn ? [] : [t("payments.check.askedRecentlyBody")])],
    nothing_to_ask: [t("payments.check.nothing_to_ask"), nothingToAsk],
  } as const satisfies Record<Reply, readonly [string, ...string[]]>;
  const [title, ...lines] = words[reply];
  return (
    <StatusPanel
      tone={reply === "answered" && confirmed ? "confirmed" : "neutral"}
      title={title}
      role="status"
      titleId="result-title"
    >
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {children}
    </StatusPanel>
  );
}
