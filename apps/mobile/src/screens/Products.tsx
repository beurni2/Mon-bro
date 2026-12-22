// M07 · Mes produits, in Espace Pro's Boutique tab (cat §5; ux §16: "Search exact reference, assign
// branch items and propose a missing product. Track review."; docs/plans/stage-2-app-mes-produits.md),
// as handoff 3's part 2 draws it:
// - F02 · Mes produits: the branch's registrations, filtered by state and availability, each card
//   with its title and line, its catalog photo labelled (or the labelled placeholder, FQ56), its
//   state, the condition sold, its availability (a picker for a role with a catalog task), "Ce
//   produit ne reçoit aucune nouvelle demande." when it brings none, and "Gérer ce produit"; F02's
//   notice; "Ajouter des produits" with the branch above it (ux §16). Choosing several for F10 is
//   built from components: a checkbox on each card, as F05's.
// - F03 · Aucun produit: the panel and "Ajouter des produits".
// - F04 · Type de boutique; F05 · Recherche and F11 · Aucun résultat; F06 · Variante et état; F07 ·
//   Vérifier la sélection; F08 · Enregistrement à reprendre; F09 · Produits enregistrés; F10 ·
//   Mettre en pause.
// Every M07 frame names the person's role at the branch under the header ("Rôle · Responsable"):
// registering decides which requests the branch receives (T65). Every amount of state comes from the
// flow (src/pro/ProductsFlow.tsx); these screens only draw it.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { Image, StyleSheet, View } from "react-native";

import { sameBrand, type Availability } from "../api/products.ts";
import { tp } from "../copy/index.ts";
import { counted } from "../pro/productWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { CheckRow, Chip, RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Picker } from "../ui/Picker.tsx";
import { Screen } from "../ui/Screen.tsx";
import { SearchField } from "../ui/TextField.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { ProStalePanel, type ProStale } from "./Pro.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

/** A catalog photo as a card shows it, or none for the labelled placeholder (FQ56). */
export type PhotoView = { kind: "exact" | "representative"; alt: string; url: string } | null;

/** A catalog variant as a card shows it. */
/** `named`: the title with its card line, which tells apart variants sharing a title (to a screen
 * reader too: "Polo en coton, Taille M · coton"). */
export type CardView = { id: string; title: string; line: string; named: string; photo: PhotoView };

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

export type StateFilter = "all" | "active" | "paused" | "removed";
export type AvailabilityFilter = "all" | Availability;

export const AVAILABILITIES: readonly Availability[] = ["available", "unknown", "unavailable"];

/** Whether a registration brings no new request (T65): paused, removed, unavailable or archived. */
export const silent = (product: ProductView) =>
  product.state !== "active" || product.availability === "unavailable" || product.archived;

/** A registration as a screen reader names it: its variant and its condition (one variant may be
 * registered new and used). */
const spokenOf = (product: ProductView) =>
  tp("products.namedWith", { name: product.named, condition: product.condition });

/** The catalog photo with its label, or the placeholder (F02's dashed box); `wide` under the title
 * when the text is large (F38, F05 at 200 %). */
export function ProductPhoto({ photo, wide }: { photo: PhotoView; wide?: boolean | undefined }) {
  if (photo)
    return (
      <View style={[styles.photo, wide && styles.photoWide]}>
        <Image
          source={{ uri: photo.url }}
          style={[styles.image, wide && styles.imageWide]}
          accessible
          accessibilityLabel={tp("products.photoSpokenOf", {
            alt: photo.alt,
            kind: tp(`products.photoKind.${photo.kind}`),
          })}
        />
        <Badge label={tp(`products.photoKind.${photo.kind}`)} />
      </View>
    );
  return (
    <View
      style={[styles.photo, wide && styles.photoWide, styles.dashed]}
      accessible
      accessibilityLabel={tp("products.photoNoneSpoken")}
    >
      <Icon name="image" color={color.ink} size={24} />
      <Txt variant="fine" tone="ink" style={styles.centred}>
        {tp("products.photo")}
      </Txt>
      <Txt variant="fine" style={styles.centred}>
        {tp("products.photoNone")}
      </Txt>
    </View>
  );
}

/** A shop's reference photo for a proposal (F02's pending card, F12): private evidence for the
 * catalog team (T71), never shown as the product's photo, so its labelled placeholder stands for it. */
export function EvidencePhoto({ wide }: { wide?: boolean | undefined }) {
  return (
    <View
      style={[styles.photo, wide && styles.photoWide, styles.dashed]}
      accessible
      accessibilityLabel={tp("proposals.pending.photoSpoken")}
    >
      <Icon name="image" color={color.ink} size={24} />
      <Txt variant="fine" tone="ink" style={styles.centred}>
        {tp("proposals.pending.photo")}
      </Txt>
    </View>
  );
}

