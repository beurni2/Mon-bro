// A shop's missing-product proposal holds the shapes db/migrations/0020_submissions.sql gives it, whatever
// the API sends (cat §6.1, §6.2; FQ54, FQ79; T24, T59, T65): made submitted at version 1, new unless it
// names its condition; its terms, reference, attributes and consent kept as the shop wrote them; moving
// only along cat §6.1's paths, one version up each, a decision or a withdrawal final; a decision holding
// what Studio stated and the registration it made, never one without the shop's consent and Studio's word
// that it is the product described; a registration it names its branch's, of its variant, in its
// condition. Studio's requests and the shop's answers are written with their moves and kept; a photo joins
// a proposal only while it waits for Studio. Each test writes its own rows, with random ids, in a
// transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-02T09:40:00Z";
const LATEST = "2026-12-02T10:40:00Z";
const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const REQUEST = `req_${"e".repeat(22)}`;

const id = (prefix: string) => randomId(prefix);

interface World {
  mer: string;
  brn: string;
  other: string;
  cat: string;
  prd: string;
}

/** A merchant with two branches, and a category with a published schema holding one Stage 1 product. */
async function world(tx: TransactionSql): Promise<World> {
  const [loc, zon, mer, brn, other, cat, prd] = [
    id("loc"),
    id("zon"),
    id("mer"),
    id("brn"),
    id("brn"),
    id("cat"),
    id("prd"),
  ];
  await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
           VALUES (${loc}, ${`Ville ${loc}`}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
           VALUES (${zon}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
           VALUES (${mer}, 'Maison Awa', '+22670123456', 1, ${AT}, ${AT})`;
  for (const [branch, name] of [
    [brn, "Maison Awa"],
    [other, "Maison Awa Pissy"],
  ] as const) {
    await tx`
      INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                              created_at, updated_at)
      VALUES (${branch}, ${mer}, ${id("bq")}, ${name}, ${zon}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${AT}, ${AT})`;
  }
  await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${cat}`}, true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by,
                                            published_at, published_by)
           VALUES (${cat}, 1, 'draft', '[]'::jsonb, ${AT}, 'usr_admin', NULL, NULL)`;
  await tx`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
           WHERE category_id = ${cat} AND number = 1`;
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${prd}, ${cat}, 'Smart TV', ${`smart tv ${prd.slice(-6)}`}, ${AT})`;
  return { mer, brn, other, cat, prd };
}

/** A Stage 1 variant of `prd`, carried into the catalog as a published variant allowing new goods. */
async function variant(tx: TransactionSql, prd: string): Promise<string> {
  const vrt = id("var");
  await tx`
    INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                             created_at, updated_at)
    VALUES (${vrt}, ${prd}, ${`Smart TV · ${vrt}`}, 1, '[]'::jsonb, ${id("key")}, 'smart tv', 'active', 1, ${AT},
            ${AT})`;
  await tx`SELECT app.adopt_catalog_variant(${vrt}, ${AT}, NULL)`;
  return vrt;
}

/** A registration of `vrt` at `brn`, active at version 1, new unless `condition` says otherwise. */
async function register(sp: TransactionSql, brn: string, vrt: string, condition = "new"): Promise<string> {
  const bpr = id("bpr");
  await sp`
    INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                    registered_at, updated_at, version)
    VALUES (${bpr}, ${brn}, ${vrt}, ${condition}, 'active', 'unknown', ${AT}, ${AT}, ${AT}, 1)`;
  return bpr;
}

interface Made {
  status?: string;
  version?: number;
  condition?: string | null;
  consented?: boolean;
  consentedAt?: string;
  attributes?: unknown;
  schemaVersion?: number | null;
}

/** A proposal at `w.brn`, as proposeVariant writes it: submitted, at version 1, with consent unless told. */
async function propose(sp: TransactionSql, w: World, made: Made = {}): Promise<string> {
  const cpr = id("cpr");
  const consented = made.consented ?? true;
  const condition = made.condition === undefined ? "new" : made.condition;
  const columns = {
    id: cpr,
    merchant_id: w.mer,
    branch_id: w.brn,
    proposer_id: "usr_clerk",
    category_id: w.cat,
    product_name: "Smart TV Télésahel 43TS",
    brand: "Télésahel",
    model: "43TS",
    pack_count: 1,
    specs: sp.json([]),
    equivalence_key: id("key"),
    request_id: REQUEST,
    created_at: AT,
    status: made.status ?? "submitted",
    version: made.version ?? 1,
    consented_at: consented ? (made.consentedAt ?? AT) : null,
    attributes: made.attributes === undefined ? null : sp.json(made.attributes),
    schema_version: made.schemaVersion ?? null,
    ...(condition === null ? {} : { condition }),
  };
  await sp`INSERT INTO app.catalog_proposal ${sp(columns)}`;
  return cpr;
}

