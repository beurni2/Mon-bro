// "Modifier ma recherche"'s steps after B06's form (docs/plans/stage-2-app-requests.md, part 4f;
// src/requests/EditFlow.tsx runs them): "Vérifie tes modifications" (what changes, as shops will
// read it, the budget apart under "Visible uniquement par toi", T8; whether the offers received
// need their shop again, T26; the contact-details warning, T14), "Ta recherche est modifiée" (the
// new version and the answer's counts, T8: an offer above the budget is never counted), the
// question before leaving with changes, and the request that can't be edited any more, under
// Recherches' tab as B08's detail is. Rebuilt from handoff 4's part 4 (F22 to F33, F36, F37; slice
// 8.4b), each state's row in `design/reference/INVENTORY.md`.
import { StyleSheet, View } from "react-native";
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
import { valueText } from "../requests/termWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { FixedValue, ProductHead } from "./Compose.tsx";
import { tooManyTitle } from "./failures.ts";
import { PhotoBox, PrivateBudget, termsRows } from "./Publish.tsx";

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

/** A field the edit changes, its value before and after (handoff 4's part 4 F24, F31). */
type Change = { label: string; before: string; after: string; testID: string };

/** An open attribute as the review writes it: « 4K · obligatoire », « 4K · préférence », or « Je ne
 * sais pas · aucune exigence » left unanswered. */
function answersOf(product: ComposeProduct, schema: readonly SchemaAttribute[], terms: Terms) {
  const shown = shownOf(product, schema, terms);
  const texts = new Map<string, { label: string; text: string }>();
  for (const one of shown.required)
    texts.set(one.key, { label: one.label, text: tb("compose.required", { label: valueText(one.value) }) });
  for (const one of shown.preferences)
    texts.set(one.key, {
      label: one.label,
      text: one.value ? tb("compose.preference", { label: valueText(one.value) }) : tb("publish.dontKnow"),
    });
  return texts;
}

/** The fields an edit of the same product changes, each with its value before: its answers (after
 * the conditions, F31), then the condition, quantity, warranty and alternatives (under the product,
 * F24). The description, photo and budget show where they stand (F23, F32, F25); a new product's
 * own head says what changes (F36). */
function changesOf(
  product: ComposeProduct,
  schema: readonly SchemaAttribute[],
  base: Terms,
  terms: Terms,
  change: IntentChangeBody,
  newProduct: boolean,
): { answers: Change[]; others: Change[] } {
  const answers: Change[] = [];
  if (change.requirements && !newProduct) {
    const was = answersOf(product, schema, base);
    for (const [key, now] of answersOf(product, schema, terms)) {
      const then = was.get(key)?.text ?? tb("publish.dontKnow");
      if (then === now.text) continue;
      answers.push({ label: now.label, before: then, after: now.text, testID: `edit-change-answer-${key}` });
    }
  }
  const changes: Change[] = [];
  if (change.condition)
    changes.push({
      label: tb("publish.condition"),
      before: tb(`compose.conditions.${base.condition}`),
      after: tb(`compose.conditions.${change.condition}`),
      testID: "edit-change-condition",
    });
  if (change.quantity !== undefined)
    changes.push({
      label: tb("publish.quantity"),
      before: countText(quantityOf(base.quantity) ?? 1),
      after: countText(change.quantity),
      testID: "edit-change-quantity",
    });
  if (change.warranty)
    changes.push({
      label: tb("publish.warranty"),
      before: tb(`compose.warranties.${base.warranty}`),
      after: tb(`compose.warranties.${change.warranty}`),
      testID: "edit-change-warranty",
    });
  if (change.accepts_alternatives !== undefined)
    changes.push({
      label: tb("publish.alternatives"),
      before: base.alternatives ? tb("publish.alternativesYes") : tb("publish.alternativesNo"),
      after: change.accepts_alternatives ? tb("publish.alternativesYes") : tb("publish.alternativesNo"),
      testID: "edit-change-alternatives",
    });
  return { answers, others: changes };
}

/** « Avant » with the value struck, beside « Modification » and the new value (F24); one under the
 * other for a description (F23) or at large text. Heard as one. */
function Changed({ change, stacked: always = false }: { change: Change; stacked?: boolean }) {
  const stacked = useStacked() || always;
  return (
    <View
      style={styles.changed}
      accessible
      accessibilityLabel={`${change.label}. ${tb("edit.before")}, ${change.before}. ${tb("edit.changed")}, ${change.after}`}
      testID={change.testID}
    >
      <Txt variant="strong">{change.label}</Txt>
      <View style={stacked ? styles.column : styles.pair}>
        <View style={stacked ? styles.column : styles.half}>
          <Txt variant="sub">{tb("edit.before")}</Txt>
          <Txt tone="secondary" style={styles.struck} testID={`${change.testID}-before`}>
            {change.before}
          </Txt>
        </View>
        <View style={stacked ? styles.column : styles.half}>
          <View style={styles.tag}>
            <Badge label={tb("edit.changed")} />
          </View>
          <Txt variant="strong" testID={`${change.testID}-after`}>
            {change.after}
          </Txt>
        </View>
      </View>
    </View>
  );
}

