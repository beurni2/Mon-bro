// B07's flow (docs/plans/stage-2-app-requests.md, part 4c; docs/plans/simple-publish.md;
// src/screens/Publish.tsx draws it): the draft B06 checked, read again with its product and schema
// (T64), for a signed-in buyer only (a guest signs in first, from B06); "Vérifie ta recherche", with
// the count of branches the terms reach in Mes zones and the zones added, read again whenever the
// terms or zones change (`previewIntent`, ai §7.3; T65, T73); « Ajouter une zone » opens the zones over
// it, Mes zones from the profile ticked and fixed, and the city's others added to this request only
// (T17), kept in the draft as they're ticked; then the contact-details warning (T14) and "Publier ma
// recherche" under one key across its retries (T54), kept with the draft before it's sent, so a
// try after leaving B07 or restarting the app sends it again while the request is unchanged. A
// request published clears the draft and opens Recherche publiée over Recherches; a refusal on its
// merits publishes nothing and keeps the draft; a try whose answer never came says it may have
// published, and still does after a refusal that judged nothing (too many tries, an ended session).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useNavigationContainerRef, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keepsKey, newCommand } from "../api/commands.ts";
import { intentBody, intentQuery, previewQuery, publishIntent, termsBody, type Zone } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { zonesQuery } from "../api/profile.ts";
import { FailureError, retryable, type Fetched } from "../api/query.ts";
import { buyerImage, categorySchemaQuery, composeEntryQuery } from "../api/requests.ts";
import type { IntentBody } from "../api/shapes.ts";
import { usePreferencesGate } from "../prefs/gate.tsx";
import { failureOf } from "../prefs/save.ts";
import { useBuyerScope } from "../prefs/scope.ts";
import { ComposeWaiting, type ComposeStopped } from "../screens/Compose.tsx";
import {
  ContactWarning,
  mayHavePublished,
  NoneEligible,
  Preview,
  Published,
  ZonesForm,
  type Count,
  type PreviewStopped,
} from "../screens/Publish.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { secondsLeft } from "../signin/clock.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { seemsToHoldContact } from "./contact.ts";
import { bodyMark, MOST_EXTRA_ZONES, useFindDraft, type Pending } from "./draft.ts";
import { neededOf, openOf, problemsOf, termsFor } from "./terms.ts";
import { precisionsLine } from "./termWords.ts";

const HOME = "/accueil";
const SEARCH = "/trouve-moi-ca";
const COMPOSER = "/trouve-moi-ca/composer";
const CHECK = "/trouve-moi-ca/apercu";
const ZONES = "/trouve-moi-ca/zones";

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

/** The draft as B06 left it, read again with its product, schema and the buyer's zones: ready once
 * every read answered and its fields pass B06's checks. */
function useComposed() {
  const send = useApi();
  const { session } = useSession();
  const scope = useBuyerScope();
  const { draft, keep, now } = useFindDraft();
  const chosen = draft?.chosen ?? null;
  const entry = useQuery({
    queryKey: keys.composeEntry(chosen?.id ?? ""),
    queryFn: composeEntryQuery(send, chosen?.id ?? ""),
    enabled: chosen !== null,
  });
  const product = entry.data?.data;
  const schema = useQuery({
    queryKey: keys.categorySchema(product?.categoryId ?? ""),
    queryFn: categorySchemaQuery(send, product?.categoryId ?? ""),
    enabled: Boolean(product),
  });
  const open = product && schema.data ? openOf(product, schema.data.data) : [];
  const needed = product ? neededOf(product) : [];
  const terms = product && schema.data ? termsFor(product, draft?.terms, open) : null;
  const me = scope.me;
  const defaults: Zone[] = me?.zones.map((zone) => ({ id: zone.id, name: zone.name })) ?? [];
  const extra = (draft?.extraZones ?? []).filter((zone) => !defaults.some((one) => one.id === zone.id));
  const stopped: ComposeStopped | null =
    product === null
      ? { kind: "gone" }
      : offline(entry) || (product && offline(schema))
        ? { kind: "offline" }
        : (entry.error && entry.fetchStatus !== "fetching") ||
            (product && schema.error && schema.fetchStatus !== "fetching")
          ? { kind: "failed" }
          : null;
  return {
    signedIn: session.status === "signedIn",
    // A guest, once the phone's session is read (it's read at start, before any screen knows).
    guest: session.status === "guest",
    draft,
    keep,
    now,
    product,
    schema: schema.data?.data,
    terms,
    ready: terms !== null && problemsOf(terms, open, needed).length === 0,
    me,
    city: me?.locality ?? null,
    defaults,
    extra,
    stopped,
    retry: () => {
      void (product ? schema.refetch() : entry.refetch());
    },
  };
}

