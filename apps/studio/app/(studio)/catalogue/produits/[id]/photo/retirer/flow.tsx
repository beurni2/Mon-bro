"use client";
// S02 / Retirer la photo d'un produit (studio §12, §15; cat §4.3; ADR-046, ADR-082; T6, T13, T51, T54, T72), on the
// page's own step (./steps.ts, through ./actions.ts):
// - the form: the photo, and the other products that show it, since it leaves each of them; the reason; what a
//   withdrawal can't undo, and the tick that confirms it. Another photo is put on a product from its own page;
// - a send that got no answer keeps what was sent, no longer to change since the press: the same demand goes again
//   under its key;
// - "Photo retirée": the way to give the product another, and the other products it left;
// - a photo not approved now (withdrawn meanwhile, perhaps by the operator's own attempt that got no answer), and the
//   refused state.
// What was typed is the form's own state, kept on every other failure (`sendWith`). Focus moves to the title when the
// step changes, to how the last send ended when the form stays, or to the first field a send lacked. Enter in a field
// sends nothing: only the button withdraws.
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";

import { entryHref, type EntryPlace } from "../../../../../../../src/entries.ts";
import type { PhotoEntry } from "../../../../../../../src/photos.ts";
import type { RevokeField } from "../../../../../../../src/revocation.ts";
import { t } from "../../../../../../../src/strings.ts";
import { Doing } from "../../../../../../interrupted.tsx";
import { useStep } from "../../../../../../use-step.ts";
import { PageHead } from "../../../../../head.tsx";
import { Leave } from "../../../../../leave.tsx";
import { PressKey } from "../../../../../press-key.tsx";
import { ReasonField } from "../../../../../reason-field.tsx";
import { Refused } from "../../../../../refused.tsx";
import { sendWith } from "../../../../../send-with.ts";
import { StatusPanel } from "../../../../../status.tsx";
import { OperatorLine } from "../../../../../viewer-access.tsx";
import { revokeStep } from "./actions.ts";
import type { Result, RevokeState } from "./steps.ts";

/** The photo as the page read it, only what the form shows (T9). */
export interface RevokeImage {
  readonly id: string;
  readonly version: number;
  /** Approved (the form), withdrawn, or any other state (no withdrawal from here). */
  readonly state: "approved" | "revoked" | "other";
  /** The other products that show it now. */
  readonly others: readonly PhotoEntry[];
}

/** The product it's withdrawn from. */
interface Product {
  readonly id: string;
  readonly title: string;
  /** It shows this photo, published or in its draft. */
  readonly shows: boolean;
  /** It's the only one Mon Bro shows of it, so none once it's withdrawn. */
  readonly leaves: boolean;
  /** It's its latest version's only one, so it needs another. */
  readonly needs: boolean;
}

/** The fields in the form's order, so a send lacking several focuses the first one shown. */
const ORDER: readonly RevokeField[] = ["reason", "confirm"];
const TARGETS: Readonly<Record<RevokeField, string>> = { reason: "field-reason", confirm: "field-confirm" };

/** What tells one step from the next. */
const stepOf = (state: RevokeState, image: RevokeImage): string =>
  state.view === "form" && image.state !== "approved" ? "decided" : state.view;

