// The simulated partner's own pages (db/dev/simulated_pages.sql; services/api/src/money/simulated-page.ts; B18; T13, T34,
// T35, T44; docs/plans/stage-6-partner-page.md): a payment for a place moves nothing before someone answers its page, the
// page ends with the place's time, and one answer counts. What the page shows a phone, and what it never does.
import { createHash, randomBytes } from "node:crypto";
import {
  fakeClock,
  type Heard,
  type Movement,
  type OutcomeName,
  PartnerReferenceReused,
  PartnerUnreachable,
  type SimulatedPartner,
  simulatedAdapter,
  simulatedPartner,
  simulatedPlays,
} from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql, asPool, rolledBack, sqlState } from "../database.ts";
import { makeKit } from "../identity/kit.ts";
import { newReference } from "./partner-suite.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const SHOP = "SIM-BTQ-KORAA0001";
const HOME = "https://partner.example";
const PATH = "/simulation/paiement";

beforeAll(() => newBooks(sql));
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

function world(start = "2027-01-04T08:00:00Z", pages: string | undefined = HOME, pool = sql) {
  const clock = fakeClock(start);
  const signingKey = randomBytes(32);
  const partner = simulatedPartner({ sql: pool, clock, signingKey, pages });
  const adapter = simulatedAdapter(partner, signingKey);
  const now = () => clock.peek().epochMicroseconds;
  /** What it told our route of `reference`, each message's status in turn. */
  const told = async (reference: string) => {
    const said: string[] = [];
    await partner.sendDue((delivery) => {
      const event = adapter.readEvent(delivery, now());
      if (typeof event === "string") throw new Error(`refused for its ${event}`);
      if ((event.movement ?? event.about)?.reference === reference) said.push(event.movement?.status ?? "bare");
      return Promise.resolve(true);
    }, 100);
    return said;
  };
  return {
    ...{ clock, partner, adapter, now, told },
    plays: simulatedPlays({ sql: pool, clock }),
    /** Asks for a payment to be made within five minutes, or as long as `ms` says. */
    ask: (reference: string, amount = 3_000, ms = 5 * MINUTE) =>
      adapter.startCollection({
        ...{ reference, amount, merchant: SHOP },
        place: { network: "reseau_a", until: now() + BigInt(ms) * 1_000n },
      }),
  };
}
type World = ReturnType<typeof world>;

const one = ({ movements }: Heard): Movement => {
  const [movement] = movements;
  if (movement === undefined || movements.length > 1) throw new Error(`${String(movements.length)} movements`);
  return movement;
};
const tokenOf = ({ page }: Heard): string => {
  const token = page?.slice(`${HOME}${PATH}/`.length) ?? "";
  if (page !== `${HOME}${PATH}/${token}` || !/^[A-Za-z0-9_-]{43}$/u.test(token)) throw new Error("no page");
  return token;
};
/** A page made for a payment nobody has answered, its outcome decided beforehand when `outcome` says so. */
async function asked(w: World, outcome?: OutcomeName) {
  const reference = newReference();
  if (outcome !== undefined) await w.plays.play("collection", reference, outcome);
  const heard = await w.ask(reference);
  return { reference, token: tokenOf(heard), theirs: one(heard).providerReference };
}
const movedOf = (reference: string) => sql`SELECT 1 FROM app.simulated_movement WHERE reference = ${reference}`;