type Composed = ReturnType<typeof useComposed>;

/** Where a draft that can't be shown here goes: a guest or an unchecked draft to B06, no draft to
 * B05; null once it can be shown. */
function elsewhere(composed: Composed): string | null {
  if (composed.draft === null || (composed.draft && !composed.draft.chosen)) return SEARCH;
  if (composed.guest || composed.product === null) return COMPOSER;
  if (composed.terms && !composed.ready) return COMPOSER;
  return null;
}

/** The count for the draft's terms now, read again when they change; zero publishes nothing. */
function useCount(composed: Composed): { count: Count; serverTime: string | null; retry: () => void } {
  const send = useApi();
  const { product, schema, terms } = composed;
  const body = product && schema && terms ? termsBody(product, schema, terms, composed.extra) : null;
  const counted = body !== null && composed.ready && composed.signedIn;
  const preview = useQuery({
    queryKey: keys.intentPreview(JSON.stringify(body)),
    queryFn: previewQuery(
      send,
      body ?? { product: { entry_id: "", version: 1 }, requirements: [], condition: "new", quantity: 1 },
    ),
    enabled: counted,
    staleTime: 0,
  });
  const refused = preview.error ? failureOf(preview.error) : null;
  const limited = refused?.kind === "rateLimited" ? refused : null;
  // Read again once the server's wait ends, while this screen is shown and no read is under way,
  // and only then; with no wait given, with the next change of terms or zones, or the next visit.
  // Meanwhile the wait counts down on the screen (handoff 4's part 3, F20), ticking only while it
  // runs.
  const focused = useIsFocused();
  const waiting = counted && preview.fetchStatus === "idle" && limited?.waitSeconds;
  const waitMs = waiting ? waiting * 1000 : 0;
  const waitEnds = waiting ? preview.errorUpdatedAt + waitMs : null;
  const readAgain = preview.refetch;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (waitEnds === null || !focused) return;
    const timer = setTimeout(
      () => {
        void readAgain();
      },
      // Never more than the server's wait, though the phone's clock was set back since.
      Math.max(0, Math.min(waitMs, waitEnds - Date.now())),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [waitEnds, waitMs, focused, readAgain]);
  // The wait shows only while no count does: an earlier answer for the same terms stays shown.
  const counting = waitEnds !== null && focused && !preview.data;
  useEffect(() => {
    if (!counting) return;
    const tick = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(tick);
    };
  }, [counting]);
  const count: Count = preview.data
    ? { kind: "read", eligible: preview.data.data.eligible_branches }
    : offline(preview)
      ? { kind: "offline" }
      : preview.error && preview.fetchStatus !== "fetching"
        ? // A zone added that closed since: the buyer takes it off (B07), and the count reads again.
          refused?.kind === "rule" && refused.code === "ZONE_NOT_ACTIVE"
          ? { kind: "zoneClosed" }
          : // Too many reads (previewIntent shares a limit with publishing and edits, the api lane's
            // PR #148): the server's wait, then the count reads again on its own.
            limited
            ? {
                kind: "rateLimited",
                // The phone's clock only counts down: never more than the server's wait.
                wait:
                  waitEnds === null || limited.waitSeconds === null
                    ? limited.waitSeconds
                    : Math.min(limited.waitSeconds, secondsLeft(waitEnds, now)),
              }
            : { kind: "failed" }
        : { kind: "loading" };
  return {
    count,
    serverTime: preview.data?.data.server_time ?? null,
    retry: () => void preview.refetch(),
  };
}

/** The back that leaves a step: to the screen under it, or Accueil when there's none. */
/** B07 · Zones: Mes zones, fixed, and the city's others to add to this request, each kept in the
 * draft as it's ticked; back to « Vérifie ta recherche », whose count reads them. */
