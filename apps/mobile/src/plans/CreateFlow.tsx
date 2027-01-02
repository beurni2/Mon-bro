// Creating a Plan d'achat (Stage 7, slice 4; B32; ux §09; spec §7, §29; cat §10; ai §9.2; P01, P05; T1, T8, T12, T14, T18, T19,
// T28, T29, T52, T54, T64, T66, T71; docs/plans/stage-7-app-create.md; src/screens/CreatePlan.tsx draws it):
// - the product first, from the catalogue's own search, apart from Trouve-moi ça's draft, its price and its guidance (T66);
// - then the open plans of their zones for the same product, shown before anything is typed; nobody joins one by this;
// - then one page. What's written is kept on the phone until it's published (src/plans/buyingDraft.ts). Everyone reads what it
//   says, so the page shows the name as it will read, and nothing private is asked.
// - Each plan is sent under one key, kept with it: after an answer that never came, the same plan sent again is the same one
//   (T54), and any other one is a new command. Nothing waits to be sent by itself (T52).
// - A guest fills the page, signs in at the button and comes back to it as it was; nothing is published until they press
//   again, under their own name (T19).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { buyingLikeQuery, createBuyingPlan, planStarted } from "../api/buyingPlans.ts";
import { keepsKey, newCommand } from "../api/commands.ts";
import { MOST_ZONES, zonesKey } from "../api/daily.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { meQuery, zonesQuery } from "../api/profile.ts";
import { retryable } from "../api/query.ts";
import { buyerSearchQuery } from "../api/requests.ts";
import type { BuyingPlanCreateBody } from "../api/shapes.ts";
import { tb } from "../copy/index.ts";
import { stoppedOf } from "../daily/read.ts";
import { useMyZones } from "../daily/zones.tsx";
import { creatingPlan } from "../nav/destination.ts";
import { usePreferencesGate } from "../prefs/gate.tsx";
import { failureOf, saveProfile } from "../prefs/save.ts";
import { matches } from "../prefs/search.ts";
import { useAsked } from "../requests/asked.ts";
import {
  badAttributes,
  budgetOf,
  conditionsOf,
  MOST_BUDGET,
  neededOf,
  openOf,
  requirementsOf,
  termsFor,
  type ComposeProduct,
  type SchemaAttribute,
} from "../requests/terms.ts";
import { productLine } from "../requests/termWords.ts";
import { entryOf } from "../screens/Compose.tsx";
import {
  CreateExists,
  CreateFind,
  CreateForm,
  CreateWaiting,
  CreateZones,
  NO_ERRORS,
  type CreateErrors,
} from "../screens/CreatePlan.tsx";
import { tooManyTitle, waitText } from "../screens/failures.ts";
import { useHere } from "../session/here.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { useMine } from "./BuyingFlow.tsx";
import { carryDraft, useBuyingDraft, type BuyingDraft } from "./buyingDraft.ts";
import { wantedLineOf } from "./buyingWords.ts";

const FIND = "/plans-d-achat/creer";
const PLAN = "/plans-d-achat/creer/plan";
const ZONES = "/plans-d-achat/creer/zones";
const LIST = { pathname: "/bons-plans", params: { kind: "buying" } } as const;

const useSignedIn = () => useSession().session.status === "signedIn";

/** Their own open plans for a product. */
const ownOpen = (items: ReturnType<typeof useMine>["items"], entryId: string) =>
  items.flatMap(({ plan, role }) =>
    role === "creator" && plan.state === "open" && plan.entry.id === entryId ? [plan.id] : [],
  );

