// The flows of a buyer's suggestion (docs/plans/stage-2-app-requests.md, part 4d;
// src/screens/Suggest.tsx draws them; cat §6.3; FQ55, FQ80):
// - B06 / Produit à suggérer, for a signed-in buyer (a guest is sent back to B05, which says it
//   needs an account): the name starts from the search's words. An email address or a messaging
//   link is refused on its field before anything goes, as the server refuses them; a number is said
//   first (T14), and "Envoyer tel quel" sends that same text; Android's Back and iOS's swipe close
//   that warning, never the form. One key for every try of one suggestion (T54), kept with the draft
//   before it goes, with what it sent (`FindDraft.suggesting`), so a lost answer, leaving and a
//   restart open B06 on the same fields and send the same key while the suggestion is the same; a
//   refusal on its merits ends that key; too many tries or an ended session end it only for a first try. Once sent, the
//   draft names the suggestion it waits on (`FindDraft.suggestion`) and Suggestion envoyée opens
//   over Recherches.
//   From Le Prix du Jour (B10; app/proposer-un-produit.tsx) it's the same form on its own: the name is
//   what was typed there, `feature` says where it's from, and Trouve-moi ça's draft is neither shown nor
//   written (T66). One whose answer the buyer didn't see is held in memory (`keys.proposing`): the same
//   words proposed again open on it, not confirmed, and « Réessayer » sends the same key. Once added,
//   « Voir Le Prix du Jour » opens the pack's page there, which says whether it's followed: being in the
//   catalog doesn't make it so. The rest goes back to that list.
//   From a Plan d'achat's product (B32; app/plans-d-achat/creer/proposer.tsx) it's the same: its own name over it, and once added « Créer un Plan d'achat » opens the
//   plan's page on it.
// - B08 / Ma suggestion, read afresh each time it opens and kept in memory only: Studio's messages
//   and the buyer's details never reach the phone's storage. The answer to Studio's question goes
//   with the version read (`If-Match`) under its own key across its tries; a suggestion that moved
//   meanwhile is read again and says so, the answer kept. An answer with no answer back holds its
//   words and its send until « Réessayer » settles it, and stays so when the screen closes and opens
//   again (part 4's F40: `keys.suggestionAnswer`, memory only), while the suggestion as last read
//   still waits at the version it went with; too many tries count the server's wait down, the send
//   held until it ends (F41). A resolved suggestion's "Vérifier le produit
//   et reprendre" keeps the catalog's entry in Trouve-moi ça's draft and opens the search on it, whose
//   results read the entry again (T64). "Ce n'est pas mon produit" and a refusal's "Chercher un autre
//   produit" open the search on the product's name. Both keep the draft's own
//   terms when the draft waits on this suggestion; otherwise they start a new draft, in place of
//   another search's (one Trouve-moi ça draft at a time).
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { holdsContactAddress, holdsContactDetails } from "@monbro/domain/text";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keepsKey, newCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { FailureError, retryable, type Fetched } from "../api/query.ts";
import { buyerEntry } from "../api/requests.ts";
import type { SuggestionAnswerBody, SuggestionBody, SuggestionCreateBody } from "../api/shapes.ts";
import {
  answerSuggestion,
  describedOf,
  suggestedFrom,
  suggestionQuery,
  suggestProduct,
  type OwnSuggestion,
  type SuggestedFrom,
} from "../api/suggestions.ts";
import { tb } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import { failureOf } from "../prefs/save.ts";
import { useSession } from "../session/SessionProvider.tsx";
import {
  productLine,
  SuggestContact,
  SuggestForm,
  SuggestionView,
  SuggestionWaiting,
  SuggestSent,
  type DraftShown,
  type SuggestErrors,
  type SuggestionCardView,
  type SuggestionShown,
  type SuggestionStopped,
  type SuggestStopped,
  type When,
} from "../screens/Suggest.tsx";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { bodyMark, useFindDraft, waitsOn, type FindDraft, type Pending, type PendingSuggestion } from "./draft.ts";
import { countText, quantityOf } from "./terms.ts";

