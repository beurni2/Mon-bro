// B10 and B11's flows, and the zones added to the comparison (Stage 3, slice 4a; ux §08; spec §6; cat §9;
// docs/plans/stage-3-app-compare.md; src/screens/Daily.tsx draws them).
// - Public reads, the same for a guest and a buyer (T19), each only while its page is in front, and again
//   when it comes back;
//   kept on the phone for reading offline, with when and « Ces prix ont pu expirer. » (T52).
// - What's typed shortens the list on the phone and goes nowhere, unless the buyer proposes that product
//   to the catalog team (src/requests/SuggestFlow.tsx), or asks for it in their own words once nothing in
//   the list has them, or by voice (slice 10; src/daily/useDayGuide.ts, src/daily/dayGuided.ts).
// - A price leaves at its last instant by the server's clock, and the count and the range with it (T1,
//   T2); the page then reads the server again, which may have the price confirmed since.
// - « Créer une alerte de prix » under the prices, or « Voir mon alerte » once the buyer has one for the pack
//   (slice 8; src/daily/AlertFlow.tsx).
// - Without a price, « Demander le prix » (slice 5; src/daily/useAsk.ts): a signed-in buyer reads how many
//   shops it would reach and what was already sent; a guest signs in first and comes back to the same pack
//   and zones (T19). The private answers are on their own page (src/daily/AskFlow.tsx), one line away.
// - A pack merged into another opens that one (T64); one Le Prix du Jour doesn't follow shows no price
//   (CAT-07).
// - Nothing here reads or writes Trouve-moi ça's draft, its search or its session (T66).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { dayPacksQuery, dayPricesQuery, zonesKey } from "../api/daily.ts";
import { dayVoice, MOST_GUIDED_ZONES } from "../api/dayGuidance.ts";
import { askedPackQuery, askedShopsQuery } from "../api/inquiries.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { categoriesQuery, zonesQuery } from "../api/profile.ts";
import { categorySchemaQuery } from "../api/requests.ts";
import { hearDetails } from "../api/shopDetails.ts";
import { tb } from "../copy/index.ts";
import { newAlert, priceReview } from "../nav/destination.ts";
import { usePreferencesGate } from "../prefs/gate.tsx";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import { useDetailsReport } from "../requests/detailsReport.ts";
import { useVoice } from "../requests/dictation.ts";
import { toShop } from "../requests/open.ts";
import { shopSays } from "../requests/shopSays.ts";
import { useSound } from "../requests/sound.ts";
import { useHeart } from "../saved/SavedFlow.tsx";
import { DayList, DayPrices, type DayStopped } from "../screens/Daily.tsx";
import type { DayHelp } from "../screens/DayGuided.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { ZonesForm } from "../screens/Publish.tsx";
import { buyerFrame, FindVoice } from "../screens/Voice.tsx";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { usePackAlert } from "./AlertFlow.tsx";
import { answersNow, answersWords, askWordsOf, endsOf, isOpen, zonesToAsk } from "./askWords.ts";
import { beyond, changedAt, dayFoundOf, dayNeedsOf, namedOr, type DayFound } from "./dayGuided.ts";
import { countHolds, endsOfPacks, homePackViewOf, pastOf, pricesViewOf } from "./dayWords.ts";
import {
  cut,
  noneIsKnown,
  readNow,
  staleOf,
  stoppedOf,
  unread,
  useReadAgain,
  useReadAtEnd,
  type Read,
} from "./read.ts";
import { sawPrice } from "./seen.ts";
import { useAsk } from "./useAsk.ts";
import { useDayGuide, type DayGuideView } from "./useDayGuide.ts";
import { carryZones, useCarriedZones, useDayZones, type DayZones } from "./zones.tsx";

const LIST = "/prix-du-jour";

/** The most packs drawn at once; typing finds the others. */
const MOST_SHOWN = 50;
/** The most a search in the buyer's own words finds (the contract's). */
const MOST_FOUND = 20;

/** « 50 produits affichés… », when more may answer. */
function cappedOf({ packs, step }: DayFound): string | null {
  // Its own other sizes come from the phone's list, as what's typed does.
  const search = step !== null && step.kind !== "none";
  const most = search ? MOST_FOUND : MOST_SHOWN;
  return packs.length > most || (search && packs.length === most) ? tb("daily.capped", { count: most }) : null;
}

