// B06 · Trouve-moi ça, the request's terms (spec §4, §5; ai §5.2, §7.3; cat §2.1, §8.1; T8, T14),
// on the first of its two pages (docs/plans/simple-publish.md; ADR-067):
// - Étape 1: the chosen product in two lines, with its labelled photo when the catalog has one
//   (T71), « Changer de produit » and, for a family, « Choisir un modèle précis »; what the family
//   requires and doesn't state; the quantity, the condition and « Budget total pour cette quantité »,
//   « Ton budget reste privé. »; « Ajouter une précision », and « Continuer ».
// - Précisions: the rest, for whoever wants it: the category's other questions, « Je ne sais pas »
//   until the buyer picks, which a family lets them make « Obligatoire »; the warranty; a similar
//   product; the buyer's description (FQ106) and private reference photo. Closed, one line says
//   which there are. What stops « Continuer » in there opens them.
// - Quantité modifiée: "Pour 2 articles au total. Le montant ne change pas automatiquement."
// - Montant invalide: the budget refused, its rule kept under it.
// - Photo à renvoyer: the photo not sent, the other fields kept, "Renvoyer cette photo".
// - Brouillon enregistré: "Reprends ta recherche", the draft kept on this phone and unseen by any
//   shop, "Continuer mon brouillon" or "Supprimer le brouillon".
// Also a guest (no photo: an upload needs an account), the product being read, a read that stopped,
// and a product no longer in the catalog. "Modifie ta recherche" (B08) is the same form.
// The flow (src/requests/ComposeFlow.tsx) holds every piece of state; these screens only draw it.
import { formatAmount, formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { StyleSheet, View } from "react-native";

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
import { precisionsLine, productLine } from "../requests/termWords.ts";
import { useFocusOnAttempt, type Focusable } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { CheckRow, Chip } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { shownReference, spokenReference } from "../ui/reference.ts";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { MediaHead, ProductLines } from "./Find.tsx";

/** The currency as the formatter writes it after an amount ("F CFA", T48). */
const CURRENCY = formatAmount(0).replace(/^0\s/u, "");
const WARRANTIES: readonly Warranty[] = ["not_needed", "preferred", "required"];

/** The product as B05's photo and head draw it. */
export const entryOf = (product: Pick<ComposeProduct, "kind" | "id" | "title" | "image">): BuyerEntry => ({
  kind: product.kind,
  id: product.id,
  title: product.title,
  attributes: [],
  required: [],
  ...(product.image ? { image: product.image } : {}),
});

/** The product's head: its badge above, then its title and brand line beside its photo (part 3's
 * F05, part 4's F12 and F24). */
export function ProductHead({
  product,
}: {
  product: Pick<ComposeProduct, "kind" | "id" | "title" | "image"> & { brand?: string | undefined };
}) {
  const line = product.kind === "family" ? tb("compose.allBrands") : product.brand;
  return (
    <View style={styles.stack}>
      <Badge label={product.kind === "family" ? tb("find.family") : tb("compose.model")} />
      <MediaHead photo={entryOf(product)}>
        <Txt variant="section">{product.title}</Txt>
        {line ? <Txt variant="sub">{line}</Txt> : null}
      </MediaHead>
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

/** A question answered by one of a few values, side by side: its title, then a chip for each. */
function Choices<Value extends string>({
  title,
  options,
  value,
  onPick,
  id,
  group,
}: {
  title: string;
  /** `id`: the end of a chip's test id when it isn't its value. */
  options: readonly { value: Value; label: string; id?: string }[];
  value: Value | undefined;
  onPick: (value: Value) => void;
  /** Each chip's test id is this, a hyphen and its value. */
  id: string;
  /** The group, for a refused question to take the focus. */
  group?: RefObject<Focusable | null> | undefined;
}) {
  return (
    <View style={styles.stack}>
      <Txt variant="strong">{title}</Txt>
      <View ref={group} accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.chips}>
        {options.map((one) => (
          <Chip
            key={one.value}
            role="radio"
            label={one.label}
            checked={value === one.value}
            onPress={() => {
              onPick(one.value);
            }}
            testID={`${id}-${one.id ?? one.value}`}
          />
        ))}
      </View>
    </View>
  );
}

/** One attribute the buyer answers: "Je ne sais pas" first, then its values (a number typed in
 * its unit), and once a value is picked, "Obligatoire" on a family (cat §8.1), which says what it
 * does once ticked. One the family requires without stating it (`needed`) has no "Je ne sais pas"
 * and is always required. */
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
  /** Left unanswered when "Continuer" was pressed, though needed. */
  unanswered: boolean;
  onTerms: (next: Terms) => void;
  /** The first refused field, which takes the focus. */
  first: boolean;
  attempt: number;
}) {
  const group = useRef<Focusable>(null);
  useFocusOnAttempt(attempt, first && unanswered, group);
  const answer = terms.answers[attribute.key];
  const answerWith = (value: string) => {
    const others = Object.fromEntries(Object.entries(terms.answers).filter(([key]) => key !== attribute.key));
    const answers =
      value === "" ? others : { ...others, [attribute.key]: { value, required: answer?.required ?? false } };
    onTerms({ ...terms, answers });
  };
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
        <Choices
          title={attribute.label}
          // "Je ne sais pas" is no answer at all (ai §5.2), never a value sent.
          options={needed ? values : [{ value: "", id: "unknown", label: tb("compose.dontKnow") }, ...values]}
          value={answer?.value ?? (needed ? undefined : "")}
          onPick={answerWith}
          id={`compose-open-${attribute.key}`}
          group={group}
        />
      ) : attribute.type === "number" ? (
        <TextField
          label={attribute.label}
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
      {answer?.required && requirable && !needed && !badNumber ? (
        <Txt variant="sub" testID={`compose-open-${attribute.key}-hint`}>
          {tb("compose.requiredHint")}
        </Txt>
      ) : null}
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
      <Txt variant="strong">{tb("compose.photo")}</Txt>
      {photo.kind === "guest" ? (
        <Txt variant="sub" testID="compose-photo-guest">
          {tb("compose.photoGuest")}
        </Txt>
      ) : held ? (
        <>
          {photo.kind === "sending" ? (
            <Txt variant="sub" accessibilityLiveRegion="polite" testID="compose-photo-sending">
              {tb("compose.photoSending")}
            </Txt>
          ) : photo.kind === "sent" ? (
            <View style={styles.private}>
              <Icon name="check" color={color.forest} />
              <Txt style={styles.grow} accessibilityLiveRegion="polite" testID="compose-photo-sent">
                {tb("compose.photoSent")}
              </Txt>
            </View>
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
  /** What stopped "Continuer", once tried; the first takes the focus (ux §03). */
  problems: readonly Problem[];
  /** How many times "Continuer" was pressed: the first refused field takes the focus each time. */
  attempt: number;
  photo: PhotoState;
  onPhoto: (source: "gallery" | "camera") => void;
  onRetryPhoto: () => void;
  onRemovePhoto: () => void;
  onChangeProduct: () => void;
  /** « Choisir un modèle précis »: a family's page, with its models. */
  onChooseModel: () => void;
  onNext: () => void;
  /** The precisions opened for the buyer: what they came back to change is there. */
  precise?: boolean | undefined;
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

/** What a photo asks of the buyer now, which the precisions open to show: one on its way, refused,
 * not sent or gone. One the server has is in the precisions' line. */
const photoWaits = (photo: PhotoState) =>
  photo.kind !== "guest" && photo.kind !== "sent" && !(photo.kind === "none" && photo.refusal === undefined);

/** B06 · Étape 1, Précisions, Quantité modifiée, Montant invalide and Photo à renvoyer; B08 · Modifier. */
export function ComposeForm(props: ComposeFormProps) {
  const { product, terms, onTerms, problems, attempt } = props;
  const requirable = mayRequire(product);
  const quantity = quantityOf(terms.quantity);
  const budget = budgetOf(terms.budget);
  const tried = problems.includes("attribute");
  // What the family requires and doesn't state is asked with the rest of the page; the category's
  // other questions are precisions.
  const needed = props.open.filter((one) => props.needed.includes(one.key));
  const others = props.open.filter((one) => !needed.includes(one));
  const badNeeded = tried ? badAttributes(needed, terms, props.needed)[0] : undefined;
  const badOther = tried ? badAttributes(others, terms)[0] : undefined;
  const budgetProblem = problems.find(
    (one): one is "budget" | "budgetWhole" | "budgetTooBig" =>
      one === "budget" || one === "budgetWhole" || one === "budgetTooBig",
  );
  // The first refused in the screen's order takes the focus.
  const first: "needed" | "quantity" | "budget" | "other" | null =
    badNeeded !== undefined
      ? "needed"
      : problems.includes("quantity")
        ? "quantity"
        : budgetProblem
          ? "budget"
          : badOther !== undefined
            ? "other"
            : null;
  // The precisions, closed until asked for; what stops « Continuer » in them, a photo that asks
  // something, or a way back to change one opens them, and they stay open. `asked` counts the
  // presses, for the reader's focus.
  const [precise, setPrecise] = useState(false);
  const [asked, setAsked] = useState(0);
  if (!precise && (props.precise === true || badOther !== undefined || photoWaits(props.photo))) setPrecise(true);
  const precisions = precisionsLine(product, props.open, terms);
  // "Pour 2 articles au total." for several; none for one, which the label says, nor for a count
  // that can't be one.
  const forLine =
    quantity !== null && quantity > 1 && quantity <= MOST_QUANTITY
      ? tb("compose.budgetFor", { count: countText(quantity) })
      : undefined;
  const unchanged =
    quantity !== null && quantity >= 1 && budget !== null && terms.quantity !== terms.budgetFor
      ? tb("compose.budgetUnchanged")
      : undefined;
  const budgetHint =
    budgetProblem === "budget" || budgetProblem === "budgetTooBig"
      ? tb("compose.budgetWhole", { currency: CURRENCY })
      : [forLine, unchanged].filter(Boolean).join(" ") || undefined;
  const shownBudget = budgetGrouped(terms.budget);
  const edit = props.edit;
  const question = (attribute: SchemaAttribute, isNeeded: boolean) => (
    <OpenAttribute
      key={attribute.key}
      attribute={attribute}
      terms={terms}
      requirable={requirable}
      needed={isNeeded}
      unanswered={isNeeded && tried && terms.answers[attribute.key] === undefined}
      onTerms={onTerms}
      first={isNeeded ? attribute.key === badNeeded : first === "other" && attribute.key === badOther}
      attempt={attempt}
    />
  );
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
        <ProductLines entry={entryOf(product)} line={productLine(product)} />
        {/* In the edit too (part 4g): B05 inside the edit, nothing of Trouve-moi ça's draft. */}
        <View>
          <Link label={tb("compose.change")} role="button" onPress={props.onChangeProduct} testID="compose-change" />
          {product.kind === "family" ? (
            <Link
              label={tb("compose.chooseModel")}
              role="button"
              onPress={props.onChooseModel}
              testID="compose-choose-model"
            />
          ) : null}
        </View>
      </Card>
      {needed.map((one) => question(one, true))}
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
        attempt={attempt}
        testID="compose-quantity"
      />
      <Choices
        title={tb("compose.condition")}
        options={conditionsOf(product).map((one) => ({ value: one, label: tb(`compose.conditions.${one}`) }))}
        value={terms.condition}
        onPick={(condition) => {
          onTerms({ ...terms, condition });
        }}
        id="compose-condition"
      />
      {/* The budget with its lock (T8): the buyer's alone, on every page that shows it. */}
      <View style={styles.stack} testID="compose-budget-private">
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
          focusOnError={first === "budget"}
          attempt={attempt}
          testID="compose-budget"
        />
        <View style={styles.private}>
          <Icon name="lock" color={color.ink} size={18} />
          <Txt variant="sub" style={styles.grow}>
            {tb("compose.budgetPrivate")}
          </Txt>
        </View>
      </View>
      {precise ? (
        <Precisions
          asked={asked}
          terms={terms}
          onTerms={onTerms}
          attributes={others.map((one) => question(one, false))}
          photo={
            <Photo
              photo={props.photo}
              onPick={props.onPhoto}
              onRetry={props.onRetryPhoto}
              onRemove={props.onRemovePhoto}
            />
          }
        />
      ) : (
        <View style={styles.stack} testID="compose-precisions-line">
          {precisions === "" ? null : <Txt testID="compose-precisions-said">{precisions}</Txt>}
          <Button
            kind="secondary"
            {...(precisions === "" ? { icon: "plus" as const } : {})}
            label={tb(precisions === "" ? "compose.precisions.add" : "compose.precisions.change")}
            expanded={false}
            onPress={() => {
              setPrecise(true);
              setAsked((was) => was + 1);
            }}
            testID="compose-precise"
          />
          {precisions === "" ? <Txt variant="sub">{tb("compose.precisions.hint")}</Txt> : null}
        </View>
      )}
    </Screen>
  );
}

/** The optional part, opened: the category's other questions, the warranty, a similar product, the
 * description and the photo. The reader's focus goes to its title when the buyer opened it. */
function Precisions({
  asked,
  terms,
  onTerms,
  attributes,
  photo,
}: {
  /** How many times the buyer asked for it; none when a refused field or a photo opened it. */
  asked: number;
  terms: Terms;
  onTerms: (next: Terms) => void;
  attributes: ReactNode;
  photo: ReactNode;
}) {
  const title = useRef<Focusable>(null);
  useFocusOnAttempt(asked, true, title);
  return (
    <View style={styles.precisions} testID="compose-precisions">
      <View ref={title} accessible accessibilityRole="header" accessibilityLabel={tb("compose.precisions.title")}>
        <Txt variant="section">{tb("compose.precisions.title")}</Txt>
      </View>
      {attributes}
      <Choices
        title={tb("compose.warranty")}
        options={WARRANTIES.map((one) => ({ value: one, label: tb(`compose.warranties.${one}`) }))}
        value={terms.warranty}
        onPick={(warranty) => {
          onTerms({ ...terms, warranty });
        }}
        id="compose-warranty"
      />
      <CheckRow
        label={tb("compose.similar")}
        checked={terms.alternatives}
        onPress={() => {
          onTerms({ ...terms, alternatives: !terms.alternatives });
        }}
        testID="compose-alternatives"
      />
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
        testID="compose-description"
      />
      {photo}
    </View>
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

/** B06 · Brouillon enregistré: the draft on this phone, which no shop sees. */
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
      <Txt variant="title" accessibilityRole="header">
        {tb("compose.resume")}
      </Txt>
      <Card testID="compose-summary">
        <ProductLines entry={entryOf(chosen)} line={line} />
        {budget ? (
          <Rows bare rows={[{ label: tb("compose.privateBudget"), value: budget, testID: "compose-summary-budget" }]} />
        ) : null}
      </Card>
      <Txt>{tb("compose.noShop")}</Txt>
      <Txt
        variant="sub"
        accessibilityLabel={tb("compose.keptAt", { date: formatFullDateTime(new Date(keptAt)) })}
        testID="compose-kept-at"
      >
        {tb("compose.keptAt", { date: formatDateTime(new Date(keptAt), { now: new Date(now) }) })}
      </Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  grow: { flex: 1 },
  centred: { textAlign: "center" },
  private: { flexDirection: "row", alignItems: "center", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  precisions: { gap: 20, borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 16 },
  fixed: { gap: 4, paddingVertical: 8, borderTopWidth: 1, borderTopColor: hairline.row },
  fixedHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  fixedHeadStacked: { flexDirection: "column", alignItems: "flex-start", gap: 4 },
  dock: { gap: 8 },
});