/** B32 · its product. */
export function CreateFindScreen() {
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const signedIn = useSignedIn();
  const { draft } = useBuyingDraft(signedIn, useIsFocused());
  const theirs = useMine(signedIn);
  const [words, setWords] = useState("");
  const [searched, setSearched] = useState("");
  const search = useQuery({
    queryKey: keys.findSearch(searched),
    queryFn: buyerSearchQuery(send, searched),
    enabled: searched !== "",
  });
  const read = searched === "" ? undefined : search.data?.data;
  const results = read?.items ?? null;
  useAnnounce(
    results && `${searched} ${String(results.length)}`,
    results?.length === 0 ? tb("find.noneTitle") : undefined,
  );
  const open = (entryId: string, mine: boolean) => {
    router.push({ pathname: PLAN, params: { produit: entryId, ...(mine ? { mien: "1" } : {}) } });
  };
  return (
    <CreateFind
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace(LIST);
      }}
      words={words}
      onWords={setWords}
      onSearch={() => {
        const next = words.trim();
        if (next === searched && next !== "") void search.refetch();
        else setSearched(next);
      }}
      // Families first: « Toutes marques » leaves the most shops free to answer.
      results={
        results && [
          ...results.filter(({ kind }) => kind === "family"),
          ...results.filter(({ kind }) => kind !== "family"),
        ]
      }
      capped={read?.capped === true}
      stopped={searched === "" ? null : stoppedOf(search, online, () => void search.refetch())}
      onChoose={(entry) => {
        open(entry.id, false);
      }}
      onSuggest={
        signedIn
          ? () => {
              router.push({ pathname: "/proposer-un-produit", params: { nom: searched, pour: "plan" } });
            }
          : null
      }
      // Not while they have an open plan for that product: there's no second (FQ179).
      resume={
        draft && ownOpen(theirs.items, draft.entryId).length === 0
          ? {
              title: draft.title,
              onPress: () => {
                open(draft.entryId, true);
              },
            }
          : null
      }
    />
  );
}

/** The plan as it's written, over what its product is now (T64). */
function useWritten(entryId: string) {
  const send = useApi();
  const focused = useIsFocused();
  const signedIn = useSignedIn();
  const { draft: kept, change, settle } = useBuyingDraft(signedIn, focused);
  const draft = kept?.entryId === entryId ? kept : null;
  const mine = useMyZones();
  const city = mine.kind === "ready" ? mine.city : null;
  const cityZones = useQuery({
    queryKey: keys.zones(city?.id ?? ""),
    queryFn: zonesQuery(send, city?.id ?? ""),
    enabled: city !== null,
  });
  const open = cityZones.data?.data.items ?? null;
  const wished = kept?.zones ?? (mine.kind === "ready" ? mine.defaults : []);
  // One that closed since, or of another city, is left out (T18).
  const zones = (open ? open.filter(({ id }) => wished.some((one) => one.id === id)) : wished).slice(0, MOST_ZONES);
  return { draft, change, settle, mine, cityZones, open, zones, focused, signedIn };
}
type Written = ReturnType<typeof useWritten>;

const entryOfRoute = (produit: unknown) => (typeof produit === "string" ? produit : "");

