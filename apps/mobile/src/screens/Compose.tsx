// B06 · Trouve-moi ça, the request's terms (spec §4, §5; ai §5.2, §7.3; cat §2.1, §8.1; T8, T14;
// docs/plans/stage-2-app-requests.md, part 4b), as handoff 3's part 1 draws it:
// - F06 · Étape 1 (F60 at 200 %): the chosen product with its labelled photo or placeholder (T71)
//   and "Changer de produit"; "Tes caractéristiques", what the product fixes; each other attribute
//   of its category a preference, "Je ne sais pas" until the buyer picks, which a family lets them
//   make "Obligatoire"; État, Quantité, Garantie minimale, the alternatives, the buyer's description,
//   "Budget total pour cette quantité" with "Ton budget reste privé.", the private reference photo,
//   and "Continuer vers les zones".
// - F08 · Quantité modifiée: "Pour 2 articles au total. Le montant ne change pas automatiquement."
// - F09 · Montant invalide: the budget refused, its rule kept under it.
// - F10 · Photo à renvoyer: the photo not sent, the other fields kept, "Renvoyer cette photo".
// - F07 · Brouillon enregistré: "Reprends ta recherche", the draft kept on this phone and unseen by
//   any shop, "Continuer mon brouillon" or "Supprimer le brouillon".
// Built from components: a model chosen, the photo kept, a guest (no photo: an upload needs an
// account), the product being read, a read that stopped, and a product no longer in the catalog.
// The flow (src/requests/ComposeFlow.tsx) holds every piece of state; these screens only draw it.
import { formatAmount, formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import type { Chosen } from "../requests/draft.ts";
import {
  badAttributes,
  budgetEdited,
  budgetGrouped,
  budgetOf,
  budgetWritten,
  conditionsOf,
  countText,
  fixedOf,
  isBadNumber,
  MOST_BUDGET,
  MOST_DESCRIPTION,
  MOST_NUMBER,
  MOST_QUANTITY,
  mayRequire,
  quantityOf,
  quantityText,
  type ComposeProduct,
  type Problem,
  type SchemaAttribute,
  type Terms,
  type Warranty,
} from "../requests/terms.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { CheckRow, Chip, RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Picker } from "../ui/Picker.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { EntryPhoto } from "./Find.tsx";

/** The currency as the formatter writes it after an amount ("F CFA", T48). */
const CURRENCY = formatAmount(0).replace(/^0\s/u, "");
const WARRANTIES: readonly Warranty[] = ["not_needed", "preferred", "required"];

/** The product as B05's photo and head draw it. */
const entryOf = (product: Pick<ComposeProduct, "kind" | "id" | "title" | "image">): BuyerEntry => ({
  kind: product.kind,
  id: product.id,
  title: product.title,
  attributes: [],
  required: [],
  ...(product.image ? { image: product.image } : {}),
});

/** The product's head: its badge, title and brand line beside its photo, or above it when the
 * text is large for the screen (as B05's families). */
export function ProductHead({
  product,
}: {
  product: Pick<ComposeProduct, "kind" | "id" | "title" | "image"> & { brand?: string | undefined };
}) {
  const stacked = useStacked();
  const line = product.kind === "family" ? tb("compose.allBrands") : product.brand;
  return (
    <View style={stacked ? styles.stack : styles.headRow}>
      <View style={[styles.stack, !stacked && styles.grow]}>
        <Badge label={product.kind === "family" ? tb("find.family") : tb("compose.model")} />
        <Txt variant="section">{product.title}</Txt>
        {line ? <Txt variant="sub">{line}</Txt> : null}
      </View>
      <EntryPhoto entry={entryOf(product)} size={stacked ? "wide" : "small"} />
    </View>
  );
}

/** "Tes caractéristiques": what the product fixes, which the buyer doesn't answer. A family's
 * number or choice "· fixée par le produit", its features ticked "· obligatoire" and held; a
 * model's every stated value, its brand first. */
function Features({ product }: { product: ComposeProduct }) {
  const fixed = fixedOf(product);
  const family = product.kind === "family";
  const ticked = family ? fixed.filter((one) => one.type === "boolean" && one.value === true) : [];
  const rows = fixed
    .filter((one) => !ticked.includes(one))
    .map((one) => ({
      label: one.label,
      value: family ? tb("compose.fixed", { value: one.display }) : one.display,
      testID: `compose-fixed-${one.key}`,
    }));
  const brand = family ? tb("compose.allBrands") : product.brand;
  const brandRow = brand ? [{ label: tb("compose.brand"), value: brand, testID: "compose-brand" }] : [];
  return (
    <Card testID="compose-features">
      <Rows title={tb("compose.features")} rows={family ? [...rows, ...brandRow] : [...brandRow, ...rows]} bare />
      {ticked.map((one) => (
        <CheckRow
          key={one.key}
          label={tb("compose.required", { label: one.label })}
          checked
          disabled
          onPress={() => undefined}
          testID={`compose-fixed-${one.key}`}
        />
      ))}
    </Card>
  );
}

/** Moves the reader to `target` on each submit that finds it the first refused (ux §03). */
type Focusable = Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0];
function useFocusOnAttempt(attempt: number, first: boolean, target: { current: Focusable | null }) {
  const seen = useRef(attempt);
  useEffect(() => {
    if (attempt === seen.current) return;
    seen.current = attempt;
    if (first && target.current) AccessibilityInfo.sendAccessibilityEvent(target.current, "focus");
  }, [attempt, first, target]);
}

