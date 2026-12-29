// M07 · What Mes produits, the catalog's search and a product's own page (src/screens/MyProducts.tsx) share with the rest
// of Espace Pro (cat §4, §5; T71):
// - a catalog photo with its kind, or the labelled placeholder (FQ56), and a product's head beside it;
// - the shop's proposals, after its products (F02's pending card);
// - F10 · pausing a product, resuming it or taking it away.
// What's drawn comes from the flows (src/pro/ProductsFlow.tsx, src/pro/ProposalsFlow.tsx).
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Card, Notice } from "../ui/Card.tsx";
import { CatalogPhoto, HeadLayout, type PhotoSize } from "../ui/CatalogPhoto.tsx";
import type { ProductPhotosWords } from "../ui/CatalogPhotos.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { Dock } from "./Pro.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

/** A photo of the product itself, or of its family (cat §4). */
export type PhotoKind = "exact" | "representative";

/** A catalog photo as a card shows it, or none for the labelled placeholder (FQ56). */
export type PhotoView = { kind: PhotoKind; alt: string; url: string; shape?: number | undefined } | null;

/** One of a product's photos on its own page, with its copy across the page and its large one. */
export type LargePhotoView = NonNullable<PhotoView> & { card?: string | undefined; large: string };

/** A catalog variant as a card shows it. */
/** `named`: the title with its card line, which tells apart variants sharing a title (to a screen
 * reader too: "Polo en coton, Taille M · coton"). */
export type CardView = {
  id: string;
  title: string;
  line: string;
  named: string;
  photo: PhotoView;
};

/** Up to this many products a list is read at a glance: nothing to look through it with. */
export const LONG = 10;

/** What a reader hears for a catalog photo: what it shows, and « représentative » when it's of the product's like. */
export const heardOf = ({ alt, kind }: NonNullable<PhotoView>) =>
  [alt.trim(), tp(`products.photoHeard.${kind}`)].filter(Boolean).join(". ");
/** « représentative » on such a photo; nothing on one of the product itself (T71; ADR-091). */
export const photoLabel = ({ kind }: NonNullable<PhotoView>) =>
  kind === "representative" ? tp("products.photoLike") : null;

/** The catalog photo with its kind (T71), as handoff 4's part 6 draws it (src/ui/CatalogPhoto.tsx, the
 * buyer's too), or « Pas de photo »: `small` in a card's head, `wide` across the card. `quiet`: in a card read as one. */
export function ProductPhoto({ photo, size, quiet = false }: { photo: PhotoView; size: PhotoSize; quiet?: boolean }) {
  const drawn = (
    <CatalogPhoto
      photo={photo ? { uri: photo.url, shape: photo.shape, spoken: heardOf(photo) } : null}
      words={{
        kind: photo ? photoLabel(photo) : null,
        none: tp("products.photoNone"),
        failed: tp("products.photoFailed"),
      }}
      size={size}
    />
  );
  return quiet ? (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {drawn}
    </View>
  ) : (
    drawn
  );
}

/** The words of a product's photos on its own page. */
export const photosWords = (): ProductPhotosWords => ({
  one: tp("products.photoOne"),
  nth: (n, total) => tp("products.photoNth", { n, total }),
  all: (total) => tp("products.photoAll", { total }),
  next: tp("products.photoNext"),
  hint: tp("leads.photoHint"),
  larger: tp("leads.photoLarger"),
  whole: tp("leads.photoWhole"),
  loading: tp("loading"),
  failed: tp("products.photoFailed"),
  retry: tp("stopped.retry"),
  close: tp("leads.photoClose"),
});

/** A shop's reference photo for a proposal (F02's pending card, F12): private evidence for the
 * catalog team (T71), never shown as the product's photo, so its labelled placeholder stands for it. */
export function EvidencePhoto() {
  return (
    <View style={styles.evidence} accessible accessibilityLabel={tp("proposals.pending.photoSpoken")}>
      <Icon name="image" color={color.secondary} size={28} />
      <Txt variant="fine" style={styles.centred}>
        {tp("proposals.pending.photo")}
      </Txt>
    </View>
  );
}

/** A card's head: the title and its line beside the photo, their tops aligned, or above it when the
 * text is large for the screen (`HeadLayout`). */
export function CardHead({ card }: { card: CardView }) {
  return (
    <HeadLayout testID={`products-head-${card.id}`} photo={(size) => <ProductPhoto photo={card.photo} size={size} />}>
      <HeadWords card={card} />
    </HeadLayout>
  );
}

function HeadWords({ card }: { card: CardView }) {
  return (
    <>
      <Txt variant="section">{card.title}</Txt>
      {card.line ? <Txt variant="sub">{card.line}</Txt> : null}
    </>
  );
}

/** The same head on a request's or an offer's page (docs/plans/simple-answer.md): the photo only when
 * the catalog has one, with its label (T71); the name alone otherwise, never an empty frame. */
