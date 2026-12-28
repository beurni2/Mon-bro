"use client";
// Deciding a case about what a shop supplied (S07; spec §17, §32; ux §19; studio §4.4, §14.1; FQ71, FQ125, FQ128;
// T1, T9, T38, T43, T54), beside what each side wrote:
// - the choices open now, each with what it would move, in the server's own sums; what became of the product when
//   it was handed over and its money goes back; what the buyer reads, what the shop reads, and the internal
//   reason; then the decision shown for a check, and the button that makes it;
// - the sums hold ten minutes, counted from the API's own times (T1). Once they're over, or when the server says
//   that they moved, nothing is decided: they're asked again, and what was typed stays;
// - the decision made, or a case with nothing left to decide.
// How the last press ended stands over the form and takes the focus (T51). The forms post to the server action before
// the page's scripts run too (T13). Once the case is gone, or the role, nothing of it stays on the page (T6, T7).
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

import {
  asksProduct,
  NOTHING_TYPED,
  type Choice,
  type Missing,
  type Offer,
  type Typed,
} from "../../../../../../src/case-decision.ts";
import { PRODUCT_ENDS, TEXT_MAX } from "../../../../../../src/cases.ts";
import { REASON_MAX } from "../../../../../../src/command.ts";
import { decisionStepOf } from "../../../../../../src/decision.ts";
import { duration } from "../../../../../../src/format.ts";
import { t, type StringKey } from "../../../../../../src/strings.ts";
import { Doing } from "../../../../../interrupted.tsx";
import { useStep } from "../../../../../use-step.ts";
import { DecisionReview } from "../../../../decision-review.tsx";
import { Facts, Lines } from "../../../../facts.tsx";
import { Leave } from "../../../../leave.tsx";
import { PressKey } from "../../../../press-key.tsx";
import { ReasonField } from "../../../../reason-field.tsx";
import { Refused } from "../../../../refused.tsx";
import { useSecondsLeft } from "../../../../seconds-left.ts";
import { sendWith } from "../../../../send-with.ts";
import { StatusPanel } from "../../../../status.tsx";
import { TextField } from "../text-field.tsx";
import { decideStep } from "./actions.ts";
import { review } from "./review.ts";
import type { DecideState, Ending } from "./steps.ts";

/** What the API's preview opens. */
export interface Asked {
  readonly id: string;
  readonly offers: readonly Offer[];
  /** Why giving the money back isn't open yet, in words; null when it is. */
  readonly notYet: string | null;
  /** What the preview had left when the API answered. */
  readonly seconds: number;
}

/** Why no choice is open: the sums couldn't be read, or the case has nothing left to decide. */
export type Closed =
  | { readonly kind: "unread"; readonly reference: string | null }
  | { readonly kind: "decided" | "waits" | "nothing" }
  /** The shop is asked, or answers, first: `words` say which. */
  | { readonly kind: "notYet"; readonly words: string };

const CONFIRM: Readonly<Record<Choice, StringKey>> = {
  supplied_as_agreed: "cases.decide.confirmAgreed",
  given_back: "cases.decide.confirmBack",
  keep: "cases.decide.confirmKeep",
};
const confirmWords = (choice: Choice, uncollected: boolean): string =>
  t(uncollected ? "cases.decide.uncollected.confirm" : CONFIRM[choice]);
const choiceWords = (choice: Choice, uncollected: boolean): string =>
  t(choice === "keep" ? "cases.decide.keep" : uncollected ? "cases.end.money_back" : `cases.end.${choice}`);

/** Where the focus goes for a field that lacks something. */
const FIELD_IDS: Readonly<Record<Missing, string>> = {
  choice: "choice-legend",
  product: "product-legend",
  message: "field-message",
  shopMessage: "field-shop-message",
  reason: "field-reason",
};

function targetOf(ending: Ending): string {
  switch (ending.kind) {
    case "review":
      return "check-title";
    case "edit":
    case "renewed":
      return "choice-legend";
    case "missing":
      return FIELD_IDS[ending.fields[0] ?? "choice"];
    default:
      return "result-title";
  }
}

/** Whether the case changed while the sums alone were asked again, or the decision checked: what's new in it is to
 * be read first. */