/** B32 · « Un plan existe déjà », then the page to fill. */
export function CreatePlanScreen() {
  const router = useRouter();
  const send = useApi();
  const online = useOnline();
  const { produit, mien, vus } = useLocalSearchParams<{ produit?: string; mien?: string; vus?: string }>();
  // A first sign-in has neither a name nor Mes zones yet: asked over the page, which stays as it was (B03).
  usePreferencesGate();
  const entryId = entryOfRoute(produit);
  const written = useWritten(entryId);
  const { mine } = written;
  const asked = useAsked(entryId === "" ? null : { kind: "variant", id: entryId, title: "" });
  const near = mine.kind === "ready" ? zonesKey(mine.defaults.slice(0, MOST_ZONES).map(({ id }) => id)) : "";
  const like = useQuery({
    queryKey: keys.buyingLike(entryId, near),
    queryFn: buyingLikeQuery(send, entryId, near),
    enabled: near !== "" && entryId !== "",
  });
  const theirs = useMine(true);
  // Once the page to fill has shown, a plan that comes meanwhile never takes it away.
  const [formed, setFormed] = useState(mien === "1");
  const read = like.data?.data;
  const now = Date.parse(read?.serverTime ?? "") || 0;
  const roleOf = (id: string) => theirs.items.find(({ plan }) => plan.id === id)?.role ?? null;
  const plans = (read?.items ?? []).flatMap((one) => wantedLineOf(one, now, roleOf(one.id)) ?? []);
  const ownIds = ownOpen(theirs.items, entryId);
  const waits =
    (near !== "" && !read && !like.isError && like.fetchStatus === "fetching") || theirs.stopped?.kind === "loading";
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(FIND);
  };
  const another = () => {
    router.dismissTo(FIND);
  };
  const ready = asked.product && asked.schema ? { product: asked.product, schema: asked.schema } : null;
  const exists = !formed && (plans.length > 0 || ownIds.length > 0);
  const shows = ready !== null && !waits && !exists && mine.kind !== "loading" && Boolean(ready.product.image);
  if (shows && !formed) setFormed(true);

  if (entryId === "") return <Redirect href={FIND} />;
  if (!ready) {
    const kind = asked.stopped?.kind ?? "loading";
    return (
      <CreateWaiting
        onBack={back}
        onAnother={another}
        stopped={
          kind === "gone"
            ? "gone"
            : kind === "loading"
              ? { kind }
              : { kind: online ? kind : "offline", onRetry: asked.retry }
        }
      />
    );
  }
  if (!ready.product.image) return <CreateWaiting onBack={back} onAnother={another} stopped="noPhoto" />;
  if (exists)
    return (
      <CreateExists
        onBack={back}
        own={ownIds.length > 0}
        // Theirs alone, when there's one: no second can be made for the same product (FQ179).
        plans={ownIds.length > 0 ? theirs.lines.filter(({ id }) => ownIds.includes(id)) : plans}
        onOpen={(id) => {
          router.push({ pathname: "/plans-d-achat/[id]", params: { id } });
        }}
        onMine={() => {
          // A page of its own, so Back comes to those that exist.
          router.push({
            pathname: PLAN,
            params: { produit: entryId, mien: "1", vus: plans.map(({ id }) => id).join(",") },
          });
        }}
      />
    );
  // Nothing is said of their zones or their name before those are read.
  if (mine.kind === "offline" || mine.kind === "failed")
    return <CreateWaiting onBack={back} onAnother={another} stopped={{ kind: mine.kind, onRetry: mine.retry }} />;
  if (!formed) return <CreateWaiting onBack={back} onAnother={another} stopped={{ kind: "loading" }} />;
  return (
    <Form
      {...ready}
      written={written}
      seen={typeof vus === "string" ? vus.split(",") : []}
      onBack={back}
      onAnother={another}
    />
  );
}

type Came =
  | {
      kind: "lost" | "refused" | "moved" | "answers" | "closed" | "conflict" | "zoneGone" | "noPhoto" | "gone";
      wait?: undefined;
    }
  | { kind: "tooMany"; wait: number | null }
  | { kind: "limitSame"; planId: string; wait?: undefined }
  | { kind: "limitOpen"; wait?: undefined }
  | { kind: "limitDay"; wait: number };

const timeSaid = (seconds: number) => (seconds < 3600 ? tb("publish.underAnHour") : waitText(seconds));

function wordsOf(came: Came, waiting: number | null): { title: string; body: string | null } {
  switch (came.kind) {
    case "tooMany":
      return { title: tooManyTitle(waiting ?? came.wait), body: null };
    case "limitDay":
      return {
        title: tb("buying.create.limitDay"),
        body: tb("buying.create.limitDayBody", { time: timeSaid(waiting ?? came.wait) }),
      };
    case "limitSame":
    case "limitOpen":
      return { title: tb(`buying.create.${came.kind}`), body: tb(`buying.create.${came.kind}Body`) };
    case "zoneGone":
      return { title: tb("prefs.zoneGone"), body: null };
    case "noPhoto":
      return { title: tb("buying.create.noPhoto"), body: tb("buying.create.noPhotoBody") };
    default:
      return { title: tb(`buying.create.${came.kind}`), body: null };
  }
}

function priceProblem(typed: string): CreateErrors["price"] {
  const amount = budgetOf(typed);
  if (typed.includes(",")) return "whole";
  if (amount === null || amount < 1) return "zero";
  return amount > MOST_BUDGET ? "tooBig" : null;
}