describe("a payment for a place", () => {
  it("is in progress on a page of its own, and moves nothing by itself", async () => {
    const w = world();
    const { reference, token } = await asked(w);
    for (const wait of [0, MINUTE, 3 * MINUTE + 59_999]) {
      w.clock.advance(wait);
      const heard = await w.adapter.lookupCollection(reference);
      expect(tokenOf(heard)).toBe(token);
      expect(one(heard)).toMatchObject({ status: "pending", amount: 3_000, merchant: SHOP, effectiveAt: null });
    }
    expect(await w.told(reference)).toEqual([]);
    expect(await movedOf(reference)).toHaveLength(0);
  });

  it("ends with the place's time, and then nothing was taken (T35; FQ21)", async () => {
    const w = world();
    const { reference, token, theirs } = await asked(w);
    const end = w.now() + BigInt(5 * MINUTE) * 1_000n;
    w.clock.advance(5 * MINUTE);
    const heard = await w.adapter.lookupCollection(reference);
    expect(heard).not.toHaveProperty("page");
    expect(one(heard)).toMatchObject({ status: "failed", effectiveAt: end, providerReference: theirs });
    // Nobody can pay there any more, nor refuse.
    for (const answer of ["paid", "refused"] as const)
      expect(await w.partner.decide(token, answer)).toMatchObject({ state: "over" });
    w.clock.advance(3 * 24 * 60 * MINUTE);
    expect(one(await w.adapter.lookupCollection(reference))).toMatchObject({ status: "failed", effectiveAt: end });
    expect(await w.told(reference)).toEqual([]);
    expect((await w.adapter.statement("2027-01-04"))?.lines.map((line) => line.reference)).not.toContain(reference);
  });

  it("is paid once, as the same movement, and its page is gone from then on", async () => {
    const w = world();
    const { reference, token, theirs } = await asked(w);
    w.clock.advance(4 * MINUTE + 59_999);
    expect(await w.partner.decide(token, "paid")).toMatchObject({ state: "paid", amount: 3_000 });
    const soon = await w.adapter.lookupCollection(reference);
    expect(soon).not.toHaveProperty("page");
    expect(one(soon)).toMatchObject({ status: "pending", providerReference: theirs });
    // Pressed again, or refused after: what was answered stands.
    for (const answer of ["paid", "refused"] as const)
      expect(await w.partner.decide(token, answer)).toMatchObject({ state: "paid" });
    w.clock.advance(20 * SECOND);
    expect(one(await w.adapter.lookupCollection(reference))).toMatchObject({
      ...{ status: "confirmed", amount: 3_000, providerReference: theirs, effectiveAt: w.now() },
    });
    expect(await w.told(reference)).toEqual(["confirmed"]);
    expect(await movedOf(reference)).toHaveLength(1);
  });

  it("is refused at once, and nothing was taken", async () => {
    const w = world();
    const { reference, token, theirs } = await asked(w);
    w.clock.advance(MINUTE);
    expect(await w.partner.decide(token, "refused")).toMatchObject({ state: "refused" });
    expect(one(await w.adapter.lookupCollection(reference))).toMatchObject({
      ...{ status: "failed", providerReference: theirs, effectiveAt: w.now() },
    });
    expect(await w.told(reference)).toEqual(["failed"]);
    expect(await w.partner.decide(token, "paid")).toMatchObject({ state: "refused" });
    expect(await movedOf(reference)).toHaveLength(1);
  });

  it("comes to whatever was decided beforehand, once it's paid (F03, F04, F05, F13)", async () => {
    const ends: Partial<Record<OutcomeName, readonly (string | number)[][]>> = {
      success: [["confirmed", 3_000]],
      refused: [["failed", 3_000]],
      late_success: [["confirmed", 3_000]],
      wrong_amount: [["confirmed", 2_500]],
      debited_twice: [
        ["confirmed", 3_000],
        ["confirmed", 3_000],
      ],
      unmapped_code: [["unknown", 3_000]],
      message_twice: [["confirmed", 3_000]],
      messages_disagree: [["confirmed", 3_000]],
      no_message: [["confirmed", 3_000]],
    };
    for (const [name, expected] of Object.entries(ends)) {
      const w = world();
      const { reference, token, theirs } = await asked(w, name as OutcomeName);
      await w.partner.decide(token, "paid");
      w.clock.advance(60 * MINUTE);
      const { movements } = await w.adapter.lookupCollection(reference);
      expect(
        movements.map(({ status, amount }) => [status, amount]),
        name,
      ).toEqual(expected);
      expect(movements[0]?.providerReference, name).toBe(theirs);
    }
  });

  it("whose answer was lost, or that it's silent about, takes nothing either", async () => {
    const w = world();
    const [lost, silent, declined] = [newReference(), newReference(), newReference()];
    await w.plays.play("collection", lost, "never_received");
    await w.plays.play("collection", silent, "silent_then_success");
    await w.plays.play("collection", declined, "declined");
    await expect(w.ask(lost)).rejects.toThrow(PartnerUnreachable);
    expect(await w.adapter.lookupCollection(lost)).toMatchObject({ movements: [] });
    await expect(w.ask(silent)).rejects.toThrow(PartnerUnreachable);
    w.clock.advance(15 * MINUTE - 1);
    await expect(w.adapter.lookupCollection(silent)).rejects.toThrow(PartnerUnreachable);
    w.clock.advance(1);
    expect(one(await w.adapter.lookupCollection(silent)).status).toBe("failed");
    const heard = await w.ask(declined);
    expect(heard).toMatchObject({ movements: [], declined: "NOT_ACCEPTED" });
    expect(heard).not.toHaveProperty("page");
  });

  it("is one instruction: the same again finds its page, and another end, network or sum is refused (T41)", async () => {
    const w = world();
    const reference = newReference();
    const token = tokenOf(await w.ask(reference));
    expect(tokenOf(await w.ask(reference))).toBe(token);
    await expect(w.ask(reference, 3_000, 4 * MINUTE)).rejects.toThrow(PartnerReferenceReused);
    await expect(w.ask(reference, 3_001)).rejects.toThrow(PartnerReferenceReused);
    await expect(w.adapter.startCollection({ reference, amount: 3_000, merchant: SHOP })).rejects.toThrow(
      PartnerReferenceReused,
    );
    const place = { network: "reseau_b", until: w.now() + 1_000_000n };
    await expect(
      w.adapter.startCollection({ reference: newReference(), amount: 3_000, merchant: SHOP, place }),
    ).rejects.toThrow("it takes no payment from that network");
    expect(await sql`SELECT 1 FROM app.simulated_page WHERE reference = ${reference}`).toHaveLength(1);
  });

  it("that arrives once its time is over is turned down", async () => {
    const w = world();
    for (const ms of [0, -1]) {
      const reference = newReference();
      expect(await w.ask(reference, 3_000, ms)).toMatchObject({ movements: [], declined: "NOT_ACCEPTED" });
      expect(await w.adapter.lookupCollection(reference)).toMatchObject({ movements: [] });
    }
  });

  it("goes as any other where the server has no address a phone can open", async () => {
    const w = world(undefined, undefined);
    const plain = simulatedPartner({ sql, clock: w.clock, signingKey: randomBytes(32) });
    const adapter = simulatedAdapter(plain, randomBytes(32));
    const reference = newReference();
    const place = { network: "reseau_a", until: w.now() + BigInt(5 * MINUTE) * 1_000n };
    expect(await adapter.startCollection({ reference, amount: 3_000, merchant: SHOP, place })).not.toHaveProperty(
      "page",
    );
    w.clock.advance(20 * SECOND);
    expect(one(await adapter.lookupCollection(reference)).status).toBe("confirmed");
  });

  it("counts one answer among many given at once, and says the same of it at its last instant", async () => {
    const w = world();
    const { reference, token } = await asked(w);
    const answers = await Promise.all(
      Array.from({ length: 8 }, (_, each) => w.partner.decide(token, each % 2 === 0 ? "paid" : "refused")),
    );
    expect(new Set(answers.map((page) => page?.state)).size).toBe(1);
    expect(await movedOf(reference)).toHaveLength(1);

    // An answer in hand, its hour read, while the page's time passes: whoever asks waits for it.
    const last = await asked(w);
    w.clock.advance(5 * MINUTE - 1);
    const [read, gate] = [Promise.withResolvers<null>(), Promise.withResolvers<null>()];
    const slow = {
      ...w.clock,
      sample: async (tx: Parameters<typeof w.clock.sample>[0]) => {
        const now = await w.clock.sample(tx);
        read.resolve(null);
        await gate.promise;
        return now;
      },
    };
    const deciding = simulatedPartner({ sql, clock: slow, signingKey: randomBytes(32) }).decide(last.token, "paid");
    await read.promise;
    w.clock.advance(1);
    const asking = w.adapter.lookupCollection(last.reference);
    const first = await Promise.race([
      asking.then(() => "answered"),
      new Promise((resolve) => setTimeout(resolve, 150, "waits")),
    ]);
    gate.resolve(null);
    expect(first).toBe("waits");
    expect(await deciding).toMatchObject({ state: "paid" });
    expect(one(await asking).status).toBe("pending");
  });
});