export function ZonesScreen() {
  const router = useRouter();
  const send = useApi();
  const composed = useComposed();
  const [search, setSearch] = useState("");
  const city = composed.city;
  const zones = useQuery({
    queryKey: keys.zones(city?.id ?? ""),
    queryFn: zonesQuery(send, city?.id ?? ""),
    enabled: city !== null,
  });
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(CHECK);
  };

  const away = elsewhere(composed);
  if (away) return <Redirect href={away} />;
  const { draft } = composed;
  if (composed.stopped || !draft || !composed.terms || !composed.me)
    return (
      <ComposeWaiting
        onBack={back}
        stopped={composed.stopped ?? { kind: "loading" }}
        onRetry={composed.retry}
        onChangeProduct={() => {
          router.dismissTo(SEARCH);
        }}
      />
    );

  const others = zones.data
    ? zones.data.data.items
        .filter((zone) => !composed.defaults.some((one) => one.id === zone.id))
        .map((zone) => ({ id: zone.id, name: zone.name }))
    : null;
  // From the draft as last kept, not as last drawn: two quick taps both count.
  const toggle = (zone: Zone) => {
    const kept = composed.now() ?? draft;
    const extra = (kept.extraZones ?? []).filter((one) => !composed.defaults.some((own) => own.id === one.id));
    const has = extra.some((one) => one.id === zone.id);
    if (!has && extra.length >= MOST_EXTRA_ZONES) return;
    const next = has ? extra.filter((one) => one.id !== zone.id) : [...extra, zone];
    void composed
      .keep({
        words: kept.words,
        chosen: kept.chosen,
        keptAt: new Date().toISOString(),
        extraZones: next,
      })
      .catch(() => undefined);
  };
  return (
    <ZonesForm
      onBack={back}
      defaults={composed.defaults}
      extra={composed.extra}
      others={others}
      othersStopped={zones.error !== null && zones.fetchStatus !== "fetching"}
      onToggle={toggle}
      search={search}
      onSearch={setSearch}
    />
  );
}

/** Why the last press of "Publier ma recherche" published nothing, or may not have (the preview's
 * stops), or `none`: no shop can answer it now. */
type Stopped = PreviewStopped | { kind: "none" };

/** B07 · Étape 2 sur 2: Aperçu boutique, Coordonnées détectées, and Aucune boutique when none is
 * eligible, as counted or at publishing. */