function Form({
  product,
  schema,
  written,
  seen,
  onBack,
  onAnother,
}: {
  product: ComposeProduct;
  schema: readonly SchemaAttribute[];
  written: Written;
  /** The plans « Un plan existe déjà » showed them. */
  seen: readonly string[];
  onBack: () => void;
  onAnother: () => void;
}) {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const here = useHere();
  const { draft, zones, signedIn, focused } = written;
  const me = useQuery({ queryKey: keys.me(), queryFn: meQuery(send), enabled: signedIn }).data?.data ?? null;
  const [typedName, setTypedName] = useState<string | null>(null);
  const [refusedName, setRefusedName] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  /** Two presses at once are one. */
  const sending = useRef(false);
  const [came, setCame] = useState<Came | null>(null);
  const [sent, setSent] = useState(0);
  const [done, setDone] = useState<string | null>(null);
  const waiting = useWaitDown(came, (ended) => {
    setCame((was) => (was === ended ? null : was));
  });

  const needed = neededOf(product);
  const open = openOf(product, schema).filter((one) => needed.includes(one.key));
  const terms = termsFor(product, null);
  const conditions = conditionsOf(product);
  const kept = termsFor(
    product,
    {
      ...terms,
      answers: draft?.answers ?? {},
      condition: draft?.condition ?? terms.condition,
    },
    open,
  );
  const { answers, condition } = kept;
  const desired = draft?.desired ?? "";

  const accountName = me?.display_name?.trim() ?? "";
  // Asked here when the account has none, or has one the server won't show (T12, T13).
  const asks = me !== null && (accountName === "" || refusedName !== null);
  const name = (asks ? (typedName ?? accountName) : accountName).trim();

  const zoneIds = zones.map(({ id }) => id);
  const key = zonesKey(zoneIds);
  const like = useQuery({
    queryKey: keys.buyingLike(product.id, key),
    queryFn: buyingLikeQuery(send, product.id, key),
    enabled: key !== "",
  });
  // One they haven't been shown: in a zone chosen here, or begun since this one was.
  const also = like.data?.data.items.find(({ id }) => !seen.includes(id));

  const errors: CreateErrors = {
    answers: badAttributes(open, kept, needed),
    price: priceProblem(desired),
    zones: zones.length === 0,
    name: !asks ? null : name === "" ? "missing" : name === refusedName ? "refused" : null,
  };
  const wrong = errors.answers.length > 0 || errors.price !== null || errors.zones || errors.name !== null;
  /** Nothing else is done while it's published, nor once it is. */
  const stuck = busy || done !== null;
  const write = (next: Partial<BuyingDraft>) => {
    if (stuck) return;
    // What the last press came to spoke of the plan as it was; a wait goes on.
    setCame((was) => (was?.kind === "tooMany" || was?.kind === "limitDay" ? was : null));
    written.change(product.id, product.title, next);
  };
  const onZones = () => {
    if (stuck) return;
    // No city and no zone yet: chosen once for the whole app, as from « Les bons plans ».
    if (written.mine.kind === "none" && draft?.zones == null) router.push("/mes-zones");
    else {
      // The plan being written is the one the zones are for.
      write({});
      router.push({ pathname: ZONES, params: { produit: product.id } });
    }
  };

  const body = (): BuyingPlanCreateBody => ({
    product: { entry_id: product.id, version: product.version },
    details: requirementsOf(product, schema, kept)
      .filter((one) => one.importance === "required")
      .map(({ type, key: of, value }) => ({ type, key: of, value }) as BuyingPlanCreateBody["details"][number]),
    condition,
    desired_xof: budgetOf(desired) ?? 0,
    zone_ids: zoneIds,
    creator_name: name,
  });

  async function publish() {
    if (sending.current || stuck || !online) return;
    setTried(true);
    setAttempt((count) => count + 1);
    if (wrong) return;
    if (!signedIn) {
      carryDraft({
        entryId: product.id,
        title: product.title,
        answers,
        condition,
        desired,
        zones: [...zones],
        pending: null,
      });
      router.push({ pathname: "/connexion", params: { next: creatingPlan(product.id) } });
      return;
    }
    if (me === null) return;
    // B03 was left halfway: the server takes a plan from an account with its city (T18).
    if (!me.locality) {
      router.push({ pathname: "/preferences", params: { next: creatingPlan(product.id) } });
      return;
    }
    const still = here();
    sending.current = true;
    setBusy(true);
    setCame(null);
    setSent((count) => count + 1);
    try {
      if (name !== accountName) {
        const saved = await saveProfile(send, client, me, { display_name: name });
        if (!still()) return;
        if (!saved.ok) {
          if (saved.why === "failed" && saved.failure.kind === "invalid") {
            setRefusedName(name);
            setTypedName(name);
            setAttempt((count) => count + 1);
          } else if (saved.why === "failed" && saved.failure.kind === "rateLimited")
            setCame({ kind: "tooMany", wait: saved.failure.waitSeconds });
          else if (saved.why !== "signedOut")
            setCame({ kind: saved.why === "conflict" ? "conflict" : retryable(saved.failure) ? "lost" : "refused" });
          return;
        }
      }
      await put(body(), still);
    } finally {
      sending.current = false;
      if (still()) setBusy(false);
    }
  }

  async function put(plan: BuyingPlanCreateBody, still: () => boolean) {
    const words = JSON.stringify(plan);
    // The same plan as a try with no answer goes under its key; another one is a new command (T54).
    const before = draft?.pending ?? null;
    const pending = before?.body === words ? before : { key: newCommand().key, body: words };
    written.change(product.id, product.title, { pending });
    try {
      const id = await createBuyingPlan(send, pending.key, plan);
      written.settle(pending.key, true);
      planStarted(client);
      if (still()) setDone(id);
    } catch (error) {
      if (!keepsKey(error)) written.settle(pending.key, false);
      if (!still()) return;
      const failure = failureOf(error);
      if (failure.kind === "rateLimited") setCame({ kind: "tooMany", wait: failure.waitSeconds });
      else if (retryable(error)) setCame({ kind: "lost" });
      else if (failure.kind === "buyingLimit") {
        planStarted(client);
        setCame(
          failure.planId !== null
            ? { kind: "limitSame", planId: failure.planId }
            : failure.waitSeconds !== null
              ? { kind: "limitDay", wait: failure.waitSeconds }
              : { kind: "limitOpen" },
        );
      } else if (failure.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE") {
        void client.invalidateQueries({ queryKey: ["zones"] });
        setCame({ kind: "zoneGone" });
      } else if (failure.kind === "stateConflict")
        setCame({ kind: failure.param?.startsWith("product") ? "noPhoto" : "closed" });
      else if (
        failure.kind === "missing" ||
        (failure.kind === "invalid" && /version|details/u.test(failure.param ?? ""))
      ) {
        // The catalogue moved on (T64): read again, and looked at again before it's sent.
        void client.invalidateQueries({ queryKey: keys.composeEntry(product.id) });
        void client.invalidateQueries({ queryKey: keys.categorySchema(product.categoryId) });
        setCame({
          kind:
            failure.kind === "missing"
              ? "gone"
              : failure.param === "version" || open.length === 0
                ? "moved"
                : "answers",
        });
      } else if (failure.kind === "invalid" && failure.param === "creator_name") {
        // Changed elsewhere since it was read, or one that can't be shown to everyone.
        const fresh = await client
          .query({ queryKey: keys.me(), queryFn: meQuery(send), staleTime: 0, retry: false })
          .catch(() => null);
        if (!still()) return;
        if (fresh && fresh.data.display_name?.trim() !== accountName) setCame({ kind: "conflict" });
        else {
          setRefusedName(plan.creator_name);
          setTypedName(plan.creator_name);
          setAttempt((count) => count + 1);
        }
      } else setCame({ kind: "refused" });
    }
  }

  const words = came && !busy ? wordsOf(came, waiting) : null;
  // A wait counting down isn't said again.
  const said = came && words ? `${String(sent)} ${came.kind}` : null;
  useAnnounce(said, words ? [words.title, words.body].filter(Boolean).join(". ") : undefined, focused);
  useAnnounce(done, tb("buying.create.published"), focused);
  useEffect(() => {
    // Never from under another page they opened meanwhile.
    if (done === null || !focused) return;
    router.dismissTo(LIST);
    router.push({ pathname: "/plans-d-achat/[id]", params: { id: done } });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it's published.
  }, [done, focused]);

  return (
    <CreateForm
      onBack={onBack}
      entry={entryOf({ ...product, kind: product.kind === "family" ? "family" : "variant" })}
      line={productLine(product)}
      onChange={() => {
        if (!stuck) onAnother();
      }}
      open={open}
      answers={answers}
      onAnswers={(next) => {
        write({ answers: next });
      }}
      conditions={conditions}
      condition={condition}
      onCondition={(next) => {
        write({ condition: next });
      }}
      desired={desired}
      onDesired={(text) => {
        write({ desired: text });
      }}
      zones={zones.map((zone) => zone.name)}
      onZones={onZones}
      name={name === "" ? null : name}
      ask={
        asks
          ? {
              value: typedName ?? accountName,
              onName: (next) => {
                if (!busy) setTypedName(next);
              },
            }
          : null
      }
      errors={tried ? errors : NO_ERRORS}
      attempt={attempt}
      notice={
        words && said
          ? {
              ...words,
              said,
              onSee:
                came?.kind === "limitSame"
                  ? () => {
                      router.push({ pathname: "/plans-d-achat/[id]", params: { id: came.planId } });
                    }
                  : null,
            }
          : null
      }
      also={
        also
          ? {
              onPress: () => {
                if (!stuck) router.push({ pathname: "/plans-d-achat/[id]", params: { id: also.id } });
              },
            }
          : null
      }
      waits={
        !online
          ? tb("buying.create.offline")
          : signedIn && me === null
            ? tb("buying.create.unread")
            : waiting !== null && words
              ? words.title
              : null
      }
      busy={stuck}
      onPublish={() => {
        void publish();
      }}
    />
  );
}