export function RevokeFlow({
  image,
  product,
  square,
  place,
  initial,
}: {
  readonly image: RevokeImage;
  readonly product: Product;
  /** The photo's square, drawn by the page (./page.tsx). */
  readonly square: ReactNode;
  /** Where the product's page was opened from. */
  readonly place: EntryPlace;
  readonly initial: RevokeState;
}) {
  const [back, add] = [entryHref(product.id, place), entryHref(product.id, place, "photo")];
  const [state, act, pending] = useStep(revokeStep, initial);
  // Once it's withdrawn the page is read again, and the product no longer shows it: what's said of the product stays what
  // it was before (adjusting state during render, React's own pattern).
  const [before, setBefore] = useState(product);
  if (state.view !== "revoked" && before !== product) setBefore(product);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<string | null>(null);
  const step = stepOf(state, image);
  useEffect(() => {
    // The page's first state is announced by its own title; focus moves only after a step.
    const was = shown.current;
    shown.current = step;
    if (was === null) return;
    if (was !== step) {
      title.current?.focus();
      return;
    }
    if (state.view !== "form" || state.last === undefined) return;
    const result = state.last.result;
    const first = result.kind === "missing" ? ORDER.find((field) => result.fields.includes(field)) : undefined;
    document.getElementById(first === undefined ? "result-title" : TARGETS[first])?.focus();
  }, [state, step]);

  const toProduct = (
    <Link className="secondary-button" href={back} prefetch={false}>
      {t("photos.fields.toProduct")}
    </Link>
  );
  if (state.view === "revoked") {
    return (
      <RevokedView state={state} image={image} product={before} add={add} toProduct={toProduct} titleRef={title} />
    );
  }
  if (state.view === "refused") {
    return (
      <>
        <PageHead title={t("refused.title")} titleRef={title} />
        <Refused
          operation="revokeCatalogImage"
          scope="action"
          roles={state.roles}
          reference={state.reference}
          earlier={state.uncertain === true}
        >
          {toProduct}
        </Refused>
      </>
    );
  }
  // Not approved now (the page read it so, or the API answered STATE_CONFLICT): no form.
  if (state.view === "decided" || image.state !== "approved") {
    const uncertain = state.view === "decided" ? state.uncertain === true : state.unanswered !== undefined;
    const revoked = image.state === "revoked";
    return (
      <>
        <PageHead
          title={t(revoked ? "photos.revoke.decidedRevokedTitle" : "photos.revoke.decidedOtherTitle")}
          titleRef={title}
        />
        <p>{t(revoked ? "photos.revoke.done" : "photos.revoke.decidedOther")}</p>
        {uncertain ? <p className="strong">{t("photos.revoke.maybeYours")}</p> : null}
        {toProduct}
      </>
    );
  }
  return (
    <FormView
      key={image.id}
      state={state}
      image={image}
      product={product}
      square={square}
      back={back}
      act={act}
      pending={pending}
      titleRef={title}
    />
  );
}

/** How the last send ended, over the form: nothing for fields it lacked, which are said at each. */
function ResultPanel({
  result,
  doubt,
}: {
  readonly result: Result;
  /** An earlier send got no answer. */
  readonly doubt: boolean;
}) {
  const panel = (tone: "neutral" | "critical", title: string, body: ReactNode) => (
    <StatusPanel tone={tone} role="alert" titleId="result-title" title={title}>
      {body}
    </StatusPanel>
  );
  switch (result.kind) {
    case "missing":
      return null;
    case "unknown":
      return panel("neutral", t("photos.revoke.unknownTitle"), <p>{t("photos.revoke.unknown")}</p>);
    case "changed":
      return panel(
        "neutral",
        t("photos.revoke.changedTitle"),
        <p>{t(doubt ? "photos.revoke.changedInDoubt" : "photos.revoke.changed")}</p>,
      );
    case "gone":
      return panel("neutral", t("photos.revoke.goneTitle"), <p>{t("photos.revoke.gone")}</p>);
    case "refused":
      return panel(
        "critical",
        t(doubt ? "review.notTakenTitle" : "photos.revoke.failedTitle"),
        <>
          {doubt ? <p className="strong">{t("photos.revoke.maybeDone")}</p> : <p>{t("common.unchangedRefused")}</p>}
          <p className="secondary">{t("common.reference", { reference: result.reference })}</p>
          <p className="secondary">{t("common.help")}</p>
        </>,
      );
  }
}

/** Enter in a field submits the form with its button: not here. */
const noImplicitSend = (event: KeyboardEvent<HTMLFormElement>) => {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
};