/** What stands under the field, for what's typed and what became of it. `onAsk` sends the words, afresh each
 * time; null while they can't be. */
function helpOf(found: DayFound, guide: ReturnType<typeof useDayGuide>, onAsk: (() => void) | null): DayHelp | null {
  const { view, answer } = guide;
  if (view.kind === "waiting") return { kind: "waiting", onCancel: guide.leave };
  if (view.kind === "stopped") {
    const { why, wait } = view;
    const tap = view.session !== null;
    return {
      kind: "stopped",
      icon: why === "limited" ? "clock" : why === "offline" ? "offline" : "warning",
      title: why === "limited" ? tooManyTitle(wait) : tb(tap ? "guide.tapTitle" : "guide.interruptedTitle"),
      body: tb(
        why === "limited"
          ? "guide.limitedBody"
          : why === "offline"
            ? "guide.interruptedOffline"
            : tap
              ? "guide.tapBody"
              : "guide.interruptedBody",
      ),
      onRetry: guide.retry,
    };
  }
  // Words nobody could read say what may help, « Rechercher » or not: that's no « Aucun produit trouvé ».
  const hint = found.missing === "unclear" ? tb("daily.onlyName") : null;
  if (found.ask || hint) {
    const again = found.ask ? onAsk : null;
    return hint || again ? { kind: "ask", hint, onAsk: again } : null;
  }
  if (found.step?.kind === "reading") return { kind: "waiting", onCancel: guide.leave };
  if (view.kind !== "answered") return null;
  const { busy, tapped } = view;
  if (found.step?.kind === "question")
    return { kind: "question", question: found.step.question, busy, onAnswer: answer, onChange: tapped ? onAsk : null };
  if (found.step?.kind !== "confirm") return tapped && onAsk ? { kind: "chosen", onChange: onAsk } : null;
  return {
    kind: "confirm",
    values: found.step.values,
    busy,
    onConfirm: () => {
      answer({ kind: "confirm" });
    },
    onAnswer: answer,
  };
}

/** Why there's nothing to list, under « Aucun produit trouvé »; null when « Rechercher » may still find it, and
 * for words nobody could read. */
function missingWords({ missing, ask }: DayFound): string | null {
  if (ask || missing === null || missing === "unclear") return null;
  return tb(missing === "notInSize" ? "daily.noMatchSize" : "daily.noMatchBody");
}

/** What changed, said once (T51): what's asked, what was found, that nothing was, or why there's no answer. */
function saidOf(found: DayFound | null, help: DayHelp | null, view: DayGuideView): [string | null, string] {
  const turn = view.kind === "answered" ? `${view.session.id}-${String(view.session.version)}` : "";
  if (!found) return [null, ""];
  if (help?.kind === "waiting") return ["waiting", tb("guide.waiting")];
  if (help?.kind === "stopped") return ["stopped", `${help.title}. ${help.body}`];
  if (help?.kind === "ask") return [help.hint ? "unread" : "ask", help.hint ?? tb("find.search")];
  if (found.ask) return [null, ""];
  if (help?.kind === "question") return [`question-${turn}`, help.question.title];
  if (help?.kind === "confirm")
    return [`confirm-${turn}`, [tb("daily.isIt"), ...help.values.map((one) => one.label)].join(" ")];
  if (found.otherFormats) return ["other", tb("daily.otherFormats")];
  const missing = missingWords(found);
  if (missing) return [found.missing, `${tb("daily.noMatch")}. ${missing}`];
  const count = found.packs.length;
  return found.step ? [`found-${turn}`, count === 1 ? tb("daily.foundOne") : tb("daily.found", { count })] : [null, ""];
}

/** Why there's nothing to show yet; null once there is. */
function dayStoppedOf(
  zones: DayZones,
  query: Read<unknown>,
  { online, retry, onZones }: { online: boolean; retry: () => void; onZones: () => void },
): DayStopped | null {
  if (zones.kind === "loading") return { kind: "loading" };
  if (zones.kind === "none") return { kind: "noZones", onZones };
  if (zones.kind !== "ready") return { kind: zones.kind, onRetry: zones.retry };
  return stoppedOf(query, online, retry);
}

