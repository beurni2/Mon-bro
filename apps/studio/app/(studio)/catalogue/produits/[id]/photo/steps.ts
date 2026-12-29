// A product's one to five photos put on it, on Studio's server (cat §3.2, §4.1, §4.2; ADR-082, ADR-084; T6, T7, T54,
// T64, T71): what the page (./flow.tsx) asks once its new files have arrived. One press does the three things that make
// them public, in order:
// 1. each new photo is approved with what the operator said of it (`decideCatalogImage`): this very product or one like
//    it, why Mon Bro may show it, its source, its description, and that it was compared with the product; then their
//    public sizes are waited for, so a published product is never without the photos it had and those it's given;
// 2. the whole list, in order, goes on the product's draft (`saveCatalogVersion`), which changes nothing else;
// 3. a published product whose photos are all that changes is published with them (`publishCatalogEntry`). One never
//    published, or whose draft holds other changes, keeps them in its draft: publishing them is the operator's to decide,
//    unless it's being added now (`first`; ../../nouveau/steps.ts).
// Each time, what's already done is read first and never done twice: so after a stop, a lost answer or a double press,
// the same press takes up where it stopped. Each write names the version just read (`If-Match`); what moved between the
// two is read once more. A product whose photos someone else changed since the page read them is said so, and keeps
// theirs.
import { randomUUID } from "node:crypto";

import {
  call,
  type ApiErrorBody,
  type CatalogEntryBody,
  type CatalogImageBody,
  type CatalogImageUploadBody,
} from "../../../../../../src/api.ts";
import { type CommandKey, commandOf, digestOf, keyFor, pressOf } from "../../../../../../src/command.ts";
import { storageOrigin } from "../../../../../../src/config.ts";
import { imagesOf, latest, type EntryVersion } from "../../../../../../src/entries.ts";
import { photoAlone } from "../../../../../../src/entry-changes.ts";
import type { VersionChangeBody } from "../../../../../../src/entry-form.ts";
import {
  approvalBody,
  PHOTOS_MAX,
  photoIdsOf,
  pickPhoto,
  placedOf,
  sameOrder,
  shownPhoto,
  type PlacedPhoto,
  type Refusal,
  type WordField,
} from "../../../../../../src/photos.ts";
import { idOf } from "../../../../../../src/reading.ts";
import type { StudioOperation, StudioRole } from "../../../../../../src/roles.ts";
import { viewerRoles } from "../../../../../../src/viewer.ts";
import type { Auth } from "../../../../signed-step.ts";
import type { UploadDoor } from "../../../../upload-steps.ts";

export const PHOTO_DOOR: UploadDoor<CatalogImageUploadBody> = {
  operation: "createStudioCatalogUpload",
  path: "/v1/studio/catalog-images",
  made: (answer) => ({ id: answer.image_id, upload: answer.upload }),
};

/** What's asked: which photos a product shows, and in which order. */
export interface Placing {
  readonly entryId: string;
  /** The photos its latest version showed when the page read it, in order. */
  readonly shown: readonly string[];
  /** Those it's to show, one to five, the first its main one. */
  readonly photos: readonly PlacedPhoto[];
  /** A product just made, published with its photos (ADR-083): its first draft holds nothing else to decide. */
  readonly first?: boolean;
  /** The product has a draft: the list is saved even as it was, since the draft may name a photo withdrawn since, which
   * only a save takes off it. */
  readonly again?: boolean;
}

/** The commands' keys, and how far the photos have come, for what the page says when it stops there. */
export interface PlaceState {
  /** The key each photo's approval goes under, by its id. */
  readonly decide?: Readonly<Record<string, CommandKey>>;
  readonly publish?: CommandKey;
  /** The photos approved: what was said of them no longer changes. */
  readonly approved?: readonly string[];
  /** The photos this page last put on the product's draft, in order: its own, never someone else's change. */
  readonly saved?: readonly string[] | undefined;
}

/** How it ended. Each but the session's end carries the state to keep. */
export type PlaceOutcome = (Stop & { readonly state: PlaceState }) | { readonly kind: "ended" };