export function PreviewScreen() {
  usePreferencesGate();
  const router = useRouter();
  // The page on the screen when an answer comes, by its route's name: this one may be closed by then.
  const pages: { getCurrentRoute: () => { name: string } | undefined } = useNavigationContainerRef();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  // « Revenir à la première page »: B06, opened here when nothing is under this page (a guest who just
  // signed in).
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(COMPOSER);
  };
  const composed = useComposed();
  const { count, serverTime, retry } = useCount(composed);
  const { drop } = useFindDraft();
  // The publish under way, if any: a second press while it's out sends nothing.
  const sending = useRef(false);
  // The key of a try with no answer, for when the phone couldn't keep it with the draft.
  const held = useRef<Pending | null>(null);
  // The description the buyer chose to publish as is ("Publier tel quel"): not warned again.
  const accepted = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [contact, setContact] = useState(false);
  const [stopped, setStopped] = useState<Stopped | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  // Trop d'essais counts the server's wait down (handoff 4's part 3, F24); « Publier ma recherche »
  // waits for its end and then sends only when pressed. Then the panel goes: nothing was published; or,
  // after a try with no answer, that try may have published, and the preview says so with « Réessayer »
  // (F23), under the same key.
  const tooMany = stopped?.kind === "rateLimited" && stopped.wait != null ? stopped : null;
  const waitLeft = useWaitDown(tooMany, (ended) => {
    setStopped(ended.held ? { kind: "lost" } : null);
  });

  const away = elsewhere(composed);
  if (away) return <Redirect href={away} />;
  const { draft, product, schema, terms } = composed;
  if (composed.stopped || !draft || !product || !schema || !terms || !composed.me)
    return (
      <ComposeWaiting
        onBack={back}
        stopped={composed.stopped ?? { kind: "loading" }}
        onRetry={composed.retry}
        onChangeProduct={() => {
          router.dismissTo(SEARCH);
        }}
      />
    );
  const zones = [...composed.defaults, ...composed.extra].map((zone) => zone.name);
  const body = intentBody(product, schema, terms, composed.extra, draft.guidance?.id);

  // A stop shows on the preview, whichever screen pressed: the warning's "Publier tel quel" too.
  const stop = (why: Stopped) => {
    setStopped(why);
    setContact(false);
  };
  // The photo's upload lapsed: B06 reads it again, to ask for the photo as it stands.
  const photoLapsed = () => {
    stop({ kind: "photoLapsed" });
    void client.invalidateQueries({ queryKey: keys.myUpload(terms.photoId ?? "") });
  };
  // The pending publish of the draft as last kept, or held here when the phone couldn't keep it.
  const pendingNow = () => composed.now()?.pending ?? held.current;
  const hold = async (pending: Pending | null) => {
    held.current = pending;
    const kept = composed.now();
    if (kept) await composed.keep({ ...kept, pending: pending ?? undefined }).catch(() => undefined);
  };

  const publish = async () => {
    if (sending.current) return;
    const mark = bodyMark(JSON.stringify(body));
    const pending = pendingNow();
    // The same request as a try that got no answer: the key it went with (T54), and an answer to it
    // may be the request that try made ("Envoi en double").
    const again = pending?.body === mark ? pending : null;
    if (!online) {
      // Nothing goes; whether an earlier try published is still unknown.
      stop({ kind: again ? "lost" : "offline" });
      return;
    }
    sending.current = true;
    setBusy(true);
    setStopped(null);
    const key = again?.key ?? newCommand().key;
    // Kept with the draft before it goes: a try after leaving B07 or a restart sends the same key.
    if (!again) await hold({ key, body: mark });
    const sentAs = composed.now()?.keptAt;
    let answer: Fetched<IntentBody>;
    try {
      answer = await publishIntent(send, key, body);
    } catch (error) {
      sending.current = false;
      if (mounted.current) setBusy(false);
      // No answer, or one that says nothing of what was done: the key stays for the next try.
      if (retryable(error)) {
        stop({ kind: "lost" });
        return;
      }
      // A refusal that judged nothing (too many tries, an ended session): a try that followed one
      // with no answer keeps that key, which may have published; another try gives back what was
      // held before it (nothing, or a try of other terms), since its own key did nothing.
      if (keepsKey(error)) {
        if (!again) await hold(pending);
        const failure = error instanceof FailureError ? error.failure : null;
        if (failure?.kind === "rateLimited")
          stop({ kind: "rateLimited", wait: failure.waitSeconds, held: again !== null });
        else stop({ kind: again ? "lost" : "failed" });
        return;
      }
      // An answer on its merits: nothing was published, and the next try is a new command.
      await hold(null);
      const failure = error instanceof FailureError ? error.failure : null;
      if (failure?.kind === "rule" && failure.code === "NO_ELIGIBLE_BRANCH") stop({ kind: "none" });
      else if (failure?.kind === "rule" && failure.code === "ZONE_NOT_ACTIVE") stop({ kind: "zoneClosed" });
      else if (failure?.kind === "rule" && failure.code === "MEDIA_NOT_READY") photoLapsed();
      // A photo the buyer may no longer attach (its upload lapsed): NOT_FOUND naming it (the api
      // lane's PR #148), where any other NOT_FOUND is the product's.
      else if (failure?.kind === "missing" && failure.param === "photo_upload_ids") photoLapsed();
      // A session that isn't the buyer's (another account's, on this phone before): the draft goes on
      // without it, and the next try is a new body (the contract's IntentCreate.guidance_id).
      else if (failure?.kind === "missing" && failure.param === "guidance_id") {
        const kept = composed.now();
        if (kept) await composed.keep({ ...kept, guidance: undefined }).catch(() => undefined);
        stop({ kind: "failed" });
      } else if (failure?.kind === "invalid" && failure.param === "version") {
        // The catalog moved on (T64): read the product again, and check the terms before publishing.
        stop({ kind: "productMoved" });
        void client.invalidateQueries({ queryKey: keys.composeEntry(product.id) });
      } else if (failure?.kind === "missing") {
        void client.invalidateQueries({ queryKey: keys.composeEntry(product.id) });
        if (mounted.current) router.dismissTo(COMPOSER);
      } else stop({ kind: "failed" });
      return;
    }
    held.current = null;
    const twice = again !== null;
    const intent = answer.data;
    client.setQueryData(keys.intent(intent.id), { data: intent, at: answer.at });
    void client.invalidateQueries({ queryKey: keys.myIntents() });
    // The draft goes with it, unless it changed since it was sent.
    const done = () => {
      if (composed.now()?.keptAt === sentAs) void drop().catch(() => undefined);
    };
    // Left meanwhile: the request shows in Recherches, and nothing opens over what the buyer is doing. One
    // step back in the same search (its composer, its zones), they're told; on the search's own first page,
    // where another may be starting, they aren't, and the draft it shows stays.
    if (!mounted.current) {
      const page = pages.getCurrentRoute()?.name ?? "";
      if (page === "trouve-moi-ca/index") return;
      if (!page.startsWith("trouve-moi-ca/")) {
        done();
        return;
      }
    }
    // Recherches under Recherche publiée: its back returns there (F19). The draft goes once B07's
    // screens are gone, this one too when it's the only one, so none of them reads a draft that isn't
    // there any more.
    if (router.canDismiss()) {
      router.dismissAll();
      router.navigate("/recherches");
    } else router.replace("/recherches");
    router.push({
      pathname: "/trouve-moi-ca/publiee",
      params: { id: intent.id, ...(twice ? { envoi: "double" } : {}) },
    });
    done();
    sending.current = false;
    if (mounted.current) setBusy(false);
  };

  const toZones = () => {
    // This page stays under the zones: a stop of the request as it was ends here, but for the server's
    // wait. After a try that may have published, « Ajouter une zone » is held.
    if (stopped?.kind !== "rateLimited") setStopped(null);
    router.push(ZONES);
  };
  const edit = () => {
    router.dismissTo(COMPOSER);
  };
  // B06 with its precisions open, where what's to change is one of them.
  const editPrecisions = () => {
    router.dismissTo({ pathname: COMPOSER, params: { precisions: "1" } });
  };
  if (stopped?.kind === "none" || (count.kind === "read" && count.eligible === 0 && !mayHavePublished(stopped)))
    return (
      <NoneEligible
        onBack={back}
        onEdit={precisionsLine(product, schema, terms) === "" ? edit : editPrecisions}
        onZones={toZones}
        onKeep={() => {
          router.dismissTo(HOME);
        }}
      />
    );
  if (contact)
    return (
      <ContactWarning
        onBack={() => {
          setContact(false);
        }}
        description={body.description}
        onEdit={editPrecisions}
        onPublish={() => {
          accepted.current = body.description;
          void publish();
        }}
        held={count.kind !== "read" || count.eligible === 0}
        busy={busy}
      />
    );
  return (
    <Preview
      onBack={back}
      product={product}
      schema={schema}
      terms={terms}
      zones={zones}
      count={count}
      onRetryCount={retry}
      serverTime={serverTime}
      onEdit={stopped?.kind === "photoLapsed" ? editPrecisions : edit}
      onZones={toZones}
      onPublish={() => {
        // The buyer's own words: the product's title, sent when they wrote none (FQ106), warns of nothing.
        if (seemsToHoldContact(terms.description) && accepted.current !== body.description) setContact(true);
        else void publish();
      }}
      busy={busy}
      stopped={tooMany && waitLeft !== null ? { ...tooMany, wait: waitLeft } : stopped}
      onRetry={() => void publish()}
    />
  );
}

