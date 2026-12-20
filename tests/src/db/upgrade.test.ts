// A migration that carries rows over is proven on rows made before it (T59): in a database of its own,
// made as ci's db-bootstrap makes the test database (db/bootstrap.sql, as `postgres`), the migrations up
// to the one before run, the rows an earlier stage wrote are planted as that stage wrote them, then the
// rest run and the rows are read as the later migration says they read. The scratch database is
// dropped at the end; the shared test database is never touched.
import { execFileSync } from "node:child_process";
import { copyFile, mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "@monbro/api";
import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminUrl, BOOTSTRAP_SQL, databaseUrl, MIGRATIONS, sqlState, supabaseExtensionsSql } from "../database.ts";
import { letters, randomId } from "../random.ts";

const NAME = `monbro_upgrade_${letters(8)}`;
const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-03T08:40:00Z";
const REQUEST = `req_${"u".repeat(22)}`;
const REFUSED = "23000";

/** `url` naming the scratch database instead of its own. */
function inScratch(url: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${NAME}`;
  return parsed.toString();
}

/** A directory holding the repository's migrations numbered up to `last`. */
async function migrationsUpTo(last: number): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "monbro-upgrade-"));
  for (const name of await readdir(MIGRATIONS)) {
    if (Number(name.slice(0, 4)) <= last) await copyFile(join(MIGRATIONS, name), join(dir, name));
  }
  return dir;
}

const admin = postgres(adminUrl(), { max: 1, onnotice: () => undefined });
let app: Sql | undefined;

beforeAll(async () => {
  // As `postgres`, which isn't a superuser but may make databases (ADR-020), as on Supabase.
  await admin.unsafe("SET ROLE postgres");
  await admin.unsafe(`CREATE DATABASE ${NAME}`);
  // Supabase's schema `extensions` with `vector` in it, made by the admin as ci's db-bootstrap makes
  // them, before db/bootstrap.sql uses them.
  const extensions = postgres(inScratch(adminUrl()), { max: 1, onnotice: () => undefined });
  try {
    await extensions.unsafe(supabaseExtensionsSql());
  } finally {
    await extensions.end({ timeout: 5 });
  }
  execFileSync(
    "psql",
    [
      inScratch(adminUrl()),
      "-X",
      "-q",
      "-v",
      "ON_ERROR_STOP=1",
      "-v",
      `app_password=${decodeURIComponent(new URL(databaseUrl()).password)}`,
      "-c",
      "SET ROLE postgres",
      "-f",
      BOOTSTRAP_SQL,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  app = postgres(inScratch(databaseUrl()), {
    max: 1,
    onnotice: () => undefined,
    connection: { default_transaction_isolation: "read committed" },
  });
});

afterAll(async () => {
  await app?.end({ timeout: 5 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`);
  await admin.end({ timeout: 5 });
});

function scratch(): Sql {
  if (app === undefined) throw new Error("upgrade: the scratch database isn't ready");
  return app;
}

