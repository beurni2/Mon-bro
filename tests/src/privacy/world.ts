// The privacy matrix's world: rows in the test database for each role the schema can make now, each
// carrying planted values (sentinels) that the leak scanner looks for where they mustn't be. The
// rows are committed, so the API's own transactions see them, and removed afterwards. Ids and values
// are random for each run, so a value found in an answer can only have come from the world.
//
// Each signed-in role is a real account: the buyers with app sessions, the three Studio roles granted
// through the staff-grant script, each with an enrolled second factor and Studio sessions. Every
// request gets a fresh session of its role (`session`), whose tokens the harness plants as sentinels,
// so no answer and no log line carries a caller's credentials (T13), and signing out ends only its
// own. The sign-in's steps get their own numbers, staff and installations (`PlantedWorld`). Each
// number that signs in has its code fixed before it's asked for (through the SMS adapter's test
// numbers, as `dev`'s are), and the code is planted for no answer and no log line: so the code
// request's own answer is scanned for it too.
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { runStaffCommand, type Clock } from "@monbro/api";
import { newSecret, plantSession, seal, totpAt, type AuthConfig, type RecordingSms } from "@monbro/api/testing";
import type { Sql } from "postgres";
import { removeAccounts } from "../accounts.ts";
import type { ActiveRole, Role } from "./matrix.ts";

/** A planted value, in each form it could leak in, and the roles that may see it in an answer. */
export interface Sentinel {
  readonly label: string;
  readonly forms: readonly string[];
  /** Roles that may read it in an answer. No log line may ever carry it. */
  readonly visibleTo: readonly Role[];
}

/** A signed-in role's credentials for one request. */
export interface Credentials {
  readonly access: string;
  readonly refresh: string;
  /** The installation the session is bound to. */
  readonly installation: string;
}

/** A buyer's own zone choices beside the zone both share: one open, one Studio archived. */
export interface OwnZones {
  readonly open: string;
  readonly archived: string;
}

export interface World {
  readonly ids: {
    readonly locality: string;
    readonly zone: string;
    readonly owner: string;
    readonly other: string;
    readonly own: Readonly<Record<"buyer.owner" | "buyer.other", OwnZones>>;
    /** An open locality with one open zone that no buyer chose, for the public zone list. */
    readonly listed: string;
    /** A closed locality. */
    readonly closed: string;
    /** An open category. */
    readonly category: string;
  };
  /** A fresh session for a signed-in role; none for the guest. */
  session(role: ActiveRole): Promise<Credentials | undefined>;
  readonly sentinels: readonly Sentinel[];
  remove(): Promise<void>;
}

/** A Studio staff member made for one cell. */
export interface Staff {
  readonly phone: string;
  /** Its enrolled secret, if it has one. */
  readonly secret: Buffer | undefined;
}

