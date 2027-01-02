// M07 · A product's own page, to add it to the shop or to change it (ADR-089, ADR-090; docs/plans/stage-6-app-listing.md;
// cat §5; T1, T2, T20, T23, T54): its photos, new or used, its price and how many there are, saved at once
// (`saveBranchProduct`).
// - What the page shows is the product as the server had it when the page was read (`getBranchProduct`), with every
//   version a save sends back: a colleague's change meanwhile refuses the save, the page reads it again and says so. What
//   was typed stays, and beside it what the price or the stock has become (T22).
// - Nothing is chosen for the shop: with two conditions neither is, until a press, unless it was opened from one of its
//   products or it sells one already, which the page then opens on (ADR-096).
//   Price and count may be left out (cat §5.1). A price in its box is sent, the same amount too, since a save confirms it
//   for 24 hours (T2; its hint says so before the press); none is typed that wouldn't be sent. A count goes only when it's
//   another number; the same one says there are some, once nobody has said it yet.
// - Whoever may not count the stock says « En stock » or « Stock épuisé » (FQ35). A paused product, one Studio archived
//   and a condition it no longer lists take nothing: the page says which, and leads to what can be done.
// - What the shop tells the buyers besides is optional too (ADR-092): a few written words, and its voice
//   (src/pro/voiceBox.ts), whose recording goes up at the save, just before it, and never on its own. Its own photos of the
//   product, three at most, go the same way (src/pro/ownPhotos.ts; ADR-105).
// - Offline nothing is sent (T52), and a save whose answer was lost keeps its key for the next press (T54).
import { formatAmount } from "@monbro/domain/format";
import { holdsLink, holdsPhoneNumber, tidyNote } from "@monbro/domain/text";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { shownDetails, type OwnPhoto } from "../api/shopDetails.ts";
import {
  branchProductQuery,
  saveProduct,
  type Condition,
  type OwnSheet,
  type OwnSheetLine,
  type ProductSave,
} from "../api/products.ts";
import { tp } from "../copy/index.ts";
import { useServerNow } from "../requests/CompareFlow.tsx";
import { ProductPage, type ProductPageProps } from "../screens/MyProducts.tsx";
import type { Stopped } from "../screens/Register.tsx";
import { priceOf } from "./amounts.ts";
import { grouped } from "./catalogWords.ts";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { useProHeader } from "./header.tsx";
import {
  applyProduct,
  cardOf,
  failureOf,
  HOME,
  mayRegister,
  refusedPro,
  say,
  stopOf,
  tooManyPro,
  useGate,
  useLeaving,
  useLost,
  useOpenedFor,
} from "./ProductsFlow.tsx";
import { beginAlone } from "./planDrafts.ts";
import { PLAN_PIECES } from "./planRoutes.ts";
import { useOwnPhotos } from "./ownPhotos.ts";
import { conditionWord, exactLine } from "./productWords.ts";
import { countHint, isOut, noPriceWords, priceHint } from "./shelfWords.ts";
import { unitsOf } from "./StockFlow.tsx";
import { useVoiceBox } from "./voiceBox.ts";
import { hasCapability } from "./words.ts";

type Stands = "available" | "unavailable";
const NO_PHOTO: readonly OwnPhoto[] = [];
/** What was typed or pressed; null where the page still shows what the server had. */
type Typed = { price: string | null; count: string | null; stands: Stands | null; note: string | null };
const UNTOUCHED: Typed = { price: null, count: null, stands: null, note: null };
/** The longest note, in characters (ADR-092). */
const NOTE_MOST = 300;
/** What the page said beside each box when something had been typed there, before the product was read again. */
type Before = { price?: string; count?: string; note?: string; voice?: string | null };
/** The product as it was read, and when: a save sends that read's versions. */
type Read = { sheet: OwnSheet; receivedAt: number; before?: Before };

export function ProductsItem() {
  const context = useProContext();
  const { id = "", etat = "" } = useLocalSearchParams<{ id?: string; etat?: string }>();
  const branchId = context.active?.branch.id ?? "";
  const opened = useOpenedFor(branchId);
  const gate = useGate(context, "products-waiting");
  if (gate || !context.active) return gate;
  if (opened !== branchId || !mayRegister(context.active) || id === "") return <Redirect href={HOME} />;
  return <Item key={`${id}:${etat}`} context={context} active={context.active} variantId={id} wanted={etat} />;
}