/** B32 · « Où veux-tu le retirer ? » */
export function CreateZonesScreen() {
  const router = useRouter();
  const online = useOnline();
  const { produit } = useLocalSearchParams<{ produit?: string }>();
  const entryId = entryOfRoute(produit);
  const { change, draft, cityZones, open, zones, mine } = useWritten(entryId);
  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const [search, setSearch] = useState("");
  const selected = (chosen ?? zones.map(({ id }) => id)).filter((id) => open?.some((one) => one.id === id) ?? true);
  const back = () => {
    router.dismissTo({ pathname: PLAN, params: { produit: entryId, mien: "1" } });
  };
  if (!draft) return <Redirect href={entryId === "" ? FIND : { pathname: PLAN, params: { produit: entryId } }} />;
  const choose = (next: readonly string[]) => {
    setChosen(next.slice(0, MOST_ZONES));
  };
  return (
    <CreateZones
      onBack={() => {
        if (router.canGoBack()) router.back();
        else back();
      }}
      stopped={
        open
          ? null
          : mine.kind === "none"
            ? {
                kind: "noZones",
                onZones: () => {
                  router.push("/mes-zones");
                },
              }
            : mine.kind === "offline" || mine.kind === "failed"
              ? { kind: mine.kind, onRetry: mine.retry }
              : stoppedOf(cityZones, online, () => void cityZones.refetch())
      }
      boxes={{
        zones: open,
        shown: (open ?? []).filter((zone) => matches(zone.name, search)),
        selected,
        onToggle: (id) => {
          choose(selected.includes(id) ? selected.filter((one) => one !== id) : [...selected, id]);
        },
        onAll: () => {
          choose(open && selected.length < open.length ? open.map(({ id }) => id) : []);
        },
        search,
        onSearch: setSearch,
      }}
      onSave={() => {
        const next = (open ?? []).flatMap(({ id, name }) => (selected.includes(id) ? [{ id, name }] : []));
        change(entryId, draft.title, { zones: next });
        if (router.canGoBack()) router.back();
        else back();
      }}
    />
  );
}