const SEARCH = "/trouve-moi-ca";
const PRICES = "/prix-du-jour";
const NEW_PLAN = "/plans-d-achat/creer";
const LIST = "/recherches";

/** The contract's longest product name: a search's words longer than it start the name cut. */
const MOST_NAME = 80;

/** The first `most` characters of a text, never half of one written in two (an emoji). */
const cut = (text: string, most: number) => {
  const start = text.slice(0, most);
  return /[\uD800-\uDBFF]$/.test(start) ? start.slice(0, -1) : start;
};

/** Android's Back and iOS's swipe close the number's warning, not the screen under it. */
function useCloseOnBack(open: boolean, close: () => void) {
  useAndroidBack(open ? close : null);
  return <Stack.Screen options={{ gestureEnabled: !open }} />;
}

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** A time as shown, against `now` for its year, and as a screen reader hears it (T4). */
export const whenOf = (at: string, now: string): When => ({
  text: formatDateTime(new Date(at), { now: new Date(now) }),
  spoken: formatFullDateTime(new Date(at)),
});

/** The draft as a suggestion's screens show it: the product as the buyer named it for the
 * suggestion it waits on (or as typed on F11), and its condition and quantity once the composer has
 * them. */
export function draftShown(draft: FindDraft, title?: string): DraftShown {
  const waiting = waitsOn(draft);
  const named = waiting ? productLine(waiting.name, waiting.brand) : draft.words;
  const { terms } = draft;
  return {
    title: title ?? named,
    ...(terms
      ? {
          line: [
            tb(`compose.conditions.${terms.condition}`),
            tb("mine.quantityLine", { count: countText(quantityOf(terms.quantity) ?? 1) }),
          ].join(" · "),
        }
      : {}),
  };
}

/** A suggestion in Recherches' list, with its time against the list's read. */
export const suggestionCardOf = (suggestion: OwnSuggestion, now: string): SuggestionCardView => ({
  id: suggestion.id,
  status: suggestion.status,
  product: productLine(suggestion.name, suggestion.brand),
  sentAt: whenOf(suggestion.createdAt, now),
  ...(suggestion.prices ? { from: "prices" } : suggestion.plans ? { from: "plans" } : {}),
});

/** The field a server's INVALID_REQUEST names: `product_name`, `brand` or `details`, as sent or
 * under `suggested.`. */
function fieldOf(param: string | null): keyof SuggestErrors | null {
  const name = param?.replace(/^suggested\./, "") ?? null;
  return name === "product_name" ? "name" : name === "brand" ? "brand" : name === "details" ? "details" : null;
}

/** Trop d'essais counts the server's wait down (handoff 4's part 3 F17, part 4's F41); the send
 * button waits for its end. Then the notice goes: nothing went, so the form is as before; or, after a
 * try with no answer, that try may have gone, and the form says so with « Réessayer » (F15, F40), the
 * same words under the same key. Answers the problem as it shows now. */
function useCountedDown(
  stopped: SuggestStopped | null,
  setStopped: (next: SuggestStopped | null) => void,
): SuggestStopped | null {
  const tooMany = stopped?.kind === "rateLimited" && stopped.wait != null ? stopped : null;
  const waitLeft = useWaitDown(tooMany, (ended) => {
    setStopped(ended.held ? { kind: "lost" } : null);
  });
  return tooMany && waitLeft !== null ? { ...tooMany, wait: waitLeft } : stopped;
}

/** Opened from another page than Trouve-moi ça's, with a name of its own. */
type Alone = {
  name: string;
  from: typeof PRICES | typeof NEW_PLAN;
  feature: NonNullable<SuggestionCreateBody["feature"]>;
};

/** One proposed from either whose answer the buyer didn't see, with the words it was opened on. */
type Proposing = PendingSuggestion & { words: string };

const useNamed = () => {
  const { nom } = useLocalSearchParams<{ nom?: string }>();
  return typeof nom === "string" ? nom : "";
};

