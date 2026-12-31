// "Modifier ma recherche" (docs/plans/stage-2-app-requests.md, part 4f; src/screens/Edit.tsx and
// B06's form draw it): a published request's terms in B06's form, then "Vérifie tes modifications",
// then "Ta recherche est modifiée", on one screen.
// - The form opens on the request as last read, its product and schema read again (T64). The first
//   change fixes what the edit is about: that request, at that version. `If-Match` sends that
//   version, so an edit never replaces a change made on another phone meanwhile (spec §4).
// - Only what the buyer changed goes (src/requests/edit.ts): an edit is material, a new revision
//   whose offers wait for their shop (T26), only when a material field changed. The budget goes
//   only when changed, and only in the edit's body (T8).
// - The edit lives in memory while this screen is open: the request as published stays its source,
//   and leaving with changes asks first.
// - The operation takes no idempotency key. A try with no answer is held as it was sent, and the form
//   stays shut while it is: "Réessayer" sends that same edit at the same version, and a
//   VERSION_CONFLICT then reads the request again, which says whether the try went through (it holds
//   every field sent) or the request changed. Leaving then reads the request again too.
// - The answer replaces the request in memory (never on the phone's storage: it holds the budget,
//   T8) and Recherches is read again (src/requests/ManageFlow.tsx `keepAnswer`).
// - Part 4g: "Changer de produit" opens B05 inside the edit (`product` and `family` steps): its words
//   and choice live here, in memory, never in Trouve-moi ça's draft (T66); no count (Mes zones may not
//   be the request's). The new product is read with its schema and the form rebuilt on it, each
//   answer kept only where it asks the same attribute and allows the value; the edit then sends the
//   product with its version and the requirements whole. A request whose product was archived since
//   opens on "Choisir un autre produit" (cat §2.3).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keepsKey } from "../api/commands.ts";
import { editIntent, intentQuery, stateNow } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { retryable } from "../api/query.ts";
import { buyerImage, buyerSearchQuery, categorySchemaQuery, composeEntryQuery, familyQuery } from "../api/requests.ts";
import type { IntentBody, IntentChangeBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import { failureOf } from "../prefs/save.ts";
import { ComposeForm, ComposeWaiting, type ComposeStopped, type PhotoState } from "../screens/Compose.tsx";
import {
  EditBlocked,
  EditDoneScreen,
  EditLeave,
  EditReview,
  tooManyWords,
  type EditDone,
  type EditStop,
} from "../screens/Edit.tsx";
import { FindFamily, FindResults, type FindStopped } from "../screens/Find.tsx";
import { RequestWaiting, type RequestStopped } from "../screens/Request.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { seemsToHoldContact } from "./contact.ts";
import { changeOf, droppedOf, holds, isEmpty, lowersBudget, termsOfIntent } from "./edit.ts";
import { keepAnswer } from "./ManageFlow.tsx";
import { useReferencePhoto } from "./photo.ts";
import {
  neededOf,
  openOf,
  problemsOf,
  requirementsOf,
  termsFor,
  wantedProduct,
  type Problem,
  type SchemaAttribute,
  type Terms,
} from "./terms.ts";
import { precisionsLine } from "./termWords.ts";

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** The way a refused edit is said. */
function stopOf(error: unknown): EditStop {
  const failure = failureOf(error);
  // The product chosen is no longer published: the contract names its `entry_id` (IntentProductInput).
  if (failure.kind === "missing" && (failure.param === "entry_id" || failure.param === "product.entry_id"))
    return { kind: "productGone" };
  if (failure.kind === "versionConflict" || failure.kind === "stateConflict" || failure.kind === "missing")
    return { kind: "changed" };
  if (failure.kind === "rateLimited") return { kind: "rateLimited", wait: failure.waitSeconds };
  if (failure.kind === "rule" && failure.code === "NO_ELIGIBLE_BRANCH") return { kind: "none" };
  if (failure.kind === "rule" && failure.code === "INTENT_EXPIRED") return { kind: "expired" };
  if (failure.kind === "rule" && failure.code === "MEDIA_NOT_READY") return { kind: "photo" };
  if (failure.kind === "invalid" && failure.param === "version") return { kind: "productMoved" };
  return { kind: "failed" };
}

/** A stop's words for a screen reader. */
function stopWords(stop: EditStop): string {
  if (stop.kind === "rateLimited") {
    const words = tooManyWords(stop);
    return `${words.title}. ${words.body}`;
  }
  if (stop.kind === "productMoved") return `${tb("edit.failedTitle")}. ${tb("edit.productMoved")}`;
  return `${tb(`edit.${stop.kind}Title`)}. ${tb(`edit.${stop.kind}Body`)}`;
}

/** A product in the buyer's own words asks nothing of the catalog's. */
const NONE: readonly SchemaAttribute[] = [];

type Step = "form" | "product" | "family" | "review" | "done";

/** A try with no answer: the edit as it was sent. */
type Held = { change: IntentChangeBody };

/** B08 · Modifier ma recherche. */
export function EditScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const intentId = typeof id === "string" ? id : "";

  const intent = useQuery({
    queryKey: keys.intent(intentId),
    queryFn: intentQuery(send, intentId),
    enabled: intentId !== "",
  });
  // What the edit is about: the request at the version the first change was made on; before any
  // change, the request as last read. `terms`, the form as last changed (null: as it opened);
  // `productId`, the product chosen instead of the request's (part 4g).
  const [edit, setEdit] = useState<{ opened: IntentBody; terms: Terms | null; productId: string | null } | null>(null);
  const found = intent.data?.data;
  const opened = edit?.opened ?? found ?? null;
  const newProduct = Boolean(opened && edit?.productId && edit.productId !== opened.product.entry_id);
  const entryId = (newProduct ? edit?.productId : opened?.product.entry_id) ?? "";
  const entry = useQuery({
    queryKey: keys.composeEntry(entryId),
    queryFn: composeEntryQuery(send, entryId),
    enabled: entryId !== "",
  });
  // In the buyer's own words (ADR-094), the product is those words: nothing to read, nothing it states.
  const inWords = !newProduct && opened?.product.kind === "wanted" ? wantedProduct(opened.product.title) : null;
  const product = inWords ?? entry.data?.data;
  const schema = useQuery({
    queryKey: keys.categorySchema(product?.categoryId ?? ""),
    queryFn: categorySchemaQuery(send, product?.categoryId ?? ""),
    enabled: Boolean(product) && !inWords,
  });
  const attributes = inWords ? NONE : schema.data?.data;
  const open = product && attributes ? openOf(product, attributes) : [];
  const needed = product ? neededOf(product) : [];
  // The request's fields on the product read; with a new product, its condition as published, so
  // a condition the new product doesn't allow goes as a change.
  const base =
    opened && product && attributes
      ? newProduct
        ? { ...termsOfIntent(opened, product, open), condition: opened.condition }
        : termsOfIntent(opened, product, open)
      : null;
  const kept = edit?.terms ?? null;
  // The form carried over to a product chosen since: its answers kept where that product takes them,
  // and its condition one the product allows. Back on the request's own product, the request's
  // answers come back under those carried, the ones the other product couldn't take among them.
  const terms =
    product && attributes && base
      ? kept && kept.entryId !== product.id
        ? termsFor(
            product,
            { ...kept, entryId: product.id, answers: newProduct ? kept.answers : { ...base.answers, ...kept.answers } },
            open,
          )
        : (kept ?? (newProduct ? termsFor(product, base, open) : base))
      : kept;
  const change =
    opened && product && attributes && base && terms
      ? changeOf(product, attributes, base, terms, opened.product.version ?? product.version, newProduct)
      : null;
  const changed = newProduct || (change !== null && !isEmpty(change));

  const [step, setStep] = useState<Step>("form");
  const [problems, setProblems] = useState<readonly Problem[]>([]);
  const [tried, setTried] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [leaving, setLeaving] = useState(false);
  // Each time the question opens, for a screen reader.
  const [leaves, setLeaves] = useState(0);
  const [stop, setStop] = useState<{ stop: EditStop; turn: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<EditDone | null>(null);
  // B05 inside the edit (part 4g): the words typed and searched, the family opened, each opening.
  const [findTyped, setFindTyped] = useState("");
  const [findSearched, setFindSearched] = useState("");
  const [familyId, setFamilyId] = useState("");
  const [choosings, setChoosings] = useState(0);
  const [families, setFamilies] = useState(0);
  const [picks, setPicks] = useState(0);
  // Products chosen that the server said are no longer published (NOT_FOUND naming `entry_id`).
  const [goneIds, setGoneIds] = useState<readonly string[]>([]);
  // The product chosen can't be had: no longer in the catalog, or refused as such at saving.
  const chosenGone = newProduct && (entry.data?.data === null || goneIds.includes(entryId));
  const search = useQuery({
    queryKey: keys.findSearch(findSearched),
    queryFn: buyerSearchQuery(send, findSearched),
    enabled: step === "product" && findSearched !== "",
  });
  const family = useQuery({
    queryKey: keys.family(familyId),
    queryFn: familyQuery(send, familyId),
    enabled: step === "family" && familyId !== "",
  });
  const reference = useReferencePhoto();
  const sending = useRef(false);
  const held = useRef<Held | null>(null);
  // The held try's edit, for the review to show what goes again.
  const [holding, setHolding] = useState<IntentChangeBody | null>(null);
  const hold = (next: Held | null) => {
    held.current = next;
    setHolding(next?.change ?? null);
  };
  const turn = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const say = (next: EditStop | null) => {
    turn.current += 1;
    setStop(next ? { stop: next, turn: turn.current } : null);
  };
  useAnnounce(stop ? `${stop.stop.kind}:${String(stop.turn)}` : null, stop ? stopWords(stop.stop) : "");
  useAnnounce(step === "review" ? `review:${String(attempt)}` : null, tb("edit.reviewTitle"));
  useAnnounce(step === "product" ? `product:${String(choosings)}` : null, tb("edit.productTitle"));
  useAnnounce(step === "family" ? `family:${String(families)}` : null, tb("find.precise"));
  useAnnounce(
    newProduct && product && !chosenGone ? `picked:${String(picks)}` : null,
    tb("edit.productChosen", { title: product?.title ?? "" }),
  );
  useAnnounce(
    step === "form" && chosenGone ? `chosenGone:${entryId}:${String(picks)}` : null,
    `${tb("edit.productGoneTitle")}. ${tb("edit.productGoneBody")}`,
  );
  useAnnounce(leaving ? `leave:${String(leaves)}` : null, tb("edit.leaveTitle"));
  useAnnounce(step === "done" && done ? `done:${String(done.revision)}` : null, tb("edit.doneTitle"));

  // The terms as last changed, which a photo arriving later builds on.
  const termsNow = useRef<Terms | null>(terms);
  useEffect(() => {
    termsNow.current = terms;
  });
  const update = (next: Terms) => {
    if (!opened) return;
    const was = termsNow.current;
    const typed = was && next.budget !== was.budget ? { ...next, budgetFor: next.quantity } : next;
    termsNow.current = typed;
    setEdit((now) => ({ opened: now?.opened ?? opened, terms: typed, productId: now?.productId ?? null }));
    if (tried) setProblems(problemsOf(typed, open, needed));
  };
  // A photo arriving later goes through the screen as it is then, not as it was when picked.
  const updateNow = useRef(update);
  useEffect(() => {
    updateNow.current = update;
  });
  const photoReady = (uploadId: string) => {
    const now = termsNow.current;
    if (now) updateNow.current({ ...now, photoId: uploadId });
  };
  // B05 inside the edit (part 4g). A product that left the catalog since the buyer chose it is
  // dropped from the edit: back from B05 returns to the request's own product.
  const openProduct = () => {
    if (newProduct && (!product || chosenGone || stop?.stop.kind === "productGone"))
      setEdit((was) => (was ? { ...was, productId: null } : was));
    say(null);
    setChoosings((was) => was + 1);
    setStep("product");
  };
  // A product chosen: the form on it, the answers carried where it takes them (`terms` above).
  const pick = (chosenId: string) => {
    if (!opened) return;
    setEdit((was) => ({
      opened: was?.opened ?? opened,
      terms: termsNow.current ?? was?.terms ?? null,
      productId: chosenId === opened.product.entry_id ? null : chosenId,
    }));
    setTried(false);
    setProblems([]);
    setPicks((was) => was + 1);
    setStep("form");
  };
  // A photo on its way is a change too.
  const pending = reference.photo?.kind === "sending" || reference.photo?.kind === "checking";
  const unsaved = changed || pending;
  // The request moved on: nothing more to send.
  const ended = stop?.stop.kind === "changed" || stop?.stop.kind === "expired";

  const see = () => {
    // A try still held may have gone through: the request and the list are read again.
    if (held.current) {
      hold(null);
      void client.invalidateQueries({ queryKey: keys.intent(intentId) });
      void client.invalidateQueries({ queryKey: keys.myIntents() });
    }
    if (router.canGoBack()) router.back();
    else router.navigate({ pathname: "/recherches/[id]", params: { id: intentId } });
  };
  const askLeave = () => {
    setLeaving(true);
    setLeaves((was) => was + 1);
  };
  const leave = () => {
    if (step === "form" && unsaved) askLeave();
    else see();
  };
  // From the review: back to the form, or to the request once a try is held or the request moved on.
  const back = () => {
    if (busy) return;
    if (holding || ended) see();
    else setStep("form");
  };

  // Android's Back: the question closes, the review goes back to the form, the form asks before
  // dropping changes.
  useAndroidBack(
    busy || leaving || (step === "form" ? unsaved : step !== "done")
      ? () => {
          if (busy) return;
          if (leaving) setLeaving(false);
          else if (step === "review") back();
          else if (step === "form") askLeave();
          else setStep("form");
        }
      : null,
  );
  // iOS's swipe back would drop the edit: only once nothing would be lost.
  const options = <Stack.Screen options={{ gestureEnabled: step === "done" || (step === "form" && !unsaved) }} />;

  const save = async () => {
    const wasHeld = held.current;
    // A try with no answer goes again exactly as it was sent.
    const sent = wasHeld?.change ?? change;
    if (sending.current || !opened || !sent || isEmpty(sent)) return;
    if (!online) {
      say({ kind: wasHeld ? "lost" : "offline" });
      return;
    }
    sending.current = true;
    setBusy(true);
    say(null);
    try {
      const answer = await editIntent(send, opened.id, opened.version, sent);
      hold(null);
      await keepAnswer(client, { data: answer.data.intent, at: answer.at });
      if (!mounted.current) return;
      setDone({
        revision: answer.data.intent.revision,
        material: answer.data.material,
        offers: opened.offers_received,
        reconfirm: answer.data.reconfirm_offer_ids.length,
        withdrawn: answer.data.withdrawn_offer_ids.length,
        known: true,
      });
      setStep("done");
    } catch (error) {
      if (retryable(error)) {
        hold({ change: sent });
        if (mounted.current) say({ kind: "lost" });
        return;
      }
      const refused = stopOf(error);
      // A try whose answer never came may have gone through: the request read again says. A read
      // already out may have left before the try, so it's dropped first.
      if (wasHeld && failureOf(error).kind === "versionConflict") {
        await client.cancelQueries({ queryKey: keys.intent(opened.id) });
        const read = await client
          .query({
            queryKey: keys.intent(opened.id),
            queryFn: intentQuery(send, opened.id),
            networkMode: "always",
            retry: false,
            staleTime: 0,
          })
          .catch(() => undefined);
        if (!read) {
          // Still no way to tell: the try stays held.
          if (mounted.current) say({ kind: "lost" });
          return;
        }
        hold(null);
        void client.invalidateQueries({ queryKey: keys.myIntents() });
        if (!mounted.current) return;
        if (read.data && holds(read.data, wasHeld.change, opened)) {
          setDone({
            revision: read.data.revision,
            material: read.data.revision > opened.revision,
            offers: opened.offers_received,
            reconfirm: 0,
            withdrawn: 0,
            known: false,
          });
          setStep("done");
          return;
        }
        say({ kind: "changed" });
        return;
      }
      // A new photo the buyer may no longer attach (its upload lapsed) answers NOT_FOUND with no
      // param, as a missing request does (the api lane's PR #148): the request read again says which.
      const failure = failureOf(error);
      if (failure.kind === "missing" && failure.param === null && (sent.photo_upload_ids?.length ?? 0) > 0) {
        hold(null);
        await client.cancelQueries({ queryKey: keys.intent(opened.id) });
        const read = await client
          .query({
            queryKey: keys.intent(opened.id),
            queryFn: intentQuery(send, opened.id),
            networkMode: "always",
            retry: false,
            staleTime: 0,
          })
          .catch(() => undefined);
        if (!mounted.current) return;
        if (read?.data && read.data.version === opened.version) {
          // Still there as it was: the photo was the cause. The form goes back to the request's
          // own photo, or to none, for the buyer to add the new one again or leave it.
          reference.reset();
          const now = termsNow.current;
          if (now) updateNow.current({ ...now, photoId: opened.photos[0]?.id ?? null });
          say({ kind: "photoGone" });
        } else if (read) {
          // Gone, or changed since the form opened: as a missing request answers.
          void client.invalidateQueries({ queryKey: keys.myIntents() });
          say({ kind: "changed" });
        } else say({ kind: "failed" });
        return;
      }
      // Too many tries or an ended session: this one wasn't judged, so a held try stays held.
      if (!keepsKey(error)) hold(null);
      if (refused.kind === "changed" || refused.kind === "expired")
        void client.invalidateQueries({ queryKey: keys.intent(opened.id) });
      if (refused.kind === "productMoved") void client.invalidateQueries({ queryKey: keys.composeEntry(entryId) });
      if (refused.kind === "productGone") {
        // Back from the review, the form's place says so; B05 reads the catalog again.
        setGoneIds((was) => [...was, entryId]);
        void client.invalidateQueries({ queryKey: keys.findSearch(findSearched) });
        void client.invalidateQueries({ queryKey: keys.family(familyId) });
      }
      if (mounted.current) say(refused.kind === "rateLimited" ? { ...refused, held: wasHeld !== null } : refused);
    } finally {
      sending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  // Waiting for the request, then its product and schema.
  if (intentId === "" || found === null || (!found && !edit)) {
    const stopped: RequestStopped =
      intentId === "" || found === null
        ? { kind: "gone" }
        : offline(intent)
          ? { kind: "offline" }
          : intent.error && intent.fetchStatus !== "fetching"
            ? { kind: "failed" }
            : { kind: "loading" };
    return (
      <>
        {options}
        <RequestWaiting
          onBack={see}
          onList={() => {
            router.navigate("/recherches");
          }}
          stopped={stopped}
          onRetry={() => void intent.refetch()}
        />
      </>
    );
  }
  if (!opened) return null;
  if (step === "done" && done)
    return (
      <>
        {options}
        <EditDoneScreen done={done} onSee={see} />
      </>
    );
  const state = stateNow({ state: opened.state, expiresAt: opened.expires_at }, opened.server_time);
  if (state !== "active" && !edit)
    return (
      <>
        {options}
        <EditBlocked expired={state === "expired"} onSee={see} />
      </>
    );
  if (step === "product") {
    const loading = findSearched !== "" && !search.data && search.fetchStatus === "fetching";
    const stoppedSearch: FindStopped | null =
      findSearched === "" || search.data || loading
        ? null
        : offline(search)
          ? { kind: "offline" }
          : search.error
            ? { kind: "failed" }
            : null;
    return (
      <>
        {options}
        <FindResults
          edit
          onBack={() => {
            setStep("form");
          }}
          words={findTyped}
          onWords={setFindTyped}
          onSearch={() => {
            const next = findTyped.trim();
            if (next === "") return;
            setFindTyped(next);
            setFindSearched(next);
            if (next === findSearched) void search.refetch();
          }}
          zones={opened.zones.map((zone) => zone.name)}
          results={findSearched !== "" && search.data ? search.data.data.items : null}
          loading={loading}
          stopped={stoppedSearch}
          onRetry={() => void search.refetch()}
          counts={null}
          onChoose={(chosen) => {
            pick(chosen.id);
          }}
          onKeepDraft={() => undefined}
          now={opened.server_time}
        />
      </>
    );
  }
  if (step === "family") {
    const gone = familyId === "" || (family.error !== null && failureOf(family.error).kind === "missing");
    const stoppedFamily =
      family.data || gone
        ? null
        : offline(family)
          ? { kind: "offline" as const }
          : family.error && family.fetchStatus !== "fetching"
            ? { kind: "failed" as const }
            : null;
    return (
      <>
        {options}
        <FindFamily
          edit
          onBack={() => {
            setStep("form");
          }}
          family={gone ? null : family.data?.data}
          stopped={stoppedFamily}
          onRetry={() => void family.refetch()}
          onChoose={(chosen) => {
            pick(chosen.id);
          }}
          onKeepAll={(chosen) => {
            pick(chosen.id);
          }}
        />
      </>
    );
  }
  if (leaving)
    return (
      <>
        {options}
        <EditLeave
          onDrop={() => {
            setLeaving(false);
            see();
          }}
          onStay={() => {
            setLeaving(false);
          }}
        />
      </>
    );
  if (!product || !attributes || !base || !terms || !change || (chosenGone && step !== "review")) {
    const gone = entry.data?.data === null || chosenGone;
    const stoppedRead = (query: typeof entry | typeof schema) =>
      query.error !== null && query.fetchStatus !== "fetching";
    const stopped: ComposeStopped = gone
      ? { kind: "gone" }
      : offline(entry) || (product && offline(schema))
        ? { kind: "offline" }
        : stoppedRead(entry) || (product && stoppedRead(schema))
          ? { kind: "failed" }
          : { kind: "loading" };
    return (
      <>
        {options}
        <ComposeWaiting
          edit
          onBack={leave}
          stopped={stopped}
          onRetry={() => void (product ? schema.refetch() : entry.refetch())}
          onChangeProduct={leave}
          onChooseProduct={openProduct}
          chosen={newProduct}
          // The request's own product, gone from the catalog (part 4's F33); a product chosen in
          // the edit that left it since is only named by its notice.
          product={
            newProduct
              ? undefined
              : {
                  kind: opened.product.kind,
                  id: opened.product.entry_id,
                  title: opened.product.title,
                  brand: opened.product.brand,
                  image: opened.product.image ? buyerImage(opened.product.image) : undefined,
                }
          }
        />
      </>
    );
  }
  // While a try is held, the review shows what goes again.
  const shown = holding ?? change;
  if (step === "review")
    return (
      <>
        {options}
        <EditReview
          onBack={back}
          product={product}
          schema={attributes}
          base={base}
          terms={terms}
          change={shown}
          dropped={droppedOf(opened, requirementsOf(product, attributes, base), shown.requirements, newProduct)}
          offers={opened.offers_received}
          held={holding !== null}
          before={newProduct ? opened.product.title : null}
          brandsDropped={newProduct && opened.product.kind === "family" && product.kind === "variant"}
          zones={opened.zones.map((zone) => zone.name)}
          onProduct={openProduct}
          contact={shown.description !== undefined && seemsToHoldContact(terms.description)}
          lower={lowersBudget(shown, base)}
          stop={stop?.stop ?? null}
          busy={busy}
          onSave={() => void save()}
          onRetry={() => void save()}
          onSee={see}
        />
      </>
    );

  const shownPhoto: PhotoState = reference.photo ?? (terms.photoId === null ? { kind: "none" } : { kind: "sent" });
  return (
    <>
      {options}
      <ComposeForm
        // Held, « Tu n’as rien modifié. » above it, while nothing differs (part 4's F21). A field
        // that doesn't read (a quantity cleared, a budget with cents) leaves the change without it:
        // that's not nothing, and the press says what's wrong.
        edit={{
          nothing: !changed && !pending && problemsOf(terms, open, needed).length === 0,
        }}
        onBack={leave}
        product={product}
        open={open}
        terms={terms}
        onTerms={update}
        needed={needed}
        problems={problems}
        attempt={attempt}
        photo={shownPhoto}
        // Back from the review because of the photo, the description or, with no shop to answer, what
        // was asked: open where that's among the precisions.
        precise={
          stop?.stop.kind === "photoGone" ||
          stop?.stop.kind === "photo" ||
          seemsToHoldContact(terms.description) ||
          (stop?.stop.kind === "none" && precisionsLine(product, attributes, terms) !== "")
        }
        onPhoto={(source) => {
          reference.pick(source, photoReady);
        }}
        onRetryPhoto={() => {
          reference.retry(photoReady);
        }}
        onRemovePhoto={() => {
          reference.remove();
          update({ ...terms, photoId: null });
        }}
        onChangeProduct={openProduct}
        onChooseModel={() => {
          say(null);
          setFamilyId(product.id);
          setFamilies((was) => was + 1);
          setStep("family");
        }}
        onNext={() => {
          const found = problemsOf(terms, open, needed);
          setTried(true);
          setProblems(found);
          setAttempt((was) => was + 1);
          if (found.length > 0) return;
          if (!changed) return;
          // A stop said about an earlier edit doesn't speak of this one.
          if (!holding) say(null);
          setStep("review");
        }}
      />
    </>
  );
}
