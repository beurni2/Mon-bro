// A product added, on Studio's server (ADR-083; cat §2.1, §2.2, §3.2, §4.1; FQ53; T54, T64, T71): what the page
// (./add-product.tsx) asks once its photos' files have arrived. One press does all of it, in order:
// 1. the files are waited for, so nothing is made for a photo the service refuses;
// 2. a new general product is created, then the product in it, both drafts, from the category's published
//    attributes and the general product as Studio reads them itself;
// 3. each takes its photos on its draft (../[id]/photo/steps.ts `place`, which reads what's already done and never does
//    it twice), a general product chosen while still a draft too: the product all of them, its general product the main
//    one;
// 4. each is published, the general product first, once the product's other checks pass: a product the catalog already
//    holds under another name never makes its general product public, which can't be undone (T64).
// Each creation goes under one key of the page's, and the page holds its fields while a send is in doubt: so after a
// stop, a lost answer or a double press, the same press takes up where it stopped, and makes nothing twice. Once the
// product is made, what stops it for good (a check to answer, a photo refused) is for its own page: it's a draft there.
import {
  call,
  type ApiErrorBody,
  type CatalogEntryBody,
  type CatalogImageBody,
  type PublishPreviewBody,
  type StudioCategoryListBody,
} from "../../../../../src/api.ts";
import { commandOf, digestOf } from "../../../../../src/command.ts";
import { storageOrigin } from "../../../../../src/config.ts";
import { entryIdOf, imagesOf, latest, titleOf } from "../../../../../src/entries.ts";
import {
  EMPTY,
  familyCreateBody,
  schemaOf,
  typedOf,
  variantCreateBody,
  type InvalidFields,
} from "../../../../../src/entry-form.ts";
import type { NewProduct } from "../../../../../src/new-product.ts";
import { photoIdsOf, pickPhoto, type Refusal } from "../../../../../src/photos.ts";
import type { StudioOperation, StudioRole } from "../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../src/viewer.ts";
import type { Auth } from "../../../signed-step.ts";
import { place, placeStateOf, type PlaceOutcome, type PlaceState, type Placing } from "../[id]/photo/steps.ts";
import { fieldOf } from "../[id]/save.ts";

/** How far the product has come, which the page sends back with each press. */
export interface AddState {
  /** The keys its creations go under, made by the page (T54). */
  readonly keys: { readonly family: string; readonly product: string };
  /** The general product created with it, and the product. */
  readonly family?: string;
  readonly product?: string;
  /** The general product chosen, when it's still a draft: it's published with the product, and shows its main photo
   * unless it has its own. */
  readonly drafted?: { readonly id: string; readonly title: string; readonly photos: readonly string[] } | undefined;
  /** What the general product, new or a draft, said when the product was made in it (`saidBy`). */
  readonly said?: string | undefined;
  readonly familyPhotos?: PlaceState;
  readonly photos?: PlaceState;
}

/** How it ended. Each but the session's end carries the state to keep. */
export type AddOutcome =
  | ({ readonly state: AddState } &
      /** It's in the catalog, published or not: its page says what's left. */
      (
        | { readonly kind: "made"; readonly id: string }
        /** A file is still being checked, or a photo's public sizes made. */
        | { readonly kind: "waiting" }
        /** Fields refused: nothing was made of what they describe. */
        | { readonly kind: "fields"; readonly fields: InvalidFields }
        /** The service refused a photo's file, or no longer has it. */
        | { readonly kind: "file"; readonly photo: string; readonly refusal: Refusal }
        | { readonly kind: "lost"; readonly photo: string }
        /** The category or the general product takes no product any more. */
        | { readonly kind: "gone" }
        /** The general product isn't as the page showed it, a draft changed or published since: nothing was made. */
        | { readonly kind: "changed" }
        /** No answer: it may be made. */
        | { readonly kind: "maybe" }
        /** What had to be read first got no answer: nothing was sent. */
        | { readonly kind: "unread" }
        | { readonly kind: "refused"; readonly reference: string }
        | {
            readonly kind: "forbidden";
            readonly operation: StudioOperation;
            readonly roles: readonly StudioRole[] | null;
            readonly reference: string;
          }
      ))
  | { readonly kind: "ended" };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The state the browser sent back, checked; null without its keys. */
