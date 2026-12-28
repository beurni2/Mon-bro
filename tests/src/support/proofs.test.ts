// Studio's proofs (createStudioProofUpload, getStudioProofUpload, addStudioCaseProofs; S07; spec §17, §32; T6, T7, T9, T14,
// T24, T54; FQ37, FQ40; docs/plans/stage-4-disputes.md section 9): an operator's own photo or PDF, checked as any upload,
// attached once to a case about money with a note, its file for finance and administration alone, each reading audited.
import { PLANTED_PDF, PLANTED_TEXTS, plantedJpeg } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { ask, people, readAs, refusal, type Json } from "../money/asks.ts";
import { acts, HOUR, inTurn, MINUTE, paid, trialOn, type PaymentWorld } from "../money/payment-world.ts";
import { OPENED, removeOrders } from "../money/orders.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { randomId } from "../random.ts";
import {
  casesPath,
  evidence,
  myCase,
  onlyCase,
  operator,
  report,
  resolution,
  send,
  shopOf,
  shopsCase,
  silentAbout,
  staff,
  studioCase,
  studioPath,
  studioStep,
  timeless,
} from "./money-cases.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people);
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});
const trial = trialOn(sql);
const kinds = (answer: Json) => (answer["history"] as Json[]).map(({ kind }) => kind);
const NOTE = "Réponse écrite du partenaire, reçue ce matin.";
const uploads = "/v1/studio/proof-uploads";

interface File {
  readonly type: "application/pdf" | "image/jpeg";
  readonly bytes: Uint8Array;
}
const PDF: File = { type: "application/pdf", bytes: PLANTED_PDF };

/** A proof's upload as `who` asks for it: its ticket. */
const ticket = async (world: PaymentWorld, who: string, { type, bytes }: File, key?: string) =>
  readAs(
    "createStudioProofUpload",
    await send(world, who, uploads, { content_type: type, byte_size: bytes.length }, key === undefined ? {} : { key }),
  );
const state = async (world: PaymentWorld, who: string, id: string) =>
  readAs("getStudioProofUpload", await ask(world, who, "GET", `${uploads}/${id}`));
/** A proof `who` uploaded, its file arrived and checked. */
async function uploaded(world: PaymentWorld, who: string, file: File = PDF): Promise<string> {
  const { upload_id: id, upload_url: url } = (await ticket(world, who, file)) as {
    upload_id: string;
    upload_url: string;
  };
  expect(world.storage.arrive(url, file.bytes, file.type)).toBe(true);
  await world.work();
  expect(await state(world, who, id)).toMatchObject({ id, status: "ready" });
  return id;
}
const attaching = (ids: readonly string[], note = NOTE): Json => ({ proof_upload_ids: ids, note });
const attached = (world: PaymentWorld, who: string, caseId: string, ids: readonly string[]) =>
  studioStep(world, who, caseId, "proofs", attaching(ids));
/** Who was given the files of a case's proofs, or read its photos, each time, by the trail. */
const readings = async (world: PaymentWorld, caseId: string, what: "proof_read" | "evidence_read" = "proof_read") => {
  const rows = await world.sql<{ actor_id: string }[]>`
    SELECT actor_id FROM app.audit_event WHERE target_id = ${caseId} AND action = ${`support_case.${what}`}`;
  return rows.map(({ actor_id: id }) => id).sort();
};

/** A payment whose buyer reported something, and an operator of each role. */
async function reported(world: PaymentWorld, problem: "other" | "defective" = "other") {
  const sale = await paid(world);
  const { id } = await report(world, sale.buyer, sale.payment.id, problem);
  const [support, finance, admin] = [
    await operator(world, "support"),
    await operator(world, "finance"),
    await operator(world, "admin"),
  ];
  return { ...sale, caseId: id as string, support, finance, admin };
}

