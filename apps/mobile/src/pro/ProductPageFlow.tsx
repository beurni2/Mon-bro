// M07 · A product's own page, to add it to the shop or to change it (ADR-089, ADR-090; docs/plans/stage-6-app-listing.md;
// cat §5; T1, T2, T20, T23, T54): its photos, new or used, its price and how many there are, saved at once
// (`saveBranchProduct`).
// - What the page shows is the product as the server had it when the page was read (`getBranchProduct`), with every
//   version a save sends back: a colleague's change meanwhile refuses the save, the page reads it again and says so. What
//   was typed stays, and beside it what the price or the stock has become (T22).
// - Nothing is chosen for the shop: with two conditions neither is, until a press or the product it was opened from.
//   Price and count may be left out (cat §5.1). A price in its box is sent, the same amount too, since a save confirms it
//   for 24 hours (T2; its hint says so before the press); none is typed that wouldn't be sent. A count goes only when it's
//   another number; the same one says there are some, once nobody has said it yet.
// - Whoever may not count the stock says « En stock » or « Stock épuisé » (FQ35). A paused product, one Studio archived
//   and a condition it no longer lists take nothing: the page says which, and leads to what can be done.
// - Offline nothing is sent (T52), and a save whose answer was lost keeps its key for the next press (T54).
import { formatAmount } from "@monbro/domain/format";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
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
import { conditionWord, exactLine } from "./productWords.ts";
import { countHint, isOut, noPriceWords, priceHint } from "./shelfWords.ts";
import { unitsOf } from "./StockFlow.tsx";
import { hasCapability } from "./words.ts";

type Stands = "available" | "unavailable";
/** What was typed or pressed; null where the page still shows what the server had. */
type Typed = { price: string | null; count: string | null; stands: Stands | null };
const UNTOUCHED: Typed = { price: null, count: null, stands: null };
/** The product as it was read, and when: a save sends that read's versions. `before`: as the page showed it until a refusal
 * had it read again. */
type Read = { sheet: OwnSheet; receivedAt: number; before?: OwnSheet };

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
  const [errors, setErrors] = useState<{ condition?: string; price?: string; count?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [stopped, setStopped] = useState<Stopped["kind"] | null>(null);
  /** A save on its way: a second press before the page redraws sends nothing. */
  const flying = useRef(false);

  const sheet = read?.sheet;
  const lines = sheet?.lines ?? [];
  const only = lines.length === 1 ? lines[0]?.condition : undefined;
  const condition = pressed ?? lines.find((one) => one.condition === wanted)?.condition ?? only ?? null;
  const lineIn = (one: OwnSheet | undefined) => one?.lines.find((held) => held.condition === condition) ?? null;
  const line = lineIn(sheet);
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
  /** What became of the price and the stock while something else was typed there, once read again. */
  const was = read?.before && shownOf(lineIn(read.before));
  const moved = {
    price: was && typed.price !== null && was.price !== shown.price && shown.price !== "",
    count: was && typed.count !== null && was.count !== shown.count,
  };
  // Before new or used is chosen, a price can be typed as soon as one of them takes one.
  const priced = line ? line.price : lines.find((one) => one.price)?.price && { version: 0 };

  function save() {
    if (sheet === undefined || flying.current) return;
    setAttempt((n) => n + 1);
    setRefusal(null);
    setStopped(null);
    const amount = priced && units !== 0 && priceText.trim() !== "" ? priceOf(priceText) : null;
    const recount =
      counts &&
      typed.count !== null &&
      typed.count !== shown.count &&
      (counted === null || counted !== unitsOf(shown.count));
    const wrong = {
      ...(line === null ? { condition: tp("products.page.conditionError") } : {}),
      ...(amount && "error" in amount ? { price: amount.error } : {}),
      ...(recount && counted === null ? { count: tp("stock.errors.counted") } : {}),
    };
    setErrors(wrong);
    if (line === null || Object.keys(wrong).length > 0) return;
    void post({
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
    });
  }

  async function post(body: ProductSave) {
    flying.current = true;
    setBusy(true);
    try {
      // The branch is in the path, so it's in the fingerprint too: another branch, another command.
      const saved = await saveProduct(send, branchId, command.key(JSON.stringify({ branchId, body })), body);
      command.settle();
      applyProduct(client, branchId, saved.data);
      const { title } = saved.data.variant;
      say({
        branchId,
        text: tp(body.expected_version === 0 ? "products.page.added" : "products.page.saved", { title }),
      });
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
          break;
        case "versionConflict":
        case "stateConflict":
          setRefusal(tp("products.page.changed"));
          void answer.refetch().then(({ data, isError, dataUpdatedAt }) => {
            if (data?.data && !isError)
              setRead({ sheet: data.data, receivedAt: dataUpdatedAt, ...(sheet && { before: sheet }) });
          });
          break;
        default:
          setRefusal(refusedPro(failure.kind));
          if (failure.kind === "forbidden" || failure.kind === "missing")
            void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      }
    } finally {
      flying.current = false;
      setBusy(false);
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
  const short = counts && typed.count !== null && counted !== null ? (line?.stock?.reserved ?? 0) - counted : 0;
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
        if (condition !== null && value !== condition) setTyped(UNTOUCHED);
        setPressed(value);
        setErrors({});
        setRefusal(null);
      }}
      conditionError={errors.condition}
      price={priceBox()}
      count={countBox()}
      short={short > 0 ? short : null}
      listed={registration !== undefined}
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
      onPlan={
        registration && !closed && hasCapability(active.capabilities, "publish_offers")
          ? () => {
              router.push({ pathname: "/pro/boutique/produits/creer/pieces", params: { produit: registration.id } });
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
                router.push({ pathname: "/pro/boutique/produits/gerer", params: { id: registration.id } });
              },
            }
          : null
      }
      offline={!online}
    />
  );
}
