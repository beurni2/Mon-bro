"use client";
// « Suivi », on the pages of a refund (S10) and of a difference with the partner (S12; spec §17, §19; ux §20; T1): who
// follows it and when they look again, then the form that takes it over, with one of four dates written in full and a
// note for the team. It moves no money, so it's sent without a check (./follow-step.ts).
import { useState, type ReactNode, type SyntheticEvent } from "react";

import type { Following, Look, LookChoice, Typed } from "../../../src/follow.ts";
import { t } from "../../../src/strings.ts";
import { Doing } from "../../interrupted.tsx";
import { ActionRow } from "../action-row.tsx";
import { Facts } from "../facts.tsx";
import { ReasonField } from "../reason-field.tsx";

export function Follow({
  action,
  onSubmit,
  hidden,
  ending,
  kept,
  following,
  nextLook,
  looks,
  start,
  group,
  pending,
  sending,
}: {
  readonly action: (form: FormData) => void;
  readonly onSubmit: (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => void;
  /** What the form is about: the record, its version and when it was read. */
  readonly hidden: ReactNode;
  /** How this form's own press ended, when it was the page's last. */
  readonly ending: { readonly kind: string; readonly fields?: readonly (keyof Typed)[] } | undefined;
  /** What was typed for a press that wasn't done. */
  readonly kept: Typed;
  readonly following: Following | null;
  /** « À revoir », written in full. */
  readonly nextLook: string | null;
  readonly looks: readonly LookChoice[];
  /** The way in while nobody follows it, which names the record. */
  readonly start: string;
  /** The page's own actions, one open at a time. */
  readonly group: string;
  readonly pending: boolean;
  /** This form's own press is on its way. */
  readonly sending: boolean;
}) {
  const [look, setLook] = useState<Look | null>(kept.look);
  const [note, setNote] = useState(kept.note);
  // Open while its last press waits for something from the operator.
  const [open, setOpen] = useState(ending !== undefined && ending.kind !== "followed");
  const lacks = (field: keyof Typed) => ending?.kind === "missing" && ending.fields?.includes(field) === true;
  const undated = lacks("look");
  return (
    <section className="stack" aria-labelledby="follow-title">
      <h2 id="follow-title">{t("refunds.follow.title")}</h2>
      {following === null ? null : (
        <Facts
          facts={[
            {
              label: t("refunds.follow.by"),
              value: following.by === "" ? t("refunds.list.team") : following.by,
            },
            nextLook === null ? null : { label: t("refunds.follow.look"), value: nextLook },
          ]}
        />
      )}
      <ActionRow
        group={group}
        title={following === null ? start : t("refunds.follow.change")}
        open={open}
        onOpen={setOpen}
      >
        <form action={action} onSubmit={onSubmit} className="stack" noValidate>
          {hidden}
          <p>{t("refunds.follow.about")}</p>
          <fieldset className="choices" aria-describedby="follow-look-error">
            <legend>{t("refunds.follow.when")}</legend>
            {looks.map((choice, index) => (
              <label key={choice.look} className="choice helped">
                <input
                  type="radio"
                  name="look"
                  {...(index === 0 ? { id: "field-follow-look" } : {})}
                  value={choice.look}
                  aria-invalid={undated}
                  checked={look === choice.look}
                  onChange={() => {
                    setLook(choice.look);
                  }}
                />
                <span>
                  <span className="strong block">{choice.label}</span>
                  <span className="secondary block">{choice.when}</span>
                </span>
              </label>
            ))}
            <p id="follow-look-error" className="field-error" role="alert">
              {undated ? t("refunds.follow.missing") : null}
            </p>
          </fieldset>
          <ReasonField
            form="follow"
            name="note"
            label={t("refunds.follow.note")}
            help={t("refunds.follow.noteHelp")}
            missing={t("review.noteTooLong")}
            value={note}
            required={false}
            invalid={lacks("note")}
            onChange={setNote}
          />
          <button type="submit" className="primary" disabled={pending}>
            <Doing pending={sending} busy={t("refunds.follow.sending")}>
              {t("refunds.follow.submit")}
            </Doing>
          </button>
        </form>
      </ActionRow>
    </section>
  );
}