/** `/proposer-un-produit?nom=…`: the same form, from Le Prix du Jour's list. */
export function SuggestFromPricesScreen() {
  return <SuggestProduct alone={{ name: useNamed(), from: PRICES, feature: "daily_prices" }} />;
}

/** `/plans-d-achat/creer/proposer?nom=…`: the same, from a Plan d'achat's product (B32). */
export function SuggestFromPlanScreen() {
  return <SuggestProduct alone={{ name: useNamed(), from: NEW_PLAN, feature: "buying_plans" }} />;
}

/** B06 · Produit à suggérer, from Trouve-moi ça's search. */
export function SuggestScreen() {
  return <SuggestProduct alone={null} />;
}

/** The form, and the number said first. `alone`: opened with a name of its own, apart from any draft. */
function SuggestProduct({ alone }: { alone: Alone | null }) {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { session } = useSession();
  const find = useFindDraft();
  const draft = alone ? null : find.draft;
  const from = alone ? alone.from : SEARCH;
  const made: SuggestedFrom | undefined = alone ? suggestedFrom(alone) : undefined;
  // That feature's own try whose answer wasn't seen, for the same words (T54).
  const [before] = useState<Proposing | null>(() => {
    const last = alone ? client.getQueryData<Proposing>(keys.proposing(alone.feature)) : undefined;
    return last && last.words === alone?.name ? last : null;
  });
  // The fields start from what a try with no answer sent, else the name from the search's words,
  // once the draft is read; typed, they're the buyer's.
  const [typed, setTyped] = useState<string | null>(null);
  const [brand, setBrand] = useState<string | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [errors, setErrors] = useState<SuggestErrors>({});
  const [attempt, setAttempt] = useState(0);
  const [contact, setContact] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<SuggestStopped | null>(before ? { kind: "lost" } : null);
  // The send under way, if any: a second press while it's out sends nothing.
  const sending = useRef(false);
  // The key of a try with no answer, for when the phone couldn't keep it with the draft.
  const held = useRef<PendingSuggestion | null>(before);
  // The suggestion the buyer chose to send with its number ("Envoyer tel quel"): not said again.
  const accepted = useRef<string | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const options = useCloseOnBack(contact, () => {
    setContact(false);
  });
  const shownStop = useCountedDown(stopped, setStopped);

  if (session.status === "guest") return <Redirect href={from} />;
  const sent = alone ? before?.sent : draft?.suggesting?.sent;
  // The name starts from the words searched, but not from a guided search's: a sentence to Mon Bro
  // isn't a product's name.
  const words = alone ? alone.name : draft?.guidance ? "" : (draft?.words ?? "");
  const name = typed ?? sent?.name ?? cut(words, MOST_NAME);
  const brandText = brand ?? sent?.brand ?? "";
  const detailsText = details ?? sent?.details ?? "";
  const body: SuggestionCreateBody = {
    product_name: name.trim(),
    ...(brandText.trim() ? { brand: brandText.trim() } : {}),
    ...(detailsText.trim() ? { details: detailsText.trim() } : {}),
    // Mon Bro's catalog team reads which of the three it's for, and Recherches says it back (T66).
    ...(alone ? { feature: alone.feature } : {}),
  };
  const fields = [
    { field: "name" as const, label: tb("suggest.name"), text: body.product_name },
    { field: "brand" as const, label: tb("suggest.brand"), text: body.brand ?? "" },
    { field: "details" as const, label: tb("suggest.details"), text: body.details ?? "" },
  ];
  const mark = bodyMark(JSON.stringify(body));
  const shownDraft = draft ? draftShown(draft, productLine(body.product_name || draft.words, body.brand)) : null;
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.dismissTo(from);
  };
  // A stop shows on the form, whichever screen pressed.
  const stop = (why: Exclude<SuggestStopped["kind"], "rateLimited"> | SuggestStopped) => {
    setStopped(typeof why === "string" ? { kind: why } : why);
    setContact(false);
  };
  // The pending suggestion of the draft as last kept, or held here when the phone couldn't keep it.
  const keptNow = () => (alone ? null : find.now());
  const pendingNow = () => keptNow()?.suggesting ?? held.current;
  const hold = async (pending: PendingSuggestion | null) => {
    held.current = pending;
    if (alone) {
      if (pending) client.setQueryData<Proposing>(keys.proposing(alone.feature), { ...pending, words: alone.name });
      else client.removeQueries({ queryKey: keys.proposing(alone.feature), exact: true });
    }
    const kept = keptNow();
    if (kept) await find.keep({ ...kept, suggesting: pending ?? undefined }).catch(() => undefined);
  };

  const submit = async () => {
    if (sending.current) return;
    const pending = pendingNow();
    // The same suggestion as a try that got no answer: the key it went with (T54).
    const again = pending?.body === mark ? pending : null;
    if (!online) {
      stop(again ? "lost" : "offline");
      return;
    }
    sending.current = true;
    setBusy(true);
    setStopped(null);
    const key = again?.key ?? newCommand().key;
    // Kept with the draft before it goes, with what it sends: a try after leaving or a restart
    // opens on the same fields and sends the same key.
    if (!again) {
      const sentNow = {
        name: body.product_name,
        ...(body.brand ? { brand: body.brand } : {}),
        ...(body.details ? { details: body.details } : {}),
      };
      await hold({ key, body: mark, sent: sentNow });
    }
    let answer: Fetched<SuggestionBody>;
    try {
      answer = await suggestProduct(send, key, body);
    } catch (error) {
      sending.current = false;
      if (mounted.current) setBusy(false);
      const failure = error instanceof FailureError ? error.failure : null;
      // No answer, or one that says nothing of what was done: the key stays for the next try.
      if (retryable(error)) {
        stop("lost");
        return;
      }
      // Nothing judged (too many tries, an ended session): a try that followed one with no answer
      // keeps that key, which the server may have kept; another try gives back what was held before
      // it (nothing, or a try of other fields), since its own key did nothing.
      if (keepsKey(error)) {
        if (!again) await hold(pending);
        if (failure?.kind === "rateLimited")
          stop({ kind: "rateLimited", wait: failure.waitSeconds, held: again !== null });
        else stop(again ? "lost" : "failed");
        return;
      }
      // An answer on its merits: nothing was kept, and the next try is a new command.
      await hold(null);
      const field = failure?.kind === "invalid" ? fieldOf(failure.param) : null;
      if (field && mounted.current) {
        setContact(false);
        setErrors({ [field]: tb("suggest.errors.text") });
        setAttempt((count) => count + 1);
      } else stop("failed");
      return;
    }
    // Left before it was said as sent: proposed again, it's the same one (T54).
    if (alone && mounted.current) await hold(null);
    held.current = null;
    const suggestion = answer.data;
    const described = describedOf(suggestion);
    client.setQueryData(keys.suggestion(suggestion.id), { data: suggestion, at: answer.at });
    void client.invalidateQueries({ queryKey: keys.mySuggestions() });
    const linked = {
      id: suggestion.id,
      name: described.product_name,
      ...(described.brand ? { brand: described.brand } : {}),
    };
    const kept = keptNow();
    const keptAt = new Date().toISOString();
    if (!alone)
      await find
        .keep(
          kept
            ? { ...kept, keptAt, suggestion: linked, suggesting: undefined }
            : { words: linked.name, chosen: null, keptAt, suggestion: linked },
        )
        .catch(() => undefined);
    sending.current = false;
    // Left meanwhile: the suggestion shows in Recherches, and nothing opens over another screen.
    if (!mounted.current) return;
    setBusy(false);
    // Recherches under Suggestion envoyée: its back returns there (F12).
    if (router.canDismiss()) router.dismissAll();
    router.navigate(LIST);
    router.push({ pathname: "/trouve-moi-ca/suggestion-envoyee", params: { id: suggestion.id } });
  };

  const check = () => {
    // The fields as shown are the buyer's from here: a key ended by a refusal empties nothing.
    setTyped(name);
    setBrand(brandText);
    setDetails(detailsText);
    const refused: SuggestErrors = {};
    if (body.product_name === "") refused.name = tb("suggest.errors.name");
    for (const one of fields)
      if (!refused[one.field] && holdsContactAddress(one.text)) refused[one.field] = tb("suggest.errors.address");
    setErrors(refused);
    if (Object.keys(refused).length > 0) {
      setAttempt((count) => count + 1);
      return;
    }
    if (fields.some((one) => holdsContactDetails(one.text)) && accepted.current !== mark) setContact(true);
    else void submit();
  };

  if (contact)
    return (
      <>
        {options}
        <SuggestContact
          onBack={() => {
            setContact(false);
          }}
          fields={fields
            .filter((one) => one.text !== "")
            .map((one) => ({
              label: one.label,
              text: one.text,
              flagged: holdsContactDetails(one.text),
              multiline: one.field === "details",
            }))}
          draft={shownDraft}
          from={made}
          editLabel={tb("suggest.contactEdit")}
          onEdit={() => {
            setContact(false);
          }}
          onSend={() => {
            accepted.current = mark;
            void submit();
          }}
          busy={busy}
        />
      </>
    );
  return (
    <>
      {options}
      <SuggestForm
        onBack={back}
        name={name}
        brand={brandText}
        details={detailsText}
        onName={setTyped}
        onBrand={setBrand}
        onDetails={setDetails}
        errors={errors}
        attempt={attempt}
        draft={shownDraft}
        from={made}
        onSend={check}
        busy={busy}
        stopped={shownStop}
      />
    </>
  );
}

