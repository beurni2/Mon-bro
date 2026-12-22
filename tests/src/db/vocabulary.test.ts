// Studio's vocabulary tables (db/migrations/0043; ai §5.2, §16.2, §17; T54, T59, T67;
// docs/plans/stage-2a-studio-ai.md section 3): a term's fields fit its kind, its value has the contract's
// shape at a schema version its category has, a clarify term names two to five distinct categories; a phrase
// folds to something, and one active term holds a folded phrase whatever its kind, a retired one leaving it
// free; a term keeps its id, kind and creation, each change raises its version by one, a retired term changes
// no more, and none is deleted or truncated; its history is one row per version, `created` at version 1
// alone, never changed. Every write here is rolled back (closed.test.ts checks row-level security on every
// table).
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { letters, randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const REFUSED = "23000";
const FOREIGN_KEY = "23503";
const UNIQUE = "23505";
const T0 = "9990-03-03T08:00:00Z";
const T1 = "9990-03-03T08:01:00Z";
const ADMIN = "usr_vocabularyadmin";
const SIZE = { type: "number", key: "ecran_pouces", value: 55 };

/** A category with a published schema version 1; its id. */
async function category(tx: TransactionSql): Promise<string> {
  const id = randomId("cat");
  await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
           VALUES (${id}, ${`Rayon ${id}`}, true, ${T0}, ${T0})`;
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by,
                                            published_at, published_by)
           VALUES (${id}, 1, 'draft', '[]'::jsonb, ${T0}, ${ADMIN}, NULL, NULL)`;
  await tx`UPDATE app.category_schema SET state = 'published', published_at = ${T0}, published_by = ${ADMIN}
           WHERE category_id = ${id} AND number = 1`;
  return id;
}

interface Term {
  id?: string;
  kind?: string;
  phrase?: string;
  categoryId?: string | null;
  value?: Record<string, string | number | boolean>;
  schemaNumber?: number | null;
  categoryIds?: string[] | null;
  status?: string;
  version?: number;
  savedAt?: string;
}

/** A term, a category term of `row.categoryId` unless `row` says otherwise; its id. */
async function term(tx: TransactionSql, row: Term): Promise<string> {
  const id = row.id ?? randomId("voc");
  await tx`
    INSERT INTO app.ai_vocabulary_term (id, kind, phrase, category_id, value, schema_number, category_ids, status,
                                        version, created_at, saved_at, saved_by)
    VALUES (${id}, ${row.kind ?? "category"}, ${row.phrase ?? `frigo ${id.slice(-8).toLowerCase()}`},
            ${row.categoryId ?? null}, ${row.value === undefined ? null : tx.json(row.value)},
            ${row.schemaNumber ?? null}, ${row.categoryIds ?? null}::text[], ${row.status ?? "active"},
            ${row.version ?? 1}, ${T0}, ${row.savedAt ?? T0}, ${ADMIN})`;
  return id;
}

describe("Studio's vocabulary tables (0043)", () => {
  it("keep a term's fields to its kind: a category, a value of a schema version its category has, or two to five categories", async () => {
    await rolledBack(sql, async (tx) => {
      const [tv, phone, lamp] = [await category(tx), await category(tx), await category(tx)];
      const allowed: Record<string, Term> = {
        "a category term": { categoryId: tv },
        "a value term": { kind: "attribute_value", categoryId: tv, value: SIZE, schemaNumber: 1 },
        "a choice value": {
          kind: "attribute_value",
          categoryId: tv,
          value: { type: "choice", key: "couleur", value: "noir" },
          schemaNumber: 1,
        },
        "a boolean value": {
          kind: "attribute_value",
          categoryId: tv,
          value: { type: "boolean", key: "wifi", value: true },
          schemaNumber: 1,
        },
        "a clarify term of two": { kind: "clarify", categoryIds: [tv, phone] },
        "a clarify term of three": { kind: "clarify", categoryIds: [tv, phone, lamp] },
      };
      for (const [name, row] of Object.entries(allowed)) {
        expect(await sqlState(tx, (sp) => term(sp, row)), name).toBe("none");
      }
      const refused: Record<string, Term> = {
        "a category term with no category": {},
        "a category term with a value": { categoryId: tv, value: SIZE, schemaNumber: 1 },
        "a category term with categories": { categoryId: tv, categoryIds: [tv, phone] },
        "a value term with no value": { kind: "attribute_value", categoryId: tv, schemaNumber: 1 },
        "a value term with no schema version": { kind: "attribute_value", categoryId: tv, value: SIZE },
        "a value with a fourth key": {
          kind: "attribute_value",
          categoryId: tv,
          value: { ...SIZE, unit: "pouces" },
          schemaNumber: 1,
        },
        "a value of another type": {
          kind: "attribute_value",
          categoryId: tv,
          value: { type: "number", key: "ecran_pouces", value: "55" },
          schemaNumber: 1,
        },
        "a value's key not a key": {
          kind: "attribute_value",
          categoryId: tv,
          value: { type: "number", key: "Écran", value: 55 },
          schemaNumber: 1,
        },
        "a value of no type": {
          kind: "attribute_value",
          categoryId: tv,
          value: { type: "text", key: "nom", value: "x" },
          schemaNumber: 1,
        },
        "a clarify term of one": { kind: "clarify", categoryIds: [tv] },
        "a clarify term of six": {
          kind: "clarify",
          categoryIds: [tv, phone, lamp, randomId("cat"), randomId("cat"), randomId("cat")],
        },
        "a clarify term naming one twice": { kind: "clarify", categoryIds: [tv, tv] },
        "a clarify term with a category": { kind: "clarify", categoryId: tv, categoryIds: [tv, phone] },
        "a kind of no kind": { kind: "alias", categoryId: tv },
        "a status of no status": { categoryId: tv, status: "draft" },
        "a phrase too long": { categoryId: tv, phrase: "a".repeat(61) },
        "a phrase that folds to nothing": { categoryId: tv, phrase: "!?" },
        "a save before the creation": { categoryId: tv, savedAt: "9990-03-03T07:59:00Z" },
      };
      for (const [name, row] of Object.entries(refused)) {
        expect(await sqlState(tx, (sp) => term(sp, row)), name).toBe(CHECK);
      }
      // A category that isn't there, or a schema version its category lacks.
      expect(await sqlState(tx, (sp) => term(sp, { categoryId: randomId("cat") }))).toBe(FOREIGN_KEY);
      expect(
        await sqlState(tx, (sp) => term(sp, { kind: "attribute_value", categoryId: tv, value: SIZE, schemaNumber: 2 })),
      ).toBe(FOREIGN_KEY);
    });
  });

  it("hold a folded phrase in one active term whatever its kind, a retired one leaving it free", async () => {
    await rolledBack(sql, async (tx) => {
      const [tv, phone] = [await category(tx), await category(tx)];
      const own = letters(6);
      await term(tx, { categoryId: tv, phrase: `Clim ${own}` });
      const [row] = await tx<{ folded: string }[]>`
        SELECT folded FROM app.ai_vocabulary_term WHERE phrase = ${`Clim ${own}`}`;
      expect(row?.folded).toBe(`clim ${own}`);
      for (const phrase of [`clim ${own}`, `CLIM ${own}`, `Clîm ${own} !`]) {
        expect(await sqlState(tx, (sp) => term(sp, { categoryId: phone, phrase })), phrase).toBe(UNIQUE);
      }
      expect(
        await sqlState(tx, (sp) => term(sp, { kind: "clarify", categoryIds: [tv, phone], phrase: `clim ${own}` })),
      ).toBe(UNIQUE);
      // Retired, the phrase is free again; two retired terms may hold it.
      await tx`UPDATE app.ai_vocabulary_term SET status = 'retired', version = 2, saved_at = ${T1}
               WHERE folded = ${`clim ${own}`}`;
      expect(
        await sqlState(tx, (sp) => term(sp, { categoryId: phone, phrase: `clim ${own}`, status: "retired" })),
      ).toBe("none");
      expect(await sqlState(tx, (sp) => term(sp, { categoryId: phone, phrase: `clim ${own}` }))).toBe("none");
    });
  });

  it("keep a term's id, kind and creation, raise its version by one per change, and keep a retired term as it was; none deleted", async () => {
    await rolledBack(sql, async (tx) => {
      const [tv, phone] = [await category(tx), await category(tx)];
      const id = await term(tx, { categoryId: tv });
      const change = (set: (sp: TransactionSql) => Promise<unknown>) => sqlState(tx, set);
      expect(await change((sp) => sp`UPDATE app.ai_vocabulary_term SET kind = 'clarify' WHERE id = ${id}`)).toBe(
        REFUSED,
      );
      expect(
        await change((sp) => sp`UPDATE app.ai_vocabulary_term SET created_at = ${T1}, version = 2 WHERE id = ${id}`),
      ).toBe(REFUSED);
      expect(
        await change(
          (sp) => sp`UPDATE app.ai_vocabulary_term SET id = ${randomId("voc")}, version = 2 WHERE id = ${id}`,
        ),
      ).toBe(REFUSED);
      for (const version of [1, 3]) {
        expect(
          await change(
            (sp) => sp`UPDATE app.ai_vocabulary_term SET category_id = ${phone}, version = ${version} WHERE id = ${id}`,
          ),
          String(version),
        ).toBe(REFUSED);
      }
      expect(
        await change(
          (sp) => sp`
            UPDATE app.ai_vocabulary_term SET category_id = ${phone}, version = 2, saved_at = ${T1} WHERE id = ${id}`,
        ),
      ).toBe("none");
      expect(
        await change(
          (sp) =>
            sp`UPDATE app.ai_vocabulary_term SET status = 'retired', version = 3, saved_at = ${T1} WHERE id = ${id}`,
        ),
      ).toBe("none");
      expect(
        await change(
          (sp) =>
            sp`UPDATE app.ai_vocabulary_term SET status = 'active', version = 4, saved_at = ${T1} WHERE id = ${id}`,
        ),
      ).toBe(REFUSED);
      expect(await change((sp) => sp`DELETE FROM app.ai_vocabulary_term WHERE id = ${id}`)).toBe(REFUSED);
      expect(await change((sp) => sp`TRUNCATE app.ai_vocabulary_term CASCADE`)).toBe(REFUSED);
    });
  });

  it("keep a term's history one row per version, `created` at version 1 alone, never changed or deleted", async () => {
    await rolledBack(sql, async (tx) => {
      const tv = await category(tx);
      const id = await term(tx, { categoryId: tv });
      const history = (sp: TransactionSql, version: number, action: string, reason = "Dit comme ça en ville") =>
        sp`
          INSERT INTO app.ai_vocabulary_change (term_id, version, action, reason, term, changed_by, at)
          VALUES (${id}, ${version}, ${action}, ${reason}, ${sp.json({ phrase: "frigo" })}, ${ADMIN}, ${T0})`;
      expect(await sqlState(tx, (sp) => history(sp, 2, "created"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => history(sp, 1, "changed"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => history(sp, 1, "renamed"))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => history(sp, 1, "created", ""))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => history(sp, 1, "created"))).toBe("none");
      expect(await sqlState(tx, (sp) => history(sp, 1, "created"))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => history(sp, 2, "retired"))).toBe("none");
      expect(
        await sqlState(
          tx,
          (sp) => sp`
            INSERT INTO app.ai_vocabulary_change (term_id, version, action, reason, term, changed_by, at)
            VALUES (${randomId("voc")}, 1, 'created', 'Dit comme ça', ${sp.json({})}, ${ADMIN}, ${T0})`,
        ),
      ).toBe(FOREIGN_KEY);
      expect(
        await sqlState(
          tx,
          (sp) => sp`
            INSERT INTO app.ai_vocabulary_change (term_id, version, action, reason, term, changed_by, at)
            VALUES (${id}, 3, 'changed', 'Dit comme ça', '[]'::jsonb, ${ADMIN}, ${T0})`,
        ),
      ).toBe(CHECK);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.ai_vocabulary_change SET reason = 'Autre' WHERE term_id = ${id}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.ai_vocabulary_change WHERE term_id = ${id}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.ai_vocabulary_change`)).toBe(REFUSED);
    });
  });
});