/** Moves `cpr` to `status` one version up (or at `version`), with the decision's or withdrawal's facts. */
function move(
  sp: TransactionSql,
  cpr: string,
  status: string,
  facts: {
    version?: number;
    variant?: string | null;
    reason?: string | null;
    asDescribed?: boolean | null;
    registration?: string | null;
    branchProduct?: string | null;
    withdrawnAt?: string;
  } = {},
) {
  const decided = ["accepted", "matched", "rejected"].includes(status);
  const withdrawn = status === "withdrawn";
  return sp`
    UPDATE app.catalog_proposal
    SET status = ${status}, version = COALESCE(${facts.version ?? null}::int, version + 1),
        variant_id = ${facts.variant ?? null}, reason = ${facts.reason ?? null},
        as_described = ${facts.asDescribed ?? null}, registration = ${facts.registration ?? null},
        branch_product_id = ${facts.branchProduct ?? null},
        decided_by = ${decided ? "usr_admin" : null}, decided_at = ${decided ? LATER : null},
        withdrawn_by = ${withdrawn ? "usr_clerk" : null},
        withdrawn_at = ${withdrawn ? (facts.withdrawnAt ?? LATER) : null}
    WHERE id = ${cpr}`;
}

/** Studio's request or the shop's answer at `version`, with a corrected description when `corrected`. */
function exchange(
  sp: TransactionSql,
  w: World,
  cpr: string,
  kind: "request" | "answer",
  version: number,
  extra: { reason?: string; corrected?: boolean; partial?: boolean } = {},
) {
  const corrected = extra.corrected === true || extra.partial === true;
  const columns = {
    id: id("cpx"),
    proposal_id: cpr,
    merchant_id: w.mer,
    proposal_version: version,
    kind,
    message: kind === "request" ? "Quelle est la taille de l’écran ?" : "43 pouces, Smart TV.",
    reason: extra.reason ?? null,
    author_id: kind === "request" ? "usr_admin" : "usr_clerk",
    product_name: corrected ? "Smart TV Télésahel 43TS 43 pouces" : null,
    pack_count: corrected && extra.partial !== true ? 1 : null,
    specs: corrected ? sp.json([]) : null,
    equivalence_key: corrected ? id("key") : null,
    request_id: REQUEST,
    at: LATER,
  };
  return sp`INSERT INTO app.catalog_proposal_exchange ${sp(columns)}`;
}

/**
 * Fires now the check a commit would make, that a move into or out of needs_information came with its
 * exchange, then defers it again for the rest of the transaction.
 */
async function settle(sp: TransactionSql): Promise<void> {
  await sp`SET CONSTRAINTS app.catalog_proposal_moved_with_exchange IMMEDIATE`;
  await sp`SET CONSTRAINTS app.catalog_proposal_moved_with_exchange DEFERRED`;
}

