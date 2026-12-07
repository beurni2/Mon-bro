// The privacy matrix's world: rows in the test database for each role the schema can make now, each
// carrying planted values (sentinels) that the leak scanner looks for where they mustn't be. The
// rows are committed, so the API's own transactions see them, and removed afterwards. Ids and values
// are random for each run, so a value found in an answer can only have come from the world.
//
// Until slice 6 builds sessions, each signed-in role has a made-up bearer token: the API checks no
// session yet (its one built route is public), so the harness sends it to prove that no answer and
// no log line carries a caller's credentials (T13). Slice 6 swaps them for real sessions.
import { randomBytes, randomInt } from "node:crypto";
import type { Sql } from "postgres";
import type { ActiveRole, Role } from "./matrix.ts";

/** A planted value, in each form it could leak in, and the roles that may see it in an answer. */
export interface Sentinel {
  readonly label: string;
  readonly forms: readonly string[];
  /** Roles that may read it in an answer. No log line may ever carry it. */
  readonly visibleTo: readonly Role[];
}

export interface World {
  readonly ids: { readonly locality: string; readonly zone: string; readonly owner: string; readonly other: string };
  /** The bearer token each signed-in role sends; the guest sends none. */
  readonly tokens: Readonly<Record<ActiveRole, string | undefined>>;
  readonly sentinels: readonly Sentinel[];
  remove(): Promise<void>;
}

const AT = "2026-12-02T08:40:00Z";

function random(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString("hex")}`;
}

/**
 * A number in the synthetic range the project's test data uses (+226 00 …, which no Burkina Faso
 * operator assigns; T60, the contract's fixtures), in its three written forms. The scanner also
 * finds it written with spaces, dots or dashes between its digits.
 */
export function phoneSentinel(label: string, visibleTo: readonly Role[] = []): Sentinel & { e164: string } {
  const local = `00${String(randomInt(0, 1_000_000)).padStart(6, "0")}`;
  return { label, e164: `+226${local}`, forms: [`+226${local}`, `226${local}`, local], visibleTo };
}

/** A name, found whole or by its random core alone, in any case, and percent-encoded too. */
export function nameSentinel(label: string, visibleTo: readonly Role[]): Sentinel & { name: string } {
  const core = randomBytes(5).toString("hex");
  const name = `Sentinelle ${core}`;
  return { label, name, forms: [name, core], visibleTo };
}

export async function plantWorld(sql: Sql): Promise<World> {
  const locality = random("loc");
  const zone = random("zon");
  const owner = random("usr");
  const other = random("usr");
  const ownerName = nameSentinel("the owning buyer's name", ["buyer.owner"]);
  const otherName = nameSentinel("the other buyer's name", ["buyer.other"]);
  const ownerPhone = phoneSentinel("the owning buyer's number");
  const otherPhone = phoneSentinel("the other buyer's number");
  const tokens = { guest: undefined, "buyer.owner": random("tok"), "buyer.other": random("tok") };

  await sql.begin(async (tx) => {
    await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
             VALUES (${locality}, ${random("Ville")}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
    await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
             VALUES (${zone}, ${locality}, ${random("Zone")}, true, ${AT}, ${AT})`;
    for (const [id, name, phone] of [
      [owner, ownerName.name, ownerPhone.e164],
      [other, otherName.name, otherPhone.e164],
    ] as const) {
      await tx`INSERT INTO app.app_user (id, display_name, locality_id, version, created_at, updated_at)
               VALUES (${id}, ${name}, ${locality}, 1, ${AT}, ${AT})`;
      await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${id}, ${phone}, ${AT})`;
      await tx`INSERT INTO app.buyer_zone (user_id, zone_id, locality_id, created_at)
               VALUES (${id}, ${zone}, ${locality}, ${AT})`;
    }
  });

  return {
    ids: { locality, zone, owner, other },
    tokens,
    sentinels: [
      ownerName,
      otherName,
      ownerPhone,
      otherPhone,
      { label: "the owning buyer's token", forms: [tokens["buyer.owner"]], visibleTo: [] },
      { label: "the other buyer's token", forms: [tokens["buyer.other"]], visibleTo: [] },
    ],
    async remove() {
      await sql.begin(async (tx) => {
        await tx`DELETE FROM app.buyer_zone WHERE user_id IN (${owner}, ${other})`;
        await tx`DELETE FROM app.user_phone WHERE user_id IN (${owner}, ${other})`;
        await tx`DELETE FROM app.app_user WHERE id IN (${owner}, ${other})`;
        await tx`DELETE FROM app.zone WHERE id = ${zone}`;
        await tx`DELETE FROM app.locality WHERE id = ${locality}`;
      });
    },
  };
}