describe("the page's row", () => {
  it("is written once and answered once, and stays", async () => {
    const w = world();
    const { token } = await asked(w);
    const state = (change: string) =>
      rolledBack(sql, (tx) => sqlState(tx, (sp) => sp.unsafe(`${change} WHERE token = '${token}'`)));
    expect(await state(`UPDATE app.simulated_page SET amount_xof = 1`)).toBe("23000");
    expect(await state(`UPDATE app.simulated_page SET ends_at = ends_at + interval '1 minute'`)).toBe("23000");
    // An answer comes with its hour, before the end.
    expect(await state(`UPDATE app.simulated_page SET answer = 'paid', answered_at = ends_at`)).toBe("23514");
    expect(await state(`UPDATE app.simulated_page SET answer = 'paid'`)).toBe("23514");
    expect(await state(`DELETE FROM app.simulated_page`)).toBe("23000");
    await w.partner.decide(token, "refused");
    expect(await state(`UPDATE app.simulated_page SET answer = 'paid'`)).toBe("23000");
  });

  it("isn't missed by the other payments of books made before the partner had pages", async () => {
    await rolledBack(sql, async (tx) => {
      await tx`DROP TABLE app.simulated_page`;
      const w = world(undefined, HOME, asPool(tx));
      const reference = newReference();
      await w.adapter.startCollection({ reference, amount: 9_000, merchant: SHOP });
      w.clock.advance(MINUTE);
      expect(one(await w.adapter.lookupCollection(reference)).status).toBe("confirmed");
      expect(await w.partner.open("a".repeat(43))).toBeNull();
      expect(await w.partner.decide("a".repeat(43), "paid")).toBeNull();
    });
  });
});