export function PlainHead({ card }: { card: CardView }) {
  if (card.photo) return <CardHead card={card} />;
  return (
    <View style={styles.named} testID={`products-head-${card.id}`}>
      <Txt variant="section">{card.title}</Txt>
      {card.line ? <Txt variant="sub">{card.line}</Txt> : null}
    </View>
  );
}

/** A proposal, as F02 lists it after the registrations. */
export type PendingView = {
  id: string;
  title: string;
  line: string;
  status: string;
  /** Studio answered it, and it isn't among the shop's products. */
  answered: boolean;
};

/** F02's pending card: what the shop proposed, where it stands, and the way to follow it, or to its
 * answer. */
export function PendingCard({ view, onFollow }: { view: PendingView; onFollow: () => void }) {
  const named = view.line ? tp("products.named", { title: view.title, line: view.line }) : view.title;
  return (
    <Card testID={`products-pending-${view.id}`}>
      <View testID={`products-head-${view.id}`}>
        <Txt variant="section">{view.title}</Txt>
        {view.line ? <Txt variant="sub">{view.line}</Txt> : null}
      </View>
      <Txt variant="strong" testID={`products-pending-status-${view.id}`}>
        {view.status}
      </Txt>
      <Link
        label={tp(view.answered ? "proposals.pending.see" : "proposals.pending.follow")}
        accessibilityLabel={tp(view.answered ? "proposals.pending.seeOn" : "proposals.pending.followOn", {
          product: named,
        })}
        onPress={onFollow}
        chevron
        testID={`products-pending-follow-${view.id}`}
      />
    </Card>
  );
}

/** The branch's pending proposals, each with its way to follow it. */
export function Pending({
  pending,
  onFollow,
}: {
  pending?: readonly PendingView[] | undefined;
  onFollow?: ((proposal: string) => void) | undefined;
}) {
  if (!pending || pending.length === 0 || !onFollow) return null;
  return (
    <>
      <View style={styles.named}>
        <Txt variant="section" accessibilityRole="header">
          {tp("proposals.pending.title")}
        </Txt>
        <Txt variant="sub">{tp("proposals.pending.none")}</Txt>
      </View>
      {pending.map((view) => (
        <PendingCard
          key={view.id}
          view={view}
          onFollow={() => {
            onFollow(view.id);
          }}
        />
      ))}
    </>
  );
}

export type ChangeAction = "pause" | "resume" | "remove";

export type ProductChangeProps = {
  header: ReactNode;
  /** The product, with its condition; null while it's read. */
  name: string | null;
  actions: readonly ChangeAction[];
  action: ChangeAction | null;
  onAction: (action: ChangeAction) => void;
  /** "Choisissez ce que vous voulez faire.", under the actions. */
  error?: string | undefined;
  onGo: () => void;
  onCancel: () => void;
  busy: boolean;
  refusal?: string | undefined;
  stopped?: Stopped | null | undefined;
  offline: boolean;
};

/** Mettre en pause, reprendre ou retirer (F10): what stops and what stays, said before it's sent (cat §5.3). */
export function ProductChange(props: ProductChangeProps) {
  const title = tp("products.manageOne");
  return (
    <Screen
      testID="products-change"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button
            label={tp(`products.change.go.${props.action ?? "none"}`)}
            onPress={props.onGo}
            busy={props.busy}
            busyLabel={tp("products.change.busy")}
            disabled={props.offline || props.name === null}
            testID="products-change-go"
          />
          <Button
            kind="text"
            label={tp("products.change.cancel")}
            onPress={props.onCancel}
            testID="products-change-cancel"
          />
        </Dock>
      }
    >
      <Txt variant="title">{title}</Txt>
      {props.name === null ? (
        <Txt variant="sub">{tp("loading")}</Txt>
      ) : (
        <Card>
          <Txt testID="products-chosen">{props.name}</Txt>
        </Card>
      )}
      <View accessibilityRole="radiogroup" accessibilityLabel={title}>
        {props.actions.map((action) => (
          <RadioRow
            key={action}
            label={tp(`products.change.actions.${action}`)}
            checked={props.action === action}
            onPress={() => {
              props.onAction(action);
            }}
            testID={`products-action-${action}`}
          />
        ))}
      </View>
      {props.error ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="products-action-error">
          {props.error}
        </Txt>
      ) : null}
      {props.action ? (
        <Notice testID="products-change-effect">{tp(`products.change.effect.${props.action}`)}</Notice>
      ) : null}
      <Problems stopped={props.stopped ?? undefined} refusal={props.refusal} id="products-change" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  named: { gap: 4 },
  centred: { textAlign: "center" },
  evidence: {
    alignSelf: "stretch",
    minHeight: 150,
    borderRadius: radius.control,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: color.control,
    backgroundColor: color.cream,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: 6,
  },
});