export function addStateOf(value: unknown): AddState | null {
  if (!isRecord(value) || !isRecord(value["keys"])) return null;
  const key = (sent: unknown) => commandOf({ key: sent, sentFor: null })?.key ?? null;
  const [family, product] = [key(value["keys"]["family"]), key(value["keys"]["product"])];
  if (family === null || product === null || family === product) return null;
  const [made, own] = [entryIdOf(value["family"]), entryIdOf(value["product"])];
  const drafted = isRecord(value["drafted"]) ? value["drafted"] : null;
  const chosen = entryIdOf(drafted?.["id"]);
  return {
    keys: { family, product },
    ...(made === null ? {} : { family: made }),
    ...(own === null ? {} : { product: own }),
    ...(drafted === null || chosen === null || typeof drafted["title"] !== "string"
      ? {}
      : { drafted: { id: chosen, title: drafted["title"].slice(0, 80), photos: photoIdsOf(drafted["photos"]) ?? [] } }),
    ...(typeof value["said"] === "string" ? { said: value["said"].slice(0, 60) } : {}),
    familyPhotos: placeStateOf(value["familyPhotos"]),
    photos: placeStateOf(value["photos"]),
  };
}

type Failed = { readonly kind: "unreachable" } | { readonly kind: "error"; readonly error: ApiErrorBody };

/** What a failure no step handles in its own way comes to. A read with no answer leaves nothing in doubt. */
async function failed(operation: StudioOperation, result: Failed, state: AddState): Promise<AddOutcome> {
  if (result.kind === "unreachable") return { kind: operation.startsWith("create") ? "maybe" : "unread", state };
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { kind: "ended" };
    case "FORBIDDEN":
      return { kind: "forbidden", state, operation, roles: await viewerRoles(), reference };
    case "NOT_FOUND":
    case "STATE_CONFLICT":
      return { kind: "gone", state };
    default:
      return { kind: "refused", state, reference };
  }
}

/** Why a photo's file can't be used, or isn't yet; null once it can. */
async function fileStop(id: string, state: AddState, { token, mock }: Auth): Promise<AddOutcome | null> {
  const path = `/v1/studio/catalog-images/${encodeURIComponent(id)}`;
  const result = await call<CatalogImageBody>("getStudioCatalogImage", { method: "get", path, token, mock });
  if (!result.ok) {
    const stop = await failed("getStudioCatalogImage", result, state);
    return stop.kind === "gone" ? { kind: "lost", state, photo: id } : stop;
  }
  const photo = pickPhoto(result.data, storageOrigin());
  if (photo?.id !== id) return { kind: "unread", state };
  switch (photo.state) {
    case "uploading":
    case "checking":
      return { kind: "waiting", state };
    case "refused":
      return { kind: "file", state, photo: id, refusal: photo.refusal ?? "unreadable" };
    case "to_review":
    case "approved":
      return null;
    case "rejected":
    case "revoked":
      return { kind: "lost", state, photo: id };
  }
}

const titled = ({ title, ...rest }: InvalidFields): InvalidFields =>
  title === undefined ? rest : { ...rest, family_name: title };

/** The photos an entry's latest version shows. */
const photosOf = (entry: CatalogEntryBody): readonly string[] => {
  const version = latest(entry);
  return version === undefined ? [] : imagesOf(version).map(({ id }) => id);
};

/** What a general product says of all its products, whatever its photos: published, it's fixed (T64). */
const saidBy = (family: CatalogEntryBody): Promise<string> => {
  const version = latest(family);
  return digestOf([
    version?.title,
    version?.attributes.map((attribute) => [attribute.key, typedOf(attribute)]),
    version?.required_attribute_keys,
    version?.aliases,
  ]);
};