/** A stop's words and what its button does: part 3's notice, its way an outlined button across
 * it (handoff 4's part 4 F27 to F29, F31, F32, F37). */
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
      <FailurePanel tone="wait" look="notice" icon="clock" title={words.title} testID="edit-rate-limited">
        {words.body}
      </FailurePanel>
    );
  }
  const retry =
    stop.kind === "changed" || stop.kind === "expired"
      ? { label: tb("edit.see"), onPress: onSee, plain: true, testID: "edit-stop-see" }
      : stop.kind === "none"
        ? { label: tb("edit.noneEdit"), onPress: onForm, plain: true, testID: "edit-stop-form" }
        : stop.kind === "productMoved" || stop.kind === "photoGone"
          ? { label: tb("edit.keepEditing"), onPress: onForm, plain: true, testID: "edit-stop-form" }
          : stop.kind === "productGone"
            ? { label: tb("edit.chooseProduct"), onPress: onProduct, plain: true, testID: "edit-stop-product" }
            : { label: tb("edit.retry"), onPress: onRetry, testID: "edit-retry" };
  const title = stop.kind === "productMoved" ? tb("edit.failedTitle") : tb(`edit.${stop.kind}Title`);
  const body = stop.kind === "productMoved" ? tb("edit.productMoved") : tb(`edit.${stop.kind}Body`);
  return (
    <FailurePanel
      tone="stopped"
      look="notice"
      icon={
        stop.kind === "offline"
          ? "offline"
          : stop.kind === "lost"
            ? "clock"
            : stop.kind === "changed" || stop.kind === "expired"
              ? "info"
              : "warning"
      }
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
  /** Part 4g: a family left for one of its models, whose « Toutes marques » goes (F36). */
  brandsDropped?: boolean | undefined;
  /** Part 4g: B05 inside the edit again, after the new product left the catalog. */
  onProduct: () => void;
  /** The new description seems to hold contact details (T14). */
  contact: boolean;
  /** The budget goes down: offers above it leave the buyer's results alone (T8). */
  lower: boolean;
  /** The request's zones, as shops will read them. */
  zones: readonly string[];
  stop: EditStop | null;
  busy: boolean;
  onSave: () => void;
  onRetry: () => void;
  /** Back to the request, read again ("Voir ma recherche"). */
  onSee: () => void;
};

/** B08 · Vérifier les modifications (and its stops), as handoff 4's part 4 draws it (F23 to F25,
 * F27 to F29, F31, F32, F36, F37): what the offers received become, then « Ce qui change » as shops
 * will read the request (each field changed with its value before, then every condition, the
 * description, the photo and the zones), the budget apart for the buyer alone (T8), and
 * « Enregistrer les modifications » over « Continuer à modifier ». */