/** The boxes as the server had them. One said out of stock shows none left, whatever was counted before. A price withdrawn
 * by Mon Bro, or said unavailable on the price list, isn't given again for the shop. */
const shownOf = (line: OwnSheetLine | null) => ({
  price: line?.price?.last?.availability === "in_stock" && !line.price.withdrawn ? grouped(line.price.last.amount) : "",
  count: line === null ? "" : standing(line) === "unavailable" ? "0" : line.stock ? grouped(line.stock.onHand) : "",
});
const standing = ({ registration, stock }: OwnSheetLine): Stands | null => {
  const availability = registration?.availability ?? "unknown";
  if (isOut({ availability, ...(stock ? { stock } : {}) }) && (registration || stock)) return "unavailable";
  return stock || availability === "available" ? "available" : null;
};

function Item({
  context,
  active,
  variantId,
  wanted,
}: {
  context: ProContextState;
  active: BranchAccess;
  variantId: string;
  wanted: string;
}) {
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const [, setDone] = useLeaving();
  const branchId = active.branch.id;
  const answer = useQuery({
    queryKey: keys.branch(branchId, "product", variantId),
    queryFn: branchProductQuery(send, branchId, variantId),
    refetchOnMount: "always",
  });
  useLost(answer.error);
  /** What the page stands on: the first fresh read, then the one a refusal that says it changed asked for. */
  const [read, setRead] = useState<Read | null>(null);
  const fresh = answer.isFetchedAfterMount && !answer.isFetching && !answer.isError ? answer.data : undefined;
  if (fresh?.data && read === null) setRead({ sheet: fresh.data, receivedAt: answer.dataUpdatedAt });
  const [pressed, setPressed] = useState<Condition | null>(null);
  const [typed, setTyped] = useState<Typed>(UNTOUCHED);
  const [errors, setErrors] = useState<{ condition?: string; price?: string; count?: string; note?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [stopped, setStopped] = useState<Stopped["kind"] | null>(null);
  /** A save on its way: a second press before the page redraws sends nothing. */
  const flying = useRef(false);
  /** The page was left: what its save came to is said on Mes produits. */
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);

  // Back from its history, units may have left: the page stands on what the stock is now (T22).
  const away = useRef<Before | null>(null);
  const focused = useIsFocused();
  const { refetch } = answer;
  useEffect(() => {
    const before = away.current;
    if (!focused || !before) return;
    away.current = null;
    void refetch().then(({ data, isError, dataUpdatedAt }) => {
      const now = data?.data;
      // Not read: the next time the page is back in view, it's read again; a save meanwhile is refused by its versions.
      if (!now || isError) away.current = before;
      else setRead((held) => ({ sheet: now, receivedAt: dataUpdatedAt, before: { ...before, ...held?.before } }));
    });
  }, [focused, refetch]);

  const sheet = read?.sheet;
  const lines = sheet?.lines ?? [];
  const only = lines.length === 1 ? lines[0]?.condition : undefined;
  /** Found by the search for one to add, sold already in one condition: that's what the page opens on. */
  const sold = lines.filter((one) => one.registration);
  const already = wanted === "" && sold.length === 1 ? sold[0]?.condition : undefined;
  const condition = pressed ?? lines.find((one) => one.condition === wanted)?.condition ?? only ?? already ?? null;
  const line = lines.find((held) => held.condition === condition) ?? null;
  /** What buyers read and hear of it now; taken off by Mon Bro, nothing: the page starts empty. */
  const own = shownDetails(line?.details);
  const voice = useVoiceBox(branchId, own, () => {
    setStopped(null);
  });
  const photos = useOwnPhotos(active.branch.merchant_id, own?.photos ?? NO_PHOTO, () => {
    setStopped(null);
  });
  const now = useServerNow(
    sheet?.serverTime,
    read?.receivedAt ?? 0,
    line?.price?.last ? [line.price.last.expiresAt] : [],
  );

  // The catalog has no such product, or no longer: nothing to show here.
  if (fresh?.data === null) return <Redirect href={HOME} />;

  const registration = line?.registration;
  const archived = sheet?.variant.archived ?? false;
  const paused = registration?.state === "paused";
  /** Sold here still, in a condition the catalog no longer lists. */
  const unlisted = line !== null && !archived && !sheet?.variant.conditions.includes(line.condition);
  const closed = archived || paused || unlisted;
  const counts = hasCapability(active.capabilities, "adjust_stock");
  const shown = shownOf(line);
  const priceText = typed.price ?? shown.price;
  const countText = typed.count ?? shown.count;
  const counted = unitsOf(countText);
  /** Counted at none by whoever counts: only a new count says there are some again. */
  const emptied = !counts && line?.stock?.onHand === 0;
  const pressedStands = emptied ? "unavailable" : (typed.stands ?? (line ? standing(line) : null));
  const stands = counts ? (counted === null ? null : counted === 0 ? "unavailable" : "available") : pressedStands;
  const units = counts ? counted : stands === "unavailable" ? 0 : null;
  const noteText = typed.note ?? own?.note ?? "";
  /** What became of the price and the stock while something else was typed there, once read again. */
  const { before = {} } = read ?? {};
  const moved = {
    price: before.price !== undefined && before.price !== shown.price && shown.price !== "",
    count: before.count !== undefined && before.count !== shown.count,
    details:
      (before.note !== undefined && before.note !== (own?.note ?? "")) ||
      (before.voice !== undefined && before.voice !== (own?.voice?.recordingId ?? null)),
  };
  /** Kept when the product is about to be read again: only what was typed can have something move beside it. */
  const besides = (): Before => ({
    ...(typed.price === null ? {} : { price: shown.price }),
    ...(typed.count === null ? {} : { count: shown.count }),
    ...(typed.note === null ? {} : { note: own?.note ?? "" }),
    ...(voice.touched ? { voice: own?.voice?.recordingId ?? null } : {}),
    ...before,
  });
  // Before new or used is chosen, a price can be typed as soon as one of them takes one.
  const priced = line ? line.price : lines.find((one) => one.price)?.price && { version: 0 };

  function save() {
    // While it records, only « Arrêter » ends it: saving would send the page without what's being said. Nor without a
    // photo the phone is still copying.
    if (sheet === undefined || flying.current || voice.recording || photos.picking) return;
    const turn = attempt + 1;
    setAttempt(turn);
    setRefusal(null);
    setStopped(null);
    voice.leaves();
    photos.leaves();
    const amount = priced && units !== 0 && priceText.trim() !== "" ? priceOf(priceText) : null;
    const recount =
      counts &&
      typed.count !== null &&
      typed.count !== shown.count &&
      (counted === null || counted !== unitsOf(shown.count));
    // As the server keeps it, so what's compared with it is what it would hold.
    const note = tidyNote(noteText);
    // Only one sold new has photos, whatever was picked before a rereading left « Neuf ».
    const pictured = line?.condition === "new" && photos.changed;
    const renoted = typed.note !== null && note !== (own?.note ?? "");
    // The words Mon Bro took off, typed again alone, change nothing for the server: buyers still wouldn't read them.
    const off = line?.details?.takenOffAt === undefined ? undefined : line.details;
    const again = renoted && off?.note === note && !off.voice && !voice.fresh && !pictured;
    const wrong = {
      ...(line === null ? { condition: tp("products.page.conditionError") } : {}),
      ...(amount && "error" in amount ? { price: amount.error } : {}),
      ...(recount && counted === null ? { count: tp("stock.errors.counted") } : {}),
      ...(renoted && holdsLink(note) ? { note: tp("products.page.details.address") } : {}),
      ...(again ? { note: tp("products.page.details.sameWords") } : {}),
    };
    setErrors(wrong);
    if ((pictured && photos.tooMany(turn)) || line === null || Object.keys(wrong).length > 0) return;
    const said: ProductSave = {
      variant_id: sheet.variant.id,
      condition: line.condition,
      expected_version: line.registration?.version ?? 0,
      ...(amount && "amount" in amount && line.price
        ? { price: { amount_xof: amount.amount, expected_version: line.price.version } }
        : {}),
      ...(recount && counted !== null
        ? { count: { counted_on_hand: counted, expected_version: line.stock?.version ?? 0 } }
        : {}),
      ...(!recount && stands !== null && stands !== line.registration?.availability ? { availability: stands } : {}),
    };
    // What's told of the product goes whole, or not at all: what's left out of it is taken away.
    void post(said, renoted || voice.changed || pictured ? note : null, turn);
  }

  /** Pressed, a save goes on though the page is left, as an offer's photos do; another branch chosen stops it (T20). */
  async function post(said: ProductSave, told: string | null, turn: number) {
    const chosen = context.chosen();
    let sure = false;
    flying.current = true;
    setBusy(true);
    try {
      let body = said;
      if (told !== null) {
        // Both at once: the recording is read before the page can be left, which takes it off the phone.
        // One that fails waits for the other: nothing of this save is still on its way when the next is pressed (T54).
        const none: Awaited<ReturnType<typeof photos.toSend>> = {};
        const [spoken, drawn] = await Promise.allSettled([
          voice.toSend(),
          said.condition === "new" ? photos.toSend(turn) : none,
        ]);
        if (spoken.status === "rejected") throw spoken.reason;
        if (drawn.status === "rejected") throw drawn.reason;
        const [recording, pictures] = [spoken.value, drawn.value];
        if (recording === null || pictures === null) return;
        body = {
          ...said,
          details: {
            ...(told ? { note: told } : {}),
            ...(recording.id ? { recording_id: recording.id } : {}),
            // Left out, they stay as they are.
            ...pictures,
          },
        };
      }
      const since = context.chosen();
      if (since !== chosen && since !== branchId) return;
      // The branch is in the path, so it's in the fingerprint too: another branch, another command.
      const saved = await saveProduct(send, branchId, command.key(JSON.stringify({ branchId, body })), body);
      command.settle();
      sure = true;
      applyProduct(client, branchId, saved.data);
      const { title } = saved.data.variant;
      say({
        branchId,
        text: tp(body.expected_version === 0 ? "products.page.added" : "products.page.saved", { title }),
      });
      // Saved: its copy on the phone goes now.
      voice.clear();
      photos.clear();
      setDone(true);
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      switch (failure.kind) {
        case "offline":
        case "unavailable":
          setStopped(failure.kind);
          break;
        case "rateLimited":
          setRefusal(tooManyPro(failure.waitSeconds));
          break;
        case "signedOut":
          sure = true;
          break;
        case "versionConflict":
        case "stateConflict":
          setRefusal(tp("products.page.changed"));
          void answer.refetch().then(({ data, isError, dataUpdatedAt }) => {
            if (data?.data && !isError) setRead({ sheet: data.data, receivedAt: dataUpdatedAt, before: besides() });
          });
          break;
        default: {
          const at = "param" in failure ? /^details\.photo_upload_ids\.(\d+)$/.exec(failure.param ?? "") : null;
          const notReady = failure.kind === "rule" && failure.code === "MEDIA_NOT_READY";
          if (at && (notReady || failure.kind === "missing")) {
            photos.refusedAt(Number(at[1]), notReady ? "slow" : "again", turn);
            break;
          }
          if (notReady) {
            voice.stillChecking();
            break;
          }
          if (failure.kind === "invalid" && failure.param === "details.note") {
            setErrors({ note: tp("products.page.details.address") });
            // The field takes the focus, as at a press that refuses it (ux §03).
            setAttempt((tries) => tries + 1);
            break;
          }
          if (failure.kind === "missing" && failure.param === "details.recording_id") {
            voice.refuse();
            break;
          }
          setRefusal(refusedPro(failure.kind));
          if (failure.kind === "forbidden" || failure.kind === "missing")
            void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
        }
      }
    } finally {
      flying.current = false;
      setBusy(false);
      // Nobody is there to read why: Mes produits says it isn't known to be saved.
      if (left.current && !sure && sheet)
        say({ branchId, text: tp("products.page.unsure", { title: sheet.variant.title }), unsure: true });
    }
  }

  const change = (next: Partial<Typed>, box: keyof typeof errors) => {
    setTyped((held) => ({ ...held, ...next }));
    setErrors((held) => Object.fromEntries(Object.entries(held).filter(([one]) => one !== box)));
  };
  const priceBox = (): ProductPageProps["price"] => {
    if (closed) return null;
    if (!priced) {
      const said = line && noPriceWords(line, sheet?.hidden);
      return said ? { said } : null;
    }
    if (units === 0) return { said: tp("products.page.priceOut") };
    const typing = priceOf(priceText);
    return {
      value: priceText,
      onChange: (price) => {
        change({ price }, "price");
      },
      error: errors.price,
      hint: moved.price
        ? tp("products.page.priceMoved", { amount: formatAmount(priced.last?.amount ?? 0) })
        : priceHint({
            price: priced,
            now,
            listed: registration !== undefined,
            typed:
              priceText.trim() === ""
                ? "none"
                : "amount" in typing && typing.amount === priced.last?.amount
                  ? "last"
                  : "other",
            units,
            reserved: line?.stock?.reserved ?? 0,
          }),
    };
  };
  const countBox = (): ProductPageProps["count"] => {
    if (closed) return null;
    if (counts)
      return {
        value: countText,
        onChange: (count) => {
          change({ count }, "count");
        },
        error: errors.count,
        hint: moved.count ? tp("products.page.countMoved", { n: shown.count }) : countHint(line?.stock),
      };
    if (emptied) return { said: tp("products.page.countAsk") };
    return {
      stands,
      onStands: (value) => {
        change({ stands: value }, "count");
      },
    };
  };
  const details: ProductPageProps["details"] = closed
    ? null
    : {
        note: {
          value: noteText,
          onChange: (note) => {
            change({ note }, "note");
          },
          most: NOTE_MOST,
          moved: moved.details,
          takenOff: line?.details?.takenOffAt !== undefined,
          phone: holdsPhoneNumber(noteText),
          error: errors.note,
        },
        voice: voice.view(attempt),
      };
  const ahead = counts && typed.count !== null && counted !== null;
  const short = ahead ? (line?.stock?.reserved ?? 0) - counted : counts ? (line?.stock?.missing ?? 0) : 0;
  return (
    <ProductPage
      header={header}
      card={
        sheet ? { ...cardOf(sheet.variant), exact: exactLine(sheet.variant), photos: sheet.variant.photos ?? [] } : null
      }
      stopped={read ? null : stopOf(answer, () => void answer.refetch())}
      conditions={lines.map((one) => ({ value: one.condition, label: conditionWord(one.condition) }))}
      condition={condition}
      onCondition={(value) => {
        // What was typed before new or used was chosen is for the one chosen; past that, each has its own.
        if (condition !== null && value !== condition) {
          setTyped(UNTOUCHED);
          voice.clear();
          photos.clear();
          setRead((held) => held && { sheet: held.sheet, receivedAt: held.receivedAt });
        }
        if (value !== "new") photos.clear();
        setPressed(value);
        setErrors({});
        setRefusal(null);
        setStopped(null);
      }}
      conditionError={errors.condition}
      price={priceBox()}
      count={countBox()}
      // A used one has no price of the day to show them under: its offers have their own photos (ADR-104).
      own={closed || condition !== "new" ? null : photos.view}
      details={details}
      short={short > 0 ? { units: short, ahead } : null}
      listed={registration !== undefined}
      have={wanted === "" && (condition === null ? sold.length > 0 : registration !== undefined)}
      state={
        archived
          ? tp("products.page.gone")
          : paused
            ? tp("products.page.paused")
            : unlisted
              ? tp(condition === "used" ? "products.page.goneUsed" : "products.page.goneNew")
              : null
      }
      onSave={closed ? null : save}
      busy={busy}
      attempt={attempt}
      refusal={refusal}
      unsent={stopped ? { kind: stopped, retry: save } : null}
      // The server lists no line of a product out of the catalog that holds nothing (listBranchStock): no history to open.
      onHistory={
        counts && line?.stock && !(archived && line.stock.onHand === 0 && !line.stock.missing)
          ? () => {
              away.current = besides();
              router.push({
                pathname: "/pro/produits/article",
                // Counted back here, unless this page takes no count.
                params: { variant: variantId, condition: line.condition, ...(closed ? {} : { retour: "produit" }) },
              });
            }
          : null
      }
      onPlan={
        registration && !closed && hasCapability(active.capabilities, "publish_offers")
          ? () => {
              beginAlone(branchId, registration.id);
              router.push({ pathname: PLAN_PIECES, params: { produit: registration.id } });
            }
          : null
      }
      manage={
        registration
          ? {
              label: tp(
                archived ? "products.page.remove" : paused ? "products.page.manageAgain" : "products.page.manage",
              ),
              onPress: () => {
                router.push({ pathname: "/pro/produits/gerer", params: { id: registration.id } });
              },
            }
          : null
      }
      offline={!online}
    />
  );
}