/** A card's head: the title and its line beside the photo, or above it when the text is large for
 * the screen, as F38 draws F05 at 200 % (beside it, the photo's box broke "catalogue" mid-word). */
export function CardHead({ card }: { card: CardView }) {
  const stacked = useStacked();
  return (
    <View style={stacked ? styles.headStacked : styles.headRow} testID={`products-head-${card.id}`}>
      <View style={stacked ? undefined : styles.grow}>
        <Txt variant="section">{card.title}</Txt>
        {card.line ? <Txt variant="sub">{card.line}</Txt> : null}
      </View>
      <ProductPhoto photo={card.photo} wide={stacked} />
    </View>
  );
}

const availabilityOptions = () =>
  AVAILABILITIES.map((value) => ({ value, label: tp(`products.availability.${value}`) }));

/** The person's roles at the branch, as every M07 frame names them under the header. */
export function RoleLine({ role }: { role?: string | undefined }) {
  if (!role) return null;
  return (
    <View style={styles.badges}>
      <Badge label={tp("branches.role", { role })} testID="products-role" />
    </View>
  );
}

/** The branch named above an action that changes its inventory (ux §16), then the action. */
export function Dock({ place, children }: { place: string; children: ReactNode }) {
  return (
    <View style={styles.dock}>
      <Txt variant="strong" tone="forest" style={styles.centred}>
        {place}
      </Txt>
      {children}
    </View>
  );
}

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
  /** Choosing several for F10: its checkbox, and whether it's ticked. */
  selecting?: { checked: boolean; onToggle: () => void } | undefined;
  offline: boolean;
};