/** One attribute the buyer answers: "Je ne sais pas" first, then its values (a number typed in
 * its unit), and once a value is picked, "Obligatoire" on a family (cat §8.1). One the family
 * requires without stating it (`needed`) has no "Je ne sais pas" and is always required. */
function OpenAttribute({
  attribute,
  terms,
  requirable,
  needed,
  unanswered,
  onTerms,
  first,
  attempt,
}: {
  attribute: SchemaAttribute;
  terms: Terms;
  requirable: boolean;
  needed: boolean;
  /** Left unanswered when "Continuer vers les zones" was pressed, though needed. */
  unanswered: boolean;
  onTerms: (next: Terms) => void;
  /** The first refused field, which takes the focus. */
  first: boolean;
  attempt: number;
}) {
  const group = useRef<Focusable>(null);
  useFocusOnAttempt(attempt, first && unanswered, group);
  const answer = terms.answers[attribute.key];
  const required = needed || (Boolean(answer?.required) && requirable);
  const title = tb(required ? "compose.required" : "compose.preference", { label: attribute.label });
  const answerWith = (value: string | null) => {
    const others = Object.fromEntries(Object.entries(terms.answers).filter(([key]) => key !== attribute.key));
    const answers =
      value === null || value === ""
        ? others
        : { ...others, [attribute.key]: { value, required: answer?.required ?? false } };
    onTerms({ ...terms, answers });
  };
  const hint = needed
    ? tb("compose.requiredHint")
    : !answer
      ? tb("compose.unknownHint")
      : required
        ? tb("compose.requiredHint")
        : tb("compose.preferredHint");
  const values =
    attribute.type === "choice"
      ? attribute.choices.map((one) => ({ value: one.value, label: one.label }))
      : attribute.type === "boolean"
        ? [
            { value: "true", label: tb("compose.yes") },
            { value: "false", label: tb("compose.no") },
          ]
        : null;
  const badNumber = isBadNumber(attribute, answer);
  const numberHint =
    attribute.type !== "number"
      ? undefined
      : attribute.comparison === "at_least"
        ? tb(needed ? "compose.numberAtLeastNeeded" : "compose.numberAtLeast")
        : attribute.comparison === "at_most"
          ? tb(needed ? "compose.numberAtMostNeeded" : "compose.numberAtMost")
          : needed
            ? undefined
            : tb("compose.numberEqual");
  return (
    <View style={styles.stack} testID={`compose-open-${attribute.key}`}>
      {values ? (
        <>
          <Txt variant="strong">{title}</Txt>
          <View ref={group} accessibilityRole="radiogroup" accessibilityLabel={title}>
            {needed ? null : (
              <RadioRow
                label={tb("compose.dontKnow")}
                checked={!answer}
                onPress={() => {
                  answerWith(null);
                }}
                testID={`compose-open-${attribute.key}-unknown`}
              />
            )}
            {values.map((one) => (
              <RadioRow
                key={one.value}
                label={one.label}
                checked={answer?.value === one.value}
                onPress={() => {
                  answerWith(one.value);
                }}
                testID={`compose-open-${attribute.key}-${one.value}`}
              />
            ))}
          </View>
        </>
      ) : attribute.type === "number" ? (
        <TextField
          label={title}
          value={answer?.value ?? ""}
          onChange={(text) => {
            answerWith(text.slice(0, MOST_NUMBER));
          }}
          keyboardType="decimal-pad"
          maxLength={MOST_NUMBER}
          suffix={attribute.unit}
          error={
            badNumber
              ? tb(needed ? "compose.numberNeeded" : "compose.numberInvalid")
              : unanswered
                ? tb("compose.numberNeeded")
                : undefined
          }
          focusOnError={first}
          attempt={attempt}
          hint={numberHint}
          testID={`compose-open-${attribute.key}-value`}
        />
      ) : null}
      {values && unanswered ? (
        <Txt variant="sub" tone="critical" testID={`compose-open-${attribute.key}-error`}>
          {tb("compose.answerNeeded")}
        </Txt>
      ) : null}
      {answer && requirable && !needed && !badNumber ? (
        <CheckRow
          label={tb("compose.requireIt")}
          spoken={tb("compose.requireSpoken", { label: attribute.label })}
          checked={answer.required}
          onPress={() => {
            onTerms({
              ...terms,
              answers: { ...terms.answers, [attribute.key]: { ...answer, required: !answer.required } },
            });
          }}
          testID={`compose-open-${attribute.key}-required`}
        />
      ) : null}
      <Txt variant="sub" testID={`compose-open-${attribute.key}-hint`}>
        {hint}
      </Txt>
    </View>
  );
}