/** The same, but the session's end, without its state. */
type Stop =
  | { readonly kind: "done"; readonly published: boolean }
  /** What the operator says of a photo lacks something. */
  | { readonly kind: "words"; readonly photo: string; readonly fields: readonly WordField[] }
  /** A file is still being checked, or its public sizes made. */
  | { readonly kind: "waiting" }
  /** The worker refused a file. */
  | { readonly kind: "file"; readonly photo: string; readonly refusal: Refusal }
  /** A photo can't go on this product: withdrawn since, or another product's own. Null when the API doesn't say which. */
  | { readonly kind: "unfit"; readonly photo: string | null }
  /** No answer: they may be in place. */
  | { readonly kind: "maybe" }
  /** What had to be read first got no answer: nothing was sent. */
  | { readonly kind: "unread" }
  /** Someone else changed the product's photos since the page read them. */
  | { readonly kind: "changed" }
  /** The product or a photo keeps changing under the press. */
  | { readonly kind: "moved" }
  | { readonly kind: "archived" }
  | { readonly kind: "gone" }
  | { readonly kind: "refused"; readonly reference: string }
  | {
      readonly kind: "forbidden";
      readonly operation: StudioOperation;
      readonly roles: readonly StudioRole[] | null;
      readonly reference: string;
    };
type Stopped = Stop | { readonly kind: "ended" };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The state the browser sent back, checked. How far the photos had come is read again at each press: `saved` only says
 * which list is this page's own, not someone else's change. */
export function placeStateOf(value: unknown): PlaceState {
  if (!isRecord(value)) return {};
  const decide = Object.entries(isRecord(value["decide"]) ? value["decide"] : {})
    .slice(0, PHOTOS_MAX * 4)
    .flatMap(([id, sent]) => {
      const command = commandOf(sent);
      return idOf(id) === null || command === null ? [] : [[id, command] as const];
    });
  const [publish, approved, saved] = [
    commandOf(value["publish"]),
    photoIdsOf(value["approved"]),
    photoIdsOf(value["saved"]),
  ];
  return {
    ...(decide.length === 0 ? {} : { decide: Object.fromEntries(decide) }),
    ...(publish === null ? {} : { publish }),
    ...(approved === null ? {} : { approved }),
    ...(saved === null ? {} : { saved }),
  };
}

/** What the browser asked, checked, or null for anything the page wouldn't send. */
export function placingOf(value: unknown): Placing | null {
  if (!isRecord(value)) return null;
  const [entryId, shown, photos] = [idOf(value["entryId"]), photoIdsOf(value["shown"]), placedOf(value["photos"])];
  return entryId === null || shown === null || photos === null || photos.length === 0
    ? null
    : { entryId, shown, photos, ...(value["again"] === true ? { again: true } : {}) };
}

type Failed = { readonly kind: "unreachable" } | { readonly kind: "error"; readonly error: ApiErrorBody };

/** What a failure no step handles in its own way comes to. A read with no answer leaves nothing in doubt. */
async function failed(operation: StudioOperation, result: Failed): Promise<Stopped> {
  if (result.kind === "unreachable") return { kind: operation.startsWith("get") ? "unread" : "maybe" };
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { kind: "ended" };
    case "FORBIDDEN":
      return { kind: "forbidden", operation, roles: await viewerRoles(), reference };
    case "NOT_FOUND":
      return { kind: "gone" };
    default:
      return { kind: "refused", reference };
  }
}

const imagePath = (id: string) => `/v1/studio/catalog-images/${encodeURIComponent(id)}`;
const entryPath = (id: string) => `/v1/studio/catalog-entries/${encodeURIComponent(id)}`;

const readEntry = (id: string, { token, mock }: Auth) =>
  call<CatalogEntryBody>("getStudioCatalogEntry", { method: "get", path: entryPath(id), token, mock });

/** One photo's approval: the key it goes under, whether it's approved, and how it stopped, or null to go on. */
interface Approval {
  readonly key: CommandKey | undefined;
  readonly approved: boolean;
  readonly stop: Stopped | null;
}