/** B07 · Recherche publiée, or Envoi en double: the request as the server published it, kept in
 * memory from its answer (or read again). */
export function PublishedScreen() {
  const router = useRouter();
  const send = useApi();
  const { id, envoi } = useLocalSearchParams<{ id?: string; envoi?: string }>();
  const intentId = typeof id === "string" ? id : "";
  const intent = useQuery({
    queryKey: keys.intent(intentId),
    queryFn: intentQuery(send, intentId),
    enabled: intentId !== "",
  });
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.navigate("/recherches");
  };
  const found = intent.data?.data;
  if (intentId === "" || found === null) return <Redirect href="/recherches" />;
  if (!found)
    return (
      <ComposeWaiting
        onBack={back}
        stopped={
          offline(intent)
            ? { kind: "offline" }
            : intent.error && intent.fetchStatus !== "fetching"
              ? { kind: "failed" }
              : { kind: "loading" }
        }
        onRetry={() => void intent.refetch()}
        onChangeProduct={back}
      />
    );
  return (
    <Published
      onBack={back}
      twice={envoi === "double"}
      product={{
        kind: found.product.kind,
        id: found.product.entry_id,
        title: found.product.title,
        ...(found.product.brand ? { brand: found.product.brand } : {}),
        ...(found.product.image ? { image: buyerImage(found.product.image) } : {}),
      }}
      eligible={found.eligible_branches}
      zones={found.zones.map((zone) => zone.name)}
      createdAt={found.created_at}
      expiresAt={found.expires_at}
      serverTime={found.server_time}
      onSee={() => {
        if (router.canGoBack()) router.back();
        router.push({ pathname: "/recherches/[id]", params: { id: found.id } });
      }}
    />
  );
}