describe("a proof's upload (createStudioProofUpload, getStudioProofUpload; T7, T14, T54; FQ37)", () => {
  it(
    "is its operator's alone, checked as any other: a photo loses what it carried, a PDF is kept byte for byte",
    trial(async (world) => {
      const { finance, admin, support, buyer } = await reported(world);
      const photo: File = { type: "image/jpeg", bytes: await plantedJpeg() };
      for (const [who, file] of [
        [support, photo],
        [finance, PDF],
        [admin, PDF],
      ] as const) {
        const asked = await ticket(world, who, file);
        const id = asked["upload_id"] as string;
        const seen = await state(world, who, id);
        expect(seen).toEqual({ id, content_type: file.type, status: "pending", created_at: seen["created_at"] });
        expect(world.storage.arrive(asked["upload_url"] as string, file.bytes, file.type)).toBe(true);
        await world.work();
        const ready = await state(world, who, id);
        expect(ready).toMatchObject({ status: "ready" });
        expect(ready).toHaveProperty("ready_at");
        silentAbout(ready, '"url', "studio_proof");
        const kept = world.storage.objects.get(`monbro-private/checked/${id}`)?.bytes;
        if (file === PDF) expect(kept).toEqual(PLANTED_PDF);
        else for (const text of PLANTED_TEXTS) expect(Buffer.from(kept ?? []).includes(text), text).toBe(false);
        // Another operator's, a person's of the app, and one that isn't there, are missing (T7).
        for (const other of [support, finance, admin].filter((one) => one !== who))
          expect(await refusal(ask(world, other, "GET", `${uploads}/${id}`))).toEqual([404, "NOT_FOUND"]);
        expect(await refusal(ask(world, buyer, "GET", `/v1/me/uploads/${id}`))).toEqual([404, "NOT_FOUND"]);
        expect(await refusal(ask(world, who, "GET", `/v1/me/uploads/${id}`))).toEqual([404, "NOT_FOUND"]);
        expect(await refusal(ask(world, who, "GET", `/v1/uploads/${id}`))).toEqual([404, "NOT_FOUND"]);
      }
      expect(await refusal(ask(world, finance, "GET", `${uploads}/upl_none`))).toEqual([404, "NOT_FOUND"]);
    }),
  );
  it(
    "is asked for once: the same key signs a fresh URL for the same upload until its file arrived",
    trial(async (world) => {
      const { finance } = await reported(world);
      const key = "2f0c8b56-98f3-4b0e-8a55-1d5f3b9b7c01";
      const first = await ticket(world, finance, PDF, key);
      const again = await ticket(world, finance, PDF, key);
      expect(again["upload_id"]).toBe(first["upload_id"]);
      expect(world.storage.arrive(again["upload_url"] as string, PLANTED_PDF, "application/pdf")).toBe(true);
      await world.work();
      const body = { content_type: PDF.type, byte_size: PLANTED_PDF.length };
      expect(await refusal(send(world, finance, uploads, body, { key }))).toEqual([409, "STATE_CONFLICT"]);
      expect(await refusal(ask(world, finance, "POST", uploads, body))).toEqual([422, "INVALID_REQUEST"]);
    }),
  );
});

describe("who was given a proof's file (T9, T14)", () => {
  it(
    "is in the trail apart from who read the case's photos, and before the link is signed",
    trial(async (world) => {
      const sale = await paid(world);
      const photo = await evidence(world, sale.buyer);
      const { id } = await report(world, sale.buyer, sale.payment.id, "defective", { photo_upload_ids: [photo] });
      const caseId = id as string;
      const [support, finance] = [await operator(world, "support"), await operator(world, "finance")];
      await attached(world, finance, caseId, [await uploaded(world, finance)]);
      const [given, read] = [await readings(world, caseId), await readings(world, caseId, "evidence_read")];
      expect(given).toEqual([finance]);
      await studioCase(world, support, caseId);
      expect(await readings(world, caseId)).toEqual(given);
      expect(await readings(world, caseId, "evidence_read")).toEqual([...read, support].sort());

      world.storage.failNext("sign_read", "unavailable");
      const failed = await ask(world, finance, "GET", `${studioPath}/${caseId}`);
      expect(failed.statusCode).toBeGreaterThanOrEqual(500);
      expect(await readings(world, caseId)).toEqual([finance, finance]);
    }),
  );
  it(
    "is asked again at each answer: a key sent again by one who's support alone by now shows no link, and none was kept",
    trial(async (world) => {
      const { caseId, finance } = await reported(world);
      const pdf = await uploaded(world, finance);
      const key = "c5b1a6de-6f0b-4d0c-8a3e-3a51be0f7f02";
      const once = () => send(world, finance, `${studioPath}/${caseId}/proofs`, attaching([pdf]), { key, version: 1 });
      expect((readAs("addStudioCaseProofs", await once())["proofs"] as Json[])[0]).toHaveProperty("url");
      const kept = await world.sql`
        SELECT answer FROM app.idempotency_record WHERE caller_id = ${finance} AND idempotency_key = ${key}`;
      expect(kept).toHaveLength(1);
      silentAbout(kept, '"url', "token", "checked/");
      await world.sql.begin(async (tx) => {
        await tx`UPDATE app.studio_role SET revoked_at = ${OPENED} WHERE user_id = ${finance}`;
        await tx`INSERT INTO app.studio_role (id, user_id, role, granted_at)
                 VALUES (${randomId("srl")}, ${finance}, 'support', ${OPENED})`;
      });
      const again = readAs("addStudioCaseProofs", await once());
      expect((again["proofs"] as Json[]).map((one) => one["id"])).toEqual([pdf]);
      silentAbout(again, '"url', "token");
      expect(await readings(world, caseId)).toEqual([finance]);
    }),
  );
});