/** Approves a photo unless it is. */
async function approve(
  from: CommandKey | undefined,
  entryId: string,
  { id, words }: PlacedPhoto,
  { token, mock }: Auth,
): Promise<Approval> {
  let key = from;
  const ends = (stop: Stopped, approved = false): Approval => ({ key, approved, stop });
  for (let read = 1; ; read += 1) {
    const result = await call<CatalogImageBody>("getStudioCatalogImage", {
      method: "get",
      path: imagePath(id),
      token,
      mock,
    });
    if (!result.ok) {
      const stop = await failed("getStudioCatalogImage", result);
      return ends(stop.kind === "gone" ? { kind: "unfit", photo: id } : stop);
    }
    const photo = pickPhoto(result.data, storageOrigin());
    if (photo?.id !== id) return ends({ kind: "unread" });
    switch (photo.state) {
      case "approved":
        return { key, approved: true, stop: shownPhoto(photo).preparing ? { kind: "waiting" } : null };
      case "uploading":
      case "checking":
        return ends({ kind: "waiting" });
      case "refused":
        return ends({ kind: "file", photo: id, refusal: photo.refusal ?? "unreadable" });
      case "rejected":
      case "revoked":
        return ends({ kind: "unfit", photo: id });
      case "to_review":
        break;
    }
    const built = approvalBody(words, entryId);
    if ("missing" in built) return ends({ kind: "words", photo: id, fields: built.missing });
    const { body } = built;
    key = await keyFor(key, await digestOf({ id, version: photo.version, body }), pressOf(null));
    const decided = await call<CatalogImageBody>("decideCatalogImage", {
      method: "post",
      path: `${imagePath(id)}/decisions`,
      body,
      token,
      idempotencyKey: key.key,
      ifMatch: photo.version,
      mock,
    });
    // Its sizes are made from now: the next look says when they are.
    if (decided.ok) return ends({ kind: "waiting" }, true);
    if (decided.kind === "error") {
      const { code, param } = decided.error;
      // Decided meanwhile, by an earlier press whose answer was lost for one: what it is now is read again.
      if ((code === "VERSION_CONFLICT" || code === "STATE_CONFLICT") && read < READS) continue;
      if (code === "VERSION_CONFLICT" || code === "STATE_CONFLICT") return ends({ kind: "moved" });
      if (code === "IDEMPOTENCY_MISMATCH") key = { key: randomUUID(), sentFor: null };
      const field = code === "INVALID_REQUEST" ? fieldOf(param) : null;
      // A product archived since takes no photo: that, rather than what was said of it.
      if (field === "kind") {
        const entry = await readEntry(entryId, { token, mock });
        if (entry.ok && entry.data.state === "archived") return ends({ kind: "archived" });
      }
      if (field !== null) return ends({ kind: "words", photo: id, fields: [field] });
    }
    return ends(await failed("decideCatalogImage", decided));
  }
}

/** Which of several photos' stops is said: what ends the press for good, then what's in doubt, then what the operator
 * puts right; a wait only when nothing else stopped. */
const FIRST: readonly Stopped["kind"][] = ["ended", "forbidden", "maybe", "archived", "file", "words", "unfit"];
const rank = ({ kind }: Stopped): number =>
  kind === "waiting" ? FIRST.length + 1 : FIRST.includes(kind) ? FIRST.indexOf(kind) : FIRST.length;

/** How many times what moved is read, so a step never turns round. A press may meet twice what an earlier one, whose
 * answer was lost, is still doing: its save, then its publication. */
const READS = 3;

/** The field an INVALID_REQUEST names, as the page says it. */
function fieldOf(param: string | undefined): WordField | null {
  if (param === undefined) return null;
  if (param === "shows" || param.startsWith("shows.")) return "kind";
  const fields: Readonly<Record<string, WordField>> = { rights_basis: "rights", source: "source", alt_text: "alt" };
  return fields[param] ?? null;
}

/** Whether a version shows these photos, in this order; never when there are none to compare it with. */
const names = (version: EntryVersion | undefined, photos: readonly string[] | undefined): boolean =>
  photos !== undefined && sameOrder(version === undefined ? [] : imagesOf(version).map(({ id }) => id), photos);