/** One of F02's cards. */
export function ProductCard(props: ProductCardProps) {
  const { product } = props;
  const changeable = props.editable && !product.archived && product.state !== "removed";
  return (
    <Card testID={`products-item-${product.registration}`}>
      <CardHead card={product} />
      <View style={styles.badges}>
        <Badge label={tp(`products.state.${product.state}`)} testID={`products-state-${product.registration}`} />
      </View>
      <Rows bare rows={[{ label: tp("products.sold"), value: product.condition }]} />
      {changeable ? (
        <Picker
          label={tp("products.availabilityLabel")}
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
        <Rows
          bare
          rows={[
            {
              label: tp("products.availabilityLabel"),
              value: tp(`products.availability.${product.availability}`),
              testID: `products-availability-${product.registration}`,
            },
          ]}
        />
      )}
      {props.error ? (
        <Txt variant="sub" tone="critical" accessibilityRole="alert" testID={`products-error-${product.registration}`}>
          {props.error}
        </Txt>
      ) : null}
      {product.archived ? (
        <Txt variant="sub">{tp("products.archived")}</Txt>
      ) : silent(product) ? (
        <Txt variant="sub">{tp("products.noDemand")}</Txt>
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
    </Card>
  );
}

/** A proposal waiting, as F02 lists it after the registrations. */
export type PendingView = {
  id: string;
  title: string;
  line: string;
  status: string;
  /** Whether the shop sent a reference photo: its private placeholder, else the missing-photo state. */
  photo: boolean;
};

/** F02's pending card: what the proposal is, that it isn't registered, and that it brings nothing. */
export function PendingCard({ view, onFollow }: { view: PendingView; onFollow: () => void }) {
  const named = view.line ? tp("products.named", { title: view.title, line: view.line }) : view.title;
  return (
    <Card testID={`products-pending-${view.id}`}>
      <View style={styles.badges}>
        <Badge
          label={tp("proposals.pending.badge", { status: view.status })}
          testID={`products-pending-status-${view.id}`}
        />
      </View>
      <View testID={`products-head-${view.id}`}>
        <Txt variant="section">{view.title}</Txt>
        {view.line ? <Txt variant="sub">{view.line}</Txt> : null}
      </View>
      {view.photo ? <EvidencePhoto wide /> : <ProductPhoto photo={null} wide />}
      <Rows
        bare
        rows={[
          { label: tp("proposals.rows.registration"), value: tp("proposals.rows.pending") },
          { label: tp("proposals.rows.availability"), value: tp("products.availability.unknown") },
        ]}
      />
      <Txt variant="sub">{tp("proposals.pending.none")}</Txt>
      <Link
        label={tp("proposals.pending.follow")}
        accessibilityLabel={tp("proposals.pending.followOn", { product: named })}
        onPress={onFollow}
        chevron
        testID={`products-pending-follow-${view.id}`}
      />
    </Card>
  );
}

export type ProductsProps = {
  header: ReactNode;
  /** "Maison Awa · Gounghin". */
  place: string;
  /** The person's roles at the branch ("Responsable"). */
  role?: string | undefined;
  /** The registrations the filters leave; null while they're read. */
  items: readonly ProductView[] | null;
  /** The branch has registered nothing at all: F03. */
  none: boolean;
  stopped?: Stopped | null | undefined;
  stale?: ProStale | null | undefined;
  stateFilter: StateFilter;
  availabilityFilter: AvailabilityFilter;
  onStateFilter: (value: StateFilter) => void;
  onAvailabilityFilter: (value: AvailabilityFilter) => void;
  /** Which picker is open: "state", "availability", or a registration's id. */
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
  /** What the last change did ("2 produits mis à jour."). */
  notice?: string | null | undefined;
  onAdd: () => void;
  /** The branch's proposals waiting for Studio or for its answer (slice 3b), after its products. */
  pending?: readonly PendingView[] | undefined;
  onFollow?: ((proposal: string) => void) | undefined;
  offline: boolean;
};

/** The branch's pending proposals, each with its way to follow it. */
function Pending({ pending, onFollow }: Pick<ProductsProps, "pending" | "onFollow">) {
  if (!pending || !onFollow) return null;
  return pending.map((view) => (
    <PendingCard
      key={view.id}
      view={view}
      onFollow={() => {
        onFollow(view.id);
      }}
    />
  ));
}

/** F02 · Mes produits and F03 · Aucun produit. */
export function Products(props: ProductsProps) {
  const { items, selected } = props;
  const dock = !props.editable ? undefined : selected ? (
    <Dock place={props.place}>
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
    <Dock place={props.place}>
      <Button label={tp("products.add")} onPress={props.onAdd} disabled={props.offline} testID="products-add" />
    </Dock>
  );
  return (
    <Screen testID={props.none ? "products-none" : "products"} tabbed header={props.header} dock={dock}>
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("products.title")}</Txt>
      {props.none ? null : <Txt variant="sub">{tp("products.of", { place: props.place })}</Txt>}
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
            <Txt variant="sub">{props.place}</Txt>
          </StatusCard>
          <Pending {...props} />
        </>
      ) : (
        <>
          <Picker
            label={tp("products.stateFilter")}
            value={props.stateFilter}
            options={[
              { value: "all", label: tp("products.filters.allStates") },
              { value: "active", label: tp("products.filters.active") },
              { value: "paused", label: tp("products.filters.paused") },
              { value: "removed", label: tp("products.filters.removed") },
            ]}
            open={props.open === "state"}
            onOpen={() => {
              props.onOpen(props.open === "state" ? null : "state");
            }}
            onChoose={props.onStateFilter}
            id="products-filter-state"
          />
          <Picker
            label={tp("products.availabilityFilter")}
            value={props.availabilityFilter}
            options={[{ value: "all", label: tp("products.filters.allAvailabilities") }, ...availabilityOptions()]}
            open={props.open === "availability"}
            onOpen={() => {
              props.onOpen(props.open === "availability" ? null : "availability");
            }}
            onChoose={props.onAvailabilityFilter}
            id="products-filter-availability"
          />
          {items === null && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
          {items && items.length === 0 ? <Txt variant="sub">{tp("products.noneMatch")}</Txt> : null}
          {props.editable && items && items.length > 0 && !selected ? (
            <Link
              label={tp("products.select")}
              onPress={() => {
                props.onSelecting(true);
              }}
              role="button"
              testID="products-select"
            />
          ) : null}
          {items?.map((product) => (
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
          ))}
          <Pending {...props} />
          <Notice>{tp("products.notice")}</Notice>
        </>
      )}
      <Offline offline={props.offline && !props.stale} />
    </Screen>
  );
}

