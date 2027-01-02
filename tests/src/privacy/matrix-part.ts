// The privacy matrix over the API's own routes (docs/TECH-DESIGN.md section 9; T6, T7, T9, T13), played in
// parts side by side (docs/plans/stage-2-threads.md section 6). Its run is every row's states, as every
// role, each with its guessed and malformed ids and a fresh session per request: thousands of answers,
// one at a time, growing with each slice (549 s in `ci` before slice 2c, 442 s on its own after slice 4's
// offers, 650 s in a session). So each part's file plants its own world and plays a contiguous group of
// the rows (`PARTS`), in its own process, beside the others: every part checks coverage against the whole
// matrix and scans every answer and its own log lines, and together the parts play every row, state, role
// and check the single run played (`matrix.test.ts` proves the groups cover the rows once, in order). A
// group starts where its rows plant their own objects, so no row reads what a row of another part wrote
// (the offers' rows read requests the requests' rows renewed, so they share a part; the reservations' plant
// their own offers, so the fourth part starts there: the third took 755 of its 900 seconds in `ci` by
// 27 December 2026). The plans' rows read nothing of the others': they're the matrix's last, in a part of their own. Joining
// comes first there: a place the world plants is held for five minutes (T35), and what's answered while two of a buyer's wait
// for the money is read before they're over; in the fourth part that came five minutes in by 2 January 2027, when the part
// took 696 of its 900 seconds in `ci`. What ends a place comes last, after every read of it. What a row of another part
// reads once they've ended one, the part reads itself (`reportPurchaseNotSupplied`, below). Each world draws its
// sign-in numbers, budgets and prices from its own share of them (./world.ts `drawNumbersFrom`), so two
// worlds never take one number's sign-in limits, nor one amount where Studio reads every shop's prices;
// their fake Storages share their objects (./shared-objects.ts), so a Studio queue listing another world's
// photo signs it as Storage would; and no world is removed while another part plays (`GATE`).
import { API_LINK, buildApp, connect, prepareClock, type Clock } from "@monbro/api";
import {
  fakeEmbedding,
  fakeLanguage,
  fakeSpeech,
  fakeStorage,
  PartnerUnreachable,
  recordingSms,
  simulatedAdapter,
  simulatedPartner,
  testAuth,
} from "@monbro/api/testing";
import type { ReservedSql, Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { appSql } from "../database.ts";
import { otherLetters } from "../random.ts";
import { runMatrix, type Target } from "./harness.ts";
import { ACTIVE_ROLES, MATRIX, PARTNER_KEY, type Row } from "./matrix.ts";
import { SharedObjects } from "./shared-objects.ts";
import { drawNumbersFrom, plantWorld, type PlantedWorld } from "./world.ts";

/**
 * The parts' gate, a session's advisory lock on a connection of each part's own: a part holds it shared
 * from before it plants its world until its rows are played, then waits for it alone to remove its world,
 * so no world is removed while another part plays. A removal deletes rows that a Studio list or a count in
 * another part may be reading between two of its statements (test cleanup alone deletes them: production
 * keeps them). A part that starts late queues behind a removal that waits for the gate, and plants after it.
 * The connection is reserved for the whole run, so the pool never retires it (`max_lifetime`) with the lock,
 * and each unlock must find the lock still held.
 */
const GATE = 4_026_001;

/** Each part's first row: a part plays from it to the next part's first, the last to the matrix's end. */
export const PARTS = ["getHealth", "getVariant", "previewIntent", "previewReservation", "createCampaignQuote"] as const;
export type Part = (typeof PARTS)[number];

/** The rows a part plays, in the matrix's order. */
export function rowsOf(part: Part): readonly Row[] {
  const index = (operationId: string): number => {
    const at = MATRIX.findIndex((row) => row.operationId === operationId);
    if (at < 0) throw new Error(`privacy: no row ${operationId} starts a part`);
    return at;
  };
  const next = PARTS[PARTS.indexOf(part) + 1];
  return MATRIX.slice(index(part), next === undefined ? MATRIX.length : index(next));
}

/**
 * Declares a part's run: its world planted before, removed after, and the one test that plays its rows.
 * `also` declares more tests on the same world and its codes (`matrix.test.ts`'s, about the matrix as a
 * whole).
 */
export function matrixPart(
  part: Part,
  also?: (planted: { readonly world: () => PlantedWorld; readonly codes: ReadonlyMap<string, string> }) => void,
): void {
  // No commit waits for the disk: the plans' part makes some 26,000, and waiting for each took a quarter of its time in a
  // session (212 s, then 160 s). What a commit shows the others, and every lock, is the same; only a crash of the database would
  // lose the last ones, and the run with them.
  const sql = appSql(4, { synchronous_commit: "off" });
  const gate = appSql(1);
  // The keys and the SMS adapter the app and the world share: the world opens sessions and seals secrets
  // with the app's keys, and fixes each sign-in number's code in the adapter's test numbers before the app
  // is asked for it, so the scanner knows every code before any answer.
  const codes = new Map<string, string>();
  const auth = { ...testAuth(), testCodes: codes };
  const sms = recordingSms(auth);
  const storage = fakeStorage({ objects: new SharedObjects(inject("privacyObjects")) });
  let clock: Clock;
  let world: PlantedWorld | undefined;
  let held: ReservedSql | undefined;
  const pools: Sql[] = [];
  const unlocked = async (on: ReservedSql, shared: boolean): Promise<void> => {
    const [row] = shared
      ? await on<{ ok: boolean }[]>`SELECT pg_catalog.pg_advisory_unlock_shared(${GATE}) AS ok`
      : await on<{ ok: boolean }[]>`SELECT pg_catalog.pg_advisory_unlock(${GATE}) AS ok`;
    if (row?.ok !== true) throw new Error("privacy: the gate's lock was lost before its unlock");
  };

  // Each hook may wait at the gate for another part's whole run.
  beforeAll(async () => {
    drawNumbersFrom(PARTS.indexOf(part), PARTS.length);
    held = await gate.reserve();
    await held`SELECT pg_catalog.pg_advisory_lock_shared(${GATE})`;
    clock = await prepareClock("prod", sql);
    world = await plantWorld(sql, auth, sms, clock, codes, storage);
  }, 20 * 60_000);
  afterAll(async () => {
    try {
      if (held !== undefined) {
        await unlocked(held, true);
        await held`SELECT pg_catalog.pg_advisory_lock(${GATE})`;
        try {
          await world?.remove();
        } finally {
          await unlocked(held, false);
        }
      }
    } finally {
      held?.release();
      for (const pool of pools) await pool.end({ timeout: 5 });
      await sql.end({ timeout: 5 });
      await gate.end({ timeout: 5 });
    }
  }, 20 * 60_000);

  const planted = (): PlantedWorld => {
    if (world === undefined) throw new Error("privacy: the world isn't planted yet");
    return world;
  };

  // Every embedding adapter's texts, so a part playing the buyer's words proves the scanner had some to read.
  const embedded: (readonly string[])[] = [];

  // The words kept for Studio of the run's searches that found nothing, but those the world wrote itself.
  const kept = async (): Promise<readonly string[]> => {
    const rows = await sql<{ term: string }[]>`
      SELECT term FROM app.unmet_term WHERE term IS NOT NULL AND term <> ALL(${[...planted().unmet.written]})`;
    return rows.map((row) => row.term);
  };

  function build(database: "answers" | "unreachable"): Promise<Target> {
    const logs: string[] = [];
    // Unreachable: a real connection refused, on a loopback port nothing listens on.
    const pool =
      database === "answers" ? sql : connect("postgresql://monbro_app:unused@127.0.0.1:1/postgres", API_LINK);
    if (pool !== sql) pools.push(pool);
    const language = fakeLanguage({ keep: true });
    const embedding = fakeEmbedding({ keep: true });
    embedded.push(embedding.received);
    const speech = fakeSpeech();
    // It reads a message with its key alone, and answers no question: « Vérifier le statut » and « Vérifier auprès du
    // prestataire » say so.
    const partner = {
      ...simulatedAdapter(simulatedPartner({ sql: pool, clock, signingKey: PARTNER_KEY }), PARTNER_KEY),
      lookupCollection: () => Promise.reject(new PartnerUnreachable("the matrix's partner")),
      lookupRefund: () => Promise.reject(new PartnerUnreachable("the matrix's partner")),
      lookupPayout: () => Promise.reject(new PartnerUnreachable("the matrix's partner")),
    };
    const app = buildApp(
      {
        sql: pool,
        healthSql: pool,
        clock,
        auth,
        sms,
        environment: "dev",
        storage,
        language,
        embedding,
        speech,
        partner,
      },
      {
        logStream: { write: (line) => void logs.push(line.trimEnd()) },
        // As long as the server's own, in letters no planted value is written with: tens of thousands of random ids beside
        // hundreds of planted six-digit codes and names, one of them held a code by chance about once in 150 runs
        // (docs/LIMITATIONS.md), and once a name.
        requestId: () => `req_${otherLetters(22)}`,
      },
    );
    // Every model call: the language model's instructions and context, and each text embedded (T68).
    const calls = () => [
      ...language.received.map((call) => `${call.instructions}\n${call.context}`),
      ...embedding.received,
    ];
    return Promise.resolve({ app, logs, calls, kept });
  }

  const rows = rowsOf(part);
  describe(`the privacy matrix, from ${part} to ${rows.at(-1)?.operationId ?? part}`, () => {
    also?.({ world: planted, codes });

    // Its time limit is the part's size, not something it checks: the whole run's was ten minutes until
    // slice 2c's registrations brought `ci`'s run near it, then fifteen, until the parts.
    it("finds nothing wrong in any cell, answer or log line", { timeout: 15 * 60_000 }, async () => {
      const report = await runMatrix({ matrix: MATRIX, rows, world: planted(), build });
      expect(report.findings).toEqual([]);
      // Each row, each state, each role at least once.
      const cells = rows.reduce((sum, row) => sum + row.states.length * ACTIVE_ROLES.length, 0);
      expect(report.answers).toBeGreaterThanOrEqual(cells);
      // The buyer's words were embedded (the world turns `ai_embeddings` on), so the scanner read texts
      // embedded and found nothing in them.
      if (rows.some((row) => row.operationId === "sendIntentGuidanceMessage")) {
        expect(embedded.flat().length).toBeGreaterThan(0);
      }
      // So were the words of a search that found nothing, a product's written: the scanner read them.
      if (rows.some((row) => row.operationId === "searchCatalog")) {
        expect(await kept()).toContain(planted().unmet.product);
      }
      // The planted price that counts was in the buyers' searches, and stayed after their own words and a tap: the
      // scanner had one to read in each.
      if (rows.some((row) => row.operationId === "getDailyPriceGuidance")) {
        const { dailyPacks, priceGuidance } = planted();
        const { app } = await build("answers");
        const headers = { authorization: `Bearer ${(await planted().session("buyer.owner"))?.access ?? ""}` };
        for (const which of ["read", "answering", "messaging", "messageReplay"] as const) {
          const url = `/v1/daily-price-guidance/${priceGuidance[which]}`;
          const answer = await app.inject({ method: "GET", url, headers });
          expect(answer.body, which).toContain(`"amount_xof":${String(dailyPacks.countedAmount)}`);
        }
        await app.close();
      }
      // And the planted price that counts did, in each public read of prices: the scanner had one to read.
      if (rows.some((row) => row.operationId === "listDailyProducts")) {
        const { dailyPacks, requests } = planted();
        const { app } = await build("answers");
        for (const url of [
          `/v1/daily-prices?zone_id=${requests.zone}`,
          `/v1/daily-prices/${dailyPacks.counted}?zone_id=${requests.zone}`,
          `/v1/storefronts/${requests.storefront.publicId}`,
        ]) {
          const answer = await app.inject({ method: "GET", url });
          expect(answer.body, url).toContain(`"amount_xof":${String(dailyPacks.countedAmount)}`);
        }
        await app.close();
      }
      // So was the place's answer to the price the owning buyer asked for, by that buyer and by its own clerk; and
      // the rival's, whose prices were stopped since, by neither.
      if (rows.some((row) => row.operationId === "getPriceInquiry")) {
        const { inquiries, requests } = planted();
        const { app } = await build("answers");
        const read = async (role: "buyer.owner" | "seller.eligible_branch", url: string): Promise<string> => {
          const session = await planted().session(role);
          const headers = { authorization: `Bearer ${session?.access ?? ""}` };
          return (await app.inject({ method: "GET", url, headers })).body;
        };
        const mine = await read("buyer.owner", `/v1/price-inquiries/${inquiries.owners}`);
        const theirs = await read("seller.eligible_branch", `/v1/branches/${requests.branch}/price-inquiries`);
        const [place, rival] = [inquiries.amounts.place, inquiries.amounts.rival].map(
          (amount) => `"amount_xof":${String(amount)}`,
        );
        expect(mine).toContain(place);
        expect(mine).not.toContain(rival);
        expect(theirs).toContain(place);
        expect(theirs).not.toContain(rival);
        await app.close();
      }
      // What the owning buyer keeps names the shop there, not the one whose page isn't published, nor a price outside
      // their zones.
      if (rows.some((row) => row.operationId === "listMyFavourites")) {
        const { favourites, dailyPacks, requests } = planted();
        const { app } = await build("answers");
        const headers = { authorization: `Bearer ${(await planted().session("buyer.owner"))?.access ?? ""}` };
        const { body } = await app.inject({ method: "GET", url: "/v1/me/favourites", headers });
        expect(JSON.parse(body)).toMatchObject({
          items: expect.arrayContaining([expect.objectContaining({ id: favourites.pack, shops: 0 })]) as unknown,
        });
        for (const id of [favourites.pack, favourites.shop, requests.storefront.publicId]) expect(body).toContain(id);
        for (const id of [favourites.hidden, favourites.others, `"amount_xof":${String(dailyPacks.countedAmount)}`]) {
          expect(body).not.toContain(id);
        }
        await app.close();
      }
      // What a followed shop did is in the page of who follows it: the scanner had both amounts to read, and found neither in
      // another's, read before the rows above had everyone keep that shop too.
      if (rows.some((row) => row.operationId === "listMyShopNews")) {
        const { before, amount } = planted().lowered;
        const { app } = await build("answers");
        const headers = { authorization: `Bearer ${(await planted().session("buyer.owner"))?.access ?? ""}` };
        const { body } = await app.inject({ method: "GET", url: "/v1/me/shop-news", headers });
        for (const field of [`"before_xof":${String(before)}`, `"amount_xof":${String(amount)}`])
          expect(body).toContain(field);
        await app.close();
      }
      // The case Mon Bro follows a piece by, once its shop said it can't supply it, and the shop's reason, are nowhere in what
      // its buyer reads of their own cases (T9, T13): the fourth part's row reads them where there's none.
      if (rows.some((row) => row.operationId === "reportPurchaseNotSupplied")) {
        const { campaigns, cases } = planted();
        const [kept] = await sql<{ id: string; reference: string; reason: string }[]>`
          SELECT c.id, c.reference, n.reason
          FROM app.not_supplied n JOIN app.participation r ON r.id = n.participation_id
          JOIN app.payment p ON p.order_id = r.order_id
          JOIN app.support_case c ON c.payment_id = p.id AND c.kind = 'purchase_not_supplied'
          WHERE n.purchase_id = ${campaigns.collected.purchase}`;
        if (kept === undefined) throw new Error("privacy: nothing said that the piece can't be supplied");
        const { app } = await build("answers");
        const headers = { authorization: `Bearer ${(await planted().session("buyer.owner"))?.access ?? ""}` };
        const { body } = await app.inject({ method: "GET", url: "/v1/me/support-cases?limit=100", headers });
        expect(body).toContain(cases.open);
        for (const theirs of Object.values(kept)) expect(body).not.toContain(theirs);
        await app.close();
      }
      // Whoever is in a Plan d'achat reads where they said they can collect, never where another one did, who can be counted there
      // (T10, T18): the scanner had each one's own.
      if (rows.some((row) => row.operationId === "getMyBuyingPlan")) {
        const { open, zones } = planted().buyingPlans;
        const [near, far] = zones;
        const { app } = await build("answers");
        const own = [
          ["plan.member", [near]],
          ["buyer.other", [far]],
          ["plan.creator", [near, far]],
        ] as const;
        for (const [role, theirs] of own) {
          const headers = { authorization: `Bearer ${(await planted().session(role))?.access ?? ""}` };
          const answer = await app.inject({ method: "GET", url: `/v1/me/buying-plans/${open}`, headers });
          const { zones: said } = answer.json<{ readonly zones: readonly { readonly id: string }[] }>();
          expect(
            said.map((each) => each.id),
            role,
          ).toEqual(theirs);
        }
        await app.close();
      }
      // The public list had plans to read: the open one, and the one of a city where they're switched off; none that ended.
      if (rows.some((row) => row.operationId === "listBuyingPlans")) {
        const { open, quiet, closed, forgotten, removed, zones, quietZone } = planted().buyingPlans;
        const { app } = await build("answers");
        const there = async (ids: readonly string[]): Promise<string> => {
          const query = ids.map((id) => `zone_id=${id}`).join("&");
          return (await app.inject({ method: "GET", url: `/v1/buying-plans?${query}&limit=100` })).body;
        };
        const body = await there(zones);
        expect(body).toContain(open);
        for (const id of [closed, forgotten, removed, quiet]) expect(body).not.toContain(id);
        expect(await there([quietZone])).toContain(quiet);
        await app.close();
      }
      // The offers that answer a plan were there to read: the one of the shop that's paid, for everyone.
      if (rows.some((row) => row.operationId === "listBuyingPlanProposals")) {
        const { buyingPlans, campaigns } = planted();
        const { app } = await build("answers");
        const url = `/v1/buying-plans/${buyingPlans.open}/proposals`;
        expect((await app.inject({ method: "GET", url })).body).toContain(campaigns.shown);
        await app.close();
      }
      // A shop's list had the plans it could answer, and those alone: the open ones of its zone for what it sells, or the
      // one sought in the requests place's (T65); each with its price, its page saying nothing of the public's count.
      if (rows.some((row) => row.operationId === "listBranchBuyingPlans")) {
        const { buyingPlans, payouts, requests } = planted();
        const { open, asking, sought, ...others } = buyingPlans;
        const { app } = await build("answers");
        for (const [role, branch, theirs, not] of [
          ["staff.owner", payouts.received.branch, [open, asking], [sought]],
          ["seller.eligible_branch", requests.branch, [sought], [open, asking]],
        ] as const) {
          const headers = { authorization: `Bearer ${(await planted().session(role))?.access ?? ""}` };
          const url = `/v1/branches/${branch}/buying-plans?limit=100`;
          const { body } = await app.inject({ method: "GET", url, headers });
          for (const id of theirs) expect(body, role).toContain(id);
          for (const id of [...not, others.closed, others.forgotten, others.removed, others.quiet])
            expect(body, role).not.toContain(id);
          expect(body, role).not.toContain("proposals");
        }
        await app.close();
      }
      // The plan Mon Bro removed is in the list of who's in it, where the scanner read it, and in nobody else's (T7, T12).
      if (rows.some((row) => row.operationId === "listMyBuyingPlans")) {
        const { open, removed, forgotten } = planted().buyingPlans;
        const { app } = await build("answers");
        for (const role of ["plan.creator", "plan.member", "buyer.other"] as const) {
          const headers = { authorization: `Bearer ${(await planted().session(role))?.access ?? ""}` };
          const { body } = await app.inject({ method: "GET", url: "/v1/me/buying-plans?limit=100", headers });
          expect(body, role).toContain(open);
          // One that ended ten days ago is there for nobody any more (FQ183).
          expect(body, role).not.toContain(forgotten);
          // The member may have left the removed one in the rows above.
          if (role === "plan.creator") expect(body).toContain(removed);
          if (role === "buyer.other") expect(body).not.toContain(removed);
        }
        await app.close();
      }
      // What the owning buyer saved, and the shop it was measured against, are in their page: the scanner had them to read.
      if (rows.some((row) => row.operationId === "getMySavings")) {
        const { savings } = planted();
        const { app } = await build("answers");
        const headers = { authorization: `Bearer ${(await planted().session("buyer.owner"))?.access ?? ""}` };
        const { body } = await app.inject({ method: "GET", url: "/v1/me/savings", headers });
        expect(body).toContain(savings.shopName);
        for (const field of ["saved_xof", "total_xof"]) expect(body).toContain(`"${field}":${String(savings.saved)}`);
        await app.close();
      }
      // The shop reads when its price was taken down and why, never who or their note, which Studio reads.
      if (rows.some((row) => row.operationId === "listBranchPrices")) {
        const { checks, shops } = planted();
        const { app } = await build("answers");
        const headers = { authorization: `Bearer ${(await planted().session("staff.owner"))?.access ?? ""}` };
        const { body } = await app.inject({ method: "GET", url: `/v1/branches/${shops.branch}/prices`, headers });
        expect(body).toContain(`"withdrawal":{"reason":"different_amount","withdrawn_at":"${checks.withdrawnAt}"}`);
        await app.close();
      }
      // And the price that counts reaches the owning buyer's alert: the scanner had their target and that price to
      // read, in their list.
      if (rows.some((row) => row.operationId === "listMyPriceAlerts")) {
        const { alerts, dailyPacks } = planted();
        const { app } = await build("answers");
        const headers = { authorization: `Bearer ${(await planted().session("buyer.owner"))?.access ?? ""}` };
        const { body } = await app.inject({ method: "GET", url: "/v1/me/price-alerts", headers });
        expect(body).toContain(alerts.reached);
        expect(body).toContain(`"amount_xof":${String(dailyPacks.countedAmount)}`);
        expect(body).not.toContain(alerts.others);
        await app.close();
      }
    });
  });
}