describe("a case's proofs (addStudioCaseProofs; S07; T9, T14)", () => {
  it(
    "are on its page for good with their note, their files for finance and administration alone, each reading audited",
    trial(async (world) => {
      const { buyer, payment, caseId, order, support, finance, admin } = await reported(world, "defective");
      const shop = await shopOf(world, order);
      const owner = await staff(world, shop, "owner");
      const side = (await onlyCase(world, owner, shop))["id"] as string;
      const mine = async () => timeless(await myCase(world, buyer, caseId));
      const shops = async () => timeless(await shopsCase(world, owner, shop, side));
      const [before, beside] = [await mine(), await shops()];
      const told = async () =>
        (
          await world.sql`SELECT count(*)::int AS n FROM app.outbox_event WHERE aggregate_id = ANY (${[caseId, side]})`
        )[0];
      const heard = await told();

      const pdf = await uploaded(world, finance);
      const photo = await uploaded(world, support, { type: "image/jpeg", bytes: await plantedJpeg() });
      world.clock.advance(HOUR);
      const first = await attached(world, finance, caseId, [pdf]);
      expect(first).toMatchObject({ state: "open", version: 2 });
      const [proof] = first["proofs"] as Json[];
      const now = Number(world.now().epochMicroseconds / 1000n);
      expect(proof).toMatchObject({ id: pdf, content_type: "application/pdf", by: { user_id: finance } });
      expect(proof?.["added_at"]).toBe(new Date(now).toISOString());
      // A PDF is saved, never shown in a page; an hour at most.
      expect(proof?.["url"]).toMatch(new RegExp(`checked/${pdf}.*&download=${pdf}\\.pdf$`, "u"));
      const until = Date.parse(proof?.["url_expires_at"] as string) - now;
      expect(until > 50 * MINUTE && until <= HOUR).toBe(true);
      expect((first["history"] as Json[]).at(-1)).toMatchObject({
        kind: "note",
        text: NOTE,
        proofs: 1,
        by: { user_id: finance },
      });

      // Support attaches one too, and reads that each is there, and no link.
      const second = await attached(world, support, caseId, [photo]);
      expect((second["proofs"] as Json[]).map(({ id }) => id)).toEqual([pdf, photo]);
      silentAbout(second["proofs"], '"url', "token");
      silentAbout((await studioCase(world, support, caseId))["proofs"], '"url', "token");
      const page = await studioCase(world, admin, caseId);
      const [, shown] = page["proofs"] as Json[];
      expect(shown?.["url"]).toMatch(new RegExp(`checked/${photo}`, "u"));
      expect(shown?.["url"]).not.toContain("download=");
      expect(kinds(page)).toEqual(["opened", "note", "note"]);
      // Whoever was given a file is in the trail, once for each answer; support was given none.
      expect(await readings(world, caseId)).toEqual([finance, admin].sort());
      const trail = await world.sql`
        SELECT actor_id, reason FROM app.audit_event WHERE target_id = ${caseId} AND action = 'support_case.add_proofs' ORDER BY occurred_at, actor_id = ${support}`;
      expect(trail).toEqual([finance, support].map((actor_id) => ({ actor_id, reason: null })));

      // Neither side reads anything of it, nor is told, nor that something moved (T9).
      expect([await mine(), await shops()]).toEqual([before, beside]);
      silentAbout([await mine(), await shops()], NOTE, pdf, photo, "proof");
      expect(await told()).toEqual(heard);
      expect(await refusal(ask(world, buyer, "GET", `/v1/studio/support-cases/${caseId}`))).toEqual([403, "FORBIDDEN"]);
      // Nor anything on the payment's own page, for its buyer.
      silentAbout((await ask(world, buyer, "GET", `/v1/payment-attempts/${payment.id}`)).json(), pdf, NOTE);
    }),
  );
  it(
    "are attached once, by the one who uploaded them, once they're ready",
    trial(async (world) => {
      const { caseId, finance, admin } = await reported(world);
      const pdf = await uploaded(world, finance);
      const missing = { code: "NOT_FOUND", param: "proof_upload_ids" };
      expect(await attached(world, admin, caseId, [pdf])).toMatchObject(missing);
      expect(await attached(world, finance, caseId, ["upl_none"])).toMatchObject(missing);
      const waiting = (await ticket(world, finance, PDF))["upload_id"] as string;
      expect(await attached(world, finance, caseId, [pdf, waiting])).toMatchObject({
        ...{ code: "MEDIA_NOT_READY", param: "proof_upload_ids" },
      });
      // One the worker discarded since is gone (FQ40): a window passed with no case.
      const gone = await uploaded(world, finance);
      await world.sql`UPDATE app.upload SET status = 'discarded', discarded_at = ready_at WHERE id = ${gone}`;
      expect(await refusal(ask(world, finance, "GET", `${uploads}/${gone}`))).toEqual([404, "NOT_FOUND"]);
      expect(await attached(world, finance, caseId, [gone])).toMatchObject(missing);
      // A buyer's photo isn't a proof, whoever sends its id.
      expect(await attached(world, finance, caseId, [await evidence(world, finance)])).toMatchObject(missing);
      expect(await studioCase(world, finance, caseId)).toMatchObject({ version: 1 });

      const { version } = await studioCase(world, finance, caseId);
      const path = `${studioPath}/${caseId}/proofs`;
      const key = "7b6c0f0a-5d0e-4a4b-9a2a-9d0b6f4a7e11";
      const once = () => send(world, finance, path, attaching([pdf]), { key, version: version as number });
      const [first, again] = [readAs("addStudioCaseProofs", await once()), readAs("addStudioCaseProofs", await once())];
      expect(timeless(again)).toEqual(timeless(first));
      expect((again["proofs"] as Json[])[0]).toHaveProperty("url");
      expect(await attached(world, finance, caseId, [pdf])).toMatchObject(missing);
      expect((await studioCase(world, finance, caseId))["proofs"]).toHaveLength(1);
      expect(await refusal(send(world, finance, path, attaching([]), { version: 2 }))).toEqual([
        422,
        "INVALID_REQUEST",
      ]);
    }),
  );
  it(
    "go on one case only, whichever comes first, and come after the last word on a case too",
    trial(async (world) => {
      const [one, two] = [await reported(world), await reported(world)];
      const { finance } = one;
      const pdf = await uploaded(world, finance);
      const answers: unknown[] = [];
      const attach = (caseId: string) => async () => {
        const answer = await send(world, finance, `${studioPath}/${caseId}/proofs`, attaching([pdf]), { version: 1 });
        answers.push([answer.statusCode, answer.json<Json>()["param"]]);
      };
      const held = (tx: TransactionSql) => tx`SELECT 1 FROM app.upload WHERE id = ${pdf} FOR UPDATE`;
      await inTurn(world, held, [attach(one.caseId), attach(two.caseId)]);
      expect(answers.sort()).toEqual([
        [201, undefined],
        [404, "proof_upload_ids"],
      ]);
      expect((await studioCase(world, finance, one.caseId))["proofs"]).toHaveLength(1);
      expect(await studioStep(world, one.admin, one.caseId, "resolution", resolution())).toMatchObject({
        state: "resolved",
      });
      const late = await attached(world, finance, one.caseId, [await uploaded(world, finance)]);
      expect(late).toMatchObject({ state: "resolved", resolution: { outcome: "closed" } });
      expect(late["proofs"]).toHaveLength(2);
    }),
  );
  it(
    "go on a case about money alone: another kind refuses them, and is missing to finance (FQ71)",
    trial(async (world) => {
      const { buyer, support, finance, order, admin } = await reported(world);
      const about = { kind: "other", statement: "Une question sur mon compte." };
      const { id } = readAs("createSupportCase", await send(world, buyer, "/v1/support-cases", about));
      const own = await uploaded(world, support);
      const path = `${studioPath}/${String(id)}/proofs`;
      expect(await attached(world, support, id as string, [own])).toMatchObject({ code: "STATE_CONFLICT" });
      expect(await refusal(send(world, finance, path, attaching(["upl_none"]), { version: 1 }))).toEqual([
        404,
        "NOT_FOUND",
      ]);
      // A shop's question about its sale is about money.
      const shop = await shopOf(world, order);
      const owner = await staff(world, shop, "owner");
      await acts(world, order).price(15_000);
      const asked = { about: { type: "sale", sale_id: order }, statement: "Pourquoi cette vente est-elle retenue ?" };
      readAs("createBranchCase", await send(world, owner, casesPath(shop), asked));
      const [sale] = (await ask(world, admin, "GET", `${studioPath}?kind=shop_sale&state=open&limit=50`))
        .json<{ items: Json[] }>()
        .items.filter(({ branch }) => (branch as Json)["id"] === shop.branch);
      expect((await attached(world, support, sale?.["id"] as string, [own]))["proofs"]).toHaveLength(1);
      silentAbout(await shopsCase(world, owner, shop, (await onlyCase(world, owner, shop))["id"] as string), own, NOTE);
    }),
  );
});