/** The reference photo's state on this screen. */
export type PhotoState =
  /** None yet: the buttons. */
  | { kind: "none"; refusal?: "type" | "size" | "unreadable" | "camera" | "slow" | undefined }
  /** A guest: an upload needs an account. */
  | { kind: "guest" }
  | { kind: "sending" }
  | { kind: "sent" }
  /** F10: not sent; the picked copy is kept for "Renvoyer cette photo". */
  | { kind: "failed" }
  /** On the server, still being checked: "Réessayer" asks again. */
  | { kind: "checking" }
  /** The draft's upload, which the server no longer has (FQ40): add it again. */
  | { kind: "gone" };

function Photo({
  photo,
  onPick,
  onRetry,
  onRemove,
}: {
  photo: PhotoState;
  onPick: (source: "gallery" | "camera") => void;
  onRetry: () => void;
  onRemove: () => void;
}) {
  const held =
    photo.kind === "sending" || photo.kind === "sent" || photo.kind === "failed" || photo.kind === "checking";
  return (
    <View style={styles.stack} testID="compose-photo">
      <Txt variant="section">{tb("compose.photo")}</Txt>
      {photo.kind === "guest" ? (
        <Txt variant="sub" testID="compose-photo-guest">
          {tb("compose.photoGuest")}
        </Txt>
      ) : held ? (
        <>
          <View
            style={[styles.photoBox, styles.dashed]}
            accessible
            accessibilityLabel={tb("compose.photoBox")}
            testID="compose-photo-box"
          >
            <Icon name="image" color={color.ink} size={28} />
            <Txt variant="fine" tone="ink">
              {tb("compose.photoBox")}
            </Txt>
          </View>
          <Txt variant="sub">{tb("compose.photoHint")}</Txt>
          {photo.kind === "sending" ? (
            <Txt variant="sub" accessibilityLiveRegion="polite" testID="compose-photo-sending">
              {tb("compose.photoSending")}
            </Txt>
          ) : photo.kind === "sent" ? (
            <Txt variant="strong" tone="forest" accessibilityLiveRegion="polite" testID="compose-photo-sent">
              {tb("compose.photoSent")}
            </Txt>
          ) : photo.kind === "checking" ? (
            <>
              <Txt variant="sub" accessibilityLiveRegion="polite" testID="compose-photo-checking">
                {tb("compose.photoErrors.slow")}
              </Txt>
              <Button kind="secondary" label={tb("find.retry")} onPress={onRetry} testID="compose-photo-retry" />
            </>
          ) : (
            <>
              <FailurePanel
                tone="stopped"
                icon="warning"
                title={tb("compose.photoFailedTitle")}
                when={{ text: tb("compose.photoFailedLine"), spoken: tb("compose.photoFailedLine") }}
                testID="compose-photo-failed"
              >
                {tb("compose.photoFailedBody")}
              </FailurePanel>
              <Button
                kind="secondary"
                label={tb("compose.photoRetry")}
                onPress={onRetry}
                testID="compose-photo-retry"
              />
            </>
          )}
          {photo.kind === "sending" ? null : (
            <Button kind="text" label={tb("compose.photoRemove")} onPress={onRemove} testID="compose-photo-remove" />
          )}
        </>
      ) : (
        <>
          {photo.kind === "gone" ? (
            <Txt variant="strong" testID="compose-photo-gone">
              {tb("compose.photoGone")}
            </Txt>
          ) : null}
          <Button
            kind="secondary"
            icon="image"
            label={tb("compose.photoAdd")}
            onPress={() => {
              onPick("gallery");
            }}
            testID="compose-photo-add"
          />
          <Link
            label={tb("compose.photoCamera")}
            role="button"
            onPress={() => {
              onPick("camera");
            }}
            testID="compose-photo-camera"
          />
          {photo.kind === "none" && photo.refusal ? (
            <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="compose-photo-refused">
              {tb(`compose.photoErrors.${photo.refusal}`)}
            </Txt>
          ) : null}
          <Txt variant="sub">{tb("compose.photoHint")}</Txt>
        </>
      )}
    </View>
  );
}