/** B10 · Le Prix du Jour. */
export function DayListScreen() {
  usePreferencesGate();
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const zones = useDayZones();
  const { session } = useSession();
  const [words, setWords] = useState("");
  const zoneIds = zones.kind === "ready" ? zones.key : "";
  const queryKey = keys.dailyPacks(zoneIds);
  const focused = useIsFocused();
  const packs = useQuery({ queryKey, queryFn: dayPacksQuery(send, zoneIds), enabled: focused && zoneIds !== "" });
  const list = zoneIds === "" ? undefined : packs.data?.data;
  const retry = () => {
    readAgain(client, queryKey, dayPacksQuery(send, zoneIds));
  };
  const toZones = () => {
    router.push("/prix-du-jour/zones");
  };

  // The buyer's own words, once nothing followed has them, and their voice (ai §8.1): a signed-in buyer's,
  // where the server says they'd be answered (T69).
  const signedIn = session.status === "signedIn";
  const served = signedIn && list?.words && zones.kind === "ready" && zones.all.length <= MOST_GUIDED_ZONES;
  /** The words sent that couldn't be answered: a name alone may be found on the phone. */
  const [notRead, setNotRead] = useState<string | null>(null);
  const guide = useDayGuide(send, served ? zoneIds : "", (sent) => {
    setNotRead(sent);
    void readNow(client, JSON.stringify(queryKey));
  });
  const voice = useVoice({
    send,
    online,
    session: guide.voice,
    open: served && list.voice ? guide.open : undefined,
    place: dayVoice,
    onHeard: (text, from) => {
      setWords(text);
      setNotRead(null);
      guide.say(text, from);
    },
    onExpired: guide.expired,
  });
  const { view } = guide;
  // A price leaves at its last instant, one the search read since the list too (T1, T2).
  const listed = { items: list?.items ?? [], readAt: list?.serverTime ?? "" };
  const read = [...listed.items, ...beyond(listed, view)];
  const now = useServerNow(list?.serverTime, packs.dataUpdatedAt, endsOfPacks(read));
  useReadAgain(client, queryKey, pastOf(read, now), focused);
  useReadAtEnd(client, queryKey, list ? changedAt(listed, view) : 0, focused);
  const noneKnown = noneIsKnown(packs, online, now - Date.parse(list?.serverTime ?? ""));
  // What a question is drawn from; without it, the packs found are listed and nothing is asked.
  const needs = view.kind === "answered" ? dayNeedsOf(view.session) : null;
  const schemaOf = needs?.kind === "schema" ? needs.of : "";
  const categories = useQuery({
    queryKey: keys.categories(),
    queryFn: categoriesQuery(send),
    enabled: needs?.kind === "categories",
  });
  const schema = useQuery({
    queryKey: keys.categorySchema(schemaOf),
    queryFn: categorySchemaQuery(send, schemaOf),
    enabled: schemaOf !== "",
  });
  const missed = (query: Read<unknown>) => unread(query) || query.fetchStatus === "paused";
  const known = {
    categories: categories.data?.data.items ?? (missed(categories) ? [] : undefined),
    schema: schema.data?.data ?? (schemaOf === "" || missed(schema) ? [] : undefined),
  };
  const canAsk = Boolean(served) && online;
  const found =
    list && list.items.length > 0
      ? dayFoundOf(listed, words, view, { canAsk, unread: notRead === words.trim(), known })
      : null;
  // Held while the microphone starts: one search at a time.
  const search =
    canAsk && !voice.opening
      ? () => {
          setNotRead(null);
          guide.say(words.trim());
        }
      : null;
  const ask = () => {
    if (found?.ask) search?.();
  };
  const onWords = (text: string) => {
    // Typing instead: the microphone still starting is let go.
    if (voice.opening) voice.write();
    setWords(text);
    guide.leave();
  };
  const help = found ? helpOf(found, guide, search) : null;
  // Not over another page: what the search came to is said once this one is back in front.
  useAnnounce(...saidOf(found, help, view), focused);
  // « Dicter ta recherche » stays while the page can use it; its line says when it couldn't after all.
  const micOff = voice.off || (voice.mic?.kind === "held" && voice.mic.why === "off");
  if (voice.view.kind !== "idle" && voice.view.kind !== "refused")
    return (
      <FindVoice
        view={voice.view}
        words={words}
        onWords={onWords}
        onSearch={() => {
          voice.write();
          ask();
        }}
        voice={{ mic: voice.mic, refused: false, onMic: voice.start, onSettings: voice.openSettings }}
        onAccept={voice.accept}
        onStop={voice.stop}
        onWrite={voice.write}
        onRetry={voice.retry}
        onAgain={voice.start}
        onEdit={voice.edit}
        onGo={voice.go}
        frame={buyerFrame(tb("daily.title"))}
        label={tb("daily.search")}
        backLabel={tb("daily.back")}
      />
    );
  return (
    <DayList
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/accueil");
      }}
      zones={zones.kind === "ready" ? zones.all.map((zone) => zone.name) : []}
      words={words}
      onWords={onWords}
      onSubmit={ask}
      packs={list ? (found?.packs.slice(0, MOST_SHOWN).map((one) => homePackViewOf(one, now, noneKnown)) ?? []) : null}
      otherFormats={found?.otherFormats ?? false}
      capped={found ? cappedOf(found) : null}
      followed={found !== null}
      missing={found ? missingWords(found) : null}
      help={help}
      mic={{
        onMic: online && voice.mic && !micOff && !voice.opening && view.kind !== "waiting" ? voice.start : null,
        line: voice.opening ? "opening" : micOff ? "off" : voice.view.kind === "refused" ? "refused" : null,
        onSettings: voice.openSettings,
      }}
      stopped={dayStoppedOf(zones, packs, {
        online,
        retry,
        onZones: () => {
          router.push("/mes-zones");
        },
      })}
      stale={list ? staleOf(packs, list.serverTime, online, retry) : null}
      onOpen={(id) => {
        router.push({ pathname: "/prix-du-jour/[id]", params: { id } });
      }}
      onWiden={zones.kind === "ready" && zones.extra.length > 0 ? toZones : null}
      onPropose={
        signedIn
          ? () => {
              // The product as understood, when the words were a sentence. A second quick press finds it open.
              const nom = view.kind === "answered" ? namedOr(view.session, words.trim()) : words.trim();
              router.navigate({ pathname: "/proposer-un-produit", params: { nom } });
            }
          : null
      }
    />
  );
}