function FormView({
  state,
  image,
  product,
  square,
  back,
  act,
  pending,
  titleRef,
}: {
  readonly state: Extract<RevokeState, { view: "form" }>;
  readonly image: RevokeImage;
  readonly product: Product;
  readonly square: ReactNode;
  readonly back: string;
  readonly act: (form: FormData) => void;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const typed = state.last?.typed;
  const result = state.last?.result;
  const [reason, setReason] = useState(() => typed?.reason ?? "");
  const [confirmed, setConfirmed] = useState(() => typed?.confirmed ?? false);
  const [touched, setTouched] = useState(false);
  // A send without an answer puts back what it held, whatever was changed meanwhile: that is what goes again (F56;
  // adjusting state during render, React's own pattern).
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (result?.kind === "unknown" && typed !== undefined) {
      setReason(typed.reason);
      setConfirmed(typed.confirmed);
    }
  }
  const missing = (field: RevokeField): boolean => result?.kind === "missing" && result.fields.includes(field);
  // On its way, or without an answer: what was sent stays as it is, so the retry is the same demand (F56; T54).
  const locked = pending || result?.kind === "unknown";
  // A refusal of the photo ends the form: nothing more is sent until the page is read again.
  const ended = result?.kind === "gone";
  const reasonInvalid = missing("reason") || (touched && reason.trim() === "");
  return (
    <>
      <PageHead title={t("photos.revoke.title")} titleRef={titleRef}>
        {product.shows ? <p>{product.title}</p> : null}
      </PageHead>
      <form action={act} onSubmit={sendWith(act)} onKeyDown={noImplicitSend} className="edit-form" noValidate>
        <PressKey />
        <input type="hidden" name="image" value={image.id} />
        <input type="hidden" name="version" value={String(image.version)} />
        {result === undefined ? null : <ResultPanel result={result} doubt={state.unanswered !== undefined} />}
        <div className="photo-pick">
          {square}
          <div className="stack">
            {image.others.length === 0 ? null : (
              <>
                <p>{t("photos.revoke.others")}</p>
                <Products entries={image.others} />
              </>
            )}
            <ReasonField
              label={t("photos.revoke.reason")}
              help={t("photos.revoke.reasonHelp")}
              missing={t("photos.revoke.missingReason")}
              value={reason}
              required
              readOnly={locked}
              invalid={reasonInvalid}
              onChange={setReason}
              onBlur={() => {
                setTouched(true);
              }}
            />
            {product.leaves ? <p>{t("photos.revoke.leaves")}</p> : null}
            <p>{t("photos.revoke.warning")}</p>
            <div>
              <label className="choice">
                <input
                  id="field-confirm"
                  type="checkbox"
                  name="confirm"
                  value="yes"
                  checked={confirmed}
                  aria-disabled={locked}
                  aria-invalid={missing("confirm")}
                  aria-describedby="confirm-error"
                  onChange={(event) => {
                    if (!locked) setConfirmed(event.target.checked);
                  }}
                />
                <span>{t("photos.revoke.confirm")}</span>
              </label>
              <p id="confirm-error" className="field-error" role="alert">
                {missing("confirm") ? t("photos.revoke.missingConfirm") : null}
              </p>
            </div>
          </div>
        </div>
        {/* Said once: the result's panel says it for these. */}
        {state.unanswered !== undefined && result?.kind !== "unknown" && result?.kind !== "refused" ? (
          <p className="strong" role="status">
            {t("photos.revoke.maybeDone")}
          </p>
        ) : null}
        <div className="stack">
          <OperatorLine operation="revokeCatalogImage" />
          <div className="actions-row">
            <button type="submit" className="primary" disabled={pending || ended}>
              <Doing pending={pending} busy={t("photos.revoke.sending")}>
                {t("photos.revoke.submit")}
              </Doing>
            </button>
            <Leave
              href={back}
              pending={pending}
              words={state.unanswered === undefined ? null : t("photos.fields.toProduct")}
            />
          </div>
        </div>
      </form>
    </>
  );
}

/** "Photo retirée": the withdrawal as the API answered it, the way to give the product another photo, and the other
 * products it left. */
function RevokedView({
  state,
  image,
  product,
  add,
  toProduct,
  titleRef,
}: {
  readonly state: Extract<RevokeState, { view: "revoked" }>;
  readonly image: RevokeImage;
  readonly product: Product;
  /** Where the product is given another photo. */
  readonly add: string;
  readonly toProduct: ReactNode;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { revocation, at } = state;
  // The receipt couldn't be read: the products the page read before the send.
  const others = revocation === null ? image.others : revocation.entries.filter((entry) => entry.id !== product.id);
  return (
    <>
      <PageHead title={t("photos.revoke.doneTitle")} titleRef={titleRef}>
        {product.shows ? <p>{product.title}</p> : null}
        {revocation === null || at === null ? null : (
          <p className="secondary">
            {t("photos.revoke.byWhen", { who: revocation.by ?? t("photos.revoke.team"), when: at })}
          </p>
        )}
      </PageHead>
      <p>{t("photos.revoke.done")}</p>
      <div className="actions-row">
        {product.needs ? (
          <Link className="primary" href={add} prefetch={false}>
            {t("photos.fields.addTitle")}
          </Link>
        ) : null}
        {toProduct}
      </div>
      {others.length === 0 ? null : (
        <section className="stack" aria-labelledby="products-title">
          <h2 id="products-title">{t("photos.revoke.products")}</h2>
          <Products entries={others} />
        </section>
      )}
    </>
  );
}

/** Products, each leading to its page. */
function Products({ entries }: { readonly entries: readonly PhotoEntry[] }) {
  return (
    <ul className="choice-list">
      {entries.map((entry) => (
        <li key={entry.id}>
          <Link className="link-button" href={entryHref(entry.id)} prefetch={false}>
            {entry.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}
