// The files Espace Pro sends with an application (docs/plans/stage-1-app-pro-documents.md): the
// façade's photo card (handoff 1's F22 and F25) and a card for each document the server asked for,
// both as handoff 4's part 6 draws them (F01, F02, F04): the card's title beside the document's
// sign, its line, then its actions as text buttons across the card, the gallery's led by the photo's
// sign. A document is shown only by its kind and whether one is chosen, never its name or a preview
// (T14); a photo isn't shown either: the copy stays a file on its way to the server. What went wrong
// is said under the card, in words, and announced (T49); a file refused also puts the card on the
// critical edge (F01), one still to add doesn't (F02). A screen reader hears which card each action
// is on ("Remplacer, Pièce d'identité"), and hears it unavailable while the application is sent.
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { useAnnounceRefusal } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { color } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";

export type DocumentKind = "identity_document" | "branch_document";
export const DOCUMENT_KINDS: readonly DocumentKind[] = ["identity_document", "branch_document"];

/** What a card says went wrong: a file refused (on the phone or by the server), the camera not
 * allowed, the check still running, the file still needed for the submission, or an upload the
 * server no longer has (the file must be chosen again). */
export type AttachError = "type" | "size" | "unreadable" | "camera" | "slow" | "needed" | "again";

type GoesWith = "file" | "request" | "check";

type Actions = {
  /** Disabled while the application is being sent, or offline. */
  disabled?: boolean | undefined;
  error?: AttachError | null | undefined;
  /** The count of the form's tries, and whether this is the first item refused: the one said on each (ux §03). */
  attempt?: number | undefined;
  first?: boolean | undefined;
  testID: string;
};

export type PhotoCardProps = Actions & {
  /** The façade's photo for an application (the default), or a product's (Stage 1's proposal, F34:
   * "Photo du produit"). A proposal's reference photo is `src/screens/Proposals.tsx`'s own field. */
  of?: "facade" | "product" | undefined;
  /** Nothing yet; a photo chosen on this screen; the branch's photo already saved. */
  state: "none" | "chosen" | "saved";
  /** F25: Studio asked for a readable photo. */
  requested?: boolean | undefined;
  /** F25: there's one already, which stays in the history. */
  replace?: boolean | undefined;
  /** Where the chosen photo goes: with the application, with the items Studio asked for, or for one shop's own
   * check, which isn't the business's file. */
  goesWith?: GoesWith | undefined;
  onGallery: () => void;
  onCamera: () => void;
  onRemove: () => void;
};

/** A refused photo's words, where the page says them itself. */
export const photoErrorWords = (error: AttachError) => errorWords(error, "photo");

function errorWords(error: AttachError, of: "photo" | "document", goesWith?: GoesWith): string {
  if (error === "needed" && goesWith === "check")
    return tp(of === "photo" ? "attach.errors.photoMissing" : "attach.errors.documentMissing");
  if (error === "type") return tp(of === "photo" ? "attach.errors.photoType" : "attach.errors.documentType");
  if (error === "needed") return tp(of === "photo" ? "attach.errors.photoNeeded" : "attach.errors.documentNeeded");
  return tp(`attach.errors.${error}`);
}

function Problem({ error, words, attempt, first = true, testID }: Omit<Actions, "disabled"> & { words: string }) {
  useAnnounceRefusal(error, words, attempt ?? 0, first);
  if (!error) return null;
  return (
    <Txt variant="sub" tone="critical" accessibilityRole={first ? "alert" : undefined} testID={`${testID}-error`}>
      {words}
    </Txt>
  );
}

/** A photo's refusal under its field, said once (F12's and F14's reference photo); again by each save it stops
 * (`attempt`). */
export function PhotoProblem({
  error,
  attempt,
  testID,
}: {
  error: AttachError | null | undefined;
  attempt?: number;
  testID: string;
}) {
  return <Problem error={error} attempt={attempt} words={error ? errorWords(error, "photo") : ""} testID={testID} />;
}

function Title({ title }: { title: string }) {
  return (
    <View style={styles.inline}>
      <Icon name="document" color={color.ink} />
      <Txt variant="strong" style={styles.grow}>
        {title}
      </Txt>
    </View>
  );
}

/** A file the phone or the server refused: its card takes the critical edge (F01). One still to add,
 * a check still running or the camera not allowed say their words alone (F02). */
const REFUSED: readonly AttachError[] = ["type", "size", "unreadable", "again"];
const edgeOf = (error: AttachError | null | undefined) =>
  error && REFUSED.includes(error) ? styles.refused : undefined;

/** One of a card's actions, a text button across the card, named with its card for a screen reader. */
function CardAction(props: {
  label: string;
  of?: string | undefined;
  icon?: IconName | undefined;
  onPress: () => void;
  disabled: boolean;
  testID: string;
}) {
  return (
    <Button
      kind="text"
      label={props.label}
      spoken={props.of ? tp("attach.actionOn", { action: props.label, what: props.of }) : undefined}
      {...(props.icon ? { icon: props.icon } : {})}
      onPress={props.onPress}
      disabled={props.disabled}
      testID={props.testID}
    />
  );
}