/** « Demander le prix » on a pack's page: what was asked for it already, how many shops a press would reach
 * (`priceless`: the page has no price to show), and the way to its private answers. */
function useAskHere(variantId: string, zones: DayZones, priceless: boolean) {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const signedIn = session.status === "signedIn";
  const asking = useAsk({ countsShops: true });
  const mine = useQuery({
    queryKey: keys.askedPack(variantId),
    queryFn: askedPackQuery(send, variantId),
    enabled: focused && signedIn && variantId !== "",
  });
  const asked = signedIn ? (mine.data?.data.asked ?? null) : null;
  const now = useServerNow(mine.data?.data.serverTime, mine.dataUpdatedAt, asked ? endsOf(asked) : []);
  const all = zones.kind === "ready" ? zones.all : [];
  const left = zonesKey(zonesToAsk(all, asked, now).map((zone) => zone.id));
  // Its time over since it was read: whether a shop answered meanwhile needs a new read (T2).
  const ended = asked?.state === "open" && !isOpen(asked, now);
  const answers = asked ? answersNow(asked, now) : 0;
  useReadAgain(client, keys.askedPack(variantId), ended || answers === null ? 1 : 0, focused && signedIn);
  // The zones left to ask in depend on what was asked, and the words on how many shops are there: both are
  // waited for, but a first try that fails holds nobody back.
  const tried = (query: { failureCount: number } & Read<unknown>) => query.failureCount > 0 || cut(query, online);
  const known = !signedIn || (mine.data !== undefined && !ended) || tried(mine);
  const count = useQuery({
    queryKey: keys.askedShops(variantId, left),
    queryFn: askedShopsQuery(send, variantId, left),
    enabled: priceless && signedIn && known && left !== "",
  });
  const shops = count.data?.data.shops ?? (!signedIn || (known && tried(count)) ? null : undefined);
  useCarriedZones(focused, signedIn);
  const press = () => {
    if (signedIn) void asking.ask(variantId, variantId, left);
    else {
      // Those of this comparison, whatever Mes zones the account has.
      carryZones(all);
      router.push({ pathname: "/connexion", params: { next: `/prix-du-jour/${variantId}` } });
    }
  };
  return {
    answers:
      asked && answers
        ? {
            line: answersWords(answers),
            onOpen: () => {
              router.push({ pathname: "/prix-du-jour/demandes/[id]", params: { id: asked.id } });
            },
          }
        : null,
    ask: { words: askWordsOf(all, known ? asked : null, shops, now), action: asking.actionFor(variantId, press) },
  };
}