/** B06 · Suggestion envoyée: the suggestion as the server kept it, from its answer (or read again). */
export function SuggestSentScreen() {
  const router = useRouter();
  const send = useApi();
  const { draft } = useFindDraft();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const suggestionId = typeof id === "string" ? id : "";
  const suggestion = useQuery({
    queryKey: keys.suggestion(suggestionId),
    queryFn: suggestionQuery(send, suggestionId),
    enabled: suggestionId !== "",
  });
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.navigate(LIST);
  };
  const found = suggestion.data?.data;
  if (suggestionId === "" || found === null) return <Redirect href={LIST} />;
  if (!found)
    return (
      <SuggestionWaiting
        onBack={back}
        stopped={
          offline(suggestion)
            ? { kind: "offline" }
            : suggestion.error && suggestion.fetchStatus !== "fetching"
              ? { kind: "failed" }
              : { kind: "loading" }
        }
        onRetry={() => void suggestion.refetch()}
      />
    );
  const from = suggestedFrom(found);
  return (
    <SuggestSent
      onBack={back}
      sentAt={whenOf(found.created_at, suggestion.data?.at ?? found.created_at)}
      draft={!from && draft && waitsOn(draft)?.id === found.id ? draftShown(draft) : null}
      from={from}
      onSee={back}
    />
  );
}