export function EditReview(props: EditReviewProps) {
  const { product, schema, base, terms, change, stop } = props;
  const material = isMaterial(change);
  const newProduct = props.before !== null;
  const changes = changesOf(product, schema, base, terms, change, newProduct);
  const budget = budgetOf(terms.budget);
  const budgetBefore = budgetOf(base.budget);
  const quantity = quantityOf(terms.quantity) ?? 1;
  // Nothing more to send once the request moved on; nothing but the held try while one is.
  const ended = stop?.kind === "changed" || stop?.kind === "expired";
  // A stop that leads back to the form has its own button for it.
  const toForm =
    stop?.kind === "none" ||
    stop?.kind === "productMoved" ||
    stop?.kind === "productGone" ||
    stop?.kind === "photoGone";
  // Its notice's way is the one way on (F27 to F29, F31, F32, F37): « Enregistrer » waits, and so
  // does « Continuer à modifier » while a try's end is unknown or the notice leads back to the form.
  const saveHeld = stop !== null && stop.kind !== "rateLimited";
  const keepHeld = props.held || toForm;
  const offers = props.offers > 0;
  // The buyer's words, before and now; the product's title stands for none (FQ106).
  const description = terms.description.trim();
  const descriptionBefore = base.description.trim();
  // « Ce qui change » only when the edit changes what shops read: a budget alone is the buyer's
  // (part 4's F25).
  const readsChange =
    newProduct ||
    props.dropped.length > 0 ||
    changes.others.length > 0 ||
    changes.answers.length > 0 ||
    change.description !== undefined ||
    change.photo_upload_ids !== undefined;
  return (
    <Screen
      title={tb("edit.header")}
      onBack={props.onBack}
      backLabel={ended || props.held ? tb("edit.back") : tb("edit.reviewBack")}
      dock={
        <View style={styles.column}>
          <Button
            label={tb("edit.save")}
            onPress={props.onSave}
            busy={props.busy}
            busyLabel={tb("edit.saving")}
            disabled={saveHeld}
            testID="edit-save"
          />
          {ended ? null : (
            <Button
              kind="text"
              label={tb("edit.keepEditing")}
              onPress={props.onBack}
              disabled={keepHeld || props.busy}
              testID="edit-keep-editing"
            />
          )}
        </View>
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
        <StatusCard icon="info" title={tb("edit.contactTitle")} testID="edit-contact">
          <Txt>{tb("edit.contactBody")}</Txt>
        </StatusCard>
      ) : null}
      {readsChange ? (
        <Card testID="edit-changes">
          <Txt variant="section" accessibilityRole="header">
            {tb("edit.changes")}
          </Txt>
          {newProduct ? (
            <Rows
              bare
              rows={[
                { label: tb("edit.productNew"), value: product.title, testID: "edit-change-product" },
                { label: tb("edit.productOld"), value: props.before ?? "", testID: "edit-change-product-before" },
              ]}
            />
          ) : null}
          <Card testID="edit-product">
            <ProductHead product={product} />
          </Card>
          {newProduct && product.kind === "variant" && product.brand ? (
            <FixedValue label={tb("edit.productBrand")} value={product.brand} testID="edit-product-brand" />
          ) : null}
          {newProduct && props.brandsDropped ? (
            <Card testID="edit-dropped-brands">
              <Txt variant="strong">{`${tb("compose.brand")} · ${tb("compose.allBrands")}`}</Txt>
              <Txt>{tb("edit.droppedProduct")}</Txt>
            </Card>
          ) : null}
          {props.dropped.map((one) => (
            <Card key={one.key} testID={`edit-change-dropped-${one.key}`}>
              <Txt variant="strong">{one.label}</Txt>
              <Txt>{newProduct ? tb("edit.droppedProduct") : tb("edit.dropped")}</Txt>
            </Card>
          ))}
          {changes.others.map((one) => (
            <Changed key={one.testID} change={one} />
          ))}
          {/* A new model's brand is fixed apart above (F36). */}
          <Rows bare rows={termsRows(product, schema, terms, "edit-terms", !newProduct)} />
          {changes.answers.map((one) => (
            <Changed key={one.testID} change={one} />
          ))}
          {description !== descriptionBefore ? (
            <Changed
              stacked
              change={{
                label: tb("publish.description"),
                before: descriptionBefore || (props.before ?? product.title),
                after: description || product.title,
                testID: "edit-change-description",
              }}
            />
          ) : description !== "" ? (
            <View style={styles.column}>
              <Txt variant="strong">{tb("publish.description")}</Txt>
              <Txt testID="edit-description">{description}</Txt>
            </View>
          ) : null}
          {change.photo_upload_ids !== undefined ? (
            <Rows
              bare
              rows={[
                {
                  label: tb("edit.photo"),
                  value:
                    base.photoId === null
                      ? tb("edit.photoAdded")
                      : terms.photoId === null
                        ? tb("edit.photoRemoved")
                        : tb("edit.photoReplaced"),
                  testID: "edit-change-photo",
                },
              ]}
            />
          ) : null}
          {terms.photoId ? <PhotoBox /> : null}
          <Txt variant="section" accessibilityRole="header">
            {tb("publish.zones")}
          </Txt>
          <Txt testID="edit-zones">{props.zones.join(" · ")}</Txt>
        </Card>
      ) : null}
      {budget !== null ? (
        <PrivateBudget
          budget={budget}
          quantity={quantity}
          before={change.max_total_xof !== undefined && budgetBefore !== null ? budgetBefore : undefined}
        />
      ) : null}
      {props.lower ? <Notice icon="lock">{tb("edit.lowerBudget")}</Notice> : null}
    </Screen>
  );
}

/** B08 · Recherche modifiée: what the edit did, then back to the request. */
export function EditDoneScreen({ done, onSee }: { done: EditDone; onSee: () => void }) {
  // What the offers become, then the new version under them (handoff 4's part 4 F26).
  const lines = done.material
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
      : [];
  const version = tb("edit.doneVersion", { version: countText(done.revision) });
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
          <Txt key={line} testID={`edit-done-line-${String(at)}`}>
            {line}
          </Txt>
        ))}
        <Txt variant="sub" testID="edit-done-version">
          {version}
        </Txt>
      </StatusCard>
    </Screen>
  );
}

/** B08 · Abandonner les modifications: asked before leaving an edit with changes, both ways in
 * the dock, staying first (handoff 4's part 4 F22). */
export function EditLeave({ onDrop, onStay }: { onDrop: () => void; onStay: () => void }) {
  return (
    <Screen
      title={tb("edit.header")}
      onBack={onStay}
      backLabel={tb("edit.leaveStay")}
      dock={
        <View style={styles.column}>
          <Button label={tb("edit.leaveStay")} onPress={onStay} testID="edit-leave-stay" />
          <Button kind="secondary" label={tb("edit.leaveDrop")} onPress={onDrop} testID="edit-leave-drop" />
        </View>
      }
      tabbed
      testID="edit-leave"
    >
      <Txt variant="title" accessibilityRole="header">
        {tb("edit.leaveTitle")}
      </Txt>
      <Txt>{tb("edit.leaveBody")}</Txt>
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

const styles = StyleSheet.create({
  column: { gap: 8 },
  pair: { flexDirection: "row", gap: 12 },
  half: { flex: 1, minWidth: 0, gap: 4 },
  tag: { flexDirection: "row" },
  changed: { gap: 8 },
  struck: { textDecorationLine: "line-through" },
});