/** B11 · One pack's prices in the zones. */
export function DayPricesScreen() {
  usePreferencesGate();
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const params = useLocalSearchParams<{ id?: string }>();
  const variantId = typeof params.id === "string" ? params.id : "";
  const zones = useDayZones();
  const zoneIds = zones.kind === "ready" ? zones.key : "";
  const queryKey = keys.dailyPrices(variantId, zoneIds);
  const focused = useIsFocused();
  const prices = useQuery({
    queryKey,
    queryFn: dayPricesQuery(send, variantId, zoneIds),
    enabled: focused && zoneIds !== "" && variantId !== "",
  });
  const read = zoneIds === "" ? undefined : prices.data?.data;
  const now = useServerNow(read?.serverTime, prices.dataUpdatedAt, [
    ...(read?.prices ?? []).map((one) => one.expiresAt),
    ...(read?.shopsUntil ? [read.shopsUntil] : []),
  ]);
  const view = read?.followed ? pricesViewOf(read, now) : null;
  const sound = useSound();
  const told = new Map((read?.prices ?? []).map((one) => [one.id, one.details]));
  /** What a shop said is gone, or changed: the page keeps saying so, and its next visit reads the prices again. */
  const detailsGone = () => void client.invalidateQueries({ queryKey, exact: true, refetchType: "none" });
  const reportOf = useDetailsReport(
    (view?.prices ?? []).flatMap((price) => told.get(price.id)?.id ?? []),
    {
      next: `/prix-du-jour/${variantId}`,
      onSignIn: () => {
        if (zones.kind === "ready") carryZones(zones.all);
      },
      onRefused: () => void client.invalidateQueries({ queryKey, exact: true }),
    },
  );
  const says = (view?.prices ?? []).flatMap((price) => {
    const said = shopSays(told.get(price.id), {
      shop: price.shop,
      sound,
      hear: (id) => hearDetails(send, id, detailsGone),
      reportOf,
    });
    return said ? [[price.id, said] as const] : [];
  });
  const asking = useAskHere(variantId, zones, focused && view?.prices.length === 0);
  useReadAgain(client, queryKey, (view?.over ?? 0) + Number(read ? !countHolds(read, now) : false), focused);
  const retry = () => {
    readAgain(client, queryKey, dayPricesQuery(send, variantId, zoneIds));
  };
  const toList = () => {
    router.dismissTo(LIST);
  };
  const { session } = useSession();
  // The review reads the price again (src/daily/ReservePriceFlow.tsx); a guest signs in first and lands on
  // it, with the zones of this comparison (T19).
  const reserve = (priceId: string) => {
    const price = read?.prices.find((one) => one.id === priceId);
    if (!price) return;
    sawPrice(price.id, price.amount);
    const review = priceReview(variantId, price.id);
    if (session.status === "signedIn") router.push(review);
    else {
      if (zones.kind === "ready") carryZones(zones.all);
      router.push({ pathname: "/connexion", params: { next: review } });
    }
  };
  // One alert a pack: the buyer's own once there is one. A guest signs in first and lands on the form (T19).
  const ownAlert = usePackAlert(variantId);
  const toAlert = () => {
    if (ownAlert) router.push({ pathname: "/prix-du-jour/alertes/[id]", params: { id: ownAlert } });
    else if (session.status === "signedIn") router.push(newAlert(variantId));
    else {
      if (zones.kind === "ready") carryZones(zones.all);
      router.push({ pathname: "/connexion", params: { next: newAlert(variantId) } });
    }
  };
  const heart = useHeart({ type: "pack", id: variantId }, `/prix-du-jour/${variantId}`, () => {
    if (zones.kind === "ready") carryZones(zones.all);
  });
  const notFollowed = variantId === "" || read === null || read?.followed === false;
  const stale = read && view ? staleOf(prices, read.serverTime, online, retry) : null;
  // No price left in what was read, and too old a copy to say there's none.
  const unknown = view?.prices.length === 0 && !noneIsKnown(prices, online, now - Date.parse(read?.serverTime ?? ""));
  // A price that left is said, with what's left (T51); not from under another page.
  useAnnounce(
    view && view.over > 0 ? `over-${String(view.over)}` : null,
    view?.summary?.spoken ?? tb(unknown ? "daily.outdated" : "daily.noneHere"),
    focused,
  );
  if (read?.mergedInto && read.mergedInto !== variantId)
    return <Redirect href={{ pathname: "/prix-du-jour/[id]", params: { id: read.mergedInto } }} />;
  return (
    <DayPrices
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace(LIST);
      }}
      zones={zones.kind === "ready" ? zones.all.map((zone) => zone.name) : []}
      view={view}
      stopped={
        notFollowed
          ? { kind: "notFollowed", onOthers: toList }
          : unknown && !stale
            ? { kind: "loading" }
            : dayStoppedOf(zones, prices, {
                online,
                retry,
                onZones: () => {
                  router.push("/mes-zones");
                },
              })
      }
      stale={stale}
      unknown={unknown}
      answers={view ? asking.answers : null}
      ask={view && view.prices.length === 0 && !unknown ? asking.ask : null}
      says={Object.fromEntries(says)}
      onShop={(publicId) => {
        toShop(router, publicId)?.();
      }}
      onReserve={online ? reserve : null}
      heart={heart}
      alert={
        view && (ownAlert || (ownAlert === null && view.prices.length > 0))
          ? { own: Boolean(ownAlert), onOpen: toAlert }
          : null
      }
      onWiden={
        zones.kind === "ready" && !notFollowed && (view?.prices.length === 0 || zones.extra.length > 0)
          ? () => {
              router.push("/prix-du-jour/zones");
            }
          : null
      }
    />
  );
}