/** The world the API's own matrix runs in: World, with what the sign-in's cells make for themselves. */
export interface PlantedWorld extends World {
  /**
   * A fresh synthetic number, planted as a sentinel no answer or log may carry (the answer has its
   * last two digits only), with its code fixed and planted the same way.
   */
  number(): Sentinel & { e164: string };
  /** A fresh installation, planted as a sentinel. */
  installation(): Sentinel & { id: string };
  /** The code fixed for `phone`, once the recording SMS adapter has sent it. */
  code(phone: string): string;
  /** Staff with the admin role, with its enrolment window open, or enrolled, or locked too. */
  staff(state: "enrolling" | "enrolled" | "locked"): Promise<Staff>;
  /** Ends the staff member's role through the staff-grant script. */
  revoke(phone: string): Promise<void>;
  /** The authenticator's code for `secret` at the API's clock's now. */
  totp(secret: Buffer): Promise<string>;
  /** The role's account's version now. */
  version(role: "buyer.owner" | "buyer.other"): Promise<number>;
  /** A new open zone no buyer chose, in a locality of its own, for a Studio change to act on. */
  freshZone(): Promise<string>;
  /** A live preview of a fresh zone's archive, made by an operator who isn't one of the world's. */
  foreignPreview(): Promise<string>;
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

/**
 * A sign-in code no answer can carry by chance: its first two digits 6 to 9, so it can't sit inside
 * an instant's digits (a year, a month, an hour, minutes or seconds start lower), a count or a wait.
 */
export function plantedCode(): string {
  return `${String(randomInt(6, 10))}${String(randomInt(6, 10))}${String(randomInt(0, 10_000)).padStart(4, "0")}`;
}

const STUDIO = ["studio.support", "studio.finance", "studio.admin"] as const;
type StudioWorldRole = (typeof STUDIO)[number];

/**
 * Plants the world. `codes` is the SMS adapter's own map of test numbers (the app's `auth.testCodes`),
 * where each number the world signs in with gets its code before it's asked for.
 */
export async function plantWorld(
  sql: Sql,
  auth: AuthConfig,
  sms: RecordingSms,
  clock: Clock,
  codes: Map<string, string>,
): Promise<PlantedWorld> {
  if (auth.testCodes !== codes) throw new Error("privacy: the world's codes must be the app's own test numbers");
  const deps = { sql, clock, auth };
  const locality = random("loc");
  const zone = random("zon");
  const owner = random("usr");
  const other = random("usr");
  const ownerName = nameSentinel("the owning buyer's name", ["buyer.owner"]);
  const otherName = nameSentinel("the other buyer's name", ["buyer.other"]);
  // Each buyer's own id, which only that buyer's answers carry (Me.id): planted so that no answer
  // to anyone else, Studio's included, names the buyer beside the zones they chose.
  const ownerId: Sentinel = { label: "the owning buyer's id", forms: [owner], visibleTo: ["buyer.owner"] };
  const otherId: Sentinel = { label: "the other buyer's id", forms: [other], visibleTo: ["buyer.other"] };
  const ownerPhone = phoneSentinel("the owning buyer's number");
  const otherPhone = phoneSentinel("the other buyer's number");
  // Each buyer's own zone choices, beside the zone they share: one open, one archived (spec §2, A14).
  // A zone's name is geography, which S01 lists whole to Studio's admin and support; who chose which
  // zone stays the buyer's (CLAUDE.md). So each name stands in for its buyer's choice: planted for
  // that buyer and for those two Studio roles, with the buyers' ids planted for themselves alone, so
  // no answer to anyone else can name a buyer beside the zones they chose. No cell lists this
  // locality's zones publicly: the public list reads `listed`.
  const zoneSeers = (buyer: "buyer.owner" | "buyer.other"): Role[] => [buyer, "studio.support", "studio.admin"];
  const ownZones = {
    owner: {
      open: { id: random("zon"), name: nameSentinel("a zone only the owning buyer chose", zoneSeers("buyer.owner")) },
      archived: {
        id: random("zon"),
        name: nameSentinel("an archived zone the owning buyer chose", zoneSeers("buyer.owner")),
      },
    },
    other: {
      open: { id: random("zon"), name: nameSentinel("a zone only the other buyer chose", zoneSeers("buyer.other")) },
      archived: {
        id: random("zon"),
        name: nameSentinel("an archived zone the other buyer chose", zoneSeers("buyer.other")),
      },
    },
  };
  const listed = random("loc");
  const closed = random("loc");
  const changes = random("loc");
  const category = random("cat");
  const phones: string[] = [ownerPhone.e164, otherPhone.e164];
  const installations: string[] = [];
  const sentinels: Sentinel[] = [
    ownerName,
    otherName,
    ownerPhone,
    otherPhone,
    ownerId,
    otherId,
    ...Object.values(ownZones).flatMap((own) => [own.open.name, own.archived.name]),
  ];
  const studioUsers = {} as Record<StudioWorldRole, string>;

  /** A number that signs in: planted, with its code fixed and planted too. */
  function signInNumber(label: string): Sentinel & { e164: string } {
    const phone = phoneSentinel(label);
    const code = plantedCode();
    codes.set(phone.e164, code);
    phones.push(phone.e164);
    sentinels.push({ label: `the sign-in code of ${label}`, forms: [code], visibleTo: [] });
    return phone;
  }

  await sql.begin(async (tx) => {
    await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
             VALUES (${locality}, ${random("Ville")}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
    await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
             VALUES (${zone}, ${locality}, ${random("Zone")}, true, ${AT}, ${AT})`;
    for (const own of Object.values(ownZones)) {
      await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
               VALUES (${own.open.id}, ${locality}, ${own.open.name.name}, true, ${AT}, ${AT}),
                      (${own.archived.id}, ${locality}, ${own.archived.name.name}, false, ${AT}, ${AT})`;
    }
    await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
             VALUES (${listed}, ${random("Ville")}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT}),
                    (${closed}, ${random("Ville")}, 'BF', 'Africa/Ouagadougou', false, ${AT}, ${AT}),
                    (${changes}, ${random("Ville")}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
    await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
             VALUES (${random("zon")}, ${listed}, ${random("Zone")}, true, ${AT}, ${AT}),
                    (${random("zon")}, ${closed}, ${random("Zone")}, true, ${AT}, ${AT})`;
    await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
             VALUES (${category}, ${random("Rayon")}, true, ${AT}, ${AT})`;
    for (const [id, name, phone, own] of [
      [owner, ownerName.name, ownerPhone.e164, ownZones.owner],
      [other, otherName.name, otherPhone.e164, ownZones.other],
    ] as const) {
      await tx`INSERT INTO app.app_user (id, display_name, locality_id, version, created_at, updated_at)
               VALUES (${id}, ${name}, ${locality}, 1, ${AT}, ${AT})`;
      await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${id}, ${phone}, ${AT})`;
      for (const chosen of [zone, own.open.id, own.archived.id]) {
        await tx`INSERT INTO app.buyer_zone (user_id, zone_id, locality_id, created_at)
                 VALUES (${id}, ${chosen}, ${locality}, ${AT})`;
      }
    }
  });

  /**
   * Staff through the staff-grant script, with a planted name and, if asked, an enrolled secret. The
   * name is for `seenBy` alone (an operator named on a change, spec §19), and no one's otherwise.
   */
  async function makeStaff(
    role: "admin" | "support" | "finance",
    enrolled: boolean,
    label: string,
    seenBy: readonly Role[] = [],
  ): Promise<{ phone: string; userId: string; secret: Buffer | undefined }> {
    const phone = signInNumber(`${label}'s number`);
    const name = nameSentinel(`${label}'s name`, seenBy);
    sentinels.push(phone, name);
    await runStaffCommand({ sql, clock }, "grant", phone.e164, role);
    const [row] = await sql<{ user_id: string }[]>`SELECT user_id FROM app.user_phone WHERE phone_e164 = ${phone.e164}`;
    const userId = row?.user_id ?? "";
    await sql`UPDATE app.app_user SET display_name = ${name.name} WHERE id = ${userId}`;
    if (!enrolled) return { phone: phone.e164, userId, secret: undefined };
    const secret = newSecret();
    await sql`
      UPDATE app.studio_second_factor
      SET secret_sealed = ${seal(auth.totpKey, userId, secret)}, enrolled_at = updated_at, enrollment_open_until = NULL
      WHERE user_id = ${userId}
    `;
    return { phone: phone.e164, userId, secret };
  }

  for (const role of STUDIO) {
    studioUsers[role] = (
      await makeStaff(
        role.slice("studio.".length) as "admin" | "support" | "finance",
        true,
        role,
        // The admin applies the matrix's changes, so its name is on them, which the history's
        // readers see (GeographyChange.by; S01); no answer names support or finance.
        role === "studio.admin" ? ["studio.admin", "studio.support"] : [],
      )
    ).userId;
  }

  const world: PlantedWorld = {
    ids: {
      locality,
      zone,
      owner,
      other,
      own: {
        "buyer.owner": { open: ownZones.owner.open.id, archived: ownZones.owner.archived.id },
        "buyer.other": { open: ownZones.other.open.id, archived: ownZones.other.archived.id },
      },
      listed,
      closed,
      category,
    },
    sentinels,
    async session(role) {
      if (role === "guest") return undefined;
      const installation = randomUUID();
      installations.push(installation);
      const studio = (STUDIO as readonly string[]).includes(role);
      const userId = studio ? studioUsers[role as StudioWorldRole] : role === "buyer.owner" ? owner : other;
      const issued = await plantSession(deps, userId, studio ? "studio" : "app", installation);
      return { access: issued.accessToken, refresh: issued.refreshToken, installation };
    },
    number() {
      return signInNumber("a number a cell signs in with");
    },
    installation() {
      const id = randomUUID();
      installations.push(id);
      return { id, label: "a cell's installation", forms: [id], visibleTo: [] };
    },
    code(phone) {
      const code = codes.get(phone);
      if (code === undefined || sms.lastCode(phone) !== code) {
        throw new Error("privacy: that number wasn't sent its fixed code");
      }
      return code;
    },
    async staff(state) {
      const made = await makeStaff("admin", state !== "enrolling", "a cell's staff member");
      if (state === "locked") {
        await sql`UPDATE app.studio_second_factor SET failures = 5, locked_at = updated_at WHERE user_id = ${made.userId}`;
      }
      return { phone: made.phone, secret: made.secret };
    },
    async revoke(phone) {
      await runStaffCommand({ sql, clock }, "revoke", phone, "admin");
    },
    async totp(secret) {
      return totpAt(secret, (await sql.begin((tx) => clock.sample(tx))).epochMicroseconds);
    },
    async version(role) {
      const [row] = await sql<{ version: number }[]>`
        SELECT version FROM app.app_user WHERE id = ${role === "buyer.owner" ? owner : other}
      `;
      return row?.version ?? 0;
    },
    async freshZone() {
      const id = random("zon");
      await sql`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
                VALUES (${id}, ${changes}, ${random("Zone")}, true, ${AT}, ${AT})`;
      return id;
    },
    async foreignPreview() {
      const zone = await world.freshZone();
      const id = random("gpv");
      await sql`
        INSERT INTO app.geography_preview (id, operator_id, action, target_id, impact_branches, impact_buyers,
                                           impact_open_requests, geography_version, created_at, expires_at)
        SELECT ${id}, ${random("usr")}, 'archive_zone', ${zone}, 0, 0, 0,
               COALESCE((SELECT max(geography_version) FROM app.geography_change), 1),
               pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp() + interval '10 minutes'`;
      return id;
    },
    async remove() {
      await removeAccounts(sql, phones, installations);
      const localities = [locality, listed, closed, changes];
      await sql.begin(async (tx) => {
        await tx`DELETE FROM app.buyer_interest WHERE category_id = ${category}`;
        await tx`DELETE FROM app.category WHERE id = ${category}`;
        await tx`DELETE FROM app.zone WHERE locality_id = ANY(${localities})`;
        await tx`DELETE FROM app.locality WHERE id = ANY(${localities})`;
      });
    },
  };
  return world;
}