describe("a proposal (app.catalog_proposal, 0020)", () => {
  it("is made submitted, at version 1, new unless it names its condition", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      expect(await sqlState(tx, (sp) => propose(sp, w, { status: "rejected" }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => propose(sp, w, { status: "needs_information" }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => propose(sp, w, { version: 2 }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => propose(sp, w, { condition: "refurbished" }))).toBe(CHECK);
      const unnamed = await propose(tx, w, { condition: null, consented: false });
      const used = await propose(tx, w, { condition: "used" });
      const rows = await tx<{ id: string; condition: string; version: number; consented_at: Date | null }[]>`
        SELECT id, condition, version, consented_at FROM app.catalog_proposal WHERE id IN (${unnamed}, ${used})`;
      expect(rows.find((row) => row.id === unnamed)).toMatchObject({
        condition: "new",
        version: 1,
        consented_at: null,
      });
      expect(rows.find((row) => row.id === used)).toMatchObject({ condition: "used", version: 1 });
    });
  });

  it("gives its consent with itself or not at all, and its attributes with their schema's number", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      expect(await sqlState(tx, (sp) => propose(sp, w, { consentedAt: LATER }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => propose(sp, w, { attributes: [] }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => propose(sp, w, { schemaVersion: 1 }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => propose(sp, w, { attributes: [], schemaVersion: 1 }))).toBe("none");
    });
  });

  it("stays as the shop wrote it: its condition, reference, attributes and consent never change", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const cpr = await propose(tx, w);
      for (const set of [
        "condition = 'used'",
        "model = '50TS'",
        "gtin = '6001234567890'",
        "attributes = '[]'::jsonb, schema_version = 1",
        "consented_at = NULL",
        "product_name = 'Smart TV'",
      ]) {
        expect(
          await sqlState(tx, (sp) =>
            sp.unsafe(`UPDATE app.catalog_proposal SET ${set}, version = version + 1 WHERE id = $1`, [cpr]),
          ),
        ).toBe(REFUSED);
      }
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.catalog_proposal WHERE id = ${cpr}`)).toBe(REFUSED);
    });
  });

  it("moves along cat §6.1's paths only, one version up each; a decision and a withdrawal are final", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const vrt = await variant(tx, w.prd);
      const decided = { variant: vrt, asDescribed: true, registration: "not_authorized" };

      // submitted → needs_information → submitted, each with its exchange, one version up each.
      const asked = await propose(tx, w);
      expect(await sqlState(tx, (sp) => move(sp, asked, "needs_information", { version: 3 }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => move(sp, asked, "needs_information", { version: 1 }))).toBe(REFUSED);
      expect(
        await sqlState(tx, async (sp) => {
          await move(sp, asked, "needs_information");
          await exchange(sp, w, asked, "request", 2, { reason: "Taille absente" });
          await settle(sp);
        }),
      ).toBe("none");
      // Waiting for the shop, Studio can't decide.
      for (const status of ["accepted", "matched"]) {
        expect(await sqlState(tx, (sp) => move(sp, asked, status, decided))).toBe(REFUSED);
      }
      expect(await sqlState(tx, (sp) => move(sp, asked, "rejected", { reason: "Doublon." }))).toBe(REFUSED);
      expect(
        await sqlState(tx, async (sp) => {
          await move(sp, asked, "submitted");
          await exchange(sp, w, asked, "answer", 3, { corrected: true });
          await settle(sp);
        }),
      ).toBe("none");
      expect(await sqlState(tx, (sp) => move(sp, asked, "matched", decided))).toBe("none");

      // Decided or withdrawn, nothing moves again.
      for (const status of ["submitted", "needs_information", "withdrawn", "rejected"]) {
        expect(await sqlState(tx, (sp) => move(sp, asked, status, { reason: "Encore." }))).toBe(REFUSED);
      }
      const takenBack = await propose(tx, w);
      expect(await sqlState(tx, (sp) => move(sp, takenBack, "withdrawn"))).toBe("none");
      for (const status of ["submitted", "needs_information"]) {
        expect(await sqlState(tx, (sp) => move(sp, takenBack, status))).toBe(REFUSED);
      }
      expect(await sqlState(tx, (sp) => move(sp, takenBack, "accepted", decided))).toBe(REFUSED);

      // Waiting for the shop, it can still be taken back; a submitted one can't stand still.
      const waiting = await propose(tx, w);
      await move(tx, waiting, "needs_information");
      await exchange(tx, w, waiting, "request", 2);
      expect(await sqlState(tx, (sp) => move(sp, waiting, "withdrawn"))).toBe("none");
      const still = await propose(tx, w);
      expect(await sqlState(tx, (sp) => move(sp, still, "submitted"))).toBe(REFUSED);
    });
  });

  it("moves into or out of needs_information only with its request or answer, by the end of the command", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const cpr = await propose(tx, w);
      expect(
        await sqlState(tx, async (sp) => {
          await move(sp, cpr, "needs_information");
          await settle(sp);
        }),
      ).toBe(REFUSED);
      expect(
        await sqlState(tx, async (sp) => {
          await move(sp, cpr, "needs_information");
          await exchange(sp, w, cpr, "answer", 2);
        }),
      ).toBe(REFUSED);
      await move(tx, cpr, "needs_information");
      await exchange(tx, w, cpr, "request", 2);
      expect(
        await sqlState(tx, async (sp) => {
          await move(sp, cpr, "submitted");
          await settle(sp);
        }),
      ).toBe(REFUSED);
    });
  });

  it("holds a decision's facts: a reason only with a decision, Studio's word and the registration only with an approval or a match", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const vrt = await variant(tx, w.prd);
      const tryMove = async (status: string, facts: Parameters<typeof move>[3], made: Made = {}) =>
        sqlState(tx, async (sp) => move(sp, await propose(sp, w, made), status, facts));

      // An approval or a match states whether it is the product described, and what it registered.
      expect(await tryMove("accepted", { variant: vrt })).toBe(CHECK);
      expect(await tryMove("accepted", { variant: vrt, asDescribed: true })).toBe(CHECK);
      expect(await tryMove("matched", { variant: vrt, registration: "not_as_described" })).toBe(CHECK);
      // Without consent, only no_consent; with it, never no_consent.
      expect(await tryMove("accepted", { variant: vrt, asDescribed: true, registration: "no_consent" })).toBe(CHECK);
      expect(
        await tryMove(
          "accepted",
          { variant: vrt, asDescribed: true, registration: "not_authorized" },
          { consented: false },
        ),
      ).toBe(CHECK);
      expect(
        await tryMove(
          "matched",
          { variant: vrt, asDescribed: false, registration: "no_consent" },
          { consented: false },
        ),
      ).toBe("none");
      // Not as described is said so, and only then.
      expect(
        await tryMove("matched", { variant: vrt, asDescribed: false, registration: "condition_not_allowed" }),
      ).toBe(CHECK);
      expect(await tryMove("matched", { variant: vrt, asDescribed: true, registration: "not_as_described" })).toBe(
        CHECK,
      );
      expect(await tryMove("matched", { variant: vrt, asDescribed: false, registration: "not_as_described" })).toBe(
        "none",
      );
      // Registered names its registration, and only registered does.
      expect(await tryMove("accepted", { variant: vrt, asDescribed: true, registration: "registered" })).toBe(CHECK);
      const bpr = await register(tx, w.brn, vrt);
      expect(
        await tryMove("accepted", {
          variant: vrt,
          asDescribed: true,
          registration: "condition_not_allowed",
          branchProduct: bpr,
        }),
      ).toBe(CHECK);
      // A rejection carries its reason and nothing of an approval.
      expect(await tryMove("rejected", { reason: "Doublon.", asDescribed: true, registration: "no_consent" })).toBe(
        CHECK,
      );
      expect(await tryMove("rejected", { reason: "Doublon.", asDescribed: false })).toBe(CHECK);
      expect(await tryMove("rejected", { reason: "Doublon." })).toBe("none");
      // A request for information has no decision's reason; its note is the exchange's.
      expect(
        await sqlState(tx, async (sp) => {
          const cpr = await propose(sp, w);
          await move(sp, cpr, "needs_information", { reason: "Taille absente" });
        }),
      ).toBe(CHECK);
      // A withdrawal names when and who, never before the proposal.
      expect(
        await sqlState(tx, async (sp) =>
          move(sp, await propose(sp, w), "withdrawn", { withdrawnAt: "2026-12-01T08:40:00Z" }),
        ),
      ).toBe(CHECK);
    });
  });

  it("names as its registration only its own branch's, of its variant, in its condition, not removed", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const [vrt, another] = [await variant(tx, w.prd), await variant(tx, w.prd)];
      const approve = async (bpr: string, variantId = vrt, condition = "new") =>
        sqlState(tx, async (sp) =>
          move(sp, await propose(sp, w, { condition }), "accepted", {
            variant: variantId,
            asDescribed: true,
            registration: "registered",
            branchProduct: bpr,
          }),
        );
      expect(await approve(await register(tx, w.other, vrt))).toBe(REFUSED);
      expect(await approve(await register(tx, w.brn, another))).toBe(REFUSED);
      const removed = await register(tx, w.brn, vrt);
      await tx`UPDATE app.branch_product SET state = 'removed', version = 2, updated_at = ${LATER} WHERE id = ${removed}`;
      expect(await approve(removed)).toBe(REFUSED);
      const own = await register(tx, w.brn, vrt);
      expect(await approve(own)).toBe("none");
      // A proposal for the used product: the variant's new registration isn't its.
      expect(await approve(own, vrt, "used")).toBe(REFUSED);
    });
  });
});

describe("a proposal's exchanges (app.catalog_proposal_exchange, 0020)", () => {
  it("are written with their move, at its version, one per version, and kept as sent", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const cpr = await propose(tx, w);
      expect(await sqlState(tx, (sp) => exchange(sp, w, cpr, "request", 2))).toBe(REFUSED);
      await move(tx, cpr, "needs_information");
      expect(await sqlState(tx, (sp) => exchange(sp, w, cpr, "request", 3))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => exchange(sp, w, cpr, "answer", 2))).toBe(REFUSED);
      await exchange(tx, w, cpr, "request", 2, { reason: "Taille absente" });
      expect(await sqlState(tx, (sp) => exchange(sp, w, cpr, "request", 2))).toBe(UNIQUE);
      const [sent] = await tx<{ id: string }[]>`
        SELECT id FROM app.catalog_proposal_exchange WHERE proposal_id = ${cpr}`;
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_proposal_exchange SET message = 'Autre' WHERE id = ${sent?.id ?? ""}`,
        ),
      ).toBe(REFUSED);
      expect(
        await sqlState(tx, (sp) => sp`DELETE FROM app.catalog_proposal_exchange WHERE id = ${sent?.id ?? ""}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.catalog_proposal_exchange`)).not.toBe("none");
    });
  });

  it("keep Studio's note on a request only, and a corrected description, whole, on an answer only", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const cpr = await propose(tx, w);
      await move(tx, cpr, "needs_information");
      expect(await sqlState(tx, (sp) => exchange(sp, w, cpr, "request", 2, { corrected: true }))).toBe(CHECK);
      await exchange(tx, w, cpr, "request", 2, { reason: "Taille absente" });
      await move(tx, cpr, "submitted");
      expect(await sqlState(tx, (sp) => exchange(sp, w, cpr, "answer", 3, { reason: "Note" }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => exchange(sp, w, cpr, "answer", 3, { partial: true }))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => exchange(sp, w, cpr, "answer", 3, { corrected: true }))).toBe("none");
    });
  });
});