/** Creates the product, and its general product when it's new: the state with their ids, or how it stopped. */
async function create(from: AddState, asked: NewProduct, auth: Auth): Promise<AddState | AddOutcome> {
  let state: AddState = { ...from, drafted: undefined, said: undefined };
  const { token, mock } = auth;
  const stops = await Promise.all(asked.photos.map(({ id }) => fileStop(id, state, auth)));
  // What's to put right is said before what only waits.
  const stop = stops.find((one) => one !== null && one.kind !== "waiting") ?? stops.find((one) => one !== null);
  if (stop != null) return stop;
  const categories = await call<StudioCategoryListBody>("listStudioCategories", {
    method: "get",
    path: "/v1/studio/categories",
    token,
    mock,
  });
  if (!categories.ok) return failed("listStudioCategories", categories, state);

  const post = async (
    operation: "createCatalogFamily" | "createCatalogVariant",
    path: string,
    body: object,
    idempotencyKey: string,
  ): Promise<{ readonly entry: CatalogEntryBody } | AddOutcome> => {
    const result = await call<CatalogEntryBody>(operation, { method: "post", path, body, token, idempotencyKey, mock });
    // Made, but with an id Studio wouldn't open: in doubt, and the same press gets the same answer.
    if (result.ok) return entryIdOf(result.data.id) === null ? { kind: "maybe", state } : { entry: result.data };
    if (result.kind === "error" && result.error.code === "INVALID_REQUEST") {
      const field = fieldOf(result.error.param);
      if (field === "family_id" || field === "category_id") return { kind: "gone", state };
      const fields: InvalidFields = { [field]: "format" };
      return { kind: "fields", state, fields: operation === "createCatalogFamily" ? titled(fields) : fields };
    }
    return failed(operation, result, state);
  };

  let family: CatalogEntryBody;
  const known = "id" in asked.family ? asked.family.id : state.family;
  if (known !== undefined) {
    const path = `/v1/studio/catalog-entries/${encodeURIComponent(known)}`;
    const read = await call<CatalogEntryBody>("getStudioCatalogEntry", { method: "get", path, token, mock });
    if (!read.ok) return failed("getStudioCatalogEntry", read, state);
    family = read.data;
    if (family.id !== known) return { kind: "unread", state };
    if (family.kind !== "family" || family.state === "archived") return { kind: "gone", state };
    // What its products state is what the page showed: a draft still changes, and one published is said otherwise.
    const version = family.published === undefined ? family.version : undefined;
    if ("id" in asked.family && asked.family.draft !== version) return { kind: "changed", state };
    if ("id" in asked.family && version !== undefined) {
      state = { ...state, drafted: { id: known, title: titleOf(family), photos: photosOf(family) } };
    }
  } else if ("title" in asked.family) {
    if (!categories.data.items.some((one) => one.id === asked.category)) return { kind: "gone", state };
    const schema = schemaOf(categories.data.items, asked.category);
    const built = familyCreateBody(asked.category, schema, { ...EMPTY, ...asked.family });
    if ("invalid" in built) return { kind: "fields", state, fields: titled(built.invalid) };
    const made = await post("createCatalogFamily", "/v1/studio/catalog-families", built.body, state.keys.family);
    if ("kind" in made) return made;
    family = made.entry;
    state = { ...state, family: family.id };
  } else return { kind: "gone", state };
  state = { ...state, said: await saidBy(family) };

  const schema = schemaOf(categories.data.items, family.category_id);
  const built = variantCreateBody(family.id, schema, family.published ?? family.draft, asked.values);
  if ("invalid" in built) return { kind: "fields", state, fields: built.invalid };
  const made = await post("createCatalogVariant", "/v1/studio/catalog-variants", built.body, state.keys.product);
  return "kind" in made ? made : { ...state, product: made.entry.id };
}

/** What leaves the page to send again, as is: each else ends on the product's page. */
const again = (outcome: PlaceOutcome | null) =>
  outcome !== null &&
  (outcome.kind === "maybe" ||
    outcome.kind === "unread" ||
    outcome.kind === "refused" ||
    outcome.kind === "forbidden" ||
    outcome.kind === "ended")
    ? outcome
    : null;

/** What its general product takes with this press: the product's main photo when it has none, and its publication. Null
 * for one that's published, or a draft left as it is; "bare" for one that waits for a photo the page didn't send it. */
