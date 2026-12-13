// The files Espace Pro sends with an application (docs/plans/stage-1-app-pro-documents.md): the
// façade's photo card, as handoff 1's F22 and F25 draw it ("Photo de la façade", its line, then
// "Remplacer" or "Ajouter une photo lisible"), and a card for each document the server asked for,
// built from the same components (no frame yet: the next handoff's). A document is shown only by
// its kind and whether one is chosen, never its name or a preview (T14); a photo isn't shown either:
// the copy stays a file on its way to the server. What went wrong is said under the card, in words,
// and announced (T49). Each action is a button in words; a screen reader hears which card it acts on
// ("Remplacer, Pièce d'identité"), and hears it unavailable while the application is sent.
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Card } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { color, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";

export type DocumentKind = "identity_document" | "branch_document";
export const DOCUMENT_KINDS: readonly DocumentKind[] = ["identity_document", "branch_document"];

/** What a card says went wrong: a file refused (on the phone or by the server), the camera not
 * allowed, the check still running, the file still needed for the submission, or an upload the
 * server no longer has (the file must be chosen again). */
export type AttachError = "type" | "size" | "unreadable" | "camera" | "slow" | "needed" | "again";

type Actions = {
  /** Disabled while the application is being sent, or offline. */
  disabled?: boolean | undefined;
  error?: AttachError | null | undefined;
  testID: string;
};

export type PhotoCardProps = Actions & {
  /** The façade's photo for an application (the default), a product's (Stage 1's proposal, F34:
   * "Photo du produit"), or a proposal's reference photo, private evidence for the catalog team
   * (M07 / Produit proposé F12, Informations demandées F14; T71). */
  of?: "facade" | "product" | "evidence" | undefined;
  /** F14's words for the evidence card's action: "Joindre une preuve privée". */
  join?: boolean | undefined;
  /** Nothing yet; a photo chosen on this screen; the branch's photo already saved. */
  state: "none" | "chosen" | "saved";
  /** F25: Studio asked for a readable photo; the one before stays in the history. */
  requested?: boolean | undefined;
  /** Where the chosen photo goes: with the application, or with the items Studio asked for. */
  goesWith?: "file" | "request" | undefined;
  onGallery: () => void;
  onCamera: () => void;
  onRemove: () => void;
};

function errorWords(error: AttachError, of: "photo" | "document"): string {
  if (error === "type") return tp(of === "photo" ? "attach.errors.photoType" : "attach.errors.documentType");
  if (error === "needed") return tp(of === "photo" ? "attach.errors.photoNeeded" : "attach.errors.documentNeeded");
  return tp(`attach.errors.${error}`);
}

function Problem({ error, words, testID }: { error: AttachError | null | undefined; words: string; testID: string }) {
  useAnnounce(error ?? null, error ? words : undefined);
  if (!error) return null;
  return (
    <Txt variant="sub" tone="critical" accessibilityRole="alert" testID={`${testID}-error`}>
      {words}
    </Txt>
  );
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

/** One of a card's actions: words in forest that act, named with their card for a screen reader. */
function Action(props: {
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
  const evidence = props.of === "evidence";
  const title = tp(evidence ? "attach.evidenceTitle" : product ? "attach.productTitle" : "attach.photoTitle");
  const line =
    props.state === "chosen"
      ? tp(
          evidence
            ? "attach.evidenceChosen"
            : product
              ? "attach.productChosen"
              : props.goesWith === "request"
                ? "attach.photoChosenRequest"
                : "attach.photoChosen",
        )
      : evidence
        ? tp("attach.evidenceNone")
        : product
          ? tp("attach.productNone")
          : props.requested
            ? tp("attach.photoKept")
            : props.state === "saved"
              ? tp("attach.photoSaved")
              : tp("attach.photoNone");
  const add = evidence
    ? tp(props.join ? "attach.evidenceJoin" : "attach.evidenceAdd")
    : tp(props.requested ? "attach.readable" : "attach.gallery");
  const error = props.error ? errorWords(props.error, "photo") : "";
  return (
    <Card testID={props.testID}>
      <Title title={title} />
      <Txt variant="sub" testID={`${props.testID}-line`}>
        {line}
      </Txt>
      {props.state === "chosen" ? (
        <View style={styles.links}>
          <Action
            label={tp("attach.replace")}
            of={title}
            onPress={props.onGallery}
            disabled={disabled}
            testID={`${props.testID}-replace`}
          />
          <Action
            label={tp("attach.remove")}
            of={title}
            onPress={props.onRemove}
            disabled={disabled}
            testID={`${props.testID}-remove`}
          />
        </View>
      ) : props.state === "saved" && !props.requested ? (
        <Action
          label={tp("attach.replace")}
          of={title}
          onPress={props.onGallery}
          disabled={disabled}
          testID={`${props.testID}-replace`}
        />
      ) : (
        <View style={styles.links}>
          <Action label={add} onPress={props.onGallery} disabled={disabled} testID={`${props.testID}-gallery`} />
          <Action
            label={tp("attach.camera")}
            onPress={props.onCamera}
            disabled={disabled}
            testID={`${props.testID}-camera`}
          />
        </View>
      )}
      <Problem error={props.error} words={error} testID={props.testID} />
    </Card>
  );
}

export type DocumentCardProps = Actions & {
  kind: DocumentKind;
  chosen: boolean;
  goesWith?: "file" | "request" | undefined;
  onPick: () => void;
  onRemove: () => void;
};

/** A document the server asked for: "Pièce d'identité", "Justificatif de la boutique". */
export function DocumentCard(props: DocumentCardProps) {
  const disabled = Boolean(props.disabled);
  const title = tp(`attach.kind.${props.kind}`);
  const error = props.error ? errorWords(props.error, "document") : "";
  return (
    <Card testID={props.testID}>
      <Title title={title} />
      <Txt variant="sub" testID={`${props.testID}-line`}>
        {props.chosen
          ? tp(props.goesWith === "request" ? "attach.documentChosenRequest" : "attach.documentChosen")
          : tp("attach.documentAsked")}
      </Txt>
      {props.chosen ? (
        <View style={styles.links}>
          <Action
            label={tp("attach.replace")}
            of={title}
            onPress={props.onPick}
            disabled={disabled}
            testID={`${props.testID}-replace`}
          />
          <Action
            label={tp("attach.remove")}
            of={title}
            onPress={props.onRemove}
            disabled={disabled}
            testID={`${props.testID}-remove`}
          />
        </View>
      ) : (
        <Action
          label={tp("attach.documentAdd")}
          of={title}
          onPress={props.onPick}
          disabled={disabled}
          testID={`${props.testID}-add`}
        />
      )}
      <Problem error={props.error} words={error} testID={props.testID} />
    </Card>
  );
}

const styles = StyleSheet.create({
  inline: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: touch },
  grow: { flex: 1, minWidth: 0 },
  links: { alignSelf: "stretch" },
  // Each action its own 48-point target at the card's width: a link only as wide as its words broke
  // before its last word on the emulator.
  wide: { alignSelf: "stretch" },
});