/** « Élargir mes zones »: Mes zones ticked and fixed, and the city's others to add for this visit (T17); for the page at
 * `list`, titled as it is. */
function ZonesOfVisit({ list, title, added }: { list: typeof LIST | "/boutiques"; title: string; added: string }) {
  const router = useRouter();
  const send = useApi();
  const zones = useDayZones();
  const [search, setSearch] = useState("");
  const city = zones.kind === "ready" ? zones.city : null;
  const others = useQuery({
    queryKey: keys.zones(city?.id ?? ""),
    queryFn: zonesQuery(send, city?.id ?? ""),
    enabled: city !== null,
  });
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(list);
  };
  if (zones.kind === "loading") return null;
  // Nothing to add to: that page says what's missing.
  if (zones.kind !== "ready") return <Redirect href={list} />;
  return (
    <ZonesForm
      header={{ title, back: tb("daily.back") }}
      onBack={back}
      defaults={zones.defaults}
      extra={zones.extra}
      added={{
        title: added,
        note: tb(zones.extra.length === 1 ? "daily.addedNote" : "daily.addedNoteMany"),
      }}
      others={
        others.data
          ? others.data.data.items
              .filter((zone) => !zones.defaults.some((own) => own.id === zone.id))
              .map((zone) => ({ id: zone.id, name: zone.name }))
          : null
      }
      othersStopped={others.error !== null && others.fetchStatus !== "fetching"}
      onToggle={zones.toggle}
      search={search}
      onSearch={setSearch}
    />
  );
}

export const DayZonesScreen = () => <ZonesOfVisit list={LIST} title={tb("daily.title")} added={tb("daily.added")} />;

/** « Les boutiques »' own (ADR-100): the same zones, for the visit of its stack (app/boutiques/_layout.tsx). */
export const ShopsZonesScreen = () => (
  <ZonesOfVisit list="/boutiques" title={tb("shops.title")} added={tb("shops.added")} />
);