/** The suggestion as B08 / Ma suggestion draws it, its times against the answer's. */
function shownOf(suggestion: SuggestionBody, now: string): SuggestionShown {
  const described = describedOf(suggestion);
  return {
    id: suggestion.id,
    status: suggestion.status,
    name: described.product_name,
    ...(described.brand ? { brand: described.brand } : {}),
    ...(described.details ? { details: described.details } : {}),
    sentAt: whenOf(suggestion.created_at, now),
    from: suggestedFrom(suggestion),
    ...(suggestion.decided_at ? { decidedAt: whenOf(suggestion.decided_at, now) } : {}),
    exchanges: suggestion.exchanges.map((one) => ({ kind: one.kind, message: one.message, at: whenOf(one.at, now) })),
    ...(suggestion.status === "resolved" && suggestion.entry ? { entry: buyerEntry(suggestion.entry) } : {}),
    ...(suggestion.status === "rejected" && suggestion.reason ? { reason: suggestion.reason } : {}),
  };
}

/** What an answer to one version of the suggestion sends, as its key's mark: another version read
 * is another command. */
const answerMark = (version: number, text: string) =>
  bodyMark(JSON.stringify({ version, body: { message: text.trim() } satisfies SuggestionAnswerBody }));

/** An answer with no answer back: its key, what it sent, its words as typed, the version it went
 * with, and how many of the buyer's answers that version held (so a later read can tell it went). */
