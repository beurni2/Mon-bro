// The shops as Studio finds and opens them (the contract's listStudioShops, getStudioShop and
// listStudioBranchProducts; Studio's redesign §7.1, §7.3; S03; T6, T7, T9, T13;
// docs/plans/stage-2-studio-shops.md): who may; the list by its words, ids, status and places, in
// its two orders, page by page; a shop's page, its team masked and its public page only once guests can
// open it; and a branch's products as its own staff list them.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog, word } from "../catalog/published.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places, uid } from "../geography/places.ts";
import { addBranch, listed, shop, staff, submit, verify, withPhoto, type Shop } from "../pro/shops.ts";

const kit = makeKit();
const places = new Places(kit);
let admin: { access: string; id: string };
let support: { access: string; id: string };
let finance: { access: string; id: string };
let catalog: Catalog;
let category: string;

beforeAll(async () => {
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
  finance = await operator(kit, "finance");
  catalog = new Catalog(kit, places, () => admin);
  category = await catalog.category(`Écrans ${label()}`);
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

interface Page {
  readonly items: Json[];
  readonly next_cursor?: string;
  readonly server_time?: string;
}

/** A locality with two zones, each named with `tag`. */
async function town(tag = label()) {
  const locality = await places.locality(true);
  const zone = await places.zone(locality.id, true, `Gounghin ${tag}`);
  const other = await places.zone(locality.id, true, `Pissy ${tag}`);
  return { tag, locality, zone, other };
}

const get = (path: string, token: string | undefined = admin.access) => call(kit, "GET", path, token);
const list = (query: Record<string, string | number>, token?: string) =>
  get(
    `/v1/studio/shops?${new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)])).toString()}`,
    token,
  );
async function found(query: Record<string, string | number>, token?: string): Promise<Page> {
  const answer = await list(query, token);
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json<Page>();
}
const names = (page: Page) => page.items.map((item) => item["business_name"]);
const ids = (page: Page) => page.items.map((item) => item["id"]);
const refused = (answer: LightMyRequestResponse) => [answer.statusCode, answer.json<Json>()["param"]];
async function opened(merchantId: string, token?: string): Promise<Json> {
  const answer = await get(`/v1/studio/shops/${merchantId}`, token);
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json<Json>();
}
const verificationOf = (at: Shop) => at.merchant["verification"] as Json;

/** Studio's decision on a verification sent once, and the verification it answers. */
async function decided(at: Shop, payload: Json): Promise<Json> {
  const path = `/v1/studio/verifications/${String(verificationOf(at)["id"])}/decisions`;
  const headers = { "if-match": '"2"', "idempotency-key": randomUUID() };
  const answer = await call(kit, "POST", path, admin.access, { payload, headers });
  expect(answer.statusCode, answer.body).toBe(201);
  return answer.json<Json>();
}

/** A shop whose verification waits for Studio, sent now. */
async function waiting(zoneId: string, name: string): Promise<Shop> {
  const at = await shop(kit, zoneId, [category], { business_name: name });
  await withPhoto(kit, at);
  const sent = await submit(kit, at.owner.access, at.merchantId);
  if (sent.statusCode !== 201) throw new Error(`shops: submitting answered ${sent.body}`);
  kit.clock.advance(60_000);
  return at;
}

describe("who may", () => {
  it("is Studio's admin and support: finance and an app session FORBIDDEN, a guest UNAUTHENTICATED, whatever the id", async () => {
    const place = await town();
    const at = await shop(kit, place.zone.id, [category]);
    const paths = ["/v1/studio/shops"];
    for (const [merchant, branch] of [
      [at.merchantId, at.branchId],
      [uid("mer"), uid("brn")],
    ] as const)
      paths.push(`/v1/studio/shops/${merchant}`, `/v1/studio/branches/${branch}/products`);
    for (const path of paths) {
      for (const [who, token, status, code] of [
        ["finance", finance.access, 403, "FORBIDDEN"],
        ["its owner", at.owner.access, 403, "FORBIDDEN"],
        ["a buyer", (await buyer(kit)).access, 403, "FORBIDDEN"],
        ["a guest", undefined, 401, "UNAUTHENTICATED"],
      ] as const) {
        const answer = await call(kit, "GET", path, token);
        expect([answer.statusCode, answer.json<Json>()["code"]], `${path} as ${who}`).toEqual([status, code]);
      }
    }
    // Admin and support read the same, and neither learns more of a missing one than that it's missing.
    for (const token of [admin.access, support.access]) {
      expect(ids(await found({ q: at.merchantId }, token))).toEqual([at.merchantId]);
      expect((await opened(at.merchantId, token))["id"]).toBe(at.merchantId);
      expect((await get(`/v1/studio/branches/${at.branchId}/products`, token)).statusCode).toBe(200);
      for (const path of paths.slice(-2)) expect((await get(path, token)).statusCode, path).toBe(404);
    }
  });
});

describe("the list (listStudioShops)", () => {
  it("finds shops by the words of their names, accents aside, in French order, with their branches, places and verification", async () => {
    const { tag, locality, zone, other } = await town();
    const [electronique, issa, awa] = [`Wend Électronique ${tag}`, `Boutique Issa ${tag}`, `Maison Awa ${tag}`];
    const wend = await shop(kit, zone.id, [category], { business_name: electronique });
    await shop(kit, zone.id, [category], { business_name: issa });
    await shop(kit, zone.id, [category], { business_name: awa });
    const annexe = await addBranch(kit, wend, other.id, "Annexe");
    const all = await found({ q: tag });
    expect(names(all)).toEqual([issa, awa, electronique]);
    expect(all).not.toHaveProperty("next_cursor");
    expect(all.server_time).toBe(new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString());
    const electro = await found({ q: `ELECTRO ${tag}` });
    expect(electro.items).toEqual([
      {
        id: wend.merchantId,
        business_name: electronique,
        branches: [
          { id: annexe, merchant_id: wend.merchantId, name: "Annexe", zone: { id: other.id, name: other.name } },
          {
            id: wend.branchId,
            merchant_id: wend.merchantId,
            name: "Maison Awa",
            zone: { id: zone.id, name: zone.name },
          },
        ],
        localities: [{ id: locality.id, name: expect.any(String) as string }],
        verification: { id: verificationOf(wend)["id"], status: "draft" },
        updated_at: expect.any(String) as string,
      },
    ]);
    // A word must start a word of the name: "lectro" starts none.
    expect((await found({ q: `lectro ${tag}` })).items).toEqual([]);
    const page = await found({ q: tag, limit: 2 });
    expect(names(page)).toEqual([issa, awa]);
    expect(names(await found({ q: tag, limit: 2, cursor: String(page.next_cursor) }))).toEqual([electronique]);
    // Nothing but punctuation has no word to find: nothing matches it, as in the catalog's search.
    for (const q of ["!!!", "—", " - "]) expect((await found({ q })).items, q).toEqual([]);
  });

  it("finds a shop by a branch's name, and by its own or a branch's whole id alone", async () => {
    const { tag, zone } = await town();
    const at = await shop(kit, zone.id, [category], { business_name: `Awa Commerce ${tag}` });
    const kiosk = await addBranch(kit, at, zone.id, `Kiosque du Marché ${tag}`);
    const neighbour = await shop(kit, zone.id, [category], { business_name: `Issa ${tag}` });
    expect(ids(await found({ q: `marche ${tag}` }))).toEqual([at.merchantId]);
    // Every word is asked of the shop: one from its name and one from a branch's name are both its own.
    expect(ids(await found({ q: `commerce kiosque ${tag}` }))).toEqual([at.merchantId]);
    expect(ids(await found({ q: `issa kiosque ${tag}` }))).toEqual([]);
    for (const id of [at.merchantId, kiosk, ` ${at.branchId} `])
      expect(ids(await found({ q: id })), id).toEqual([at.merchantId]);
    expect(ids(await found({ q: neighbour.branchId }))).toEqual([neighbour.merchantId]);
    // A part of an id, or an id with another word, finds nothing.
    for (const q of [at.merchantId.slice(0, -1), kiosk.slice(0, -1), `${kiosk} ${tag}`])
      expect(ids(await found({ q })), q).toEqual([]);
  });

  it("keeps the shops with a branch in the locality and the zone asked, and those of a status", async () => {
    const tag = label();
    const [here, there] = [await town(tag), await town(tag)];
    const both = await shop(kit, here.zone.id, [category], { business_name: `Alpha ${tag}` });
    await addBranch(kit, both, there.other.id, `Alpha ${tag}`);
    const one = await shop(kit, here.other.id, [category], { business_name: `Bêta ${tag}` });
    await verify(kit, one.merchantId, "approved", ["answer_requests"]);
    const of = async (query: Record<string, string>) => ids(await found({ q: tag, ...query }));
    expect(await of({ locality_id: here.locality.id })).toEqual([both.merchantId, one.merchantId]);
    expect(await of({ locality_id: there.locality.id })).toEqual([both.merchantId]);
    expect(await of({ zone_id: here.other.id })).toEqual([one.merchantId]);
    // One branch in both, never one in each.
    expect(await of({ locality_id: here.locality.id, zone_id: here.zone.id })).toEqual([both.merchantId]);
    expect(await of({ locality_id: here.locality.id, zone_id: there.other.id })).toEqual([]);
    expect(await of({ zone_id: uid("zon") })).toEqual([]);
    expect(await of({ status: "approved" })).toEqual([one.merchantId]);
    expect(await of({ status: "draft" })).toEqual([both.merchantId]);
    expect(await of({ status: "draft", zone_id: here.other.id })).toEqual([]);
    // Both localities of a shop in two, by name whichever was opened first.
    const [listed_] = (await found({ q: both.merchantId })).items;
    const places_ = listed_?.["localities"] as { id: string; name: string }[];
    expect(new Set(places_.map(({ id }) => id))).toEqual(new Set([here.locality.id, there.locality.id]));
    await kit.sql`UPDATE app.locality SET name = ${`Épinay ${tag}`} WHERE id = ${places_[0]?.id ?? ""}`;
    await kit.sql`UPDATE app.locality SET name = ${`Fada ${tag}`} WHERE id = ${places_[1]?.id ?? ""}`;
    const named = async () =>
      ((await found({ q: both.merchantId })).items[0]?.["localities"] as { name: string }[]).map(({ name }) => name);
    expect(await named()).toEqual([`Épinay ${tag}`, `Fada ${tag}`]);
    await kit.sql`UPDATE app.locality SET name = ${`Garango ${tag}`} WHERE id = ${places_[0]?.id ?? ""}`;
    expect(await named()).toEqual([`Fada ${tag}`, `Garango ${tag}`]);
  });

  it("orders names as French does, and keeps its place when a shop is renamed between two pages", async () => {
    const { tag, zone } = await town();
    // By bytes, « Épicerie » would come after « Zoé » and « boutique » after « Fanta ».
    const inFrench = ["boutique", "Épicerie", "Fanta", "Zoé"].map((name) => `${name} ${tag}`);
    const made = new Map<string, Shop>();
    for (const name of [...inFrench].reverse())
      made.set(name, await shop(kit, zone.id, [category], { business_name: name }));
    const pages = async (between: (seen: number) => Promise<void> = () => Promise.resolve()) => {
      const seen: unknown[] = [];
      let cursor: string | undefined;
      do {
        const page = await found({ q: tag, limit: 1, ...(cursor === undefined ? {} : { cursor }) });
        seen.push(...ids(page));
        cursor = page.next_cursor;
        await between(seen.length);
      } while (cursor !== undefined && seen.length < 10);
      return seen;
    };
    const expected = inFrench.map((name) => made.get(name)?.merchantId);
    expect(await pages()).toEqual(expected);
    // Its first page read, the first shop takes a name that comes last: the others still follow.
    const first = expected[0] ?? "";
    const renamed = await pages(async (seen) => {
      if (seen === 1) await kit.sql`UPDATE app.merchant SET business_name = ${`Zut ${tag}`} WHERE id = ${first}`;
    });
    expect(renamed).toEqual([...expected, first]);
  });

  it("pages after a name as long as names can be", async () => {
    const { tag, zone } = await town();
    const long = `${tag} ${"𠮷".repeat(79 - tag.length)}`;
    const at = await shop(kit, zone.id, [category], { business_name: long });
    const next = await shop(kit, zone.id, [category], { business_name: long });
    const page = await found({ q: tag, limit: 1 });
    expect(String(page.next_cursor).length).toBeLessThanOrEqual(512);
    const rest = await found({ q: tag, limit: 1, cursor: String(page.next_cursor) });
    expect(new Set([...ids(page), ...ids(rest)])).toEqual(new Set([at.merchantId, next.merchantId]));
  });

  it("lists those waiting for Studio oldest submission first, each once, page by page", async () => {
    const { tag, zone } = await town();
    // Sent in the reverse of their names' order.
    const zeta = await waiting(zone.id, `Zêta ${tag}`);
    const mu = await waiting(zone.id, `Mu ${tag}`);
    const alpha = await waiting(zone.id, `Alpha ${tag}`);
    const inOrder = [zeta.merchantId, mu.merchantId, alpha.merchantId];
    const query = { q: tag, status: "submitted" };
    const all = await found(query);
    expect(ids(all)).toEqual(inOrder);
    // Each as its own verification says it, sent when its history says.
    const sent = await Promise.all(
      [zeta, mu, alpha].map(async (at) => {
        const id = String(verificationOf(at)["id"]);
        const file = (await get(`/v1/studio/verifications/${id}`)).json<{ history: { at: string }[] }>();
        return { id, status: "submitted", submitted_at: file.history.at(-1)?.at };
      }),
    );
    expect(all.items.map((item) => item["verification"])).toEqual(sent);
    expect(ids(await found({ q: tag }))).toEqual([...inOrder].reverse());

    // Decided between two pages, the first moves out of the list and never the place it held.
    const first = await found({ ...query, limit: 1 });
    expect(ids(first)).toEqual([zeta.merchantId]);
    await decided(zeta, { decision: "approve", permitted_activities: ["answer_requests"] });
    const second = await found({ ...query, limit: 1, cursor: String(first.next_cursor) });
    expect(ids(second)).toEqual([mu.merchantId]);
    expect(ids(await found({ ...query, limit: 1, cursor: String(second.next_cursor) }))).toEqual([alpha.merchantId]);

    // A cursor of the other order names no place in this one, and neither does Studio's own decision.
    const byName = await found({ q: tag, limit: 1 });
    const [decision] = await kit.sql<{ id: string }[]>`
      SELECT id FROM app.verification_event
      WHERE verification_id = ${String(verificationOf(zeta)["id"])} AND by_party = 'studio'`;
    if (decision === undefined) throw new Error("shops: no decision");
    for (const cursor of [
      String(byName.next_cursor),
      `1.${String(first.next_cursor).slice(2)}`,
      `0.${decision.id}`,
      `0.${String(verificationOf(zeta)["id"])}`,
      `0.${uid("vev")}`,
      uid("vev"),
      "0.",
      `0.${"a".repeat(500)}`,
      `0.${decision.id}\u0000`,
      "x",
    ])
      expect(refused(await list({ ...query, cursor })), cursor).toEqual([422, "cursor"]);
    const named = (name: string, id: string) => `n.${Buffer.from(name).toString("base64url")}.${id}`;
    for (const cursor of [
      String(first.next_cursor),
      uid("mer"),
      alpha.merchantId,
      "x",
      named("Alpha", uid("mer")),
      named("Al\u0000pha", alpha.merchantId),
    ])
      expect(refused(await list({ q: tag, cursor })), cursor).toEqual([422, "cursor"]);
  });

  it("shows a shop that sends its verification again between two pages once more, after those still waiting", async () => {
    const { tag, zone } = await town();
    const ended = await waiting(zone.id, `Alpha ${tag}`);
    const next = await waiting(zone.id, `Bravo ${tag}`);
    const query = { q: tag, status: "submitted" };
    const first = await found({ ...query, limit: 1 });
    expect(ids(first)).toEqual([ended.merchantId]);
    await decided(ended, {
      decision: "request_information",
      requested_items: ["branch_hours"],
      reason: "Ajoutez vos horaires.",
    });
    kit.clock.advance(60_000);
    expect((await submit(kit, ended.owner.access, ended.merchantId)).statusCode).toBe(201);
    const rest = await found({ ...query, cursor: String(first.next_cursor) });
    expect(ids(rest)).toEqual([next.merchantId, ended.merchantId]);
    expect(rest).not.toHaveProperty("next_cursor");
  });

  it("pages shops of the same name by id, each once", async () => {
    const { zone, tag } = await town();
    const name = `Quincaillerie ${tag}`;
    const made: string[] = [];
    for (let i = 0; i < 3; i += 1)
      made.push((await shop(kit, zone.id, [category], { business_name: name })).merchantId);
    // In the database's order of ids, which breaks the tie.
    const order = await kit.sql<{ id: string }[]>`SELECT id FROM app.merchant WHERE id = ANY(${made}) ORDER BY id`;
    const seen: unknown[] = [];
    let cursor: string | undefined;
    do {
      const page = await found({ q: name, limit: 1, ...(cursor === undefined ? {} : { cursor }) });
      seen.push(...ids(page));
      cursor = page.next_cursor;
    } while (cursor !== undefined && seen.length < 10);
    expect(seen).toEqual(order.map((row) => row.id));
  });

  it("says when a shop last changed: itself, a branch or its verification", async () => {
    const { zone } = await town();
    const at = await shop(kit, zone.id, [category]);
    const updated = async () => (await found({ q: at.merchantId })).items[0]?.["updated_at"] as string;
    const made = await updated();
    kit.clock.advance(60_000);
    await withPhoto(kit, at);
    const pictured = await updated();
    expect(Date.parse(pictured) - Date.parse(made)).toBeGreaterThanOrEqual(60_000);
    kit.clock.advance(60_000);
    expect((await submit(kit, at.owner.access, at.merchantId)).statusCode).toBe(201);
    const sent = await updated();
    expect(Date.parse(sent) - Date.parse(pictured)).toBeGreaterThanOrEqual(60_000);
    kit.clock.advance(60_000);
    await addBranch(kit, at, zone.id, "Annexe");
    const branched = await updated();
    expect(Date.parse(branched) - Date.parse(sent)).toBeGreaterThanOrEqual(60_000);
    expect((await opened(at.merchantId))["updated_at"]).toBe(branched);
  });
});

describe("a shop's page (getStudioShop)", () => {
  it("gives its details, its verification and each branch by name, a public page only once guests can open it", async () => {
    const { zone, other, tag } = await town();
    const at = await waiting(zone.id, `Awa Commerce ${tag}`);
    const before = await opened(at.merchantId);
    expect(before).toEqual({
      id: at.merchantId,
      business_name: `Awa Commerce ${tag}`,
      business_phone_suffix: "56",
      category_ids: [category],
      created_at: at.merchant["created_at"],
      updated_at: expect.any(String) as string,
      owner: { phone_suffix: at.owner.phone.slice(-2) },
      verification: {
        id: verificationOf(at)["id"],
        status: "submitted",
        submitted_at: expect.any(String) as string,
        permitted_activities: [],
        requested_items: [],
        campaign_eligibility: at.merchant["campaign_eligibility"],
      },
      branches: [
        {
          branch: {
            ...(await kit.get(`/v1/branches/${at.branchId}`, at.owner.access)).json<Json>(),
            photos: [{ id: expect.any(String) as string, url: expect.any(String) as string, width: 1200, height: 900 }],
          },
          published: false,
          products: { active: 0, paused: 0 },
          team: [],
        },
      ],
      server_time: expect.any(String) as string,
    });

    // Approved by Studio, then a second branch, added since: guests can't open that one until its own check is approved (FQ146).
    await decided(at, { decision: "approve", permitted_activities: ["answer_requests"] });
    kit.clock.advance(60_000);
    const annexe = await addBranch(kit, at, other.id, "Annexe");
    const branchesOf = async () => (await opened(at.merchantId))["branches"] as Json[];
    const [first, second] = await branchesOf();
    expect((first?.["branch"] as Json)["id"]).toBe(annexe);
    const preview = async (id: string) =>
      (await kit.get(`/v1/branches/${id}/storefront-preview`, at.owner.access)).json<{
        storefront: Json;
        published: boolean;
      }>();
    expect(first?.["published"]).toBe((await preview(annexe)).published);
    expect(first?.["published"]).toBe(false);
    for (const field of ["public_id", "standing"]) expect(first).not.toHaveProperty(field);
    const { storefront, published } = await preview(at.branchId);
    expect(published).toBe(true);
    expect(second).toMatchObject({ published: true, public_id: storefront["public_id"], standing: "verified" });
    // The id Studio links is the one guests open.
    expect((await call(kit, "GET", `/v1/storefronts/${String(second?.["public_id"])}`, undefined)).statusCode).toBe(
      200,
    );
    // Restricted by Studio, it stays open and says so.
    await verify(kit, at.merchantId, "restricted", ["answer_requests"]);
    expect((await branchesOf())[1]).toMatchObject({ published: true, standing: "restricted" });
    // A closed zone leaves the page open to guests, saying so.
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${zone.id}`;
    expect((await branchesOf())[1]).toMatchObject({ published: true, standing: "closed" });
  });

  it("says what Studio still waits for from the shop", async () => {
    const { zone } = await town();
    const at = await waiting(zone.id, "Awa Commerce");
    const dossier = await decided(at, {
      decision: "request_information",
      requested_items: ["branch_photo", "identity_document"],
      reason: "Façade peu visible.",
    });
    expect((await opened(at.merchantId))["verification"]).toMatchObject({
      status: "needs_information",
      requested_items: dossier["requested_items"],
    });
  });

  it("shows each branch's team by role, masked: those with access now, then those invited, never a name", async () => {
    const { zone } = await town();
    const at = await shop(kit, zone.id, [category]);
    const annexe = await addBranch(kit, at, zone.id, "Annexe");
    await verify(kit, at.merchantId, "approved", ["answer_requests"]);
    const cashier = await staff(kit, at.merchantId, at.branchId, "cashier", { endsAt: "2027-01-31T18:00:00Z" });
    const manager = await staff(kit, at.merchantId, at.branchId, "manager", { startsAt: "2026-12-01T09:00:00Z" });
    const named = `Sentinelle ${word("n")}`;
    await kit.sql`UPDATE app.app_user SET display_name = ${named} WHERE id IN (${cashier.id}, ${at.owner.id})`;
    // Not there: one revoked, one whose time is over, one whose time hasn't come.
    await staff(kit, at.merchantId, at.branchId, "sales_clerk", { revokedAt: "2026-12-01T10:00:00Z" });
    await staff(kit, at.merchantId, at.branchId, "finance", { endsAt: "2026-12-01T10:00:00Z" });
    await staff(kit, at.merchantId, at.branchId, "finance", { startsAt: "2027-06-01T08:00:00Z" });
    const invite = async (branch: string) => {
      const invitee = listed(kit, kit.number());
      const made = await call(kit, "POST", `/v1/merchants/${at.merchantId}/staff-grants`, at.owner.access, {
        payload: { phone: invitee, role: "sales_clerk", branch_id: branch },
        headers: { "idempotency-key": randomUUID() },
      });
      expect(made.statusCode, made.body).toBe(201);
      return { phone: invitee, id: made.json<Json>()["id"] as string };
    };
    const invited = await invite(annexe);
    // Invited at the first branch too, so after the two who joined it before; one more there took back.
    const beside = await invite(at.branchId);
    const withdrawn = await invite(at.branchId);
    const gone = await kit.sql`UPDATE app.staff_invitation SET revoked_at = created_at WHERE id = ${withdrawn.id}`;
    expect(gone.count).toBe(1);
    const answer = await get(`/v1/studio/shops/${at.merchantId}`, support.access);
    for (const secret of [named, cashier.phone, manager.phone, invited.phone, at.owner.phone, cashier.id, at.owner.id])
      expect(answer.body.includes(secret.replace("+", "")), secret).toBe(false);
    const record = answer.json<Json>();
    const [away, main] = record["branches"] as { team: Json[] }[];
    expect(main?.team).toEqual([
      {
        grant_id: expect.any(String) as string,
        role: "manager",
        capabilities: expect.arrayContaining(["answer_requests", "manage_branches"]) as string[],
        status: "active",
        phone_suffix: manager.phone.slice(-2),
      },
      {
        grant_id: expect.any(String) as string,
        role: "cashier",
        capabilities: ["confirm_pickups"],
        status: "active",
        phone_suffix: cashier.phone.slice(-2),
        expires_at: "2027-01-31T18:00:00.000Z",
      },
      {
        grant_id: beside.id,
        role: "sales_clerk",
        capabilities: ["answer_requests", "confirm_prices"],
        status: "invited",
        phone_suffix: beside.phone.slice(-2),
      },
    ]);
    expect(away?.team).toEqual([
      {
        grant_id: invited.id,
        role: "sales_clerk",
        capabilities: ["answer_requests", "confirm_prices"],
        status: "invited",
        phone_suffix: invited.phone.slice(-2),
      },
    ]);
    // The owner has every branch, so they're said once, by their number's last digits.
    expect(record["owner"]).toEqual({ phone_suffix: at.owner.phone.slice(-2) });
  });
});

describe("a branch's products (listStudioBranchProducts)", () => {
  it("lists them as the shop's staff read them, by state, page by page, and counts them on the shop's page", async () => {
    const { zone, tag } = await town();
    const at = await shop(kit, zone.id, [category]);
    const annexe = await addBranch(kit, at, zone.id, "Annexe");
    await verify(kit, at.merchantId, "approved", ["answer_requests"]);
    const family = (await catalog.family(category, `Téléviseur ${word("t")} ${tag}`))["id"] as string;
    const variants: string[] = [];
    for (const title of ["Alpha", "Bêta", "Gamma", "Delta"])
      variants.push((await catalog.variant(family, `${title} ${word("v")} ${tag}`))["id"] as string);
    const registered = await call(kit, "POST", `/v1/branches/${at.branchId}/products`, at.owner.access, {
      payload: { selections: variants.map((variant_id) => ({ variant_id, condition: "new" })), confirmed: true },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(registered.statusCode, registered.body).toBe(201);
    const [alpha, beta, gamma] = registered
      .json<{ results: { registration: Json }[] }>()
      .results.map(({ registration }) => registration);
    const changes = [
      { action: "pause", registration_id: alpha?.["id"], expected_version: 1 },
      { action: "remove", registration_id: beta?.["id"], expected_version: 1 },
      { action: "set_availability", registration_id: gamma?.["id"], expected_version: 1, availability: "unavailable" },
    ];
    const changed = await call(kit, "POST", `/v1/branches/${at.branchId}/product-changes`, at.owner.access, {
      payload: { changes, confirmed: true },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(changed.statusCode, changed.body).toBe(201);
    const counted = await call(kit, "POST", `/v1/branches/${at.branchId}/stock-movements`, at.owner.access, {
      payload: { reason: "received", variant_id: variants[3], quantity: 3 },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(counted.statusCode, counted.body).toBe(201);

    const forStudio = async (query = "", branch = at.branchId) => {
      const answer = await get(`/v1/studio/branches/${branch}/products${query}`, support.access);
      expect(answer.statusCode, answer.body).toBe(200);
      return answer.json<Page>();
    };
    /** The staff's own list, less what only they read there: the prices and the counts (ADR-090), and when. */
    const forStaff = async (query = "") => {
      const page = (await kit.get(`/v1/branches/${at.branchId}/products${query}`, at.owner.access)).json<Page & Json>();
      const theirs = new Set(["prices_hidden_reason", "server_time", "price", "stock"]);
      const less = (from: Json) => Object.fromEntries(Object.entries(from).filter(([name]) => !theirs.has(name)));
      return { ...less(page), items: page.items.map(less) };
    };
    const theirs = (await kit.get(`/v1/branches/${at.branchId}/products`, at.owner.access)).json<Page>().items;
    expect(theirs.filter((item) => "stock" in item)).toHaveLength(1);
    for (const item of (await forStudio()).items)
      for (const field of ["price", "stock"]) expect(item).not.toHaveProperty(field);
    for (const query of ["", "?state=active", "?state=paused", "?state=removed", "?limit=2"])
      expect(await forStudio(query), query).toEqual(await forStaff(query));
    const page = await forStudio("?limit=2");
    expect(page.items).toHaveLength(2);
    expect(await forStudio(`?limit=2&cursor=${String(page.next_cursor)}`)).toEqual(
      await forStaff(`?limit=2&cursor=${String(page.next_cursor)}`),
    );
    // A filter only the staff's own list has says nothing here.
    for (const availability of ["unavailable", "nonsense"])
      expect(await forStudio(`?availability=${availability}`), availability).toEqual(await forStudio());
    // Two active, one said unavailable among them, and one paused; the removed one counts nowhere.
    const [away, main] = (await opened(at.merchantId))["branches"] as Json[];
    expect([main?.["products"], away?.["products"]]).toEqual([
      { active: 2, paused: 1 },
      { active: 0, paused: 0 },
    ]);
    // Another branch's cursor names nothing here.
    expect((await forStudio("", annexe)).items).toEqual([]);
    expect(refused(await get(`/v1/studio/branches/${annexe}/products?cursor=${String(page.next_cursor)}`))).toEqual([
      422,
      "cursor",
    ]);
  });
});