describe("a proposal's photos (0020)", () => {
  it("join it only while it waits for Studio", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const usr = id("usr");
      await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${usr}, 1, ${AT}, ${AT})`;
      const photo = async () => {
        const upl = id("upl");
        await tx`
          INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status,
                                  ready_byte_size, width, height, url_expires_at, created_at, ready_at, updated_at)
          VALUES (${upl}, ${w.mer}, ${usr}, 'catalog_photo', 'image/jpeg', 1000, 'ready', 900, 10, 10, ${LATEST},
                  ${AT}, ${AT}, ${AT})`;
        return upl;
      };
      const attach = async (cpr: string, position: number) => {
        const upl = await photo();
        return sqlState(
          tx,
          (sp) => sp`INSERT INTO app.catalog_proposal_photo (upload_id, merchant_id, proposal_id, position)
                     VALUES (${upl}, ${w.mer}, ${cpr}, ${position})`,
        );
      };
      const cpr = await propose(tx, w);
      expect(await attach(cpr, 0)).toBe("none");
      await move(tx, cpr, "needs_information");
      await exchange(tx, w, cpr, "request", 2);
      expect(await attach(cpr, 1)).toBe(REFUSED);
      await move(tx, cpr, "submitted");
      await exchange(tx, w, cpr, "answer", 3);
      expect(await attach(cpr, 1)).toBe("none");
      await move(tx, cpr, "rejected", { reason: "Doublon." });
      expect(await attach(cpr, 2)).toBe(REFUSED);
    });
  });
});

describe("the audit trail and the outbox (0020)", () => {
  it("take Studio's approval and request, and the shop's answer and withdrawal", async () => {
    await rolledBack(sql, async (tx) => {
      const audit = (sp: TransactionSql, action: string, reason: string | null) =>
        sp`INSERT INTO app.audit_event (id, actor_id, action, target_type, target_id, reason, request_id, occurred_at)
           VALUES (${id("aud")}, 'usr_admin', ${action}, 'catalog_proposal', 'cpr_x', ${reason}, ${REQUEST}, ${AT})`;
      for (const action of ["catalog.approve", "catalog_proposal.answer", "catalog_proposal.withdraw"]) {
        expect(await sqlState(tx, (sp) => audit(sp, action, null))).toBe("none");
      }
      expect(await sqlState(tx, (sp) => audit(sp, "catalog.request_information", null))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => audit(sp, "catalog.request_information", "Quelle taille ?"))).toBe("none");
      expect(await sqlState(tx, (sp) => audit(sp, "catalog_proposal.delete", "Motif"))).toBe(CHECK);

      const event = (sp: TransactionSql, type: string) =>
        sp`INSERT INTO app.outbox_event (event_id, event_type, aggregate_type, aggregate_id, aggregate_version,
                                         occurred_at, correlation_id, schema_version, payload)
           VALUES (${id("evt")}, ${type}, 'catalog_proposal', 'cpr_x', 2, ${AT}, ${REQUEST}, 1,
                   ${sp.json({ proposal_id: "cpr_x" })})`;
      for (const type of [
        "catalog_proposal.information_requested",
        "catalog_proposal.answered",
        "catalog_proposal.withdrawn",
        "catalog_proposal.decided",
      ]) {
        expect(await sqlState(tx, (sp) => event(sp, type))).toBe("none");
      }
      expect(await sqlState(tx, (sp) => event(sp, "catalog_proposal.requested"))).toBe(CHECK);
    });
  });
});