describe("0020 on Stage 1's proposals (cat §6.1; FQ54, FQ79)", () => {
  it("carries each over as Stage 1 wrote it: new, without consent, a wait at version 1, a decision at 2 as FQ79's default reads it", async () => {
    const sql = scratch();
    await migrate(sql, await migrationsUpTo(19));
    const [loc, zon, mer, brn, cat, prd, vrt] = [
      randomId("loc"),
      randomId("zon"),
      randomId("mer"),
      randomId("brn"),
      randomId("cat"),
      randomId("prd"),
      randomId("var"),
    ];
    await sql`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
              VALUES (${loc}, 'Ouagadougou', 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
    await sql`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
              VALUES (${zon}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
    await sql`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
              VALUES (${mer}, 'Maison Awa', '+22670123456', 1, ${AT}, ${AT})`;
    await sql`
      INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                              created_at, updated_at)
      VALUES (${brn}, ${mer}, ${randomId("bq")}, 'Maison Awa', ${zon}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${AT}, ${AT})`;
    await sql`INSERT INTO app.category (id, name, active, created_at, updated_at)
              VALUES (${cat}, 'Riz et céréales', true, ${AT}, ${AT})`;
    await sql`INSERT INTO app.product (id, category_id, name, name_key, created_at)
              VALUES (${prd}, ${cat}, 'Riz parfumé', 'riz parfume', ${AT})`;
    await sql`
      INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                               created_at, updated_at)
      VALUES (${vrt}, ${prd}, 'Riz parfumé · sac de 25 kg', 1, '[]'::jsonb, 'riz parfume 25 kg', 'riz parfume',
              'active', 1, ${AT}, ${AT})`;
    // Stage 1's four states, each as Stage 1's commands wrote it: made submitted, then decided once.
    const ids = {
      submitted: randomId("cpr"),
      accepted: randomId("cpr"),
      matched: randomId("cpr"),
      rejected: randomId("cpr"),
    };
    for (const proposal of Object.values(ids)) {
      await sql`
        INSERT INTO app.catalog_proposal (id, merchant_id, branch_id, proposer_id, category_id, product_name,
                                          pack_count, specs, equivalence_key, request_id, created_at, status)
        VALUES (${proposal}, ${mer}, ${brn}, 'usr_x', ${cat}, 'Riz parfumé', 1, '[]'::jsonb, 'riz parfume 25 kg',
                ${REQUEST}, ${AT}, 'submitted')`;
    }
    for (const status of ["accepted", "matched"] as const) {
      await sql`UPDATE app.catalog_proposal SET status = ${status}, variant_id = ${vrt}, decided_by = 'usr_y',
                       decided_at = ${LATER} WHERE id = ${ids[status]}`;
    }
    await sql`UPDATE app.catalog_proposal SET status = 'rejected', reason = 'Doublon.', decided_by = 'usr_y',
                     decided_at = ${LATER} WHERE id = ${ids.rejected}`;

    await migrate(sql, MIGRATIONS);

    const rows = await sql<
      {
        id: string;
        status: string;
        version: number;
        condition: string;
        consented_at: Date | null;
        as_described: boolean | null;
        registration: string | null;
        branch_product_id: string | null;
      }[]
    >`
      SELECT id, status, version, condition, consented_at, as_described, registration, branch_product_id
      FROM app.catalog_proposal ORDER BY id`;
    const read = (proposal: string) => rows.find((row) => row.id === proposal);
    // A wait at version 1; a decision one version up, as its Stage 1 outbox event said.
    const carried = { condition: "new", consented_at: null, branch_product_id: null };
    expect(read(ids.submitted)).toMatchObject({
      ...carried,
      version: 1,
      status: "submitted",
      as_described: null,
      registration: null,
    });
    expect(read(ids.accepted)).toMatchObject({
      ...carried,
      version: 2,
      status: "accepted",
      as_described: true,
      registration: "no_consent",
    });
    expect(read(ids.matched)).toMatchObject({
      ...carried,
      version: 2,
      status: "matched",
      as_described: false,
      registration: "no_consent",
    });
    expect(read(ids.rejected)).toMatchObject({
      ...carried,
      version: 2,
      status: "rejected",
      as_described: null,
      registration: null,
    });

    // A carried-over decision stays final; a carried-over wait moves as 0020 says, one version up.
    await sql.begin(async (tx) => {
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_proposal SET status = 'withdrawn', version = 3,
                                      withdrawn_at = ${LATER}, withdrawn_by = 'usr_x' WHERE id = ${ids.accepted}`,
        ),
      ).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.catalog_proposal SET status = 'withdrawn', version = 2,
                                      withdrawn_at = ${LATER}, withdrawn_by = 'usr_x' WHERE id = ${ids.submitted}`,
        ),
      ).toBe("none");
    });
  });
});