describe("what a phone sees", () => {
  // The kit makes the server first, and the partner speaks from its clock.
  const served: { theirs?: SimulatedPartner } = {};
  const theirs = (): SimulatedPartner => {
    if (served.theirs === undefined) throw new Error("no partner yet");
    return served.theirs;
  };
  const kit = makeKit({
    partnerPages: { open: (token) => theirs().open(token), decide: (token, answer) => theirs().decide(token, answer) },
  });
  const signingKey = randomBytes(32);
  served.theirs = simulatedPartner({ sql, clock: kit.clock, signingKey, pages: HOME });
  const adapter = simulatedAdapter(served.theirs, signingKey);
  afterAll(() => kit.close());

  const shown = (text: string) =>
    text
      .replace(/<style>.*?<\/style>/su, "")
      .replace(/<[^>]+>/gu, " ")
      .replace(/&#(\d+);/gu, (_, code: string) => String.fromCodePoint(Number(code)))
      .replace(/[ \n]+/gu, " ");
  async function made(ms = 5 * MINUTE) {
    const reference = newReference();
    const until = kit.clock.peek().epochMicroseconds + BigInt(ms) * 1_000n;
    const heard = await adapter.startCollection({
      ...{ reference, amount: 3_000, merchant: SHOP, place: { network: "reseau_a", until } },
    });
    return { reference, address: `${PATH}/${tokenOf(heard)}` };
  }
  const get = (url: string) => kit.app.inject({ method: "GET", url });
  /** As a browser's form sends it: no field, and its media type. */
  const press = (url: string) =>
    kit.app.inject({
      method: "POST",
      url,
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "",
    });

  it("is a simulation first, the sum, the network, our reference and three ways out (T44)", async () => {
    const { reference, address } = await made();
    const answer = await get(address);
    expect(answer.statusCode).toBe(200);
    expect(answer.headers).toMatchObject({
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex, nofollow",
      "x-content-type-options": "nosniff",
    });
    expect(answer.headers["content-security-policy"]).toMatch(
      /^default-src 'none'; style-src 'sha256-[A-Za-z0-9+/]{43}='; form-action 'self'; base-uri 'none'; frame-ancestors 'none'$/u,
    );
    // The browser applies the page's one style only if it's the one named there.
    const style = createHash("sha256").update(/<style>([^<]*)<\/style>/u.exec(answer.body)?.[1] ?? "");
    expect(answer.headers["content-security-policy"]).toContain(`'sha256-${style.digest("base64")}'`);
    const text = shown(answer.body);
    expect(text).toMatch(/^\s*Simulation — aucun argent réel Simulation — aucun argent réel/u);
    expect(text).toContain("Montant 3\u202F000\u00A0F\u00A0CFA");
    expect(text).toContain(`Réseau Réseau A Référence ${reference}`);
    // The kit's day begins at 08:40.
    expect(text).toMatch(/Tu peux répondre jusqu’à 08:\d\d\. Payer Refuser Fermer sans répondre/u);
    // It runs nothing and loads nothing, and names no shop.
    expect(answer.body).not.toMatch(/<script|<img|<link|<iframe|\son[a-z]+=|https?:/iu);
    expect(answer.body).not.toContain(SHOP);
  });

  it("answers « Payer » and « Refuser » once, and reading the page again answers nothing", async () => {
    for (const [way, words] of [
      ["payer", "Tu as choisi de payer. Ferme cette page et reviens dans Mon Bro pour savoir où en est ton paiement."],
      ["refuser", "Tu as refusé de payer. Rien n’est débité."],
    ] as const) {
      const { reference, address } = await made();
      const answer = await press(`${address}/${way}`);
      expect([answer.statusCode, answer.headers["location"]]).toEqual([303, address]);
      for (const url of [address, address, `${address}/plus-tard`]) {
        const after = await get(url);
        expect(after.statusCode).toBe(200);
        expect(shown(after.body)).toContain(words);
        expect(after.body).not.toMatch(/<form|<button/u);
      }
      expect((await press(`${address}/payer`)).statusCode).toBe(303);
      expect(await movedOf(reference)).toHaveLength(1);
    }
  });

  it("« Fermer sans répondre » answers nothing, and leads back while there's time", async () => {
    const { reference, address } = await made();
    const closed = await get(`${address}/plus-tard`);
    expect(shown(closed.body)).toMatch(
      /Tu n’as pas répondu\. Rien n’est débité pour l’instant\. Ferme cette page, ou reviens payer avant \d\d:\d\d\. Revenir au paiement/u,
    );
    expect(closed.body).toContain(`href="${address}"`);
    expect(await movedOf(reference)).toHaveLength(0);
    kit.clock.advance(5 * MINUTE);
    for (const url of [address, `${address}/plus-tard`]) {
      const over = await get(url);
      expect(shown(over.body)).toContain("Le temps pour payer est passé. Rien n’est débité.");
      expect(over.body).not.toMatch(/<form|<button/u);
    }
    expect((await press(`${address}/payer`)).statusCode).toBe(303);
    expect(await movedOf(reference)).toHaveLength(0);
  });

  it("is missing for any other address, says no more, and keeps its token out of the log (T7, T57)", async () => {
    const { address } = await made();
    await get(address);
    const wrong = `${PATH}/${"A".repeat(43)}`;
    for (const url of [wrong, `${wrong}/plus-tard`, `${PATH}/x`, `${PATH}/${"é".repeat(8)}`]) {
      const answer = await get(encodeURI(url));
      expect(answer.statusCode, url).toBe(404);
      expect(shown(answer.body)).toContain("Cette page n’existe pas.");
    }
    for (const way of ["payer", "refuser"]) expect((await press(`${wrong}/${way}`)).statusCode).toBe(404);
    // Only its own ways in: no other method, and no other word.
    expect((await press(address)).statusCode).toBe(404);
    expect((await get(`${address}/payer`)).statusCode).toBe(404);
    const lines = kit.logs.join("\n");
    expect(lines).toContain(`"route":"${PATH}/:token"`);
    expect(lines).not.toContain(address.slice(PATH.length + 1));
  });

  it("isn't served by an API whose partner has none", async () => {
    const plain = makeKit();
    try {
      const answer = await plain.app.inject({ method: "GET", url: `${PATH}/${"a".repeat(43)}` });
      expect([answer.statusCode, answer.json<{ code: string }>().code]).toEqual([404, "NOT_FOUND"]);
    } finally {
      await plain.close();
    }
  });
});