/** A reference photo's action under its field (F12's and F14's), words in forest that act. */
export function AttachAction(props: {
  label: string;
  of?: string | undefined;
  onPress: () => void;
  disabled: boolean;
  testID: string;
}) {
  return (
    <Link
      role="button"
      label={props.label}
      accessibilityLabel={props.of ? tp("attach.actionOn", { action: props.label, what: props.of }) : undefined}
      onPress={props.onPress}
      disabled={props.disabled}
      style={styles.wide}
      testID={props.testID}
    />
  );
}

/** The façade's photo (F22, F25). */
export function PhotoCard(props: PhotoCardProps) {
  const disabled = Boolean(props.disabled);
  const product = props.of === "product";
  const title = tp(product ? "attach.productTitle" : "attach.photoTitle");
  const line =
    props.state === "chosen"
      ? tp(
          product
            ? "attach.productChosen"
            : props.goesWith === "check"
              ? "attach.photoReady"
              : props.goesWith === "request"
                ? "attach.photoChosenRequest"
                : "attach.photoChosen",
        )
      : product
        ? tp("attach.productNone")
        : props.requested && props.replace
          ? tp("attach.photoKept")
          : props.state === "saved"
            ? tp("attach.photoSaved")
            : tp("attach.photoNone");
  const add = tp(props.requested ? "attach.readable" : "attach.gallery");
  const error = props.error ? errorWords(props.error, "photo", props.goesWith) : "";
  return (
    <Card testID={props.testID} style={edgeOf(props.error)}>
      <Title title={title} />
      <Txt variant="sub" testID={`${props.testID}-line`}>
        {line}
      </Txt>
      {props.state === "chosen" ? (
        <>
          <CardAction
            icon="image"
            label={tp("attach.replace")}
            of={title}
            onPress={props.onGallery}
            disabled={disabled}
            testID={`${props.testID}-replace`}
          />
          <CardAction
            label={tp("attach.remove")}
            of={title}
            onPress={props.onRemove}
            disabled={disabled}
            testID={`${props.testID}-remove`}
          />
        </>
      ) : props.state === "saved" && !props.requested ? (
        <CardAction
          icon="image"
          label={tp("attach.replace")}
          of={title}
          onPress={props.onGallery}
          disabled={disabled}
          testID={`${props.testID}-replace`}
        />
      ) : (
        <>
          <CardAction
            icon="image"
            label={add}
            onPress={props.onGallery}
            disabled={disabled}
            testID={`${props.testID}-gallery`}
          />
          <CardAction
            label={tp("attach.camera")}
            onPress={props.onCamera}
            disabled={disabled}
            testID={`${props.testID}-camera`}
          />
        </>
      )}
      <Problem {...props} words={error} />
    </Card>
  );
}

export type DocumentCardProps = Actions & {
  kind: DocumentKind;
  chosen: boolean;
  goesWith?: GoesWith | undefined;
  onPick: () => void;
  onRemove: () => void;
};

/** A document the server asked for: "Pièce d'identité", "Justificatif de la boutique". */
export function DocumentCard(props: DocumentCardProps) {
  const disabled = Boolean(props.disabled);
  const title = tp(`attach.kind.${props.kind}`);
  const error = props.error ? errorWords(props.error, "document", props.goesWith) : "";
  const forCheck = props.goesWith === "check";
  return (
    <Card testID={props.testID} style={edgeOf(props.error)}>
      <Title title={title} />
      <Txt variant="sub" testID={`${props.testID}-line`}>
        {props.chosen
          ? tp(
              forCheck
                ? "attach.documentReady"
                : props.goesWith === "request"
                  ? "attach.documentChosenRequest"
                  : "attach.documentChosen",
            )
          : tp(forCheck ? "attach.documentKinds" : "attach.documentAsked")}
      </Txt>
      {props.chosen ? (
        <>
          <CardAction
            label={tp("attach.replace")}
            of={title}
            onPress={props.onPick}
            disabled={disabled}
            testID={`${props.testID}-replace`}
          />
          <CardAction
            label={tp("attach.remove")}
            of={title}
            onPress={props.onRemove}
            disabled={disabled}
            testID={`${props.testID}-remove`}
          />
        </>
      ) : (
        <CardAction
          label={tp("attach.documentAdd")}
          of={title}
          onPress={props.onPick}
          disabled={disabled}
          testID={`${props.testID}-add`}
        />
      )}
      <Problem {...props} words={error} />
    </Card>
  );
}

const styles = StyleSheet.create({
  inline: { flexDirection: "row", alignItems: "center", gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  // The edge a point thicker, its padding a point less: the card's words stay where they were.
  refused: { borderWidth: 2, borderColor: color.critical, padding: 15 },
  // An action its own 48-point target at the field's width: a link only as wide as its words broke
  // before its last word on the emulator.
  wide: { alignSelf: "stretch" },
});