type HeldAnswer = Pending & { text: string; version: number; answers: number };

const answersIn = (suggestion: SuggestionBody) => suggestion.exchanges.filter((one) => one.kind === "answer");

/** B08 · Ma suggestion. */
export function SuggestionScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { draft, keep } = useFindDraft();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const suggestionId = typeof id === "string" ? id : "";
  const suggestion = useQuery({
    queryKey: keys.suggestion(suggestionId),
    queryFn: suggestionQuery(send, suggestionId),
    enabled: suggestionId !== "",
    refetchOnMount: "always",
  });
  // An answer with no answer back from an earlier visit (F40: Android's Back keeps what's to check),
  // held again under the same notice while the suggestion as last read still waits for it, at the
  // version it went with; otherwise it no longer stands.
  const [kept] = useState<HeldAnswer | null>(() => {
    const before = client.getQueryData<HeldAnswer>(keys.suggestionAnswer(suggestionId));
    const read = client.getQueryData<Fetched<SuggestionBody | null>>(keys.suggestion(suggestionId))?.data;
    return before && read?.status === "needs_information" && before.version === read.version ? before : null;
  });
  const [text, setText] = useState(kept?.text ?? "");
  const [error, setError] = useState<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [stopped, setStopped] = useState<SuggestStopped | null>(kept ? { kind: "lost" } : null);
  const shownStop = useCountedDown(stopped, setStopped);
  const [contact, setContact] = useState(false);
  // What the last answer said: sent, or the suggestion moved meanwhile (said as it is once read).
  const [said, setSaid] = useState<"changed" | "done" | null>(null);
  const sending = useRef(false);
  // The key of an answer with no answer back, with its words: in memory, kept when the screen
  // closes (`keys.suggestionAnswer`), never on the phone.
  const held = useRef<HeldAnswer | null>(kept);
  const hold = (next: HeldAnswer | null) => {
    held.current = next;
    if (next) client.setQueryData(keys.suggestionAnswer(suggestionId), next);
    else client.removeQueries({ queryKey: keys.suggestionAnswer(suggestionId), exact: true });
  };
  // One kept that no longer stands goes at once: nothing keeps the buyer's words for nothing.
  useEffect(() => {
    if (kept === null) client.removeQueries({ queryKey: keys.suggestionAnswer(suggestionId), exact: true });
  }, [kept, client, suggestionId]);
  // An answer held went with its number said and sent as written: not said again.
  const accepted = useRef<string | null>(kept?.body ?? null);
  // A read at another version settles a try held for the version before. When it holds one more
  // answer of the buyer's, in those words, that answer went: said as sent. Otherwise the suggestion
  // moved (Studio, another phone), said as F42 says it, the words kept for a new answer, which goes
  // as a new command on the version read (never the held key, T54). A suggestion gone drops it.
  // Each read is heard as it lands in the cache, this screen's or any other's.
  useEffect(
    () =>
      client.getQueryCache().subscribe((event) => {
        if (event.type !== "updated" || event.action.type !== "success") return;
        if (JSON.stringify(event.query.queryKey) !== JSON.stringify(keys.suggestion(suggestionId))) return;
        const before = held.current;
        const now = (event.query.state.data as Fetched<SuggestionBody | null> | undefined)?.data;
        if (before === null || now === undefined || before.version === now?.version) return;
        held.current = null;
        client.removeQueries({ queryKey: keys.suggestionAnswer(suggestionId), exact: true });
        if (now === null) return;
        setStopped(null);
        const answers = answersIn(now);
        if (answers.length > before.answers && answers.at(-1)?.message === before.text.trim()) {
          setText("");
          setSaid("done");
        } else setSaid("changed");
      }),
    [client, suggestionId],
  );
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  // A press on its way to the search: a second opens nothing more. Shown again, it may.
  const leaving = useRef(false);
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) leaving.current = false;
  }, [focused]);
  const options = useCloseOnBack(contact, () => {
    setContact(false);
  });

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.navigate(LIST);
  };
  // "Réessayer": now, whatever the phone says of its connection; a failure keeps what's shown.
  const retry = () => {
    void (async () => {
      await client.cancelQueries({ queryKey: keys.suggestion(suggestionId) });
      await client
        .query({
          queryKey: keys.suggestion(suggestionId),
          queryFn: suggestionQuery(send, suggestionId),
          networkMode: "always",
          retry: false,
          staleTime: 0,
        })
        .catch(() => undefined);
    })();
  };
  const found = suggestion.data?.data;
  if (suggestionId === "" || found === null || !found) {
    const waiting: SuggestionStopped =
      suggestionId === "" || found === null
        ? { kind: "gone" }
        : offline(suggestion)
          ? { kind: "offline" }
          : suggestion.error && suggestion.fetchStatus !== "fetching"
            ? { kind: "failed" }
            : { kind: "loading" };
    return (
      <>
        {options}
        <SuggestionWaiting onBack={back} stopped={waiting} onRetry={retry} />
      </>
    );
  }
  const at = suggestion.data?.at ?? new Date().toISOString();
  const shown = shownOf(found, at);
  const cut = !online || offline(suggestion);
  const stale =
    cut || suggestion.error ? { refreshedAt: suggestion.data?.at ?? null, onRetry: retry, failed: !cut } : null;
  // The draft waits on this suggestion: its own terms go on with it.
  const linked = draft !== undefined && draft !== null && waitsOn(draft)?.id === found.id;
  const waitsHere = linked ? draftShown(draft) : null;

  const message = text.trim();
  const answerBody: SuggestionAnswerBody = { message };
  const mark = answerMark(found.version, text);
  const stop = (why: Exclude<SuggestStopped["kind"], "rateLimited"> | SuggestStopped) => {
    setStopped(typeof why === "string" ? { kind: why } : why);
    setContact(false);
  };
  const submit = async () => {
    if (sending.current) return;
    const before = held.current;
    const again = before?.body === mark ? before : null;
    if (!online) {
      stop(again ? "lost" : "offline");
      return;
    }
    sending.current = true;
    setBusy(true);
    setStopped(null);
    setSaid(null);
    const key = again?.key ?? newCommand().key;
    hold({ key, body: mark, text, version: found.version, answers: answersIn(found).length });
    let answer: Fetched<SuggestionBody>;
    try {
      answer = await answerSuggestion(send, key, found.id, found.version, answerBody);
    } catch (failed) {
      sending.current = false;
      if (mounted.current) setBusy(false);
      const failure = failed instanceof FailureError ? failed.failure : null;
      if (retryable(failed)) {
        // Unless a read meanwhile showed where it went (the cache's subscriber above).
        if (held.current?.key === key) stop("lost");
        return;
      }
      // Nothing judged (too many tries, an ended session): as for the suggestion, a try with no
      // answer before it keeps its key, and another try gives back what was held before it.
      if (keepsKey(failed)) {
        // While an answer is held its words are too (F40), so a first try here follows none: this
        // gives back nothing, or what was held before it, as for the suggestion.
        if (!again) hold(before);
        if (failure?.kind === "rateLimited")
          stop({ kind: "rateLimited", wait: failure.waitSeconds, held: again !== null });
        else stop(again ? "lost" : "failed");
        return;
      }
      hold(null);
      if (failure?.kind === "versionConflict" || failure?.kind === "stateConflict") {
        // It moved meanwhile (another phone, Studio): read again, the answer kept to send again
        // while a question still waits for it.
        setContact(false);
        setSaid("changed");
        retry();
      } else if (failure?.kind === "missing") retry();
      else if (failure?.kind === "invalid" && failure.param === "message") {
        setContact(false);
        setError(tb("suggest.errors.text"));
        setAttempt((count) => count + 1);
      } else stop("failed");
      return;
    }
    hold(null);
    client.setQueryData(keys.suggestion(found.id), { data: answer.data, at: answer.at });
    void client.invalidateQueries({ queryKey: keys.mySuggestions() });
    sending.current = false;
    if (mounted.current) {
      setBusy(false);
      setContact(false);
      setText("");
      setSaid("done");
    }
  };
  const check = () => {
    const refused =
      message === ""
        ? tb("suggest.view.answerNeeded")
        : holdsContactAddress(message)
          ? tb("suggest.errors.address")
          : undefined;
    setError(refused);
    if (refused) {
      setAttempt((count) => count + 1);
      return;
    }
    if (holdsContactDetails(message) && accepted.current !== mark) setContact(true);
    else void submit();
  };

  // A draft waiting on another suggestion, or none, gives way to a new one: nothing of another
  // search's terms goes on with this product.
  const fresh: Partial<FindDraft> = linked
    ? {}
    : { terms: undefined, extraZones: undefined, pending: undefined, suggesting: undefined };
  // B05 on the product's name: the draft no longer waits on this suggestion. Made from Le Prix du Jour or a Plan
  // d'achat, its own search, and no draft is touched (T66).
  const searchAgain = () => {
    if (leaving.current) return;
    leaving.current = true;
    if (shown.from) {
      router.push(shown.from === "prices" ? PRICES : NEW_PLAN);
      return;
    }
    void keep({
      ...fresh,
      words: shown.name,
      chosen: null,
      keptAt: new Date().toISOString(),
      suggestion: undefined,
    })
      .catch(() => undefined)
      .then(() => {
        router.push(SEARCH);
      });
  };

  if (contact && found.status === "needs_information")
    return (
      <>
        {options}
        <SuggestContact
          onBack={() => {
            setContact(false);
          }}
          fields={[{ label: tb("suggest.view.answerLabel"), text: message, flagged: true, multiline: true }]}
          from={shown.from}
          editLabel={tb("suggest.view.contactEdit")}
          onEdit={() => {
            setContact(false);
          }}
          onSend={() => {
            accepted.current = mark;
            void submit();
          }}
          busy={busy}
          testID="suggestion-contact"
        />
      </>
    );
  const entry = found.status === "resolved" ? found.entry : undefined;
  return (
    <>
      {options}
      <SuggestionView
        onBack={back}
        suggestion={shown}
        draft={shown.from ? null : waitsHere}
        stale={stale}
        said={
          said === "done"
            ? { text: tb("suggest.view.answered"), tone: "done" }
            : said === "changed"
              ? {
                  text: tb("suggest.view.changed"),
                  // Read before answering, while a question still waits for an answer.
                  ...(found.status === "needs_information" ? { body: tb("suggest.view.changedBody") } : {}),
                  tone: "changed",
                }
              : null
        }
        {...(found.status === "needs_information"
          ? {
              answer: {
                text,
                onText: setText,
                error,
                attempt,
                onSend: check,
                busy,
                stopped: shownStop,
              },
            }
          : {})}
        {...(entry
          ? {
              onResume: () => {
                if (leaving.current) return;
                leaving.current = true;
                if (shown.from === "plans") {
                  // Their page for it: the plans that exist already, then theirs to fill.
                  router.push({ pathname: "/plans-d-achat/creer/plan", params: { produit: entry.id } });
                  return;
                }
                if (shown.from === "prices") {
                  // A family has no price of its own.
                  if (entry.kind === "family") router.push(PRICES);
                  else router.push({ pathname: "/prix-du-jour/[id]", params: { id: entry.id } });
                  return;
                }
                // The entry and the version the buyer checked; the results read it again (T64).
                const chosen = {
                  kind: entry.kind,
                  id: entry.id,
                  title: entry.title,
                  version: entry.version,
                };
                void keep({
                  ...fresh,
                  words: linked ? draft.words : shown.name,
                  chosen,
                  keptAt: new Date().toISOString(),
                  suggestion: undefined,
                })
                  .catch(() => undefined)
                  .then(() => {
                    router.push(SEARCH);
                  });
              },
            }
          : {})}
        {...(found.status === "resolved" || found.status === "rejected" ? { onSearch: searchAgain } : {})}
      />
    </>
  );
}
