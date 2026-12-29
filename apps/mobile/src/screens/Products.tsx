// M07 · Mes produits, in Espace Pro's Boutique tab (cat §5; ux §16: "Search exact reference, assign
// branch items and propose a missing product. Track review."; docs/plans/stage-2-app-mes-produits.md),
// as handoff 3's part 2 draws it:
// - F02 · Mes produits, a plain list (ADR-067; docs/plans/simple-products.md): each product's photo or
//   the labelled placeholder (FQ56), its name, its line with the condition sold, and whether it's
//   available, which someone with a catalog task changes there; paused, that alone. One filter, only
//   for a list longer than `LONG`. Choosing several for F10 is under the list: a checkbox on each
//   card, as F05's.
// - F03 · Aucun produit: the panel and "Ajouter des produits".
// - F04 · Type de boutique; F05 · Recherche and F11 · Aucun résultat; F06 · Variante et état; F07 ·
//   Vérifier la sélection; F08 · Enregistrement à reprendre; F09 · Produits enregistrés; F10 ·
//   Mettre en pause.
// Registering decides which requests the branch receives (T65). Every amount of state comes from the
// flow (src/pro/ProductsFlow.tsx); these screens only draw it.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { sameBrand, type Availability } from "../api/products.ts";
import { tp } from "../copy/index.ts";
import { counted } from "../pro/productWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, StatusCard } from "../ui/Card.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { CatalogPhoto, HeadLayout, type PhotoSize } from "../ui/CatalogPhoto.tsx";
import { ProductPhotos, type ProductPhotosWords } from "../ui/CatalogPhotos.tsx";
import { CheckRow, Chip, RadioRow } from "../ui/Choice.tsx";
import { Growing } from "../ui/Growing.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Picker } from "../ui/Picker.tsx";
import { Screen } from "../ui/Screen.tsx";
import { SearchField } from "../ui/TextField.tsx";
import { color, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { Dock, ProStalePanel, type ProStale } from "./Pro.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

/** A photo of the product itself, or of its family (cat §4). */
export type PhotoKind = "exact" | "representative";

/** A catalog photo as a card shows it, or none for the labelled placeholder (FQ56). */
export type PhotoView = { kind: PhotoKind; alt: string; url: string } | null;

/** One of a product's photos on its own page, with its large copy. */
export type LargePhotoView = NonNullable<PhotoView> & { large: string };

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

/** A registration as F02's card shows it. */
export type ProductView = CardView & {
  /** The registration's id (the card's `id` is its variant's). */
  registration: string;
  state: "active" | "paused" | "removed";
  condition: string;
  availability: Availability;
  /** Studio archived its variant: it can only be removed. */
  archived: boolean;
};

/** What a long list may be narrowed to: everything but what was removed, one availability among the
 * active ones, the paused, or the removed. */
export type ProductFilter = "all" | Availability | "paused" | "removed";

export const AVAILABILITIES: readonly Availability[] = ["available", "unknown", "unavailable"];
const FILTERS: readonly ProductFilter[] = ["all", ...AVAILABILITIES, "paused", "removed"];

/** Up to this many products a list is read at a glance: no filter. */
export const LONG = 10;

/** A registration as a screen reader names it: its variant and its condition (one variant may be
 * registered new and used). */
const spokenOf = (product: ProductView) =>
  tp("products.namedWith", { name: product.named, condition: product.condition });

/** The catalog photo with its kind (T71), as handoff 4's part 6 draws it (src/ui/CatalogPhoto.tsx, the
 * buyer's too), or « Pas de photo »: `small` in a card's head, `wide` across the card. */
export function ProductPhoto({ photo, size }: { photo: PhotoView; size: PhotoSize }) {
  const kind = photo ? tp(`products.photoKind.${photo.kind}`) : null;
  return (
    <CatalogPhoto
      photo={photo && kind ? { uri: photo.url, spoken: tp("products.photoSpokenOf", { alt: photo.alt, kind }) } : null}
      words={{ kind, none: tp("products.photoNone"), failed: tp("products.photoFailed") }}
      size={size}
    />
  );
}

/** The words of a product's photos on its own page. */
const photosWords = (): ProductPhotosWords => ({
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

/** A product's head on its own page, with all its photos (1 to 5, the main one first), which open large:
 * what a shop checks before it says « Je vends ce produit » (src/ui/CatalogPhotos.tsx). */
function OwnHead({ card, photos }: { card: CardView; photos: readonly LargePhotoView[] }) {
  if (photos.length === 0) return <CardHead card={card} />;
  return (
    <HeadLayout
      testID={`products-head-${card.id}`}
      several={photos.length > 1}
      photo={(size) => (
        <ProductPhotos
          photos={photos.map((photo) => {
            const kind = tp(`products.photoKind.${photo.kind}`);
            return {
              small: photo.url,
              large: photo.large,
              kind,
              spoken: tp("products.photoSpokenOf", { alt: photo.alt, kind }),
            };
          })}
          size={size}
          words={photosWords()}
          testID={`products-photo-${card.id}`}
        />
      )}
    >
      <HeadWords card={card} />
    </HeadLayout>
  );
}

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

const availabilityOptions = () =>
  AVAILABILITIES.map((value) => ({ value, label: tp(`products.availability.${value}`) }));

/** A card's line and the condition sold: « 43 pouces · Smart TV · Wi-Fi · Neuf ». */
const withCondition = (card: CardView, condition: string | undefined): CardView => ({
  ...card,
  line: [card.line, condition].filter(Boolean).join(" · "),
});

export type ProductCardProps = {
  product: ProductView;
  /** The person may change it (a catalog task); else the card only reads. */
  editable: boolean;
  open: boolean;
  onOpen: () => void;
  onAvailability: (value: Availability) => void;
  /** Its availability change is on its way. */
  busy: boolean;
  /** Another card's change is on its way: one at a time. */
  locked?: boolean | undefined;
  /** Why its last availability change didn't go through. */
  error?: string | undefined;
  onManage: () => void;
  /** « Créer un Plan d'offre » for it (M13), for whoever may publish. */
  onPlan?: (() => void) | null;
  /** Choosing several for F10: its checkbox, and whether it's ticked. */
  selecting?: { checked: boolean; onToggle: () => void } | undefined;
  offline: boolean;
};

/** One of F02's cards. */
export function ProductCard(props: ProductCardProps) {
  const { product } = props;
  const changeable = props.editable && !product.archived && product.state === "active";
  // What stands in the way of its availability, or its availability for someone who only reads.
  const said = product.archived
    ? tp("products.archived")
    : product.state === "active"
      ? tp(`products.availability.${product.availability}`)
      : tp(`products.state.${product.state}`);
  return (
    <Card testID={`products-item-${product.registration}`}>
      <CardHead card={withCondition(product, product.condition)} />
      {changeable ? (
        <Picker
          label={tp("products.availabilityLabel")}
          labelHeard
          spoken={tp("products.availabilityOf", { title: spokenOf(product) })}
          value={product.availability}
          options={availabilityOptions()}
          open={props.open}
          onOpen={props.onOpen}
          onChoose={props.onAvailability}
          busy={props.busy}
          busyLabel={tp("products.availabilityBusy")}
          disabled={props.offline || props.locked === true}
          bare
          id={`products-availability-${product.registration}`}
        />
      ) : (
        <Txt variant="strong" testID={`products-said-${product.registration}`}>
          {said}
        </Txt>
      )}
      {props.error ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID={`products-error-${product.registration}`}>
          {props.error}
        </Txt>
      ) : null}
      {props.selecting ? (
        <CheckRow
          label={tp("products.selectOne", { title: spokenOf(product) })}
          checked={props.selecting.checked}
          onPress={props.selecting.onToggle}
          testID={`products-select-${product.registration}`}
        />
      ) : props.editable && product.state !== "removed" ? (
        <Link
          label={tp("products.manage")}
          accessibilityLabel={tp("products.manageOn", { title: spokenOf(product) })}
          onPress={props.onManage}
          chevron
          testID={`products-manage-${product.registration}`}
        />
      ) : null}
      {props.onPlan && !props.selecting && !product.archived && product.state === "active" ? (
        <Link
          label={tp("plans.create")}
          accessibilityLabel={tp("plans.createOn", { title: spokenOf(product) })}
          onPress={props.onPlan}
          chevron
          testID={`products-plan-${product.registration}`}
        />
      ) : null}
    </Card>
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

export type ProductsProps = {
  header: ReactNode;
  /** The registrations the filters leave; null while they're read. */
  items: readonly ProductView[] | null;
  /** The branch has registered nothing at all: F03. */
  none: boolean;
  stopped?: Stopped | null | undefined;
  stale?: ProStale | null | undefined;
  /** The one filter, for a long list only; null for none. */
  filter: { value: ProductFilter; onChoose: (value: ProductFilter) => void } | null;
  /** Which picker is open: "filter", or a registration's id. */
  open: string | null;
  onOpen: (which: string | null) => void;
  /** The person holds a catalog task at the branch: availability, "Gérer" and "Ajouter". */
  editable: boolean;
  onAvailability: (registration: string, value: Availability) => void;
  /** The registration whose availability is on its way. */
  busy: string | null;
  error: { registration: string; text: string } | null;
  /** Choosing several for F10, with the ticked registrations. */
  selected: readonly string[] | null;
  onSelecting: (on: boolean) => void;
  onToggle: (registration: string) => void;
  onManage: (registrations: readonly string[]) => void;
  /** Null for whoever may not publish. */
  onPlan?: ((registration: string) => void) | null;
  /** What the last change did ("2 produits mis à jour."). */
  notice?: string | null | undefined;
  onAdd: () => void;
  /** The branch's proposals still waiting, or answered and not among its products (slice 3b), after
   * them. */
  pending?: readonly PendingView[] | undefined;
  onFollow?: ((proposal: string) => void) | undefined;
  offline: boolean;
};

/** The branch's pending proposals, each with its way to follow it. */
function Pending({ pending, onFollow }: Pick<ProductsProps, "pending" | "onFollow">) {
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

/** F02 · Mes produits and F03 · Aucun produit. */
export function Products(props: ProductsProps) {
  const { items, selected } = props;
  const dock = !props.editable ? undefined : selected ? (
    <Dock>
      <Button
        label={selected.length === 1 ? tp("products.manageOne") : tp("products.manageMany", { count: selected.length })}
        onPress={() => {
          props.onManage(selected);
        }}
        disabled={selected.length === 0 || props.offline}
        testID="products-manage-selected"
      />
      <Button
        kind="text"
        label={tp("products.selectStop")}
        onPress={() => {
          props.onSelecting(false);
        }}
        testID="products-select-stop"
      />
    </Dock>
  ) : (
    <Dock>
      <Button label={tp("products.add")} onPress={props.onAdd} disabled={props.offline} testID="products-add" />
    </Dock>
  );
  // Under a short list, which is read first; above a long one, whose end is far.
  const several = (items?.filter((one) => one.state !== "removed").length ?? 0) > 1;
  const select =
    props.editable && !selected && several ? (
      <Link
        label={tp("products.select")}
        onPress={() => {
          props.onSelecting(true);
        }}
        role="button"
        testID="products-select"
      />
    ) : null;
  return (
    <Screen testID={props.none ? "products-none" : "products"} tabbed header={props.header} dock={dock}>
      <Txt variant="title">{tp("products.title")}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="products" /> : null}
      {props.stopped ? <Problems stopped={props.stopped} id="products" /> : null}
      {props.notice ? (
        <Txt variant="sub" accessibilityRole="alert" testID="products-notice">
          {props.notice}
        </Txt>
      ) : null}
      {props.none ? (
        <>
          <StatusCard icon="bag" title={tp("products.emptyTitle")} testID="products-empty">
            <Txt>{tp("products.emptyBody")}</Txt>
          </StatusCard>
          <Pending {...props} />
        </>
      ) : (
        <>
          {props.filter ? (
            <Picker
              label={tp("products.filter")}
              value={props.filter.value}
              options={FILTERS.map((value) => ({ value, label: tp(`products.filters.${value}`) }))}
              open={props.open === "filter"}
              onOpen={() => {
                props.onOpen(props.open === "filter" ? null : "filter");
              }}
              onChoose={props.filter.onChoose}
              id="products-filter"
            />
          ) : null}
          {props.filter ? select : null}
          {items === null && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
          {items && items.length === 0 ? <Txt variant="sub">{tp("products.noneMatch")}</Txt> : null}
          {items ? (
            <Growing
              total={items.length}
              least={items.findIndex(({ registration }) => registration === props.open) + 1}
            >
              {(shown) =>
                items.slice(0, shown).map((product) => (
                  <ProductCard
                    key={product.registration}
                    product={product}
                    editable={props.editable}
                    open={props.open === product.registration}
                    onOpen={() => {
                      props.onOpen(props.open === product.registration ? null : product.registration);
                    }}
                    onAvailability={(value) => {
                      props.onAvailability(product.registration, value);
                    }}
                    busy={props.busy === product.registration}
                    locked={props.busy !== null && props.busy !== product.registration}
                    error={props.error?.registration === product.registration ? props.error.text : undefined}
                    onManage={() => {
                      props.onManage([product.registration]);
                    }}
                    onPlan={
                      props.onPlan
                        ? () => {
                            props.onPlan?.(product.registration);
                          }
                        : null
                    }
                    selecting={
                      selected && product.state !== "removed"
                        ? {
                            checked: selected.includes(product.registration),
                            onToggle: () => {
                              props.onToggle(product.registration);
                            },
                          }
                        : undefined
                    }
                    offline={props.offline}
                  />
                ))
              }
            </Growing>
          ) : null}
          {props.filter ? null : select}
          {/* Under a filter, the products shown may be those that bring none. */}
          {!props.filter || props.filter.value === "all" ? <Notice>{tp("products.notice")}</Notice> : null}
          <Pending {...props} />
        </>
      )}
      <Offline offline={props.offline && !props.stale} />
    </Screen>
  );
}

export type ShopTypesProps = {
  header: ReactNode;
  /** The shop types; null while they're read. */
  types: readonly { id: string; name: string }[] | null;
  chosen: readonly string[];
  onToggle: (id: string) => void;
  stopped?: Stopped | null | undefined;
  onGo: () => void;
};

/** F04 · Type de boutique: a navigation aid, registering nothing (T65). */
export function ShopTypes(props: ShopTypesProps) {
  return (
    <Screen
      testID="products-types"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button
            label={tp("products.types.go")}
            onPress={props.onGo}
            disabled={props.types === null}
            testID="products-types-go"
          />
        </Dock>
      }
    >
      <Txt variant="title">{tp("products.types.title")}</Txt>
      <Txt variant="sub">{tp("products.types.lead")}</Txt>
      {props.stopped ? <Problems stopped={props.stopped} id="products-types" /> : null}
      {props.types === null && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {props.types ? (
        <View>
          {props.types.map((type) => (
            <CheckRow
              key={type.id}
              label={type.name}
              checked={props.chosen.includes(type.id)}
              onPress={() => {
                props.onToggle(type.id);
              }}
              testID={`products-type-${type.id}`}
            />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

/** A search result as F05's card shows it. */
export type ResultView = CardView & {
  /** Ticked: in the selection. */
  picked: boolean;
  /** The conditions it's already registered in at this branch ("Neuf"). */
  registered: readonly string[];
};

export type ProductSearchProps = {
  /** M07 / Guidage indisponible (F25): the search by words as before, with its one line (T69). */
  guideNote?: boolean | undefined;
  header: ReactNode;
  words: string;
  onWords: (words: string) => void;
  /** The subcategory and the brand to narrow by: only for more than a page of results, or while one
   * is on. */
  filters: boolean;
  /** The subcategories the chosen shop types show; none chosen is "Toutes". */
  subcategories: readonly { id: string; name: string }[];
  subcategory: string | null;
  onSubcategory: (id: string | null) => void;
  /** The brands among the variants the words and other filters match (`listCatalogBrands`); null
   * while they're read or when they couldn't be. */
  brands: readonly string[] | null;
  /** Why there's no list yet: still read, not read, or offline; null once it's there. */
  brandsState?: "loading" | "failed" | "offline" | null | undefined;
  onBrandsRetry?: (() => void) | undefined;
  /** The brand chosen; none is "Toutes". */
  brand: string | null;
  onBrand: (brand: string | null) => void;
  /** Which picker is open: "subcategory", "brand" or none. */
  open: string | null;
  onOpen: (which: string | null) => void;
  /** The page's results; null while it's read. */
  results: readonly ResultView[] | null;
  stopped?: Stopped | null | undefined;
  onTick: (id: string) => void;
  page: number;
  /** "Page 1 sur 2": the pages the search's count makes (`pagesOf`). */
  pages: number;
  onPrevious?: (() => void) | undefined;
  onNext?: (() => void) | undefined;
  selected: number;
  /** The selection holds the most one registration sends. */
  full: boolean;
  onReview: () => void;
  /** "Mon produit n'est pas dans le catalogue", for a role that may propose one. */
  onNotListed?: (() => void) | undefined;
  onChangeSearch: () => void;
};

/** F05 · Recherche and F11 · Aucun résultat: F11's own field, labelled "Votre recherche", with its
 * two ways on in the dock (the filters return with the results; "Modifier la recherche" clears
 * them). */
export function ProductSearch(props: ProductSearchProps) {
  const { results } = props;
  const none = results !== null && results.length === 0;
  const filters = !none && props.filters;
  return (
    <Screen
      testID={none ? "products-search-none" : "products-search"}
      tabbed
      header={props.header}
      dock={
        none ? (
          <Dock>
            {props.onNotListed ? (
              <Button
                label={tp("products.search.notListed")}
                onPress={props.onNotListed}
                testID="products-not-listed"
              />
            ) : null}
            <Button
              kind={props.onNotListed ? "text" : "secondary"}
              label={tp("products.search.change")}
              onPress={props.onChangeSearch}
              testID="products-change-search"
            />
          </Dock>
        ) : (
          <Dock>
            <Txt variant="strong" testID="products-selected">
              {counted("products.search.selectedOne", "products.search.selectedMany", props.selected)}
            </Txt>
            <Button
              label={tp("products.search.review")}
              onPress={props.onReview}
              disabled={props.selected === 0}
              testID="products-review"
            />
          </Dock>
        )
      }
    >
      <Txt variant="title">{tp("products.search.title")}</Txt>
      {none ? <Txt variant="strong">{tp("products.search.yours")}</Txt> : null}
      <SearchField
        label={tp("products.search.field")}
        value={props.words}
        onChange={props.onWords}
        maxLength={100}
        testID="products-search-field"
      />
      {props.guideNote ? <Txt testID="products-guide-unavailable">{tp("products.guide.unavailable")}</Txt> : null}
      {filters && props.subcategories.length > 0 ? (
        <Picker
          label={tp("products.search.subcategory")}
          value={props.subcategory ?? "all"}
          options={[
            { value: "all", label: tp("products.search.all") },
            ...props.subcategories.map((one) => ({ value: one.id, label: one.name })),
          ]}
          open={props.open === "subcategory"}
          onOpen={() => {
            props.onOpen(props.open === "subcategory" ? null : "subcategory");
          }}
          onChoose={(value) => {
            props.onSubcategory(value === "all" ? null : value);
          }}
          id="products-subcategory"
        />
      ) : null}
      {filters ? <BrandPicker {...props} /> : null}
      {props.stopped ? <Problems stopped={props.stopped} id="products-search" /> : null}
      {results === null && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {props.full ? <Notice icon="warning">{tp("products.search.full")}</Notice> : null}
      {none ? (
        <StatusCard icon="search" title={tp("products.search.noneTitle")} testID="products-search-empty">
          <Txt>{tp("products.search.noneBody")}</Txt>
        </StatusCard>
      ) : null}
      {results?.map((result) => (
        <Card key={result.id} testID={`products-result-${result.id}`}>
          <CardHead card={result} />
          {result.registered.length > 0 ? (
            <Txt variant="sub" testID={`products-registered-${result.id}`}>
              {tp("products.search.registered", { condition: result.registered.join(", ") })}
            </Txt>
          ) : null}
          <CheckRow
            label={tp("products.search.sell")}
            spoken={tp("products.search.sellOn", { title: result.named })}
            checked={result.picked}
            onPress={() => {
              props.onTick(result.id);
            }}
            disabled={props.full && !result.picked}
            testID={`products-sell-${result.id}`}
          />
        </Card>
      ))}
      {results && results.length > 0 ? (
        <View style={styles.stack}>
          {props.pages > 1 ? (
            <Txt variant="strong" testID="products-page">
              {tp("products.search.page", { page: props.page, pages: props.pages })}
            </Txt>
          ) : null}
          {props.onPrevious || props.onNext ? (
            <View style={styles.pageButtons}>
              <View style={styles.grow}>
                <Button
                  kind="secondary"
                  label={tp("products.search.previous")}
                  onPress={props.onPrevious ?? noop}
                  disabled={!props.onPrevious}
                  testID="products-previous"
                />
              </View>
              <View style={styles.grow}>
                <Button
                  kind="secondary"
                  label={tp("products.search.next")}
                  onPress={props.onNext ?? noop}
                  disabled={!props.onNext}
                  testID="products-next"
                />
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
      {results && results.length > 0 && props.onNotListed ? (
        <Link
          label={tp("products.search.notListed")}
          onPress={props.onNotListed}
          chevron
          testID="products-not-listed"
        />
      ) : null}
    </Screen>
  );
}

const noop = () => undefined;

/** F05's "Marque": "Toutes", then the brands the search's other filters leave, by name; a brand
 * chosen before the filters changed stays listed, so the field still says what's sent. A list still
 * being read, or that couldn't be (handoff 4's part 6, R05: a notice and "Réessayer"), offers no
 * lone "Toutes". */
function BrandPicker(props: ProductSearchProps) {
  const { brand } = props;
  const listed = props.brands ?? [];
  const names = brand !== null && !listed.some((one) => sameBrand(one, brand)) ? [...listed, brand] : listed;
  const at = brand === null ? -1 : names.findIndex((one) => sameBrand(one, brand));
  const state = props.brandsState ?? null;
  const open = props.open === "brand";
  const unread =
    state === "offline"
      ? tp("stopped.offlineBody")
      : state === "failed"
        ? tp("products.search.brandsFailed")
        : undefined;
  // Said once as it appears: TalkBack may pass over a live region drawn with its words in it.
  useAnnounce(open && unread ? state : null, unread);
  return (
    <Picker
      label={tp("products.search.brand")}
      value={at === -1 ? "all" : `brand-${String(at)}`}
      options={[
        { value: "all", label: tp("products.search.all") },
        ...names.map((name, index) => ({ value: `brand-${String(index)}`, label: name })),
      ]}
      open={open}
      onOpen={() => {
        props.onOpen(open ? null : "brand");
      }}
      onChoose={(value) => {
        props.onBrand(value === "all" ? null : (names[Number(value.slice("brand-".length))] ?? null));
      }}
      unlisted={state !== null && names.length === 0}
      foot={
        state === null ? null : !unread ? (
          <Txt variant="sub" accessibilityLiveRegion="polite" testID="products-brand-note">
            {tp("loading")}
          </Txt>
        ) : (
          <Card tone="neutral" testID="products-brand-state">
            <View style={styles.noted}>
              <Icon name={state === "offline" ? "offline" : "info"} color={color.forest} />
              <Txt style={styles.grow} testID="products-brand-note">
                {unread}
              </Txt>
            </View>
            {props.onBrandsRetry ? (
              <Button
                kind="secondary"
                icon="refresh"
                label={tp("stopped.retry")}
                onPress={props.onBrandsRetry}
                testID="products-brand-retry"
              />
            ) : null}
          </Card>
        )
      }
      id="products-brand"
    />
  );
}

export type VariantCheckProps = {
  header: ReactNode;
  /** The variant; null while it's read. */
  card: (CardView & { exact: string; photos: readonly LargePhotoView[] }) | null;
  conditions: readonly { value: "new" | "used"; label: string; registered: boolean }[];
  condition: "new" | "used" | null;
  onCondition: (value: "new" | "used") => void;
  /** What the branch says of its stock now: unknown unless said (cat §5.1). */
  availability: Availability;
  onAvailability: (value: Availability) => void;
  /** The condition chosen is already in Mes produits: registering it again changes nothing there,
   * its availability included, so there's nothing to confirm and the screen says where it changes. */
  held?: boolean | undefined;
  /** To Mes produits, where a condition already registered changes. */
  onProducts: () => void;
  error?: string | undefined;
  stopped?: Stopped | null | undefined;
  /** Studio archived it, or it's no longer published. */
  gone: boolean;
  onConfirm: () => void;
  /** Already in the selection: "Retirer de ma sélection". */
  onUnpick?: (() => void) | undefined;
};

/** F06 · Variante et état, or, for a product the branch already registered in one condition at least,
 * handoff 4's part 6 R06: the conditions as rows that say which is in Mes produits, and once that one
 * is chosen, the notice and the way there in place of the availability, with nothing to confirm. */
export function VariantCheck(props: VariantCheckProps) {
  const { card } = props;
  const known = props.conditions.some((one) => one.registered);
  // Sold in one condition only, it's said on its own line under the product: there's nothing to choose.
  const only = !known && props.conditions.length === 1 ? props.conditions[0]?.label : undefined;
  return (
    <Screen
      testID="products-variant"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button
            label={tp("products.variant.confirm")}
            onPress={props.onConfirm}
            disabled={card === null || props.gone || props.held === true}
            testID="products-variant-confirm"
          />
          {props.onUnpick ? (
            <Button
              kind="text"
              label={tp("products.variant.unpick")}
              onPress={props.onUnpick}
              testID="products-variant-unpick"
            />
          ) : null}
        </Dock>
      }
    >
      <Txt variant="title">{tp("products.variant.title")}</Txt>
      {props.stopped ? <Problems stopped={props.stopped} id="products-variant" /> : null}
      {card === null && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {card ? (
        <>
          <Card>
            <OwnHead card={{ ...card, line: card.exact || card.line }} photos={card.photos} />
            {only ? <Txt testID="products-variant-only">{tp("products.variant.only", { condition: only })}</Txt> : null}
          </Card>
          {props.gone ? (
            <Txt variant="sub" tone="critical" testID="products-variant-gone">
              {tp("products.variant.gone")}
            </Txt>
          ) : only ? null : (
            <View style={styles.stack}>
              <Txt variant="section">{tp("products.variant.condition")}</Txt>
              <View
                style={known ? undefined : styles.chips}
                accessibilityRole="radiogroup"
                accessibilityLabel={tp("products.variant.condition")}
              >
                {props.conditions.map((one) => {
                  const choice = {
                    label: one.registered ? tp("products.variant.registered", { condition: one.label }) : one.label,
                    checked: props.condition === one.value,
                    onPress: () => {
                      props.onCondition(one.value);
                    },
                    testID: `products-condition-${one.value}`,
                  };
                  return known ? (
                    <RadioRow key={one.value} {...choice} />
                  ) : (
                    <Chip key={one.value} role="radio" {...choice} />
                  );
                })}
              </View>
              {props.error ? (
                <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="products-condition-error">
                  {props.error}
                </Txt>
              ) : null}
            </View>
          )}
          {props.gone ? null : props.held ? (
            <>
              <Notice testID="products-variant-held">{tp("products.variant.availabilityHeld")}</Notice>
              <Button
                kind="secondary"
                label={tp("products.title")}
                onPress={props.onProducts}
                testID="products-variant-products"
              />
            </>
          ) : (
            <View style={styles.stack}>
              <Txt variant="section">{tp("products.availabilityLabel")}</Txt>
              <View accessibilityRole="radiogroup" accessibilityLabel={tp("products.availabilityLabel")}>
                {AVAILABILITIES.map((value) => (
                  <RadioRow
                    key={value}
                    label={tp(`products.availability.${value}`)}
                    checked={props.availability === value}
                    onPress={() => {
                      props.onAvailability(value);
                    }}
                    testID={`products-variant-availability-${value}`}
                  />
                ))}
              </View>
            </View>
          )}
          <Txt variant="sub">{tp("products.variant.note")}</Txt>
        </>
      ) : null}
    </Screen>
  );
}

/** A row of F07 to F09: the card, its condition and availability, and what the server said of it. */
export type RowView = CardView & {
  condition: string;
  availability?: string | undefined;
  /** What F08's and F09's own words don't say of it: "Pas encore confirmé", "Déjà dans Mes produits",
   * "Non enregistré" and why. */
  outcome?: { label: string; line?: string | undefined } | undefined;
};

function Row({ row, id }: { row: RowView; id: string }) {
  return (
    <Card testID={id}>
      <CardHead card={withCondition(row, row.condition)} />
      {row.outcome ? (
        <View style={styles.badges}>
          <Badge label={row.outcome.label} testID={`${id}-outcome`} />
        </View>
      ) : null}
      {row.availability ? (
        <Txt variant="strong" testID={`${id}-availability`}>
          {row.availability}
        </Txt>
      ) : null}
      {row.outcome?.line ? <Txt variant="sub">{row.outcome.line}</Txt> : null}
    </Card>
  );
}

export type SelectionReviewProps = {
  header: ReactNode;
  rows: readonly RowView[];
  onSend: () => void;
  onChange: () => void;
  busy: boolean;
  refusal?: string | undefined;
  stopped?: Stopped | null | undefined;
  offline: boolean;
};

/** F07 · Vérifier la sélection. */
export function SelectionReview(props: SelectionReviewProps) {
  return (
    <Screen
      testID="products-review-screen"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button
            label={tp("products.review.send")}
            onPress={props.onSend}
            busy={props.busy}
            busyLabel={tp("products.review.busy")}
            disabled={props.rows.length === 0 || props.offline}
            testID="products-send"
          />
          <Button
            kind="text"
            label={tp("products.review.change")}
            onPress={props.onChange}
            testID="products-review-change"
          />
        </Dock>
      }
    >
      <Txt variant="title">
        {props.rows.length === 0
          ? tp("products.review.empty")
          : counted("products.review.countOne", "products.review.countMany", props.rows.length)}
      </Txt>
      {props.rows.map((row) => (
        <Row key={row.id} row={row} id={`products-row-${row.id}`} />
      ))}
      <Problems stopped={props.stopped ?? undefined} refusal={props.refusal} id="products-review" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

export type RegistrationResumeProps = {
  header: ReactNode;
  rows: readonly RowView[];
  confirmed: number;
  waiting: number;
  /** The phone's time of the last try (a local fact that decides nothing, T1). */
  triedAt: string;
  now: string;
  onRetry: () => void;
  busy: boolean;
  offline: boolean;
  /** A try refused without being judged (too many tries): the wait, the try in flight kept. */
  refusal?: string | undefined;
};

/** F08 · Enregistrement à reprendre. */
export function RegistrationResume(props: RegistrationResumeProps) {
  const tried = new Date(props.triedAt);
  const body = [
    ...(props.confirmed > 0
      ? [counted("products.resume.confirmedOne", "products.resume.confirmedMany", props.confirmed)]
      : []),
    ...(props.waiting > 0 ? [counted("products.resume.waitingOne", "products.resume.waitingMany", props.waiting)] : []),
  ].join(" ");
  return (
    <Screen
      testID="products-resume"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button
            label={tp("products.resume.retry")}
            onPress={props.onRetry}
            busy={props.busy}
            busyLabel={tp("products.review.busy")}
            disabled={props.offline}
            testID="products-retry"
          />
        </Dock>
      }
    >
      <Txt variant="title">{tp("products.resume.title")}</Txt>
      {/* F08 draws the neutral edge: the selection is kept and nothing failed for good. */}
      <FailurePanel
        tone="wait"
        icon="offline"
        title={tp("products.resume.cut")}
        when={{
          text: tp("products.resume.tried", { when: formatDateTime(tried, { now: new Date(props.now) }) }),
          spoken: tp("products.resume.tried", { when: formatFullDateTime(tried) }),
        }}
        testID="products-resume-panel"
      >
        {body}
      </FailurePanel>
      <Problems refusal={props.refusal} id="products-resume" />
      {props.rows.map((row) => (
        <Row key={row.id} row={row} id={`products-row-${row.id}`} />
      ))}
      <Offline offline={props.offline} />
    </Screen>
  );
}

export type RegistrationDoneProps = {
  header: ReactNode;
  rows: readonly RowView[];
  /** The branch's active registrations after this answer; null when the list wasn't known. */
  active: number | null;
  /** This answer's rows registered or already held. */
  confirmed: number;
  rejected: number;
  onSee: () => void;
};

/** F09 · Produits enregistrés: the batch's answer, row by row, in the order sent. */
export function RegistrationDone(props: RegistrationDoneProps) {
  const active = props.active ?? 0;
  const title =
    props.rejected === 0
      ? tp("products.done.title")
      : props.confirmed === 0
        ? tp("products.done.noneTitle")
        : tp("products.done.partTitle");
  return (
    <Screen
      testID="products-done"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button label={tp("products.done.see")} onPress={props.onSee} testID="products-see" />
        </Dock>
      }
    >
      <Txt variant="title">{title}</Txt>
      {props.confirmed > 0 ? (
        <StatusCard
          icon="check"
          title={
            active > 0
              ? counted("products.done.activeOne", "products.done.activeMany", active)
              : tp("products.done.notice")
          }
          edge="confirmed"
        >
          {active > 0 ? <Txt>{tp("products.done.notice")}</Txt> : null}
        </StatusCard>
      ) : null}
      {props.rejected > 0 ? <Notice icon="warning">{tp("products.done.keptRejected")}</Notice> : null}
      {props.rows.map((row, index) => (
        <Row key={`${row.id}-${String(index)}`} row={row} id={`products-row-${row.id}`} />
      ))}
    </Screen>
  );
}

export type ChangeAction = "pause" | "resume" | "remove" | "confirm";

export type ProductChangesProps = {
  header: ReactNode;
  /** The chosen products' titles, with their condition. */
  chosen: readonly { id: string; title: string }[];
  actions: readonly ChangeAction[];
  action: ChangeAction | null;
  /** How many registrations the action chosen changes (a pause skips those already paused). */
  changing: number;
  onAction: (action: ChangeAction) => void;
  error?: string | undefined;
  onGo: () => void;
  onCancel: () => void;
  busy: boolean;
  refusal?: string | undefined;
  stopped?: Stopped | null | undefined;
  offline: boolean;
};

const goLabel = (action: ChangeAction | null, count: number) => {
  if (!action) return tp("products.change.go.none");
  return count === 1 ? tp(`products.change.go.${action}One`) : tp(`products.change.go.${action}Many`, { count });
};

/** F10 · Mettre en pause: pause, resume, removal or re-confirm. The one chosen says in a line or two
 * what stops and what goes on, before it's sent (cat §5.2, §5.3). */
export function ProductChanges(props: ProductChangesProps) {
  const many = props.chosen.length;
  const title = many === 1 ? tp("products.manageOne") : tp("products.manageMany", { count: many });
  return (
    <Screen
      testID="products-change"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button
            label={goLabel(props.action, props.changing)}
            onPress={props.onGo}
            busy={props.busy}
            busyLabel={tp("products.change.busy")}
            disabled={props.offline || props.chosen.length === 0 || (props.action !== null && props.changing === 0)}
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
      <Card>
        {props.chosen.map((one) => (
          <Txt key={one.id} testID={`products-chosen-${one.id}`}>
            {one.title}
          </Txt>
        ))}
      </Card>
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
        <Notice testID="products-change-effect">
          {tp(`products.change.effect.${props.action}${props.changing === 1 ? "One" : "Many"}`)}
        </Notice>
      ) : null}
      <Problems stopped={props.stopped ?? undefined} refusal={props.refusal} id="products-change" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  named: { gap: 4 },
  stack: { gap: 6 },
  grow: { flex: 1 },
  centred: { textAlign: "center" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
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
  pageButtons: { flexDirection: "row", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  noted: { flexDirection: "row", alignItems: "center", gap: 8 },
});