const caseMoved = (ending: Ending, version: number): boolean =>
  "version" in ending && ending.version !== null && ending.version !== version;

/** A send that the case's change, or its sums', stopped: nothing of it was recorded. */
const stopped = (ending: Ending | undefined): boolean =>
  ending !== undefined && (["stale", "changed", "state"] as readonly Ending["kind"][]).includes(ending.kind);

type Submit = (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => void;

export function DecideFlow({
  caseId,
  version,
  handedOver,
  uncollected,
  back,
  head,
  goneHead,
  record,
  asked,
  closed,
  unavailable = null,
}: {
  readonly caseId: string;
  readonly version: number;
  /** Whether the product was handed over. */
  readonly handedOver: boolean;
  /** A purchase nobody collected (FQ135): one decision, said rather than chosen, and no words for its buyer. */
  readonly uncollected: boolean;
  /** The case's page, as it was left. */
  readonly back: string;
  readonly head: ReactNode;
  /** The head of a case gone since it was read, or refused: nothing of it. */
  readonly goneHead: ReactNode;
  /** What each side wrote. */
  readonly record: ReactNode;
  /** The choices, or why there's none. */
  readonly asked: Asked | null;
  readonly closed: Closed | null;
  /** What the page shows when the case couldn't be read, but for a decision already made. */
  readonly unavailable?: ReactNode;
}) {
  const [answered, act, pending] = useStep(decideStep, {});
  // The check, or the words again, shown by the page over the last answer it stands on.
  const [own, setOwn] = useState<{ readonly over: DecideState; readonly state: DecideState } | null>(null);
  const shownHere = own !== null && own.over === answered;
  const state = shownHere ? own.state : answered;
  const [written, setTyped] = useState<Typed>(() => state.last?.typed ?? NOTHING_TYPED);
  // A choice no longer open since it was made is made again.
  const open = asked === null || asked.offers.some((one) => one.choice === written.choice);
  const typed: Typed = {
    ...written,
    choice: uncollected ? (asked?.offers[0]?.choice ?? null) : open ? written.choice : null,
    message: uncollected ? null : (written.message ?? ""),
  };
  // Which button sent the step that runs.
  const [sent, setSent] = useState<"confirm" | "renew" | null>(null);
  const shown = useRef<DecideState | null>(null);
  const unread = unavailable !== null;
  useEffect(() => {
    const before = shown.current;
    shown.current = state;
    if (before === null || state.last === undefined) return;
    // What the page reads again may hold no choice any more: its own words say why.
    const { ending } = state.last;
    const places = [...(caseMoved(ending, version) ? [] : [targetOf(ending)]), "result-title", "unread-title"];
    places
      .map((id) => document.getElementById(id))
      .find((place) => place !== null)
      ?.focus();
  }, [state, version, unread]);

  const ending = state.last?.ending;
  const doubt = state.unanswered !== undefined;
  if (ending?.kind === "forbidden") {
    return (
      <>
        {goneHead}
        <Refused
          operation={ending.operation}
          scope="action"
          roles={ending.roles}
          reference={ending.reference}
          titleId="result-title"
          earlier={doubt}
        />
      </>
    );
  }
  if (ending?.kind === "gone") {
    return (
      <>
        {goneHead}
        <StatusPanel tone="neutral" title={t("cases.actions.goneTitle")} role="alert" titleId="result-title">
          <p>{t("cases.actions.gone")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
        </StatusPanel>
      </>
    );
  }
  const toCase = (
    <Link className="secondary-button" href={back} prefetch={false}>
      {t("cases.decide.toCase")}
    </Link>
  );
  if (ending?.kind === "done") {
    return (
      <>
        {head}
        <StatusPanel tone="confirmed" title={t("review.doneTitle")} role="status" titleId="result-title">
          <p>
            {t(
              ending.waits
                ? "cases.decide.doneWaits"
                : ending.choice === "keep"
                  ? "cases.decide.doneKept"
                  : // As it was sent: the case may not be read again.
                    state.last?.typed.message === null
                    ? "cases.decide.uncollected.done"
                    : "cases.decide.done",
            )}
          </p>
        </StatusPanel>
        {toCase}
      </>
    );
  }
  // The case can't take a decision any more, or can't be read again: what became of the operator's own, and its words.
  const mySend = (
    <MySend
      typed={typed}
      fate={
        doubt
          ? ending?.kind === "noAnswer"
            ? "in_doubt"
            : "changed_in_doubt"
          : ending !== undefined && "mine" in ending
            ? "earlier_in_doubt"
            : stopped(ending)
              ? "refused"
              : "unsent"
      }
    />
  );
  if (unread) {
    return (
      <>
        {unavailable}
        {mySend}
      </>
    );
  }
  if (closed !== null && closed.kind !== "unread") {
    return (
      <>
        {head}
        <StatusPanel tone="neutral" title={t(`cases.decide.${closed.kind}Title`)} role="status" titleId="result-title">
          <p>{closed.kind === "notYet" ? closed.words : t(`cases.decide.${closed.kind}`)}</p>
        </StatusPanel>
        {mySend}
        {toCase}
      </>
    );
  }

  const send = sendWith(act);
  const submit: Submit = (event) => {
    const step = new FormData(event.currentTarget, event.nativeEvent.submitter).get("step");
    if (step === "renew") {
      setSent("renew");
      send(event);
      return;
    }
    const pressed = decisionStepOf(step);
    if (pressed === "confirm") {
      setSent("confirm");
      send(event);
      return;
    }
    event.preventDefault();
    if (asked === null) return;
    setOwn({ over: answered, state: review(answered, typed, pressed, version, asked.id, handedOver) });
  };
  const renew = (
    <form action={act} onSubmit={submit} className="stack">
      <input type="hidden" name="case" value={caseId} />
      <input type="hidden" name="version" value={version} />
      <Kept typed={typed} />
      <div className="actions-row">
        <button type="submit" name="step" value="renew" className="primary" disabled={pending}>
          <Doing pending={pending && sent === "renew"} busy={t("cases.decide.renewing")}>
            {t("cases.decide.renew")}
          </Doing>
        </button>
        <Leave href={back} pending={pending} words={doubt ? t("cases.decide.toCase") : null} />
      </div>
    </form>
  );
  return (
    <>
      {head}
      <div className="record">
        <div className="record-main">{record}</div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("cases.decide.title")}</h2>
          {ending === undefined ? null : (
            <EndingPanel
              ending={ending}
              doubt={doubt}
              read={asked !== null}
              moved={caseMoved(ending, version)}
              uncollected={uncollected}
            />
          )}
          {asked === null ? (
            <>
              <StatusPanel tone="critical" title={t("cases.decide.unreadTitle")} role="alert" titleId="unread-title">
                <p>{t(unreadWords(closed?.reference == null, doubt))}</p>
                {closed?.reference == null ? null : (
                  <p className="secondary">{t("common.reference", { reference: closed.reference })}</p>
                )}
                <p className="secondary">{t("common.help")}</p>
              </StatusPanel>
              {renew}
            </>
          ) : (
            <Choices
              // Another preview starts its own time (T1).
              key={asked.id}
              asked={asked}
              handedOver={handedOver}
              uncollected={uncollected}
              typed={typed}
              onType={setTyped}
              ending={ending}
              toCheck={checking(ending) && !(ending !== undefined && caseMoved(ending, version))}
              doubt={doubt}
              pending={pending}
              confirming={pending && sent === "confirm"}
              renewing={pending && sent === "renew"}
              renew={renew}
              back={back}
              shownHere={shownHere}
              form={{ action: act, onSubmit: submit }}
              hidden={
                <>
                  <input type="hidden" name="case" value={caseId} />
                  <input type="hidden" name="version" value={version} />
                  <input type="hidden" name="preview" value={asked.id} />
                  {handedOver ? <input type="hidden" name="handed-over" value="yes" /> : null}
                </>
              }
            />
          )}
        </section>
      </div>
    </>
  );
}

/** Why the sums aren't there; "nothing changed" is said only when no send is in doubt. */
const unreadWords = (silent: boolean, doubt: boolean): StringKey =>
  silent ? (doubt ? "common.noAnswer" : "common.unchanged") : doubt ? "common.notTaken" : "common.unchangedRefused";

/** What became of the operator's own send: in doubt, or followed by words that weren't sent; refused, an earlier one
 * being in doubt; refused; or never made. */
type Fate = "in_doubt" | "changed_in_doubt" | "earlier_in_doubt" | "refused" | "unsent";
const FATES: Readonly<Record<Fate, { readonly said: StringKey | null; readonly words: StringKey }>> = {
  in_doubt: { said: "common.earlier", words: "review.typedInDoubt" },
  changed_in_doubt: { said: "common.earlier", words: "cases.decide.lastTyped" },
  earlier_in_doubt: { said: "cases.decide.lastRefused", words: "cases.decide.lastTyped" },
  refused: { said: "review.notSaved", words: "review.typed" },
  unsent: { said: null, words: "review.typed" },
};

/** The operator's own decision, once the case takes it no more: what became of it, and its words, each under whose
 * they were to be (T9), so they aren't lost. */
function MySend({ typed, fate }: { readonly typed: Typed; readonly fate: Fate }) {
  const { choice, message, shopMessage, reason } = typed;
  const { said, words } = FATES[fate];
  const texts = (
    [
      ["cases.actions.buyerMessageLabel", message ?? ""],
      // Kept, the first decision has no words for the shop.
      ["cases.actions.shopMessageLabel", choice === "keep" ? "" : shopMessage],
      ["cases.actions.reasonLabel", reason],
    ] as const
  ).filter(([, text]) => text.trim() !== "");
  if (said === null && texts.length === 0) return null;
  return (
    <section className="stack">
      {said === null ? null : <p className="strong">{t(said)}</p>}
      {texts.length === 0 ? null : (
        <>
          <h2>{t(words)}</h2>
          <Facts
            facts={texts.map(([label, text]) => ({
              label: t(label),
              value: <span className="kept-text">{text.trim()}</span>,
            }))}
          />
        </>
      )}
    </section>
  );
}

/** What was typed, carried by a form that doesn't show it: before the page's scripts run, only the form keeps it. */
function Kept({ typed }: { readonly typed: Typed }) {
  const { choice, product, message, shopMessage, reason } = typed;
  return (
    <>
      {choice === null ? null : <input type="hidden" name="choice" value={choice} />}
      {product === null ? null : <input type="hidden" name="product" value={product} />}
      {message === null ? null : <input type="hidden" name="message" value={message} />}
      <input type="hidden" name="shop-message" value={shopMessage} />
      <input type="hidden" name="reason" value={reason} />
    </>
  );
}

/** How the last press ended; nothing for a decision being checked, or that lacks a field (said beside it), but that
 * an earlier send is still in doubt. */
function EndingPanel({
  ending,
  doubt,
  read,
  moved,
  uncollected,
}: {
  readonly ending: Ending;
  readonly doubt: boolean;
  /** Whether the sums could be read again. */
  readonly read: boolean;
  /** Whether the case itself changed since what was typed. */
  readonly moved: boolean;
  /** Only one decision was shown. */
  readonly uncollected: boolean;
}) {
  const earlier = doubt ? <p className="strong">{t("common.earlier")}</p> : null;
  const said = (title: StringKey, line: StringKey) => (
    <StatusPanel tone="neutral" title={t(title)} role="alert" titleId="result-title" level={3}>
      <p>{t(line)}</p>
      {earlier}
    </StatusPanel>
  );
  if (moved) return said("cases.actions.changedTitle", doubt ? "cases.decide.changedInDoubt" : "cases.decide.changed");
  switch (ending.kind) {
    case "noAnswer":
      // Without the sums, nothing is there to confirm again.
      return (
        <StatusPanel tone="neutral" title={t("review.unknownTitle")} role="alert" titleId="result-title" level={3}>
          <p>{t(read ? "review.unknown" : "common.earlier")}</p>
        </StatusPanel>
      );
    case "stale":
      return read
        ? said("cases.decide.movedTitle", uncollected ? "cases.decide.uncollected.moved" : "cases.decide.moved")
        : null;
    case "changed":
    case "state":
      return said("cases.actions.changedTitle", "cases.decide.changed");
    case "refused":
      return (
        <StatusPanel
          tone="critical"
          title={t(doubt ? "review.notTakenTitle" : "review.refusedTitle")}
          role="alert"
          titleId="result-title"
          level={3}
        >
          {earlier ?? <p>{t("common.unchangedRefused")}</p>}
          <p className="secondary">{t("common.reference", { reference: ending.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </StatusPanel>
      );
    default:
      return earlier;
  }
}

/** Whether the decision stands to be checked: shown for it, or sent and not settled, so that sending it again is the
 * same words (T54). */
const checking = (ending: Ending | undefined): boolean =>
  ending !== undefined && (["review", "noAnswer", "refused"] as readonly Ending["kind"][]).includes(ending.kind);

function Choices({
  asked,
  handedOver,
  uncollected,
  typed,
  onType,
  ending,
  toCheck,
  doubt,
  pending,
  confirming,
  renewing,
  renew,
  back,
  shownHere,
  form,
  hidden,
}: {
  readonly asked: Asked;
  readonly handedOver: boolean;
  readonly uncollected: boolean;
  readonly typed: Typed;
  readonly onType: (typed: Typed) => void;
  readonly ending: Ending | undefined;
  /** The decision stands to be checked, rather than written. */
  readonly toCheck: boolean;
  readonly doubt: boolean;
  readonly pending: boolean;
  /** The decision is on its way. */
  readonly confirming: boolean;
  /** The sums are being asked again. */
  readonly renewing: boolean;
  /** The form that asks the sums again, in the check's place. */
  readonly renew: ReactNode;
  readonly back: string;
  /** The page's own scripts just put the check where the form was. */
  readonly shownHere: boolean;
  readonly form: { readonly action: (form: FormData) => void; readonly onSubmit: Submit };
  readonly hidden: ReactNode;
}) {
  const left = useSecondsLeft(asked.seconds);
  // Out of time, unless the decision is on its way or in doubt: only an answer to the same key can tell whether it was
  // made, so it stays, to be sent again as it was (T54).
  const over = left <= 0 && !confirming && !doubt;
  const checkOver = over && toCheck;
  useEffect(() => {
    if (checkOver) document.getElementById("stale-title")?.focus();
  }, [checkOver]);
  const stale = (
    <StatusPanel tone="neutral" title={t("cases.decide.staleTitle")} role="alert" titleId="stale-title" level={3}>
      <p>{t("cases.decide.stale")}</p>
    </StatusPanel>
  );
  if (checkOver) {
    return (
      <>
        {stale}
        {renew}
      </>
    );
  }
  const lacks = (field: Missing) => ending?.kind === "missing" && ending.fields.includes(field);
  const { choice, product, message, shopMessage, reason } = typed;
  const offer = asked.offers.find((one) => one.choice === choice);
  const withShop = choice !== "keep";
  const withProduct = asksProduct(choice, handedOver);
  const time = left <= 0 ? null : <p className="secondary">{t("cases.decide.validFor", { time: duration(left) })}</p>;
  if (toCheck && offer !== undefined) {
    return (
      <form {...form} className="stack" noValidate>
        <PressKey />
        {hidden}
        <input type="hidden" name="choice" value={offer.choice} />
        {withProduct && product !== null ? <input type="hidden" name="product" value={product} /> : null}
        {message === null ? null : <input type="hidden" name="message" value={message} />}
        {withShop ? <input type="hidden" name="shop-message" value={shopMessage} /> : null}
        <input type="hidden" name="reason" value={reason} />
        <DecisionReview
          facts={[
            {
              label: t("cases.actions.outcomeLabel"),
              value: (
                <>
                  <span className="strong block">{choiceWords(offer.choice, uncollected)}</span>
                  <Lines lines={offer.lines} />
                </>
              ),
            },
            withProduct && product !== null
              ? { label: t("cases.case.handed"), value: t(`cases.handed.${product}`) }
              : null,
            message === null
              ? null
              : {
                  label: t("cases.actions.buyerMessageLabel"),
                  value: <span className="kept-text">{message.trim()}</span>,
                },
            withShop
              ? {
                  label: t("cases.actions.shopMessageLabel"),
                  value: <span className="kept-text">{shopMessage.trim()}</span>,
                }
              : null,
            { label: t("cases.actions.reasonLabel"), value: <span className="kept-text">{reason.trim()}</span> },
          ]}
          confirm={confirmWords(offer.choice, uncollected)}
          disabled={pending}
          sending={confirming}
          asked={shownHere}
        />
        {time}
      </form>
    );
  }
  const textMissing = (field: "message" | "shopMessage", none: StringKey): string | null =>
    !lacks(field)
      ? null
      : (typed[field] ?? "").trim().length > TEXT_MAX
        ? t("cases.actions.tooLong", { max: TEXT_MAX })
        : t(none);
  return (
    <form {...form} className="stack" noValidate>
      <PressKey />
      {hidden}
      {uncollected && offer !== undefined ? (
        <div>
          <input type="hidden" name="choice" value={offer.choice} />
          <p id="choice-legend" tabIndex={-1} className="strong">
            {choiceWords(offer.choice, uncollected)}
          </p>
          <ul className="plain-list">
            {offer.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ) : (
        <fieldset className="choices" aria-describedby="choice-error">
          <legend id="choice-legend" tabIndex={-1} className="card-lead">
            {t("cases.decide.question")}
          </legend>
          {asked.offers.map((one) => (
            <label key={one.choice} className="choice helped">
              <input
                type="radio"
                name="choice"
                value={one.choice}
                aria-invalid={lacks("choice")}
                checked={choice === one.choice}
                onChange={() => {
                  onType({ ...typed, choice: one.choice });
                }}
              />
              <span>
                <span className="strong block">{choiceWords(one.choice, uncollected)}</span>
                <Lines lines={one.lines} />
              </span>
            </label>
          ))}
          <p id="choice-error" className="field-error" role="alert">
            {lacks("choice") ? t("cases.actions.missingOutcome") : null}
          </p>
        </fieldset>
      )}
      {asked.notYet === null ? null : <p>{asked.notYet}</p>}
      {withProduct ? (
        <fieldset className="choices" aria-describedby="product-help product-error">
          <legend id="product-legend" tabIndex={-1} className="card-lead">
            {t("cases.decide.product")}
          </legend>
          <p id="product-help">{t("cases.decide.productHelp")}</p>
          {PRODUCT_ENDS.map((one) => (
            <label key={one} className="choice">
              <input
                type="radio"
                name="product"
                value={one}
                aria-invalid={lacks("product")}
                checked={product === one}
                onChange={() => {
                  onType({ ...typed, product: one });
                }}
              />
              <span>{t(`cases.handed.${one}`)}</span>
            </label>
          ))}
          <p id="product-error" className="field-error" role="alert">
            {lacks("product") ? t("cases.decide.missingProduct") : null}
          </p>
        </fieldset>
      ) : null}
      {message === null ? null : (
        <TextField
          id="field-message"
          name="message"
          label={t("cases.actions.buyerMessageLabel")}
          help={t("cases.actions.buyerHelp")}
          missing={textMissing("message", "cases.actions.missingMessage")}
          value={message}
          onChange={(next) => {
            onType({ ...typed, message: next });
          }}
        />
      )}
      {withShop ? (
        <TextField
          id="field-shop-message"
          name="shop-message"
          label={t("cases.actions.shopMessageLabel")}
          help={t("cases.actions.shopHelp")}
          missing={textMissing("shopMessage", "cases.actions.missingShopMessage")}
          value={shopMessage}
          onChange={(next) => {
            onType({ ...typed, shopMessage: next });
          }}
        />
      ) : null}
      <ReasonField
        label={t("cases.actions.reasonLabel")}
        help={t("cases.actions.reasonHelpBoth")}
        missing={
          reason.trim().length > REASON_MAX
            ? t("cases.actions.tooLong", { max: REASON_MAX })
            : t("cases.actions.missingReason")
        }
        value={reason}
        required
        invalid={lacks("reason")}
        onChange={(next) => {
          onType({ ...typed, reason: next });
        }}
      />
      {/* Out of time while the words are typed, they stay where they are: only the check needs sums that hold. */}
      {over ? stale : time}
      <div className="actions-row">
        {over ? (
          <button type="submit" name="step" value="renew" className="primary" disabled={pending}>
            <Doing pending={renewing} busy={t("cases.decide.renewing")}>
              {t("cases.decide.renew")}
            </Doing>
          </button>
        ) : (
          <button type="submit" name="step" value="review" className="primary" disabled={pending}>
            {t("review.open")}
          </button>
        )}
        <Leave href={back} pending={pending} words={doubt ? t("cases.decide.toCase") : null} />
      </div>
    </form>
  );
}
