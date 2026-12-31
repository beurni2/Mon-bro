// The product a draft names, as its request reads it (src/requests/ListedFlow.tsx, ComposeFlow.tsx): its entry read again
// for its version, photo and values (T64, T71) and its category's questions; or the buyer's own words, which need no read
// (ADR-094).
import { useQuery } from "@tanstack/react-query";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { categorySchemaQuery, composeEntryQuery } from "../api/requests.ts";
import { failureOf } from "../prefs/save.ts";
import type { ComposeStopped } from "../screens/Compose.tsx";
import type { Chosen } from "./draft.ts";
import { wantedProduct, type ComposeProduct, type SchemaAttribute } from "./terms.ts";

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
export const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

const unread = (query: { error: unknown; fetchStatus: string }) =>
  query.error !== null && query.fetchStatus !== "fetching";

export type Asked = {
  /** Undefined until it's read; null once it's no longer in the catalog. */
  product: ComposeProduct | null | undefined;
  /** Its category's questions; none for the buyer's own words. */
  schema: readonly SchemaAttribute[] | undefined;
  /** Why there's something still to read. */
  stopped: ComposeStopped | null;
  retry: () => void;
};

const NOTHING: readonly SchemaAttribute[] = [];

/** `known`: the entry as an answer just gave it, read no second time. */
export function useAsked(chosen: Chosen | null, known?: ComposeProduct): Asked {
  const send = useApi();
  const wanted = chosen?.kind === "wanted";
  const entry = useQuery({
    queryKey: keys.composeEntry(chosen?.id ?? ""),
    queryFn: composeEntryQuery(send, chosen?.id ?? ""),
    enabled: chosen !== null && !wanted && !known,
  });
  const product = wanted ? wantedProduct(chosen.title) : chosen ? (known ?? entry.data?.data) : undefined;
  const asks = Boolean(product) && !wanted;
  const schema = useQuery({
    queryKey: keys.categorySchema(product?.categoryId ?? ""),
    queryFn: categorySchemaQuery(send, product?.categoryId ?? ""),
    enabled: asks,
  });
  const questions = wanted ? NOTHING : schema.data?.data;
  const stopped = (): ComposeStopped | null => {
    if (product === null) return { kind: "gone" };
    if (product && questions) return null;
    const reading = product ? schema : entry;
    if (offline(reading)) return { kind: "offline" };
    return unread(reading) ? { kind: "failed" } : { kind: "loading" };
  };
  return {
    product,
    schema: questions,
    stopped: stopped(),
    retry: () => {
      void (product ? schema.refetch() : entry.refetch());
    },
  };
}