/** Puts the photos on the product. */
export async function place(from: PlaceState, asked: Placing, auth: Auth): Promise<PlaceOutcome> {
  const { entryId, shown, photos, first = false, again = false } = asked;
  const { token, mock } = auth;
  let state = from;
  const ends = (stop: Stopped): PlaceOutcome => (stop.kind === "ended" ? stop : { ...stop, state });
  const ids = photos.map(({ id }) => id);
  // Those it shows already are approved, and seen: only the others are looked at, all at once.
  const added = photos.filter(({ id }) => !shown.includes(id));
  const looked = await Promise.all(
    added.map(async (photo) => [photo.id, await approve(from.decide?.[photo.id], entryId, photo, auth)] as const),
  );
  if (looked.length > 0) {
    const keys = looked.flatMap(([id, { key }]) => (key === undefined ? [] : [[id, key] as const]));
    state = {
      ...state,
      ...(keys.length === 0 ? {} : { decide: Object.fromEntries(keys) }),
      // Approved once, a photo stays so, whatever this look came to.
      approved: ids.filter(
        (id) => from.approved?.includes(id) === true || looked.some(([one, { approved }]) => one === id && approved),
      ),
    };
  }
  const stops = looked.flatMap(([, { stop }]) => (stop === null ? [] : [stop])).sort((a, b) => rank(a) - rank(b));
  if (stops[0] !== undefined) return ends(stops[0]);
  for (let read = 1; ; read += 1) {
    const result = await readEntry(entryId, auth);
    if (!result.ok) return ends(await failed("getStudioCatalogEntry", result));
    let entry = result.data;
    if (entry.id !== entryId) return ends({ kind: "unread" });
    if (entry.state === "archived") {
      state = { ...state, saved: undefined };
      return ends({ kind: "archived" });
    }
    const version = latest(entry);
    if (!names(version, ids) && !names(version, shown) && !names(version, state.saved)) {
      state = { ...state, saved: undefined };
      return ends({ kind: "changed" });
    }
    const resaved = again && entry.draft !== undefined && !sameOrder(state.saved ?? [], ids);
    if (!names(version, ids) || resaved) {
      const body: VersionChangeBody = {
        image_ids: ids,
        // As the editor saves it (src/entry-form.ts changeBody; ADR-073).
        ...(version?.ready_for_review === true ? { ready_for_review: false } : {}),
      };
      const saved = await call<CatalogEntryBody>("saveCatalogVersion", {
        method: "put",
        path: `${entryPath(entryId)}/draft`,
        body,
        token,
        ifMatch: entry.version,
        mock,
      });
      if (!saved.ok) {
        if (saved.kind === "error") {
          const { code, param } = saved.error;
          if (code === "VERSION_CONFLICT" && read < READS) continue;
          if (code === "VERSION_CONFLICT") return ends({ kind: "moved" });
          if (code === "STATE_CONFLICT") return ends({ kind: "archived" });
          if (code === "INVALID_REQUEST" && param === "image_ids") return ends({ kind: "unfit", photo: null });
        }
        return ends(await failed("saveCatalogVersion", saved));
      }
      entry = saved.data;
    }
    state = { ...state, saved: ids };
    const { draft, published } = entry;
    if (published === undefined && !first) return ends({ kind: "done", published: false });
    if (draft === undefined) return ends({ kind: "done", published: true });
    if (published !== undefined && !photoAlone(published, draft)) return ends({ kind: "done", published: false });
    const body = { draft_number: draft.number };
    const publish = await keyFor(
      state.publish,
      await digestOf({ entryId, version: entry.version, body }),
      pressOf(null),
    );
    state = { ...state, publish };
    const made = await call<CatalogEntryBody>("publishCatalogEntry", {
      method: "post",
      path: `${entryPath(entryId)}/publications`,
      body,
      token,
      idempotencyKey: publish.key,
      ifMatch: entry.version,
      mock,
    });
    if (made.ok) return ends({ kind: "done", published: true });
    if (made.kind === "error") {
      const { code } = made.error;
      if ((code === "VERSION_CONFLICT" || code === "STATE_CONFLICT") && read < READS) continue;
      if (code === "VERSION_CONFLICT" || code === "STATE_CONFLICT") return ends({ kind: "moved" });
      // Its other checks no longer pass (another product like it was published since): they're in the draft, and the
      // product's own page says what there is to correct.
      if (code === "CATALOG_CHECKS_FAILED") return ends({ kind: "done", published: false });
      if (code === "IDEMPOTENCY_MISMATCH") state = { ...state, publish: { key: randomUUID(), sentFor: null } };
    }
    return ends(await failed("publishCatalogEntry", made));
  }
}
