// "Modifier ma recherche"'s steps after B06's form (docs/plans/stage-2-app-requests.md, part 4f;
// src/requests/EditFlow.tsx runs them): "Vérifie tes modifications" (what changes, as shops will
// read it, the budget apart under "Visible uniquement par toi", T8; whether the offers received
// need their shop again, T26; the contact-details warning, T14), "Ta recherche est modifiée" (the
// new version and the answer's counts, T8: an offer above the budget is never counted), the
// question before leaving with changes, and the request that can't be edited any more, under
// Recherches' tab as B08's detail is. No frame draws them: built from the brand's components (T50),
// in `design/reference/INVENTORY.md`.
import type { IntentBody, IntentChangeBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import { isMaterial } from "../requests/edit.ts";
import {
  budgetOf,
  countText,
  quantityOf,
  shownOf,
  type ComposeProduct,
  type SchemaAttribute,
  type Terms,
} from "../requests/terms.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { ProductHead } from "./Compose.tsx";
import { tooManyTitle } from "./failures.ts";
import { PrivateBudget, requirementsLine, valueText } from "./Publish.tsx";

/** Why "Enregistrer les modifications" didn't save, when it didn't. */
export type EditStop =
  | {
      kind:
        | "offline"
        | "lost"
        | "failed"
        | "changed"
        | "none"
        | "expired"
        | "photo"
        | "photoGone"
        | "productMoved"
        | "productGone";
    }
  /** `held`: the try with no answer before it is still held, and may have saved. */
  | { kind: "rateLimited"; wait: number | null; held?: boolean | undefined };

/** Too many tries' words: the server's wait, and whether an earlier try may have saved. */
export function tooManyWords(stop: { wait: number | null; held?: boolean | undefined }): {
  title: string;
  body: string;
} {
  return { title: tooManyTitle(stop.wait), body: tb(stop.held ? "edit.lostBody" : "manage.rateLimitedBody") };
}

/** What the edit did, from the answer (`known`) or, after a try whose answer never came, from the
 * request read again: the counts then aren't known. `revision` is the request's "Version N" as B08
 * shows it; `offers`, the offers it had received before. */
export type EditDone = {
  revision: number;
  material: boolean;
  offers: number;
  reconfirm: number;
  withdrawn: number;
  known: boolean;
};

/** One changed field as the review lists it. */
type Row = { label: string; value: string; testID: string };

/** The fields that change, as shops will read them: the requirements whole when one changed, and
 * any the catalog no longer allows, which the edit drops; then the condition, quantity, warranty,
 * alternatives, description and photo. The budget isn't here: it shows apart, for the buyer alone
 * (T8). */
function rowsOf(
  product: ComposeProduct,
  schema: readonly SchemaAttribute[],
  base: Terms,
  terms: Terms,
  change: IntentChangeBody,
  dropped: IntentBody["requirements"],
  /** Part 4g: the request's product before a new one, by its title; null when it stays. */
  before: string | null,
): Row[] {
  const rows: Row[] = [];
  if (before !== null) {
    rows.push({ label: tb("edit.productNew"), value: product.title, testID: "edit-change-product" });
    rows.push({ label: tb("edit.productOld"), value: before, testID: "edit-change-product-before" });
  }
  if (change.requirements) {
    rows.push({
      label: tb("publish.requirements"),
      value: requirementsLine(product, schema, terms) ?? tb("edit.noRequirement"),
      testID: "edit-change-requirements",
    });
    const was = new Map(shownOf(product, schema, base).preferences.map((one) => [one.key, JSON.stringify(one.value)]));
    for (const one of shownOf(product, schema, terms).preferences) {
      if (was.get(one.key) === JSON.stringify(one.value)) continue;
      rows.push({
        label: tb("publish.preference", { label: one.label }),
        value: one.value ? valueText(one.value) : tb("publish.dontKnow"),
        testID: `edit-change-preference-${one.key}`,
      });
    }
    for (const one of dropped)
      rows.push({
        label: one.label,
        value: before !== null ? tb("edit.droppedProduct") : tb("edit.dropped"),
        testID: `edit-change-dropped-${one.key}`,
      });
  }
  if (change.condition)
    rows.push({
      label: tb("publish.condition"),
      value: tb(`compose.conditions.${change.condition}`),
      testID: "edit-change-condition",
    });
  if (change.quantity !== undefined)
    rows.push({ label: tb("publish.quantity"), value: countText(change.quantity), testID: "edit-change-quantity" });
  if (change.warranty)
    rows.push({
      label: tb("publish.warranty"),
      value: tb(`compose.warranties.${change.warranty}`),
      testID: "edit-change-warranty",
    });
  if (change.accepts_alternatives !== undefined)
    rows.push({
      label: tb("publish.alternatives"),
      value: change.accepts_alternatives ? tb("publish.alternativesYes") : tb("publish.alternativesNo"),
      testID: "edit-change-alternatives",
    });
  if (change.description !== undefined)
    rows.push({ label: tb("publish.description"), value: change.description, testID: "edit-change-description" });
  if (change.photo_upload_ids !== undefined)
    rows.push({
      label: tb("publish.photo"),
      value:
        base.photoId === null
          ? tb("edit.photoAdded")
          : terms.photoId === null
            ? tb("edit.photoRemoved")
            : tb("edit.photoReplaced"),
      testID: "edit-change-photo",
    });
  return rows;
}

/** A stop's words and what its button does. */
function StopPanel({
  stop,
  onRetry,
  onSee,
  onForm,
  onProduct,
}: {
  stop: EditStop;
  onRetry: () => void;
  onSee: () => void;
  onForm: () => void;
  onProduct: () => void;
}) {
  if (stop.kind === "rateLimited") {
    const words = tooManyWords(stop);
    return (
      <FailurePanel tone="wait" icon="clock" title={words.title} testID="edit-rate-limited">
        {words.body}
      </FailurePanel>
    );
  }
  const retry =
    stop.kind === "changed" || stop.kind === "expired"
      ? { label: tb("edit.see"), onPress: onSee, testID: "edit-stop-see" }
      : stop.kind === "none"
        ? { label: tb("edit.noneEdit"), onPress: onForm, testID: "edit-stop-form" }
        : stop.kind === "productMoved" || stop.kind === "photoGone"
          ? { label: tb("edit.keepEditing"), onPress: onForm, testID: "edit-stop-form" }
          : stop.kind === "productGone"
            ? { label: tb("edit.chooseProduct"), onPress: onProduct, testID: "edit-stop-product" }
            : { label: tb("edit.retry"), onPress: onRetry, testID: "edit-retry" };
  const title = stop.kind === "productMoved" ? tb("edit.failedTitle") : tb(`edit.${stop.kind}Title`);
  const body = stop.kind === "productMoved" ? tb("edit.productMoved") : tb(`edit.${stop.kind}Body`);
  return (
    <FailurePanel
      tone="stopped"
      icon={stop.kind === "offline" || stop.kind === "lost" ? "offline" : "warning"}
      title={title}
      retry={retry}
      testID={`edit-stop-${stop.kind}`}
    >
      {body}
    </FailurePanel>
  );
}

export type EditReviewProps = {
  /** Back to the form, the edit kept; to the request once a try is held or the request moved on. */
  onBack: () => void;
  product: ComposeProduct;
  schema: readonly SchemaAttribute[];
  /** The form as it opened, and as it is now. */
  base: Terms;
  terms: Terms;
  change: IntentChangeBody;
  /** The request's requirements the edit drops because the catalog no longer allows them. */
  dropped: IntentBody["requirements"];
  /** The offers the request had received: with none, nothing waits for a shop. */
  offers: number;
  /** A try with no answer is held: only it may go again, so the form stays shut. */
  held: boolean;
  /** Part 4g: the request's product before a new one, by its title; null when it stays. */
  before: string | null;
  /** Part 4g: B05 inside the edit again, after the new product left the catalog. */
  onProduct: () => void;
  /** The new description seems to hold contact details (T14). */
  contact: boolean;
  /** The budget goes down: offers above it leave the buyer's results alone (T8). */
  lower: boolean;
  stop: EditStop | null;
  busy: boolean;
  onSave: () => void;
  onRetry: () => void;
  /** Back to the request, read again ("Voir ma recherche"). */
  onSee: () => void;
};

/** B08 · Vérifier les modifications (and its stops). */
export function EditReview(props: EditReviewProps) {
  const { product, schema, base, terms, change, stop } = props;
  const material = isMaterial(change);
  const rows = rowsOf(product, schema, base, terms, change, props.dropped, props.before);
  const budget = budgetOf(terms.budget);
  const quantity = quantityOf(terms.quantity) ?? 1;
  // Nothing more to send once the request moved on; nothing but the held try while one is.
  const ended = stop?.kind === "changed" || stop?.kind === "expired";
  const shut = ended || props.held;
  // A stop that leads back to the form has its own button for it.
  const toForm =
    stop?.kind === "none" ||
    stop?.kind === "productMoved" ||
    stop?.kind === "productGone" ||
    stop?.kind === "photoGone";
  const offers = props.offers > 0;
  return (
    <Screen
      title={tb("edit.header")}
      onBack={props.onBack}
      backLabel={shut ? tb("edit.back") : tb("edit.reviewBack")}
      dock={
        <Button
          label={tb("edit.save")}
          onPress={props.onSave}
          busy={props.busy}
          busyLabel={tb("edit.saving")}
          // After a new photo the server no longer had, the form first: the edit without it may be empty.
          disabled={ended || stop?.kind === "productGone" || stop?.kind === "photoGone"}
          testID="edit-save"
        />
      }
      tabbed
      testID="edit-review"
    >
      <Txt variant="title" accessibilityRole="header">
        {tb("edit.reviewTitle")}
      </Txt>
      {stop ? (
        <StopPanel
          stop={stop}
          onRetry={props.onRetry}
          onSee={props.onSee}
          onForm={props.onBack}
          onProduct={props.onProduct}
        />
      ) : null}
      {material ? (
        <StatusCard
          icon="info"
          edge="warn"
          title={offers ? tb("edit.materialTitle") : tb("edit.materialNoneTitle")}
          testID="edit-material"
        >
          <Txt>{offers ? tb("edit.materialBody") : tb("edit.materialNoneBody")}</Txt>
        </StatusCard>
      ) : (
        <StatusCard
          icon="check"
          edge="confirmed"
          title={offers ? tb("edit.minorTitle") : tb("edit.minorNoneTitle")}
          testID="edit-minor"
        >
          <Txt>{offers ? tb("edit.minorBody") : tb("edit.minorNoneBody")}</Txt>
        </StatusCard>
      )}
      {props.contact ? (
        <StatusCard icon="warning" edge="warn" title={tb("edit.contactTitle")} testID="edit-contact">
          <Txt>{tb("edit.contactBody")}</Txt>
        </StatusCard>
      ) : null}
      {rows.length > 0 ? (
        <Card testID="edit-changes">
          <Txt variant="section">{tb("edit.changes")}</Txt>
          <ProductHead product={product} />
          <Rows bare rows={rows} />
        </Card>
      ) : null}
      {(change.max_total_xof !== undefined || change.quantity !== undefined) && budget !== null ? (
        <PrivateBudget budget={budget} quantity={quantity} />
      ) : null}
      {props.lower ? <Notice icon="lock">{tb("edit.lowerBudget")}</Notice> : null}
      {shut || toForm ? null : (
        <Link label={tb("edit.keepEditing")} chevron onPress={props.onBack} testID="edit-keep-editing" />
      )}
    </Screen>
  );
}

/** B08 · Recherche modifiée: what the edit did, then back to the request. */
export function EditDoneScreen({ done, onSee }: { done: EditDone; onSee: () => void }) {
  const lines = [
    tb("edit.doneVersion", { version: countText(done.revision) }),
    ...(done.material
      ? done.known && (done.reconfirm > 0 || done.withdrawn > 0)
        ? [
            ...(done.reconfirm > 0
              ? [
                  done.reconfirm === 1
                    ? tb("edit.doneReconfirmOne")
                    : tb("edit.doneReconfirm", { count: countText(done.reconfirm) }),
                ]
              : []),
            ...(done.withdrawn > 0
              ? [
                  done.withdrawn === 1
                    ? tb("edit.doneWithdrawnOne")
                    : tb("edit.doneWithdrawn", { count: countText(done.withdrawn) }),
                ]
              : []),
          ]
        : [tb("edit.doneMaterial")]
      : done.offers > 0
        ? [tb("edit.doneMinor")]
        : []),
  ];
  return (
    <Screen
      title={tb("edit.header")}
      onBack={onSee}
      backLabel={tb("edit.back")}
      dock={<Button label={tb("edit.see")} onPress={onSee} testID="edit-see" />}
      tabbed
      testID="edit-done"
    >
      <StatusCard icon="check" edge="confirmed" title={tb("edit.doneTitle")} testID="edit-done-card">
        {lines.map((line, at) => (
          <Txt key={line} variant={at === 0 ? "strong" : "body"} testID={`edit-done-line-${String(at)}`}>
            {line}
          </Txt>
        ))}
      </StatusCard>
    </Screen>
  );
}

/** B08 · Abandonner les modifications: asked before leaving an edit with changes. */
export function EditLeave({ onDrop, onStay }: { onDrop: () => void; onStay: () => void }) {
  return (
    <Screen
      title={tb("edit.header")}
      onBack={onStay}
      backLabel={tb("edit.leaveStay")}
      dock={<Button label={tb("edit.leaveStay")} onPress={onStay} testID="edit-leave-stay" />}
      tabbed
      testID="edit-leave"
    >
      <Txt variant="title" accessibilityRole="header">
        {tb("edit.leaveTitle")}
      </Txt>
      <Txt>{tb("edit.leaveBody")}</Txt>
      <Button kind="secondary" label={tb("edit.leaveDrop")} onPress={onDrop} testID="edit-leave-drop" />
    </Screen>
  );
}

/** A request that can't be edited any more: expired (reopen it from its detail) or no longer
 * active (reserved, closed, fulfilled, removed). */
export function EditBlocked({ expired, onSee }: { expired: boolean; onSee: () => void }) {
  return (
    <Screen
      title={tb("edit.header")}
      onBack={onSee}
      backLabel={tb("edit.back")}
      dock={<Button label={tb("edit.see")} onPress={onSee} testID="edit-see" />}
      tabbed
      testID="edit-blocked"
    >
      <StatusCard
        icon="info"
        title={expired ? tb("edit.expiredTitle") : tb("edit.blockedTitle")}
        testID="edit-blocked-card"
      >
        <Txt>{expired ? tb("edit.blockedExpiredBody") : tb("edit.blockedBody")}</Txt>
      </StatusCard>
    </Screen>
  );
}