export type ComposeFormProps = {
  onBack: () => void;
  product: ComposeProduct;
  /** The schema's attributes the product doesn't fix, in its order. */
  open: readonly SchemaAttribute[];
  terms: Terms;
  onTerms: (next: Terms) => void;
  /** The family's required attributes it doesn't state: the buyer answers each. */
  needed: readonly string[];
  /** What stopped "Continuer vers les zones", once tried; the first takes the focus (ux §03). */
  problems: readonly Problem[];
  /** How many times "Continuer vers les zones" was pressed: the first refused field takes the
   * focus each time. */
  attempt: number;
  photo: PhotoState;
  onPhoto: (source: "gallery" | "camera") => void;
  onRetryPhoto: () => void;
  onRemovePhoto: () => void;
  onChangeProduct: () => void;
  onNext: () => void;
  /** Part 4f: the form opened on a published request ("Modifier ma recherche"): no step, no
   * "Changer de produit" (part 4g's), and "Vérifier mes modifications", with what stopped it when
   * nothing changed. */
  edit?: { nothing: boolean } | undefined;
};

/** B06 · Étape 1, Quantité modifiée, Montant invalide and Photo à renvoyer; B08 · Modifier. */
export function ComposeForm(props: ComposeFormProps) {
  const { product, terms, onTerms, problems } = props;
  const [warrantyOpen, setWarrantyOpen] = useState(false);
  const requirable = mayRequire(product);
  const conditions = conditionsOf(product);
  const quantity = quantityOf(terms.quantity);
  const budget = budgetOf(terms.budget);
  const tried = problems.includes("attribute");
  const firstBad = badAttributes(props.open, terms, props.needed)[0];
  const first = problems[0];
  const budgetProblem = problems.find(
    (one): one is "budget" | "budgetWhole" | "budgetTooBig" =>
      one === "budget" || one === "budgetWhole" || one === "budgetTooBig",
  );
  // "Pour 2 articles au total." for a count it can be; none for a count that can't.
  const forLine =
    quantity === 1
      ? tb("compose.budgetForOne")
      : quantity !== null && quantity >= 1 && quantity <= MOST_QUANTITY
        ? tb("compose.budgetFor", { count: countText(quantity) })
        : undefined;
  const budgetHint =
    budgetProblem === "budget" || budgetProblem === "budgetTooBig"
      ? tb("compose.budgetWhole", { currency: CURRENCY })
      : forLine && budget !== null && terms.quantity !== terms.budgetFor
        ? `${forLine} ${tb("compose.budgetUnchanged")}`
        : forLine;
  const shownBudget = budgetGrouped(terms.budget);
  const edit = props.edit;
  return (
    <Screen
      title={edit ? tb("edit.header") : tb("find.title")}
      onBack={props.onBack}
      backLabel={edit ? tb("edit.back") : tb("compose.backSave")}
      dock={
        edit ? (
          <View style={styles.stack}>
            {edit.nothing ? (
              // Said once per press by the edit's screen (src/requests/EditFlow.tsx), on both systems.
              <Txt variant="sub" testID="edit-nothing">
                {tb("edit.nothing")}
              </Txt>
            ) : null}
            <Button
              label={tb("edit.next")}
              onPress={props.onNext}
              // A photo still checked would be lost from the edit: it waits for the server's word.
              disabled={props.photo.kind === "sending" || props.photo.kind === "checking"}
              testID="edit-next"
            />
          </View>
        ) : (
          <Button
            label={tb("compose.next")}
            onPress={props.onNext}
            disabled={props.photo.kind === "sending"}
            testID="compose-next"
          />
        )
      }
      tabbed={Boolean(edit)}
      testID={edit ? "edit-form" : "compose"}
    >
      {edit ? null : <Txt variant="sub">{tb("compose.step")}</Txt>}
      <Txt variant="title" accessibilityRole="header">
        {edit ? tb("edit.heading") : tb("compose.heading")}
      </Txt>
      {edit ? <Txt variant="sub">{tb("edit.intro")}</Txt> : null}
      <Card testID="compose-product">
        <ProductHead product={product} />
        {/* In the edit too (part 4g): B05 inside the edit, nothing of Trouve-moi ça's draft. */}
        <Link
          label={tb("compose.change")}
          role="button"
          chevron
          onPress={props.onChangeProduct}
          testID="compose-change"
        />
      </Card>
      <Features product={product} />
      {props.open.map((attribute) => (
        <OpenAttribute
          key={attribute.key}
          attribute={attribute}
          terms={terms}
          requirable={requirable}
          needed={props.needed.includes(attribute.key)}
          unanswered={tried && props.needed.includes(attribute.key) && terms.answers[attribute.key] === undefined}
          onTerms={onTerms}
          first={first === "attribute" && attribute.key === firstBad}
          attempt={props.attempt}
        />
      ))}
      <View style={styles.stack}>
        <Txt variant="strong">{tb("compose.condition")}</Txt>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={tb("compose.condition")}>
          {conditions.map((one) => (
            <Chip
              key={one}
              role="radio"
              label={tb(`compose.conditions.${one}`)}
              checked={terms.condition === one}
              onPress={() => {
                onTerms({ ...terms, condition: one });
              }}
              testID={`compose-condition-${one}`}
            />
          ))}
        </View>
      </View>
      <TextField
        label={tb("compose.quantity")}
        value={terms.quantity}
        onChange={(text) => {
          onTerms({ ...terms, quantity: quantityText(text) });
        }}
        keyboardType="number-pad"
        maxLength={4}
        error={problems.includes("quantity") ? tb("compose.quantityError") : undefined}
        focusOnError={first === "quantity"}
        attempt={props.attempt}
        testID="compose-quantity"
      />
      <View style={styles.stack}>
        <Picker
          label={tb("compose.warranty")}
          value={terms.warranty}
          options={WARRANTIES.map((value) => ({ value, label: tb(`compose.warranties.${value}`) }))}
          open={warrantyOpen}
          onOpen={() => {
            setWarrantyOpen((was) => !was);
          }}
          onChoose={(value) => {
            setWarrantyOpen(false);
            onTerms({ ...terms, warranty: value });
          }}
          id="compose-warranty"
        />
        <Txt variant="sub">
          {terms.warranty === "required" ? tb("compose.warrantyRequired") : tb("compose.warrantyHint")}
        </Txt>
      </View>
      <View style={styles.stack}>
        <Txt variant="strong">{tb("compose.alternatives")}</Txt>
        <View accessibilityRole="radiogroup" accessibilityLabel={tb("compose.alternatives")}>
          <RadioRow
            label={tb("compose.alternativesYes")}
            checked={terms.alternatives}
            onPress={() => {
              onTerms({ ...terms, alternatives: true });
            }}
            testID="compose-alternatives-yes"
          />
          <RadioRow
            label={tb("compose.alternativesNo")}
            checked={!terms.alternatives}
            onPress={() => {
              onTerms({ ...terms, alternatives: false });
            }}
            testID="compose-alternatives-no"
          />
        </View>
      </View>
      <TextField
        label={tb("compose.description")}
        value={terms.description}
        onChange={(text) => {
          onTerms({ ...terms, description: text.slice(0, MOST_DESCRIPTION) });
        }}
        multiline
        maxLength={MOST_DESCRIPTION}
        autoCapitalize="sentences"
        hint={tb("compose.descriptionHint")}
        error={problems.includes("description") ? tb("compose.descriptionError") : undefined}
        focusOnError={first === "description"}
        attempt={props.attempt}
        testID="compose-description"
      />
      <TextField
        label={tb("compose.budget")}
        note={
          // "Ton budget reste privé." beside its field (T8), between the label and the field as F06.
          <View style={styles.private} testID="compose-budget-private">
            <Icon name="lock" color={color.forest} size={20} />
            <Txt variant="strong" tone="forest" style={styles.grow}>
              {tb("compose.budgetPrivate")}
            </Txt>
          </View>
        }
        value={shownBudget}
        onChange={(text) => {
          onTerms({ ...terms, budget: budgetEdited(shownBudget, text) });
        }}
        keyboardType="number-pad"
        suffix={CURRENCY}
        hint={budgetHint}
        hintWithError
        error={
          budgetProblem === "budget"
            ? tb("compose.budgetZero")
            : budgetProblem === "budgetWhole"
              ? tb("compose.budgetWhole", { currency: CURRENCY })
              : budgetProblem === "budgetTooBig"
                ? tb("compose.budgetTooBig", { amount: formatAmount(MOST_BUDGET) })
                : undefined
        }
        focusOnError={first === budgetProblem}
        attempt={props.attempt}
        testID="compose-budget"
      />
      <Photo photo={props.photo} onPick={props.onPhoto} onRetry={props.onRetryPhoto} onRemove={props.onRemovePhoto} />
    </Screen>
  );
}

