// A product's photo put on it, on Studio's server (cat §3.2, §4.1, §4.2; ADR-082; T6, T7, T54, T64, T71): what the page
// (./flow.tsx) asks once its file has arrived, or for a photo Mon Bro already approved. One press does the three
// things that make it public, in order:
// 1. the photo is approved with what the operator said of it (`decideCatalogImage`): this very product or one like
//    it, why Mon Bro may show it, its source, its description, and that it was compared with the product; then its
//    public sizes are waited for, so a published product is never without the photo it had and the one it's given;
// 2. it goes on the product's draft (`saveCatalogVersion`), which changes nothing else;
// 3. a published product whose photo is all that changes is published with it (`publishCatalogEntry`). One never
//    published, or whose draft holds other changes, keeps it in its draft: publishing them is the operator's to decide,
//    unless it's being added now (`first`; ../../nouveau/steps.ts).
// Each time, what's already done is read first and never done twice: so after a stop, a lost answer or a double press,
// the same press takes up where it stopped. Each write names the version just read (`If-Match`); what moved between the
// two is read once more. A product whose photo someone else changed since the page read it is said so, and keeps theirs.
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
import { latest, photoAlone, type EntryVersion } from "../../../../../../src/entries.ts";
import type { VersionChangeBody } from "../../../../../../src/entry-form.ts";
import {
  approvalBody,
  photoWordsOf,
  pickPhoto,
  shownPhoto,
  type PhotoWords,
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

/** What's asked: which photo goes on which product. */
export interface Placing {
  readonly entryId: string;
  /** The photo the product named when the page read it, or null for none. */
  readonly shown: string | null;
  /** The photo's id; null for `dev`'s labelled placeholder (FQ56). */
  readonly photo: string | null;
  /** What the operator says of a photo they send; null for one already approved. */
  readonly words: PhotoWords | null;
  /** A product just made, published with its photo (ADR-083): its first draft holds nothing else to decide. */
  readonly first?: boolean;
}

/** The commands' keys, and how far the photo has come, for what the page says when it stops there. */
export interface PlaceState {
  readonly decide?: CommandKey;
  readonly publish?: CommandKey;
  /** The photo approved: what was said of it no longer changes. */
  readonly approved?: true;
  /** On the product's draft. */
  readonly saved?: true | undefined;
}

/** How it ended. Each but the session's end carries the state to keep. */
export type PlaceOutcome =
  | ({ readonly state: PlaceState } & (
      | { readonly kind: "done"; readonly published: boolean }
      /** What the operator says of the photo lacks something. */
      | { readonly kind: "words"; readonly fields: readonly WordField[] }
      /** The file is still being checked, or its public sizes made. */
      | { readonly kind: "waiting" }
      /** The worker refused the file. */
      | { readonly kind: "file"; readonly refusal: Refusal }
      /** The photo can't go on this product: withdrawn since, or another product's own. */
      | { readonly kind: "unfit" }
      /** No answer: it may be in place. */
      | { readonly kind: "maybe" }
      /** What had to be read first got no answer: nothing was sent. */
      | { readonly kind: "unread" }
      /** Someone else changed the product's photo since the page read it. */
      | { readonly kind: "changed" }
      /** The product or the photo keeps changing under the press. */
      | { readonly kind: "moved" }
      | { readonly kind: "archived" }
      | { readonly kind: "gone" }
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

/** The state the browser sent back, checked. How far the photo had come is for the page's words alone: each press reads
 * it again. */
export function placeStateOf(value: unknown): PlaceState {
  if (!isRecord(value)) return {};
  const [decide, publish] = [commandOf(value["decide"]), commandOf(value["publish"])];
  return {
    ...(decide === null ? {} : { decide }),
    ...(publish === null ? {} : { publish }),
    ...(value["approved"] === true ? { approved: true } : {}),
    ...(value["saved"] === true ? { saved: true } : {}),
  };
}

/** What the browser asked, checked, or null for anything the page wouldn't send. */
export function placingOf(value: unknown): Placing | null {
  if (!isRecord(value)) return null;
  const entryId = idOf(value["entryId"]);
  const shown = value["shown"] === null ? null : idOf(value["shown"]);
  const photo = value["photo"] === null ? null : idOf(value["photo"]);
  if (entryId === null || (shown === null) !== (value["shown"] === null)) return null;
  if ((photo === null) !== (value["photo"] === null)) return null;
  return { entryId, shown, photo, words: value["words"] === null ? null : photoWordsOf(value["words"]) };
}

type Failed = { readonly kind: "unreachable" } | { readonly kind: "error"; readonly error: ApiErrorBody };

/** What a failure no step handles in its own way comes to. A read with no answer leaves nothing in doubt. */
async function failed(operation: StudioOperation, result: Failed, state: PlaceState): Promise<PlaceOutcome> {
  if (result.kind === "unreachable") return { kind: operation.startsWith("get") ? "unread" : "maybe", state };
  const { code, request_id: reference } = result.error;
  switch (code) {
    case "UNAUTHENTICATED":
      return { kind: "ended" };
    case "FORBIDDEN":
      return { kind: "forbidden", state, operation, roles: await viewerRoles(), reference };
    case "NOT_FOUND":
      return { kind: "gone", state };
    default:
      return { kind: "refused", state, reference };
  }
}

const imagePath = (id: string) => `/v1/studio/catalog-images/${encodeURIComponent(id)}`;
const entryPath = (id: string) => `/v1/studio/catalog-entries/${encodeURIComponent(id)}`;

const readEntry = (id: string, { token, mock }: Auth) =>
  call<CatalogEntryBody>("getStudioCatalogEntry", { method: "get", path: entryPath(id), token, mock });

/** Approves the photo unless it is: the state to go on from, or how it stopped. */
async function approve(
  from: PlaceState,
  { entryId, photo: id, words }: Placing & { readonly photo: string },
  { token, mock }: Auth,
): Promise<PlaceState | PlaceOutcome> {
  let state = from;
  for (let read = 1; ; read += 1) {
    const result = await call<CatalogImageBody>("getStudioCatalogImage", {
      method: "get",
      path: imagePath(id),
      token,
      mock,
    });
    if (!result.ok) {
      const stop = await failed("getStudioCatalogImage", result, state);
      return stop.kind === "gone" ? { kind: "unfit", state } : stop;
    }
    const photo = pickPhoto(result.data, storageOrigin());
    if (photo?.id !== id) return { kind: "unread", state };
    switch (photo.state) {
      case "approved":
        state = { ...state, approved: true };
        return shownPhoto(photo).preparing ? { kind: "waiting", state } : state;
      case "uploading":
      case "checking":
        return { kind: "waiting", state };
      case "refused":
        return { kind: "file", state, refusal: photo.refusal ?? "unreadable" };
      case "rejected":
      case "revoked":
        return { kind: "unfit", state };
      case "to_review":
        break;
    }
    const built = approvalBody(words, entryId);
    if ("missing" in built) return { kind: "words", state, fields: built.missing };
    const { body } = built;
    const decide = await keyFor(state.decide, await digestOf({ id, version: photo.version, body }), pressOf(null));
    state = { ...state, decide };
    const decided = await call<CatalogImageBody>("decideCatalogImage", {
      method: "post",
      path: `${imagePath(id)}/decisions`,
      body,
      token,
      idempotencyKey: decide.key,
      ifMatch: photo.version,
      mock,
    });
    // Its sizes are made from now: the next look says when they are.
    if (decided.ok) return { kind: "waiting", state: { ...state, approved: true } };
    if (decided.kind === "error") {
      const { code, param } = decided.error;
      // Decided meanwhile, by an earlier press whose answer was lost for one: what it is now is read again.
      if ((code === "VERSION_CONFLICT" || code === "STATE_CONFLICT") && read < READS) continue;
      if (code === "VERSION_CONFLICT" || code === "STATE_CONFLICT") return { kind: "moved", state };
      if (code === "IDEMPOTENCY_MISMATCH") state = { ...state, decide: { key: randomUUID(), sentFor: null } };
      const field = code === "INVALID_REQUEST" ? fieldOf(param) : null;
      // A product archived since takes no photo: that, rather than what was said of it.
      if (field === "kind") {
        const entry = await readEntry(entryId, { token, mock });
        if (entry.ok && entry.data.state === "archived") return { kind: "archived", state };
      }
      if (field !== null) return { kind: "words", state, fields: [field] };
    }
    return failed("decideCatalogImage", decided, state);
  }
}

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

/** Whether a version names the photo asked for. */
const names = (version: EntryVersion | undefined, photo: string | null): boolean =>
  photo === null ? version?.image === undefined && version?.placeholder === true : version?.image?.id === photo;

/** Puts the photo on the product. */
export async function place(from: PlaceState, asked: Placing, auth: Auth): Promise<PlaceOutcome> {
  const { entryId, shown, photo, first = false } = asked;
  let state = from;
  if (photo !== null) {
    const approved = await approve(state, { ...asked, photo }, auth);
    if ("kind" in approved) return approved;
    state = approved;
  }
  const { token, mock } = auth;
  for (let read = 1; ; read += 1) {
    const result = await readEntry(entryId, auth);
    if (!result.ok) return failed("getStudioCatalogEntry", result, state);
    let entry = result.data;
    if (entry.id !== entryId) return { kind: "unread", state };
    // Whether the draft holds it is what's read now, not what an earlier look left.
    state = { ...state, saved: undefined };
    if (entry.state === "archived") return { kind: "archived", state };
    const version = latest(entry);
    if (!names(version, photo)) {
      if ((version?.image?.id ?? null) !== shown) return { kind: "changed", state };
      const body: VersionChangeBody = {
        image: photo === null ? { source: "placeholder" } : { source: "library", image_id: photo },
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
          if (code === "VERSION_CONFLICT") return { kind: "moved", state };
          if (code === "STATE_CONFLICT") return { kind: "archived", state };
          if (code === "INVALID_REQUEST" && param === "image") return { kind: "unfit", state };
        }
        return failed("saveCatalogVersion", saved, state);
      }
      entry = saved.data;
    }
    state = { ...state, saved: true };
    const { draft, published } = entry;
    if (published === undefined && !first) return { kind: "done", state, published: false };
    if (draft === undefined) return { kind: "done", state, published: true };
    if (published !== undefined && !photoAlone(published, draft)) return { kind: "done", state, published: false };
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
    if (made.ok) return { kind: "done", state, published: true };
    if (made.kind === "error") {
      const { code } = made.error;
      if ((code === "VERSION_CONFLICT" || code === "STATE_CONFLICT") && read < READS) continue;
      if (code === "VERSION_CONFLICT" || code === "STATE_CONFLICT") return { kind: "moved", state };
      // Its other checks no longer pass (another product like it was published since): it's in the draft, and the
      // product's own page says what there is to correct.
      if (code === "CATALOG_CHECKS_FAILED") return { kind: "done", state, published: false };
      if (code === "IDEMPOTENCY_MISMATCH") state = { ...state, publish: { key: randomUUID(), sentFor: null } };
    }
    return failed("publishCatalogEntry", made, state);
  }
}