export type ShopTypesProps = {
  header: ReactNode;
  place: string;
  /** The person's roles at the branch ("Responsable"). */
  role?: string | undefined;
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
        <Dock place={props.place}>
          <Button
            label={tp("products.types.go")}
            onPress={props.onGo}
            disabled={props.types === null}
            testID="products-types-go"
          />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("products.types.title")}</Txt>
      <Txt variant="sub">{tp("products.types.several")}</Txt>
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
      <StatusCard icon="info" title={tp("products.types.noteTitle")}>
        <Txt>{tp("products.types.noteBody")}</Txt>
      </StatusCard>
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
  place: string;
  /** The person's roles at the branch ("Responsable"). */
  role?: string | undefined;
  words: string;
  onWords: (words: string) => void;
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
  const onPage = results?.filter((one) => one.picked).length ?? 0;
  return (
    <Screen
      testID={none ? "products-search-none" : "products-search"}
      tabbed
      header={props.header}
      dock={
        none ? (
          <Dock place={props.place}>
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
          <Dock place={props.place}>
            <Txt variant="strong" testID="products-selected">
              {counted("products.search.selectedOne", "products.search.selectedMany", props.selected)}
            </Txt>
            <Button
              label={tp("products.search.review")}
              onPress={props.onReview}
              disabled={props.selected === 0}
              testID="products-review"
            />
            <Txt variant="sub">{tp("products.search.nothingYet")}</Txt>
          </Dock>
        )
      }
    >
      <RoleLine role={props.role} />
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
      {!none && props.subcategories.length > 0 ? (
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
      {none ? null : <BrandPicker {...props} />}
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
          <View style={styles.pageRow}>
            <Txt variant="strong" testID="products-page">
              {tp("products.search.page", { page: props.page, pages: props.pages })}
            </Txt>
            <Txt variant="sub" style={styles.pageKept}>
              {tp("products.search.kept")}
            </Txt>
          </View>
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
          <Txt variant="sub">{counted("products.search.onPageOne", "products.search.onPageMany", onPage)}</Txt>
          <Txt variant="sub">{tp("products.search.phone")}</Txt>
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
  place: string;
  /** The person's roles at the branch ("Responsable"). */
  role?: string | undefined;
  /** The variant; null while it's read. */
  card: (CardView & { exact: string }) | null;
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
  return (
    <Screen
      testID="products-variant"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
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
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("products.variant.title")}</Txt>
      {props.stopped ? <Problems stopped={props.stopped} id="products-variant" /> : null}
      {card === null && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {card ? (
        <>
          {known ? (
            <Card>
              <CardHead card={card} />
            </Card>
          ) : (
            <>
              <CardHead card={card} />
              <Card>
                <Txt variant="section">{tp("products.variant.exact")}</Txt>
                <Txt>{card.title}</Txt>
                {card.exact ? <Txt variant="sub">{card.exact}</Txt> : null}
              </Card>
            </>
          )}
          {props.gone ? (
            <Txt variant="sub" tone="critical" testID="products-variant-gone">
              {tp("products.variant.gone")}
            </Txt>
          ) : (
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
  /** F08's and F09's line for it: "Enregistré", "Confirmation non reçue"… */
  outcome?: { label: string; line?: string | undefined; done: boolean } | undefined;
};

function Row({ row, id }: { row: RowView; id: string }) {
  return (
    <Card testID={id}>
      <CardHead card={row} />
      {row.outcome ? (
        <View style={styles.badges}>
          <Badge label={row.outcome.label} testID={`${id}-outcome`} />
        </View>
      ) : null}
      <Rows
        bare
        rows={[
          { label: tp("products.review.conditionLabel"), value: row.condition },
          ...(row.availability ? [{ label: tp("products.availabilityLabel"), value: row.availability }] : []),
        ]}
      />
      {row.outcome?.line ? <Txt variant="sub">{row.outcome.line}</Txt> : null}
    </Card>
  );
}

export type SelectionReviewProps = {
  header: ReactNode;
  place: string;
  /** The person's roles at the branch ("Responsable"). */
  role?: string | undefined;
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
        <Dock place={props.place}>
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
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("products.review.title")}</Txt>
      <Txt variant="sub">{tp("products.review.count", { count: props.rows.length })}</Txt>
      {props.rows.length === 0 ? <Txt variant="sub">{tp("products.review.empty")}</Txt> : null}
      {props.rows.map((row) => (
        <Row key={row.id} row={row} id={`products-row-${row.id}`} />
      ))}
      <Notice>{tp("products.review.notice")}</Notice>
      <Problems stopped={props.stopped ?? undefined} refusal={props.refusal} id="products-review" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

export type RegistrationResumeProps = {
  header: ReactNode;
  place: string;
  /** The person's roles at the branch ("Responsable"). */
  role?: string | undefined;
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
    tp("products.resume.kept"),
  ].join(" ");
  return (
    <Screen
      testID="products-resume"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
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
      <RoleLine role={props.role} />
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
  place: string;
  /** The person's roles at the branch ("Responsable"). */
  role?: string | undefined;
  rows: readonly RowView[];
  /** The branch's active registrations after this answer; null when the list wasn't known. */
  active: number | null;
  /** This answer's rows registered or already held. */
  confirmed: number;
  rejected: number;
  /** The server's time of the answer (T1). */
  at: string;
  onSee: () => void;
};

/** F09 · Produits enregistrés: the batch's answer, row by row, in the order sent. */
export function RegistrationDone(props: RegistrationDoneProps) {
  const at = new Date(props.at);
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
        <Dock place={props.place}>
          <Button label={tp("products.done.see")} onPress={props.onSee} testID="products-see" />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title">{title}</Txt>
      <StatusCard
        icon={props.confirmed > 0 ? "check" : "warning"}
        title={
          props.active !== null && props.active > 0
            ? counted("products.done.activeOne", "products.done.activeMany", props.active)
            : props.rejected === 0
              ? counted("products.done.confirmedOne", "products.done.confirmedMany", props.confirmed)
              : tp("products.done.keptRejected")
        }
        edge={props.confirmed > 0 ? "confirmed" : "warn"}
      >
        {props.active !== null && props.active > 0 ? (
          props.rejected === 0 ? (
            <Txt>{counted("products.done.confirmedOne", "products.done.confirmedMany", props.confirmed)}</Txt>
          ) : (
            <Txt>{tp("products.done.keptRejected")}</Txt>
          )
        ) : null}
        <Txt
          variant="sub"
          accessibilityLabel={tp("products.done.at", { when: formatFullDateTime(at), place: props.place })}
        >
          {tp("products.done.at", { when: formatDateTime(at, { now: at }), place: props.place })}
        </Txt>
      </StatusCard>
      {props.rows.map((row, index) => (
        <Row key={`${row.id}-${String(index)}`} row={row} id={`products-row-${row.id}`} />
      ))}
      <Notice>{tp("products.done.notice")}</Notice>
    </Screen>
  );
}

export type ChangeAction = "pause" | "resume" | "remove" | "confirm";

export type ProductChangesProps = {
  header: ReactNode;
  place: string;
  /** The person's roles at the branch ("Responsable"). */
  role?: string | undefined;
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
  const kind = action ?? "pause";
  return count === 1 ? tp(`products.change.go.${kind}One`) : tp(`products.change.go.${kind}Many`, { count });
};

/** F10 · Mettre en pause: pause, resume, removal or re-confirm, what stops and what stays said
 * first (cat §5.2, §5.3). */
export function ProductChanges(props: ProductChangesProps) {
  const stops = props.action === "pause" || props.action === "remove" || props.action === null;
  return (
    <Screen
      testID="products-change"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button
            label={goLabel(props.action, props.action === null ? props.chosen.length : props.changing)}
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
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("products.change.title")}</Txt>
      <Txt variant="sub">
        {props.chosen.length === 1
          ? tp("products.change.countOne", { place: props.place })
          : tp("products.change.countMany", { count: props.chosen.length, place: props.place })}
      </Txt>
      <Card>
        <Txt variant="section">{tp("products.change.yours")}</Txt>
        {props.chosen.map((one) => (
          <Txt key={one.id} testID={`products-chosen-${one.id}`}>
            {one.title}
          </Txt>
        ))}
      </Card>
      <View accessibilityRole="radiogroup" accessibilityLabel={tp("products.change.title")}>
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
      {stops ? (
        <>
          <StatusCard icon="info" title={tp("products.change.stops")}>
            <Txt>{tp("products.change.stopsBody")}</Txt>
            {props.action === "remove" ? <Txt>{tp("products.change.removeBody")}</Txt> : null}
          </StatusCard>
          <Card>
            <Txt variant="section">{tp("products.change.stays")}</Txt>
            <Txt>{tp("products.change.staysBody")}</Txt>
          </Card>
        </>
      ) : (
        <StatusCard icon="info" title={tp("products.change.changes")}>
          <Txt>{tp(props.action === "resume" ? "products.change.resumeBody" : "products.change.confirmBody")}</Txt>
        </StatusCard>
      )}
      <Problems stopped={props.stopped ?? undefined} refusal={props.refusal} id="products-change" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 6 },
  grow: { flex: 1 },
  centred: { textAlign: "center" },
  headRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  headStacked: { gap: 12 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photo: {
    width: 104,
    minHeight: 120,
    borderRadius: radius.control,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    padding: 6,
  },
  dashed: { borderWidth: 1.5, borderStyle: "dashed", borderColor: hairline.card, backgroundColor: color.cream },
  photoWide: { width: "100%", minHeight: 160 },
  image: { width: 92, height: 92, borderRadius: radius.control },
  imageWide: { width: 160, height: 160 },
  dock: { gap: 8 },
  pageRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: 8 },
  pageKept: { flexShrink: 1, textAlign: "right" },
  pageButtons: { flexDirection: "row", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  noted: { flexDirection: "row", alignItems: "center", gap: 8 },
});