/** What stopped the composer before its form: the product being read, a read that stopped, or the
 * product no longer in the catalog. */
export type ComposeStopped = { kind: "loading" } | { kind: "offline" } | { kind: "failed" } | { kind: "gone" };

/** B06 while its product is read, when the read stopped, or when the product is gone. */
export function ComposeWaiting({
  onBack,
  stopped,
  onRetry,
  onChangeProduct,
  edit,
  onChooseProduct,
  chosen,
}: {
  onBack: () => void;
  stopped: ComposeStopped;
  onRetry: () => void;
  /** "Changer de produit"; in an edit, "Voir ma recherche". */
  onChangeProduct: () => void;
  /** Part 4f: the edit's product being read, or gone. */
  edit?: boolean | undefined;
  /** Part 4g: in an edit whose product is gone, "Choisir un autre produit" (B05 inside the edit). */
  onChooseProduct?: (() => void) | undefined;
  /** Part 4g: the product gone is the one the buyer chose instead, not the request's. */
  chosen?: boolean | undefined;
}) {
  const goneTitle = !edit ? tb("compose.goneTitle") : chosen ? tb("edit.productGoneTitle") : tb("edit.goneTitle");
  const goneBody = !edit ? tb("compose.goneBody") : chosen ? tb("edit.productGoneBody") : tb("edit.goneBody");
  return (
    <Screen
      title={edit ? tb("edit.header") : tb("find.title")}
      onBack={onBack}
      backLabel={edit ? tb("edit.back") : tb("find.back")}
      dock={
        stopped.kind === "gone" ? (
          edit && onChooseProduct ? (
            <Button label={tb("edit.chooseProduct")} onPress={onChooseProduct} testID="edit-choose-product" />
          ) : (
            <Button
              label={edit ? tb("edit.see") : tb("compose.change")}
              onPress={onChangeProduct}
              testID={edit ? "edit-see" : "compose-change"}
            />
          )
        ) : undefined
      }
      tabbed={Boolean(edit)}
      testID="compose-waiting"
    >
      {edit ? null : <Txt variant="sub">{tb("compose.step")}</Txt>}
      {/* An edit that can't happen asks nothing: no "Modifie ta recherche" above its card. */}
      {edit && stopped.kind === "gone" ? null : (
        <Txt variant="title" accessibilityRole="header">
          {edit ? tb("edit.heading") : tb("compose.heading")}
        </Txt>
      )}
      {stopped.kind === "loading" ? (
        <Txt variant="sub" accessibilityLiveRegion="polite" testID="compose-loading">
          {edit ? tb("edit.loading") : tb("compose.loading")}
        </Txt>
      ) : stopped.kind === "gone" ? (
        <>
          <StatusCard icon="info" title={goneTitle} testID="compose-gone">
            <Txt>{goneBody}</Txt>
          </StatusCard>
          {edit && onChooseProduct ? (
            <Link label={tb("edit.see")} chevron onPress={onChangeProduct} testID="edit-see" />
          ) : null}
        </>
      ) : (
        <FailurePanel
          tone="stopped"
          icon={stopped.kind === "offline" ? "offline" : "warning"}
          title={stopped.kind === "offline" ? tb("find.familyOfflineTitle") : tb("compose.failedTitle")}
          retry={{ label: tb("find.retry"), onPress: onRetry, testID: "compose-retry" }}
          testID="compose-stopped"
        >
          {stopped.kind === "offline" ? tb("find.familyOfflineBody") : tb("compose.failedBody")}
        </FailurePanel>
      )}
      {/* A product chosen in the edit that couldn't be read: another can be chosen meanwhile. */}
      {edit && chosen && onChooseProduct && (stopped.kind === "offline" || stopped.kind === "failed") ? (
        <Link
          label={tb("edit.chooseProduct")}
          role="button"
          chevron
          onPress={onChooseProduct}
          testID="edit-choose-other"
        />
      ) : null}
    </Screen>
  );
}

