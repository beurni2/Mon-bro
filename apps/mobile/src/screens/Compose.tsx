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
// Since `app/st2a-frames-buyer` the form follows handoff 4's part 3 (F05 to F11, drawn for those
// states) and part 4's F21 (B08 / Modifier), which redraw it for every state: each question in its
// own card (a preference, État, Garantie minimale, the alternatives), what the product fixes with its
// lock and « Fixée par le produit », a required number before the rest, the budget in the private
// card « Visible uniquement par toi », and « Réessayer » an outlined button in a neutral notice.
// The flow (src/requests/ComposeFlow.tsx) holds every piece of state; these screens only draw it.
import { formatAmount, formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { useEffect, useRef } from "react";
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
import { Badge, Card, FailurePanel, Notice, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { CheckRow, RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { shownReference, spokenReference } from "../ui/reference.ts";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { MediaHead } from "./Find.tsx";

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

/** The product's head: its badge above, then its title and brand line beside its photo (part 3's
 * F05, part 4's F12 and F24). `badgeInHead`: the badge over the title, beside the photo, as B07's
 * preview draws it under the card's own badge (part 3's F22 to F24). */
export function ProductHead({
  product,
  badgeInHead = false,
}: {
  product: Pick<ComposeProduct, "kind" | "id" | "title" | "image"> & { brand?: string | undefined };
  badgeInHead?: boolean;
}) {
  const line = product.kind === "family" ? tb("compose.allBrands") : product.brand;
  const badge = <Badge label={product.kind === "family" ? tb("find.family") : tb("compose.model")} />;
  const head = (
    <MediaHead photo={entryOf(product)}>
      {badgeInHead ? badge : null}
      <Txt variant="section">{product.title}</Txt>
      {line ? <Txt variant="sub">{line}</Txt> : null}
    </MediaHead>
  );
  if (badgeInHead) return head;
  return (
    <View style={styles.stack}>
      {badge}
      {head}
    </View>
  );
}

/** One value the product fixes (part 3's F05, F07): its label, « Fixée par le produit » at the
 * row's end, the value under it with the lock. Heard as one: "Taille d'écran, 43 pouces · fixée par
 * le produit". */
export function FixedValue({ label, value, testID }: { label: string; value: string; testID: string }) {
  // At large text for the screen the tag goes under its label, as `Rows` stacks a value: beside the
  // tag a catalog's one-word label would break mid-word (T51).
  const stacked = useStacked();
  return (
    <View
      style={styles.fixed}
      accessible
      accessibilityLabel={`${label}, ${tb("compose.fixed", { value })}`}
      testID={testID}
    >
      <View style={stacked ? styles.fixedHeadStacked : styles.fixedHead} testID={`${testID}-head`}>
        <Txt variant="strong" style={stacked ? undefined : styles.grow}>
          {label}
        </Txt>
        <Badge label={tb("compose.fixedTag")} />
      </View>
      <View style={styles.private}>
        <Icon name="lock" color={color.ink} size={18} />
        <Txt style={styles.grow}>{value}</Txt>
      </View>
    </View>
  );
}

/** "Tes caractéristiques": what the product fixes, which the buyer doesn't answer. Each value with
 * its lock and « Fixée par le produit »: a family's « Marque · Toutes marques » as a row first (in
 * the edit after the values, `brandLast`, as part 4's F21 draws it), then its numbers and choices,
 * then its features ticked "· obligatoire" and held (part 3's F06 to F09); a model's every stated
 * value, its brand first (F05). */
function Features({ product, brandLast = false }: { product: ComposeProduct; brandLast?: boolean }) {
  const fixed = fixedOf(product);
  const family = product.kind === "family";
  const ticked = family ? fixed.filter((one) => one.type === "boolean" && one.value === true) : [];
  const values = fixed
    .filter((one) => !ticked.includes(one))
    .map((one) => ({ label: one.label, value: one.display, testID: `compose-fixed-${one.key}` }));
  const brandValue = family
    ? null
    : product.brand
      ? { label: tb("compose.brand"), value: product.brand, testID: "compose-brand" }
      : null;
  const shown = brandValue ? [brandValue, ...values] : values;
  const allBrands = (
    <Rows rows={[{ label: tb("compose.brand"), value: tb("compose.allBrands"), testID: "compose-brand" }]} bare />
  );
  return (
    <Card testID="compose-features">
      <Txt variant="section" accessibilityRole="header">
        {tb("compose.features")}
      </Txt>
      {family && !brandLast ? allBrands : null}
      {shown.map((one) => (
        <FixedValue key={one.testID} {...one} />
      ))}
      {family && brandLast ? allBrands : null}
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
  // A question with values is a card of its own, its title the question (part 3's F05); a number
  // keeps its field, with its unit (F06).
  const Frame = values ? Card : View;
  return (
    <Frame style={values ? undefined : styles.stack} testID={`compose-open-${attribute.key}`}>
      {values ? (
        <>
          <Txt variant="section" accessibilityRole="header">
            {title}
          </Txt>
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
    </Frame>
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
            accessibilityLabel={`${tb("compose.photoBox")}, ${tb("find.photoNone")}`}
            testID="compose-photo-box"
          >
            <Icon name="image" color={color.ink} size={28} />
            <Txt variant="fine" tone="ink">
              {tb("compose.photoBox")}
            </Txt>
            {/* The buyer's photo is never drawn here: only its labelled place (part 3's F07, F08). */}
            <Txt variant="fine">{tb("find.photoNone")}</Txt>
          </View>
          <Txt variant="sub">{tb("compose.photoHint")}</Txt>
          {photo.kind === "sending" ? (
            <Txt variant="sub" accessibilityLiveRegion="polite" testID="compose-photo-sending">
              {tb("compose.photoSending")}
            </Txt>
          ) : photo.kind === "sent" ? (
            <Txt accessibilityLiveRegion="polite" testID="compose-photo-sent">
              {tb("compose.photoSent")}
            </Txt>
          ) : photo.kind === "checking" ? (
            <>
              <View accessibilityLiveRegion="polite">
                <Notice icon="clock" testID="compose-photo-checking">
                  {tb("compose.photoErrors.slow")}
                </Notice>
              </View>
              <Button
                kind="secondary"
                icon="refresh"
                label={tb("find.retry")}
                onPress={onRetry}
                testID="compose-photo-retry"
              />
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
                icon="refresh"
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
  edit?:
    | {
        /** Nothing differs from the request as published: « Vérifier mes modifications » waits,
         * « Tu n’as rien modifié. » above it (handoff 4's part 4 F21). */
        nothing: boolean;
        /** « Recherche RCH7-K4TX · version 1 » under the intro (F21). */
        reference?: string | undefined;
        revision?: number | undefined;
      }
    | undefined;
};

/** B06 · Étape 1, Quantité modifiée, Montant invalide and Photo à renvoyer; B08 · Modifier. */
export function ComposeForm(props: ComposeFormProps) {
  const { product, terms, onTerms, problems } = props;
  const requirable = mayRequire(product);
  const conditions = conditionsOf(product);
  const quantity = quantityOf(terms.quantity);
  const budget = budgetOf(terms.budget);
  const tried = problems.includes("attribute");
  // What the family requires and doesn't state is asked first (F06's size); the other questions
  // follow what the product fixes, in the schema's order. The first refused takes the focus in that
  // order, as the screen draws them.
  const neededFirst = props.open.filter((one) => props.needed.includes(one.key));
  const others = props.open.filter((one) => !neededFirst.includes(one));
  const firstBad = badAttributes([...neededFirst, ...others], terms, props.needed)[0];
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
              <Txt variant="sub" style={styles.centred} accessibilityLiveRegion="polite" testID="edit-nothing">
                {tb("edit.nothing")}
              </Txt>
            ) : null}
            <Button
              label={tb("edit.next")}
              onPress={props.onNext}
              // Held while nothing changed (F21); a photo still checked would be lost from the edit:
              // it waits for the server's word.
              disabled={edit.nothing || props.photo.kind === "sending" || props.photo.kind === "checking"}
              // Why it waits, for a screen reader that lands on it before the line above.
              {...(edit.nothing ? { hint: tb("edit.nothing") } : {})}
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
      {edit?.reference !== undefined && edit.revision !== undefined ? (
        <Txt
          variant="sub"
          accessibilityLabel={tb("mine.referenceVersion", {
            reference: spokenReference(edit.reference),
            revision: String(edit.revision),
          })}
          testID="edit-reference"
        >
          {tb("mine.referenceVersion", { reference: shownReference(edit.reference), revision: String(edit.revision) })}
        </Txt>
      ) : null}
      <Card testID="compose-product">
        <ProductHead product={product} />
        {/* In the edit too (part 4g): B05 inside the edit, nothing of Trouve-moi ça's draft. Centred
            in the card, as part 3's F05 and part 4's F21 draw it. */}
        <Button kind="text" label={tb("compose.change")} onPress={props.onChangeProduct} testID="compose-change" />
      </Card>
      {/* A number the family requires and doesn't state comes first, before what it fixes (F06). */}
      {neededFirst.map((attribute) => (
        <OpenAttribute
          key={attribute.key}
          attribute={attribute}
          terms={terms}
          requirable={requirable}
          needed
          unanswered={tried && terms.answers[attribute.key] === undefined}
          onTerms={onTerms}
          first={first === "attribute" && attribute.key === firstBad}
          attempt={props.attempt}
        />
      ))}
      <Features product={product} brandLast={Boolean(edit)} />
      {others.map((attribute) => (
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
      <Card testID="compose-condition">
        <Txt variant="section" accessibilityRole="header">
          {tb("compose.condition")}
        </Txt>
        <View accessibilityRole="radiogroup" accessibilityLabel={tb("compose.condition")}>
          {conditions.map((one) => (
            <RadioRow
              key={one}
              label={tb(`compose.conditions.${one}`)}
              checked={terms.condition === one}
              onPress={() => {
                onTerms({ ...terms, condition: one });
              }}
              testID={`compose-condition-${one}`}
            />
          ))}
        </View>
      </Card>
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
      <Card testID="compose-warranty">
        <Txt variant="section" accessibilityRole="header">
          {tb("compose.warranty")}
        </Txt>
        <View accessibilityRole="radiogroup" accessibilityLabel={tb("compose.warranty")}>
          {WARRANTIES.map((value) => (
            <RadioRow
              key={value}
              label={tb(`compose.warranties.${value}`)}
              checked={terms.warranty === value}
              onPress={() => {
                onTerms({ ...terms, warranty: value });
              }}
              testID={`compose-warranty-${value}`}
            />
          ))}
        </View>
        <Txt variant="sub">
          {terms.warranty === "required" ? tb("compose.warrantyRequired") : tb("compose.warrantyHint")}
        </Txt>
      </Card>
      <Card testID="compose-alternatives">
        <Txt variant="section" accessibilityRole="header">
          {tb("compose.alternatives")}
        </Txt>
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
      </Card>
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
      {/* The budget in its private card (T8), as B07 and B09 show it: « Visible uniquement par toi »,
          the field, what it covers and « Ton budget reste privé. » (part 3's F05, part 4's F21). */}
      <View style={styles.privateCard} testID="compose-budget-private">
        <View style={styles.private}>
          <Icon name="lock" color={color.ink} />
          <Txt variant="strong" accessibilityRole="header" style={styles.grow}>
            {tb("publish.onlyYou")}
          </Txt>
        </View>
        <TextField
          label={tb("compose.budget")}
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
        <Txt variant="sub">{tb("compose.budgetPrivate")}</Txt>
      </View>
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
  product,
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
  /** In an edit whose request's product is gone, that product, under the notice (handoff 4's
   * part 4 F33). */
  product?: Parameters<typeof ProductHead>[0]["product"] | undefined;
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
            // « Voir ma recherche » under « Choisir un autre produit » (F33).
            <View style={styles.stack}>
              <Button label={tb("edit.chooseProduct")} onPress={onChooseProduct} testID="edit-choose-product" />
              <Button kind="text" label={tb("edit.see")} onPress={onChangeProduct} testID="edit-see" />
            </View>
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
          {edit && product ? (
            <Card testID="edit-gone-product">
              <ProductHead product={product} />
            </Card>
          ) : null}
        </>
      ) : (
        <FailurePanel
          tone="stopped"
          icon={stopped.kind === "offline" ? "offline" : "warning"}
          title={stopped.kind === "offline" ? tb("find.familyOfflineTitle") : tb("compose.failedTitle")}
          retry={{ label: tb("find.retry"), onPress: onRetry, testID: "compose-retry" }}
          look="notice"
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
  centred: { textAlign: "center" },
  private: { flexDirection: "row", alignItems: "center", gap: 8 },
  // « Visible uniquement par toi » around the budget (Publish.tsx's `PrivateBudget`).
  privateCard: {
    borderWidth: 1,
    borderColor: color.forest,
    borderRadius: radius.card,
    backgroundColor: color.surface,
    padding: 16,
    gap: 8,
  },
  fixed: { gap: 4, paddingVertical: 8, borderTopWidth: 1, borderTopColor: hairline.row },
  fixedHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  fixedHeadStacked: { flexDirection: "column", alignItems: "flex-start", gap: 4 },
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
