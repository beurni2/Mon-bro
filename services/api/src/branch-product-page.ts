// A shop's product with its price and its count (the contract's listBranchProducts, getBranchProduct and
// saveBranchProduct; M07; cat §5.1, §9.2; spec §6, §9; ADR-090; T1, T2, T6, T7, T20, T22, T24, T54, T64, T65, T66;
// docs/plans/stage-6-list-with-price.md): the page where a shop lists a product it sells, says its price and how many
// it has, and saves it all once.
//
// Nothing here has a rule of its own. The registration is ./branch-products.ts's, the price ./branch-prices.ts's, the
// count the ledger's (./stock.ts), whether a price counts ./authz/prices.ts's, what a first price starts
// ./daily-packs.ts's, and what the shop says of the product in its own words ./product-details.ts's (ADR-092). What this
// adds is one answer that says it all, and one command that writes it together or not at all.
//
// A price is in an answer exactly when its reader may give one there: they hold `confirm_prices`, the branch's prices
// can reach buyers, and the product, sold new, neither paused nor archived, is one Le Prix du Jour compares or will from
// this price on. The save asks the same question again under its locks, and refuses the price otherwise.
//
// Locks, in T24's order: the variant, shared, or whole when this price may start following it, so that two first prices
// don't both, and when a product is listed with a price or a count, so that no count or delivery passes beside it; the
// pack, shared; the registration, made or whole; the count's line; the price; the uploads of its details, a recording's
// and its own photos'; then the staff's
// grants, and the clock after them all (T1), by which all is judged and written. What the shop says of the product is
// held by its registration, and its row last, as it ends. A registration made here keeps the time it was made at, just
// before. Its photos' public copies are queued after all this, their job rows last (ADR-104; ./branch-photo-jobs.ts).
// What the shop is told of (requests, then prices asked for) comes in one order, as after every other command.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem, type ErrorFacts } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import { atOneTime, comparedPacks, pricesHidden, type PricesHidden } from "./authz/prices.ts";
import { photosMoved } from "./branch-photo-jobs.ts";
import { lockQuotes, priceSaid, pricesSaid, say } from "./branch-prices.ts";
import {
  addRegistration,
  changeRegistration,
  lockRegistration,
  mayAt,
  namedEntries,
  nowCounted,
  registrationOf,
  registrationPage,
  registrationRows,
  rejectionOf,
  type Availability,
  type RegistrationQuery,
  type RegistrationRow,
} from "./branch-products.ts";
import { publicCards } from "./catalog-entries.ts";
import { idempotencyKey, requestHash, runCommand, type Outcome } from "./command.ts";
import { dailyPack, openDailyPack, priceOpenings, type PriceOpening } from "./daily-packs.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { photoList, signPrivatePhotos } from "./photos.ts";
import {
  askedDetails,
  branchDetails,
  changeDetails,
  judgeDetails,
  ownDetails,
  uploadsOf,
  type DetailsSave,
} from "./product-details.ts";
import type { Refused } from "./pro.ts";
import { readBranchRef } from "./reservations.ts";
import { send } from "./respond.ts";
import { countLine, lineKey, stockSaid, type StockSaid } from "./stock.ts";
import { lockLine, lockVariants, type Condition } from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros } from "./time/instants.ts";
import { lockUploads } from "./uploads.ts";

type Tx = postgres.TransactionSql;

// ---- What's said of a product.

/** Why no price can be given of a product, whatever the shop says of it (the contract's BranchProductNoPrice). */
type NoPrice = "used" | "not_exact" | "stopped";

/** Whether Le Prix du Jour takes a price of what `opening` says, new. */
const takesPrice = (opening: PriceOpening | undefined): boolean => opening === "compared" || opening === "opens";

/** A product in one condition, as the branch has it: `sold` when it sells it now. */
interface Product {
  readonly variantId: string;
  readonly condition: Condition;
  readonly sold: "active" | "paused" | null;
  readonly availability?: Availability;
}

/** What one read finds of a branch's products, for a reader who may give prices, or not. */
interface Said {
  readonly stock: Map<string, StockSaid>;
  /** Null for a reader who gives no price. */
  readonly prices: {
    readonly hidden: PricesHidden | null;
    readonly openings: Map<string, PriceOpening>;
    readonly said: Map<string, Parameters<typeof priceSaid>[0]>;
  } | null;
  /** Whether a price here was confirmed after `now` (`atOneTime`). */
  readonly ahead: boolean;
}

