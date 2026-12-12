// Trouve-moi ça's draft on the phone (B05; docs/plans/stage-2-app-requests.md, part 4a): the
// buyer's words, the catalog entry chosen (a family or a model, by its id and title, with the
// version read when the read gave one; never its photo, which part 4b reads again with the entry, so
// a photo Studio withdrew gives way to the placeholder, T71) and the phone's time it was kept, which
// B05 / Brouillon hors ligne shows. It belongs to Trouve-moi ça alone (T66): Le Prix du Jour and Les
// bons plans keep their own. A draft kept more than `KEPT_DAYS` ago is deleted when read, so a
// shared phone doesn't keep a guest's words for the next.
// It's kept in AsyncStorage under the session that wrote it (its cache tag, or "guest") and read
// only in that session: a note with another tag, or one that isn't what the app wrote, is deleted,
// never trusted. Sign-out and a session ended elsewhere delete it with the account
// (src/session/storage.ts). Part 4b adds the composer's fields; part 4c carries a guest's draft into
// the account at sign-in.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { keys } from "../api/keys.ts";
import { FIND_DRAFT } from "../session/storage.ts";
import { useSession } from "../session/SessionProvider.tsx";

/** The most a search's words hold: `searchCatalog`'s `q`. */
export const MOST_WORDS = 100;

/** The longest a draft is kept, by the phone's clock. */
export const KEPT_DAYS = 7;

/** The longest title kept: a catalog title is a product's name and a few attributes. */
const MOST_TITLE = 200;

/** The entry chosen, as B05 showed it, with the version it read when it had one (T64). */
export type Chosen = {
  kind: "family" | "variant";
  id: string;
  title: string;
  version?: number | undefined;
};

export type FindDraft = { words: string; chosen: Chosen | null; keptAt: string };

const ID = /^[A-Za-z0-9_-]{1,64}$/;

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;

function chosenOf(value: unknown): Chosen | null | undefined {
  if (value === null) return null;
  if (
    !isObject(value) ||
    (value.kind !== "family" && value.kind !== "variant") ||
    typeof value.id !== "string" ||
    !ID.test(value.id) ||
    typeof value.title !== "string" ||
    value.title === "" ||
    value.title.length > MOST_TITLE ||
    (value.version !== undefined &&
      (typeof value.version !== "number" || !Number.isSafeInteger(value.version) || value.version < 1))
  )
    return undefined;
  return {
    kind: value.kind,
    id: value.id,
    title: value.title,
    ...(typeof value.version === "number" ? { version: value.version } : {}),
  };
}

/** The draft as the app wrote it, field by field, or null for none, one kept too long ago or a note
 * it can't trust. */
function draftOf(value: unknown): FindDraft | null {
  if (!isObject(value)) return null;
  const chosen = chosenOf(value.chosen);
  if (
    typeof value.words !== "string" ||
    value.words.length > MOST_WORDS ||
    chosen === undefined ||
    typeof value.keptAt !== "string" ||
    Number.isNaN(Date.parse(value.keptAt)) ||
    Date.now() - Date.parse(value.keptAt) > KEPT_DAYS * 24 * 60 * 60 * 1000
  )
    return null;
  return { words: value.words, chosen, keptAt: value.keptAt };
}

/** The draft kept for this session, or null; a note of another session's is deleted. */
export async function readDraft(tag: string): Promise<FindDraft | null> {
  const raw = await AsyncStorage.getItem(FIND_DRAFT);
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    value = null;
  }
  const draft = isObject(value) && value.tag === tag ? draftOf(value.draft) : null;
  if (!draft) await AsyncStorage.removeItem(FIND_DRAFT);
  return draft;
}

export async function saveDraft(tag: string, draft: FindDraft): Promise<void> {
  await AsyncStorage.setItem(FIND_DRAFT, JSON.stringify({ tag, draft }));
}

/** The session's draft, and a way to keep a new one (saved, then shown at once). Without a session
 * read yet, nothing is read or kept. */
export function useFindDraft(): { draft: FindDraft | null | undefined; keep: (draft: FindDraft) => Promise<void> } {
  const { cacheTag } = useSession();
  const client = useQueryClient();
  const tag = cacheTag ?? "";
  const read = useQuery({
    queryKey: keys.findDraft(tag),
    queryFn: () => readDraft(tag),
    enabled: cacheTag !== null,
    networkMode: "always",
    staleTime: Infinity,
  });
  const keep = useCallback(
    async (draft: FindDraft) => {
      if (cacheTag === null) return;
      await saveDraft(cacheTag, draft);
      client.setQueryData(keys.findDraft(cacheTag), draft);
    },
    [cacheTag, client],
  );
  return { draft: read.data, keep };
}