export type ComposeResumeProps = {
  onBack: () => void;
  chosen: Chosen;
  terms: Terms;
  keptAt: string;
  /** The phone's time now, to write the kept time ("2 décembre à 10:05"). */
  now: string;
  onContinue: () => void;
  onDelete: () => void;
};

/** B06 · Brouillon enregistré (F07): the draft on this phone, which no shop sees. */
export function ComposeResume({ onBack, chosen, terms, keptAt, now, onContinue, onDelete }: ComposeResumeProps) {
  const budget = budgetWritten(terms.budget);
  const line = [
    ...(chosen.kind === "family" ? [tb("compose.allBrands")] : []),
    tb(`compose.conditions.${terms.condition}`),
    tb("compose.summaryQuantity", { count: terms.quantity || "1" }),
  ].join(" · ");
  return (
    <Screen
      title={tb("find.title")}
      onBack={onBack}
      backLabel={tb("find.back")}
      dock={
        <View style={styles.dock}>
          <Button label={tb("compose.continue")} onPress={onContinue} testID="compose-continue" />
          <Button kind="text" label={tb("compose.delete")} onPress={onDelete} testID="compose-delete" />
        </View>
      }
      testID="compose-resume"
    >
      <Txt variant="sub">{tb("compose.step")}</Txt>
      <Txt variant="title" accessibilityRole="header">
        {tb("compose.resume")}
      </Txt>
      <StatusCard icon="check" edge="confirmed" title={tb("compose.keptTitle")} testID="compose-kept">
        <Txt>{tb("compose.keptBody")}</Txt>
        <Txt
          variant="sub"
          accessibilityLabel={tb("compose.keptAt", { date: formatFullDateTime(new Date(keptAt)) })}
          testID="compose-kept-at"
        >
          {tb("compose.keptAt", { date: formatDateTime(new Date(keptAt), { now: new Date(now) }) })}
        </Txt>
      </StatusCard>
      <Card>
        <ProductHead product={chosen} />
      </Card>
      <Card testID="compose-summary">
        <Txt variant="sub">{line}</Txt>
        {budget ? (
          <Rows bare rows={[{ label: tb("compose.privateBudget"), value: budget, testID: "compose-summary-budget" }]} />
        ) : null}
        <Txt variant="sub" style={styles.ruled}>
          {tb("compose.noShop")}
        </Txt>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  grow: { flex: 1 },
  headRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  private: { flexDirection: "row", alignItems: "center", gap: 8 },
  photoBox: { minHeight: 200, alignItems: "center", justifyContent: "center", gap: 8, padding: 16 },
  dashed: {
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: hairline.card,
    borderRadius: radius.control,
    backgroundColor: color.cream,
  },
  ruled: { borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 12 },
  dock: { gap: 8 },
});