/** Whether these grants let their holder give a price at the branch, or count its stock (T20). */
const holds = (
  person: Person,
  branch: { readonly id: string; readonly merchantId: string },
  capability: "confirm_prices" | "adjust_stock",
  now: ServerNow,
): boolean => decide(person, { action: "branch.capability", branch, capability }, now).allowed;

/** What the branch has said of these products at `now`: their counts, and their prices for whoever may give one. */
async function saidOf(
  tx: Tx,
  branchId: string,
  variantIds: readonly string[],
  mayPrice: boolean,
  now: ServerNow,
): Promise<Said> {
  const ids = [...new Set(variantIds)];
  const stock = await stockSaid(tx, branchId, ids, now);
  if (!mayPrice) return { stock, prices: null, ahead: false };
  const hidden = await pricesHidden(tx, branchId);
  const openings = await priceOpenings(tx, ids);
  const said = hidden === null ? await pricesSaid(tx, branchId, ids, now) : new Map<string, never>();
  const ahead = [...said.values()].some((row) => (fromMicros(row.confirmed_us) ?? 0n) > now.epochMicroseconds);
  return { stock, prices: { hidden, openings, said }, ahead };
}

/** The price of a product, where the reader may give one, and its count, once it has one. */
function priceAndStock(said: Said, product: Product): Record<string, unknown> {
  const stock = said.stock.get(lineKey(product.variantId, product.condition));
  return { ...priceOf(said, product), ...(stock === undefined ? {} : { stock }) };
}

function priceOf({ prices }: Said, product: Product): Record<string, unknown> {
  const { variantId, condition, sold, availability } = product;
  if (prices === null || prices.hidden !== null || condition !== "new" || sold === "paused") return {};
  const opening = prices.openings.get(variantId);
  if (!takesPrice(opening)) return {};
  const row = prices.said.get(variantId);
  if (row === undefined) throw new Error("branch-product-page: a product's price wasn't read");
  // A pack nobody compares yet has no line in the price list: one sold awaits its first price, once it's in stock.
  const awaiting = availability === "unavailable" ? "product_unavailable" : "never_priced";
  const standing = row.standing ?? (sold === null || row.version !== null ? null : awaiting);
  return { price: priceSaid({ ...row, standing }) };
}

/** Why this product can have no price here, for a reader who gives them, whatever its registration says (BranchProductNoPrice). */
function noPriceOf({ prices }: Said, { variantId, condition }: Product): { no_price_reason?: NoPrice } {
  if (prices === null) return {};
  if (condition !== "new") return { no_price_reason: "used" };
  const opening = prices.openings.get(variantId);
  return opening === "stopped" || opening === "not_exact" ? { no_price_reason: opening } : {};
}

/** The shop's own details on the product, when it has some. */
const detailsField = (own: Parameters<typeof branchDetails>[0] | undefined) =>
  own === undefined ? {} : { details: branchDetails(own) };

/** The photos of a line's or a save's details, whose addresses are signed once the transaction is over (T14, T24). */
const photosOn = (said: { readonly details?: unknown }): Record<string, unknown>[] =>
  photoList((said.details as { readonly photos?: unknown } | undefined)?.photos);

const hiddenReason = ({ prices }: Said) =>
  prices === null || prices.hidden === null ? {} : { prices_hidden_reason: prices.hidden };

/** A registration with its price and its count; a removed one has neither. */
function listedOf(deps: Deps, row: RegistrationRow, said: Said): Record<string, unknown> {
  const registration = registrationOf(deps, row);
  if (row.state === "removed") return registration;
  return {
    ...registration,
    ...priceAndStock(said, {
      variantId: row.variant_id,
      condition: row.condition,
      sold: row.state,
      availability: row.availability,
    }),
  };
}

// ---- Reading.

/**
 * A branch's registrations for its staff, with their counts, and their prices for those who may give one
 * (listBranchProducts; M07), as `registrationPage` lists them. Another shop's branch, or a missing one, NOT_FOUND (T7).
 */