function generalPlacing(
  { family, drafted }: AddState,
  { family: asked, photos: [main], copy, publish }: NewProduct,
): Placing | "bare" | null {
  const whole =
    "title" in asked
      ? family === undefined
        ? null
        : { id: family, title: asked.title, photos: [] }
      : publish && drafted !== undefined
        ? drafted
        : null;
  if (whole === null || main === undefined) return null;
  const { id: entryId, title, photos: shown } = whole;
  if (shown.length > 0) return { entryId, shown, photos: shown.map((id) => ({ id, words: null })) };
  // An exact photo is its variant's alone (cat §4.1): the same file sent twice shows one like it here.
  const like = main.words === null ? null : ({ ...main.words, kind: "representative" } as const);
  if (main.words?.kind !== "exact") return { entryId, shown, photos: [{ id: main.id, words: like }] };
  if (copy === null || like === null) return "bare";
  return { entryId, shown, photos: [{ id: copy, words: { ...like, alt: title } }] };
}

/** Whether the product may be published with its general product (`whole`), read before either is made public: that one
 * still says what it said when the product was made in it, and the product passes every other check. If not, or if one of
 * them can't be read any more, it's for the product's own page. */
async function passes(
  id: string,
  whole: string,
  state: AddState,
  { token, mock }: Auth,
): Promise<boolean | AddOutcome> {
  const path = `/v1/studio/catalog-entries/${encodeURIComponent(whole)}`;
  const read = await call<CatalogEntryBody>("getStudioCatalogEntry", { method: "get", path, token, mock });
  if (!read.ok) {
    const stop = await failed("getStudioCatalogEntry", read, state);
    return stop.kind === "gone" ? false : stop;
  }
  if (read.data.id !== whole) return { kind: "unread", state };
  if ((await saidBy(read.data)) !== state.said) return false;
  const result = await call<PublishPreviewBody>("previewCatalogPublish", {
    method: "get",
    path: `/v1/studio/catalog-entries/${encodeURIComponent(id)}/publish-preview`,
    token,
    mock,
  });
  if (!result.ok) {
    const stop = await failed("previewCatalogPublish", result, state);
    return stop.kind === "gone" ? false : stop;
  }
  if (result.data.entry_id !== id) return { kind: "unread", state };
  return result.data.checks.every(({ check, passed }) => passed || check === "family");
}

/** Adds the product. */
export async function add(from: AddState, asked: NewProduct, auth: Auth): Promise<AddOutcome> {
  let state = from;
  if (state.product === undefined) {
    const created = await create(state, asked, auth);
    if ("kind" in created) return created;
    state = created;
  }
  const { product } = state;
  const { photos, publish } = asked;
  if (product === undefined) return { kind: "unread", state };
  if (photos.length === 0) return { kind: "made", state, id: product };

  const placing = generalPlacing(state, asked);
  const general = async (first: boolean): Promise<PlaceOutcome | null> => {
    if (placing === null || placing === "bare") return null;
    const outcome = await place(state.familyPhotos ?? {}, { ...placing, first }, auth);
    if (outcome.kind !== "ended") state = { ...state, familyPhotos: outcome.state };
    return outcome;
  };
  const own = async (first: boolean): Promise<PlaceOutcome> => {
    const outcome = await place(state.photos ?? {}, { entryId: product, shown: [], photos, first }, auth);
    if (outcome.kind !== "ended") state = { ...state, photos: outcome.state };
    return outcome;
  };
  const stopped = (outcome: PlaceOutcome | null): AddOutcome | null => {
    const stop = again(outcome);
    return stop === null || stop.kind === "ended" ? stop : { ...stop, state };
  };

  // The photos first, on both: alone, the product is published with its own.
  const pictured = await general(false);
  const placed = await own(publish && placing === null);
  const early = stopped(pictured) ?? stopped(placed);
  if (early !== null) return early;
  if (pictured?.kind === "waiting" || placed.kind === "waiting") return { kind: "waiting", state };
  if (!publish || placing === null || placing === "bare") return { kind: "made", state, id: product };
  if (pictured?.kind !== "done" || placed.kind !== "done" || placed.published) {
    return { kind: "made", state, id: product };
  }
  // Then its general product, only when the product can be published too, and the product.
  const clear = await passes(product, placing.entryId, state, auth);
  if (typeof clear !== "boolean") return clear;
  if (clear) {
    const whole = await general(true);
    const last = whole?.kind === "done" && whole.published ? await own(true) : null;
    const late = stopped(whole) ?? stopped(last);
    if (late !== null) return late;
    if (whole?.kind === "waiting" || last?.kind === "waiting") return { kind: "waiting", state };
  }
  return { kind: "made", state, id: product };
}