export async function listBranchProducts(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayAt(deps, tx, request, branchId, "branch.read");
    if ("refusal" in who) return who;
    const mayPrice = holds(who.person, { id: branchId, merchantId: who.merchantId }, "confirm_prices", who.now);
    const page = await registrationPage(tx, branchId, request.query as RegistrationQuery);
    if ("invalid" in page) return page;
    const standing = page.rows.filter((row) => row.state !== "removed").map((row) => row.variant_id);
    const { answer: said, now } = await atOneTime(deps.clock, tx, who.now, (at) =>
      saidOf(tx, branchId, standing, mayPrice, at),
    );
    return {
      page: {
        items: page.rows.map((row) => listedOf(deps, row, said)),
        ...hiddenReason(said),
        ...(page.nextCursor === undefined ? {} : { next_cursor: page.nextCursor }),
        server_time: contractInstant(now.epochMicroseconds),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "branch", "BranchListedProductPage", answer.page);
}

const CONDITIONS: readonly Condition[] = ["new", "used"];

/**
 * One product for its page (getBranchProduct; M07): its catalog entry as everyone reads it, and what the branch has said
 * of it in each condition: those the variant allows, and one it no longer allows that the branch still has registered.
 * No published variant, NOT_FOUND, as for another shop's branch (T7).
 */
export async function getBranchProduct(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId, variant_id: variantId } = request.params as { branch_id: string; variant_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayAt(deps, tx, request, branchId, "branch.read");
    if ("refusal" in who) return who;
    const variant = (await publicCards(tx, [variantId], deps.storage, true)).get(variantId);
    if (variant?.["kind"] !== "variant") return { refusal: "NOT_FOUND" as const, facts: undefined };
    const archived = variant["status"] === "archived";
    const allows = archived ? [] : (variant["conditions"] as readonly Condition[]);
    const mayPrice = holds(who.person, { id: branchId, merchantId: who.merchantId }, "confirm_prices", who.now);
    const rows = await registrationRows(
      tx,
      tx`p.branch_id = ${branchId} AND p.variant_id = ${variantId} AND p.state <> 'removed'`,
    );
    const own = await ownDetails(
      tx,
      "registration_id",
      rows.map((row) => row.id),
    );
    const { answer: said, now } = await atOneTime(deps.clock, tx, who.now, (at) =>
      saidOf(tx, branchId, [variantId], mayPrice, at),
    );
    const lines = CONDITIONS.flatMap((condition) => {
      const row = rows.find((candidate) => candidate.condition === condition);
      if (!allows.includes(condition) && row === undefined) return [];
      const sold = row === undefined || row.state === "removed" ? null : row.state;
      const product = { variantId, condition, sold, ...(row === undefined ? {} : { availability: row.availability }) };
      return [
        {
          condition,
          ...(row === undefined
            ? {}
            : { registration: { id: row.id, version: row.version, state: row.state, availability: row.availability } }),
          ...priceAndStock(said, product),
          ...detailsField(row === undefined ? undefined : own.get(row.id)),
          ...(archived ? {} : noPriceOf(said, product)),
        },
      ];
    });
    return {
      sheet: {
        branch: await readBranchRef(tx, branchId),
        variant,
        lines,
        ...hiddenReason(said),
        server_time: contractInstant(now.epochMicroseconds),
      },
      now,
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  await signPrivatePhotos(deps, answer.sheet.lines.flatMap(photosOn), answer.now);
  return send(reply, 200, "branch", "BranchProductSheet", answer.sheet);
}

// ---- Saving.

interface Save {
  readonly variant_id: string;
  readonly condition: Condition;
  readonly expected_version: number;
  readonly price?: { readonly amount_xof: number; readonly expected_version: number };
  readonly count?: { readonly counted_on_hand: number; readonly expected_version: number };
  readonly availability?: "available" | "unavailable";
  readonly details?: DetailsSave;
}

/**
 * The caller, who may do all that the save asks: list the product, and give its price or count it when it says either.
 * Their grants are held from the check after the locks alone (`hold`), last of them all (T24).
 */
async function maySave(deps: Deps, tx: Tx, request: FastifyRequest, branchId: string, save: Save, hold: boolean) {
  const who = await mayAt(deps, tx, request, branchId, "catalog.register", hold);
  if ("refusal" in who) return who;
  const branch = { id: branchId, merchantId: who.merchantId };
  const may =
    (save.price === undefined || holds(who.person, branch, "confirm_prices", who.now)) &&
    (save.count === undefined || holds(who.person, branch, "adjust_stock", who.now));
  return may ? { ...who, branch } : ({ refusal: "FORBIDDEN" } satisfies Refused);
}

const refuse = (
  refusal: "VERSION_CONFLICT" | "STATE_CONFLICT" | "INVALID_REQUEST" | "NOT_FOUND",
  facts: ErrorFacts,
) => ({
  refusal,
  facts,
});

/** A part's version isn't the one read: its version now, or none when it's gone. */
const moved = (param: "expected_version" | "price", version: number | undefined) =>
  refuse("VERSION_CONFLICT", { param, ...(version === undefined ? {} : { current_version: version }) });

/** What a save says against itself, before anything is looked up. */
function contradiction({
  condition,
  price,
  count,
  availability,
  details,
}: Save): "price" | "availability" | "details.photo_upload_ids" | null {
  // Buyers find a product's own photos beside its price of the day, which one sold used never has (ADR-104).
  if (condition === "used" && (details?.photo_upload_ids ?? []).length > 0) return "details.photo_upload_ids";
  if (count !== undefined && availability !== undefined) return "availability";
  const none = count?.counted_on_hand === 0 || availability === "unavailable";
  return price !== undefined && none ? "price" : null;
}

/** What the product's availability becomes: as counted, or as said; with a price alone, as its stock, if counted, has some. */
function availabilityAfter(save: Save, before: Availability, stock: StockSaid | undefined): Availability {
  if (save.count !== undefined) return save.count.counted_on_hand === 0 ? "unavailable" : "available";
  if (save.availability !== undefined) return save.availability;
  if (save.price === undefined) return before;
  return stock?.counts["on_hand"] === 0 ? "unavailable" : "available";
}

/** The refusal the catalog gives a product, as this save names it. */
function catalogRefusal(save: Save, named: Parameters<typeof rejectionOf>[1]): ReturnType<typeof refuse> | null {
  switch (rejectionOf(save, named)) {
    case undefined:
      return null;
    case "archived":
      return refuse("STATE_CONFLICT", { param: "variant_id" });
    case "condition_not_allowed":
      return refuse("INVALID_REQUEST", { param: "condition" });
    default:
      return refuse("NOT_FOUND", { param: "variant_id" });
  }
}

/**
 * Lists a product at the branch, or changes it, with its price and its count (saveBranchProduct; M07), as one command
 * (T54): all of it or nothing, each part from the version its reader had. A price of a pack nobody follows starts
 * following it, in the same transaction (ADR-090).
 */
export async function saveBranchProduct(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const save = request.body as Save;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  const mayReplay = async (tx: Tx) => {
    const who = await maySave(deps, tx, request, branchId, save, true);
    return "refusal" in who ? who : undefined;
  };
  if (key === undefined) {
    // The policy first, so a caller who can't see the branch learns nothing from the header (T7).
    const refused = await deps.sql.begin(mayReplay);
    if (refused) return problem(reply, refused.refusal, refused.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId: "saveBranchProduct",
    key,
    hash: requestHash(request.method, request.url, save),
    mayReplay,
  };
  const body = async (tx: Tx): Promise<Outcome> => {
    // The policy before any lock, so a caller it refuses holds nothing; again after the locks (T54).
    const first = await maySave(deps, tx, request, branchId, save, false);
    if ("refusal" in first) return first;
    const against = contradiction(save);
    if (against !== null) return refuse("INVALID_REQUEST", { param: against });
    const words = save.details === undefined ? undefined : askedDetails(save.details);
    if (words === null) return refuse("INVALID_REQUEST", { param: "details.note" });
    const { variant_id: variantId, condition, price, count } = save;
    // One followed since this read is locked whole for nothing; one stopped since is found stopped below.
    const mayOpen = price !== undefined && condition === "new" && (await dailyPack(tx, variantId)) === null;
    // One listed now has no registration yet for a count or a delivery to wait at, so they wait at the variant.
    const lists = save.expected_version === 0 && (price !== undefined || count !== undefined);
    await lockVariants(tx, [variantId], mayOpen || lists ? "update" : "share");
    if (price !== undefined) await dailyPack(tx, variantId, "share");
    const refused = catalogRefusal(save, (await namedEntries(tx, [variantId])).get(variantId));
    if (refused !== null) return refused;

    const line = { branchId, variantId, condition };
    let registered = await lockRegistration(tx, line);
    const before = (await stockSaid(tx, branchId, [variantId], first.now)).get(lineKey(variantId, condition));
    let made: string | null = null;
    if (registered === null) {
      if (save.expected_version !== 0) return moved("expected_version", undefined);
      const id = newId("bpr");
      const by = { personId: first.person.userId, requestId: request.id, now: await deps.clock.sample(tx) };
      const availability = availabilityAfter(save, "unknown", before);
      if (await addRegistration(tx, { ...line, id, availability }, by)) made = id;
      // Someone listed it meanwhile: this save read it as not listed, so it says so.
      else registered = await lockRegistration(tx, line);
    }
    if (made === null && registered?.version !== save.expected_version) {
      return moved("expected_version", registered?.version);
    }
    const stock = count === undefined ? null : await lockLine(tx, line);
    const [quote] = price === undefined ? [] : await lockQuotes(tx, branchId, [variantId]);
    // What it says of the product now, which whoever changes it, or takes it off, holds the registration for.
    const id = made ?? registered?.id ?? "";
    const had = words === undefined ? undefined : (await ownDetails(tx, "registration_id", [id])).get(id);
    const uploads = words === undefined ? [] : uploadsOf(words, had);
    // The branch before the uploads, as `updateBranch` takes them: the price's row will ask for it, too late.
    if (uploads.length > 0) await tx`SELECT 1 FROM app.branch WHERE id = ${branchId} FOR KEY SHARE`;
    await lockUploads(tx, first.merchantId, uploads);
    const who = await maySave(deps, tx, request, branchId, save, true);
    if ("refusal" in who) return who;
    const by = { personId: who.person.userId, requestId: request.id, now: who.now };

    const judged =
      words === undefined
        ? undefined
        : await judgeDetails(tx, words, had, { personId: by.personId, branchId }, "details");
    if (judged !== undefined && "refusal" in judged) return judged;

    let opens = false;
    if (price !== undefined) {
      const opening = condition === "new" ? (await priceOpenings(tx, [variantId])).get(variantId) : undefined;
      const sold = made !== null || registered?.state === "active";
      if (!sold || !takesPrice(opening) || (await pricesHidden(tx, branchId)) !== null) {
        return refuse("STATE_CONFLICT", { param: "price" });
      }
      if (price.expected_version !== (quote?.version ?? 0)) return moved("price", quote?.version);
      opens = opening === "opens";
    }

    let admits = made !== null && availabilityAfter(save, "unknown", before) !== "unavailable";
    if (made === null && registered !== null) {
      const availability = availabilityAfter(save, registered.availability, before);
      // Its own words alone say nothing of whether it has it, so they confirm nothing (ADR-099).
      const confirm =
        words === undefined || price !== undefined || count !== undefined || save.availability !== undefined;
      const next = { state: registered.state, availability, confirm };
      if (await changeRegistration(tx, registered, next, "branch_product.confirm", by)) admits = true;
    }
    if (judged?.change === true) await changeDetails(tx, "registration_id", id, judged.to, by);
    if (count !== undefined && stock !== null) {
      const counted = await countLine(
        tx,
        stock,
        { on_hand: count.counted_on_hand, expected_version: count.expected_version },
        { ...by, person: who.person, branch: who.branch, key },
      );
      if ("refusal" in counted) return { ...counted, facts: { param: "count", ...counted.facts } };
    }
    // The open requests the branch is admitted to now and wasn't told of are told of it (T46), before the price, whose
    // event asks for the same look at the prices asked for: two saves at once then wait for each other in one order.
    if (admits) await nowCounted(tx, branchId, request.id, who.now);
    if (price !== undefined) {
      if (opens) await openDailyPack(tx, { variantId, branchId, requestId: request.id, now: who.now });
      const catalogVersion = (await comparedPacks(tx, [variantId])).get(variantId);
      if (catalogVersion === undefined) throw new Error("branch-product-page: a pack just opened isn't compared");
      const change = { ...price, availability: "in_stock", variant_id: variantId } as const;
      await say(tx, branchId, [{ change, before: quote, catalogVersion }], by);
    }
    // Its photos' public copies, made or removed by the worker (ADR-104): the last rows this locks.
    if (judged?.change === true) await photosMoved(tx, { registrationIds: [id] }, who.now);

    const [row] = await registrationRows(tx, tx`p.id = ${id}`);
    if (row === undefined) throw new Error("branch-product-page: the product just saved went missing");
    const mayPrice = holds(who.person, who.branch, "confirm_prices", who.now);
    const said = await saidOf(tx, branchId, [variantId], mayPrice, who.now);
    return {
      ok: {
        status: 201,
        audience: "branch",
        schema: "BranchProductSaved",
        value: {
          product: listedOf(deps, row, said),
          ...detailsField((await ownDetails(tx, "registration_id", [id])).get(id)),
          ...hiddenReason(said),
          server_time: contractInstant(who.now.epochMicroseconds),
        },
        now: who.now,
      },
    };
  };
  // The photos' addresses are signed after the commit, for a replay too, and the receipt never keeps one (T13, T14).
  return runCommand(deps, reply, receipt, body, async (answer) => {
    const out = structuredClone(answer) as Record<string, unknown>;
    await signPrivatePhotos(deps, photosOn(out));
    return out;
  });
}
