// Studio's geography and the command path (the contract's listStudioLocalities,
// previewGeographyChange, applyGeographyChange and listGeographyChanges; spec §2, §19; ux §27; S01;
// T1, T6, T7, T17, T54, T55, T59): every change previewed, then applied with a reason as a versioned
// and audited command with its receipt and its outbox event; a stale preview refused; a replay
// answered byte for byte; a refusal leaving nothing behind.
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { AT, buyer, call, label, operator, Places, versionNow, whileLocked } from "./places.ts";

const kit = makeKit();
const places = new Places(kit);

afterAll(async () => {
  await places.remove();
  await kit.close();
});

const preview = (token: string, action: string, target: string) =>
  call(kit, "POST", "/v1/studio/geography-previews", token, { payload: { action, target_id: target } });

const apply = (token: string, previewId: string, reason: string, key: string = randomUUID()) =>
  call(kit, "POST", "/v1/studio/geography-changes", token, {
    payload: { preview_id: previewId, reason },
    headers: { "idempotency-key": key },
  });

async function previewed(token: string, action: string, target: string): Promise<Json> {
  const answer = await preview(token, action, target);
  if (answer.statusCode !== 200) throw new Error(`studio: the preview answered ${answer.body}`);
  return answer.json<Json>();
}

/** A town with an open zone that `buyers` buyers chose. */
async function town(
  buyers = 0,
): Promise<{ locality: string; zone: string; spare: string; people: { access: string; id: string }[] }> {
  const locality = (await places.locality(true)).id;
  const zone = (await places.zone(locality, true)).id;
  const spare = (await places.zone(locality, true)).id;
  const people = [];
  for (let n = 0; n < buyers; n += 1) {
    const person = await buyer(kit);
    await places.choose(person.id, locality, [zone, spare]);
    people.push(person);
  }
  return { locality, zone, spare, people };
}

describe("the geography as Studio sees it (S01)", () => {
  it("lists every locality and zone, open or not, with the version, to admin and support, and FORBIDDEN to finance", async () => {
    const tag = label();
    const city = await places.locality(false, `Aaa ${tag}`);
    const open = await places.zone(city.id, true, `B ${tag}`);
    const archived = await places.zone(city.id, false, `A ${tag}`);
    for (const role of ["admin", "support"] as const) {
      const staff = await operator(kit, role);
      const answer = await call(kit, "GET", "/v1/studio/localities", staff.access);
      expect(answer.statusCode, role).toBe(200);
      const body = answer.json<{ geography_version: number; items: Json[] }>();
      expect(body.geography_version).toBe(await versionNow(kit));
      expect(body.items.find((item) => item["id"] === city.id)).toEqual({
        id: city.id,
        name: city.name,
        active: false,
        zones: [
          { id: archived.id, name: archived.name, active: false, branch_count: 0 },
          { id: open.id, name: open.name, active: true, branch_count: 0 },
        ],
      });
    }
    const finance = await operator(kit, "finance");
    const refused = await call(kit, "GET", "/v1/studio/localities", finance.access);
    expect(refused.statusCode).toBe(403);
    expect(refused.json<Json>()["code"]).toBe("FORBIDDEN");
  });
});

describe("previewing a change (S01; ux §27)", () => {
  it("counts the buyers whose Mes zones it touches, against the version, for ten minutes, writing nothing else", async () => {
    const admin = await operator(kit);
    const place = await town(2);
    const before = await versionNow(kit);
    const zone = await previewed(admin.access, "archive_zone", place.zone);
    expect(zone).toMatchObject({
      action: "archive_zone",
      target_id: place.zone,
      impact: { branches: 0, buyers: 2, open_requests: 0, open_buying_plans: 0 },
      affected_branches: [],
      geography_version: before,
    });
    const now = Date.parse(zone["server_time"] as string);
    expect(Date.parse(zone["expires_at"] as string) - now).toBe(10 * 60_000);
    const locality = await previewed(admin.access, "deactivate_locality", place.locality);
    expect(locality["impact"]).toEqual({ branches: 0, buyers: 2, open_requests: 0, open_buying_plans: 0 });
    expect(await versionNow(kit)).toBe(before);
    const [still] = await kit.sql<{ active: boolean }[]>`SELECT active FROM app.zone WHERE id = ${place.zone}`;
    expect(still?.active).toBe(true);
    const targets = [place.zone, place.locality];
    const [written] = await kit.sql<{ changes: number; audits: number; events: number }[]>`
      SELECT (SELECT count(*)::int FROM app.geography_change WHERE target_id = ANY(${targets})) AS changes,
             (SELECT count(*)::int FROM app.audit_event WHERE target_id = ANY(${targets})) AS audits,
             (SELECT count(*)::int FROM app.outbox_event WHERE aggregate_id = ANY(${targets})) AS events
    `;
    expect(written).toEqual({ changes: 0, audits: 0, events: 0 });
  });

  it("counts a buyer whose save commits while it waits on the geography's lock", async () => {
    const admin = await operator(kit);
    const place = await town(1);
    const late = await buyer(kit);
    const answer = await whileLocked(
      kit,
      () => preview(admin.access, "archive_zone", place.zone),
      async (tx) => {
        await tx`UPDATE app.app_user SET locality_id = ${place.locality} WHERE id = ${late.id}`;
        await tx`INSERT INTO app.buyer_zone (user_id, zone_id, locality_id, created_at)
                 VALUES (${late.id}, ${place.zone}, ${place.locality}, ${AT})`;
      },
    );
    expect(answer.statusCode).toBe(200);
    expect(answer.json<Json>()["impact"]).toEqual({ branches: 0, buyers: 2, open_requests: 0, open_buying_plans: 0 });
  });

  it("answers a target of another kind, or none, NOT_FOUND naming it; an action its target is already in, INVALID_REQUEST naming the action", async () => {
    const admin = await operator(kit);
    const place = await town();
    for (const [action, target] of [
      ["archive_zone", place.locality],
      ["deactivate_locality", place.zone],
      ["archive_zone", "zon_inconnue"],
    ] as const) {
      const answer = await preview(admin.access, action, target);
      expect(answer.statusCode, action).toBe(404);
      expect(answer.json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "target_id" });
      expect(answer.body).not.toContain(target);
    }
    for (const [action, target] of [
      ["activate_zone", place.zone],
      ["activate_locality", place.locality],
    ] as const) {
      const answer = await preview(admin.access, action, target);
      expect(answer.statusCode, action).toBe(422);
      expect(answer.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "action" });
    }
  });

  it("is the admin's: support and finance FORBIDDEN, a buyer FORBIDDEN, a guest UNAUTHENTICATED", async () => {
    const place = await town();
    for (const role of ["support", "finance"] as const) {
      const staff = await operator(kit, role);
      expect((await preview(staff.access, "archive_zone", place.zone)).statusCode, role).toBe(403);
    }
    const person = await buyer(kit);
    expect((await preview(person.access, "archive_zone", place.zone)).statusCode).toBe(403);
    const guest = await call(kit, "POST", "/v1/studio/geography-previews", undefined, {
      payload: { action: "archive_zone", target_id: place.zone },
    });
    expect(guest.statusCode).toBe(401);
  });
});

describe("applying a change (spec §19; T54)", () => {
  it("archives the zone as previewed: the version raised, the history, the audit trail and the outbox written together, and the buyers offered a replacement (A14)", async () => {
    const admin = await operator(kit);
    const place = await town(1);
    const shown = await previewed(admin.access, "archive_zone", place.zone);
    const before = await versionNow(kit);
    const answer = await apply(admin.access, shown["preview_id"] as string, "Zone fusionnée\navec la voisine");
    expect(answer.statusCode).toBe(201);
    const change = answer.json<Json>();
    expect(change).toMatchObject({
      action: "archive_zone",
      target_id: place.zone,
      reason: "Zone fusionnée\navec la voisine",
      by: { user_id: admin.id },
      geography_version: before + 1,
      // The server's clock after the locks (T1): the fake clock's, which stands still.
      effective_at: new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString(),
    });
    expect(await versionNow(kit)).toBe(before + 1);
    const [zone] = await kit.sql<{ active: boolean }[]>`SELECT active FROM app.zone WHERE id = ${place.zone}`;
    expect(zone?.active).toBe(false);

    const [history] = await kit.sql<Json[]>`
      SELECT preview_id, operator_id, impact_buyers, geography_version FROM app.geography_change WHERE id = ${change["id"] as string}`;
    expect(history).toEqual({
      preview_id: shown["preview_id"],
      operator_id: admin.id,
      impact_buyers: 1,
      geography_version: before + 1,
    });
    const audits = await kit.sql<Json[]>`
      SELECT actor_id, action, target_type, reason FROM app.audit_event WHERE target_id = ${place.zone}`;
    expect(audits).toEqual([
      {
        actor_id: admin.id,
        action: "geography.archive_zone",
        target_type: "zone",
        reason: "Zone fusionnée\navec la voisine",
      },
    ]);
    const events = await kit.sql<Json[]>`
      SELECT event_type, aggregate_type, aggregate_version, schema_version, payload, published_at
      FROM app.outbox_event WHERE aggregate_id = ${place.zone}`;
    expect(events).toEqual([
      {
        event_type: "geography.changed",
        aggregate_type: "zone",
        aggregate_version: before + 1,
        schema_version: 1,
        payload: {
          change_id: change["id"],
          action: "archive_zone",
          target_id: place.zone,
          geography_version: before + 1,
        },
        published_at: null,
      },
    ]);

    const me = (await call(kit, "GET", "/v1/me", place.people[0]?.access)).json<Json>();
    expect((me["zones"] as Json[]).map((z) => z["id"])).toEqual([place.spare]);
    expect((me["archived_zones"] as Json[]).map((z) => z["id"])).toEqual([place.zone]);
  });

  it("closes a locality and opens it again, its zones as they were; the buyers' profiles incomplete meanwhile (spec §2, A14)", async () => {
    const admin = await operator(kit);
    const place = await town(1);
    const person = place.people[0];
    await call(kit, "PATCH", "/v1/me", person?.access, {
      payload: { display_name: "Ben" },
      headers: { "if-match": '"1"' },
    });
    const close = await previewed(admin.access, "deactivate_locality", place.locality);
    expect((await apply(admin.access, close["preview_id"] as string, "Pause")).statusCode).toBe(201);
    const closed = (await call(kit, "GET", "/v1/me", person?.access)).json<Json>();
    expect(closed).toMatchObject({ zones: [], profile_complete: false });
    expect((closed["archived_zones"] as Json[]).length).toBe(2);
    const zones = await call(kit, "GET", `/v1/zones?locality_id=${place.locality}`, undefined);
    expect(zones.json<Json>()["code"]).toBe("LOCALITY_NOT_ACTIVE");

    const open = await previewed(admin.access, "activate_locality", place.locality);
    expect((await apply(admin.access, open["preview_id"] as string, "Reprise")).statusCode).toBe(201);
    const reopened = (await call(kit, "GET", "/v1/me", person?.access)).json<Json>();
    expect(reopened).toMatchObject({ archived_zones: [], profile_complete: true });
    expect((reopened["zones"] as Json[]).length).toBe(2);
  });

  it("opens an archived zone again", async () => {
    const admin = await operator(kit);
    const locality = (await places.locality(true)).id;
    const zone = (await places.zone(locality, false)).id;
    const shown = await previewed(admin.access, "activate_zone", zone);
    expect((await apply(admin.access, shown["preview_id"] as string, "Ouverture")).statusCode).toBe(201);
    const listed = (await call(kit, "GET", `/v1/zones?locality_id=${locality}`, undefined)).json<{ items: Json[] }>();
    expect(listed.items.map((item) => item["id"])).toEqual([zone]);
  });

  it("answers a replay with the same key and body exactly as the first time, and writes once", async () => {
    const admin = await operator(kit);
    const place = await town();
    const shown = await previewed(admin.access, "archive_zone", place.zone);
    const key = randomUUID();
    const first = await apply(admin.access, shown["preview_id"] as string, "Doublon", key);
    kit.clock.advance(5_000);
    const again = await apply(admin.access, shown["preview_id"] as string, "Doublon", key.toUpperCase());
    expect(first.statusCode).toBe(201);
    expect(again.statusCode).toBe(201);
    expect(again.body).toBe(first.body);
    const [count] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.geography_change WHERE target_id = ${place.zone}`;
    expect(count?.n).toBe(1);
  });

  it("answers the same key with another body IDEMPOTENCY_MISMATCH, writing nothing", async () => {
    const admin = await operator(kit);
    const place = await town();
    const shown = await previewed(admin.access, "archive_zone", place.zone);
    const key = randomUUID();
    expect((await apply(admin.access, shown["preview_id"] as string, "Premier", key)).statusCode).toBe(201);
    const before = await versionNow(kit);
    const changed = await apply(admin.access, shown["preview_id"] as string, "Autre motif", key);
    expect(changed.statusCode).toBe(409);
    expect(changed.json<Json>()["code"]).toBe("IDEMPOTENCY_MISMATCH");
    expect(changed.body).not.toContain("Autre motif");
    expect(await versionNow(kit)).toBe(before);
  });

  it("answers two replays racing with one change and the same answer", async () => {
    const admin = await operator(kit);
    const place = await town();
    const shown = await previewed(admin.access, "archive_zone", place.zone);
    const key = randomUUID();
    const answers = await Promise.all([
      apply(admin.access, shown["preview_id"] as string, "Course", key),
      apply(admin.access, shown["preview_id"] as string, "Course", key),
    ]);
    expect(answers.map((answer) => answer.statusCode)).toEqual([201, 201]);
    const [first, second] = answers;
    expect(first.body).toBe(second.body);
    const [made] = await kit.sql<{ changes: number }[]>`
      SELECT count(*)::int AS changes FROM app.geography_change WHERE preview_id = ${shown["preview_id"] as string}
    `;
    expect(made?.changes).toBe(1);
  });

  it("recounts after the geography's lock: a buyer who saved while it waited makes the preview stale", async () => {
    const admin = await operator(kit);
    const place = await town(1);
    const shown = await previewed(admin.access, "archive_zone", place.zone);
    const before = await versionNow(kit);
    const late = await buyer(kit);
    const answer = await whileLocked(
      kit,
      () => apply(admin.access, shown["preview_id"] as string, "Pendant une inscription"),
      async (tx) => {
        await tx`UPDATE app.app_user SET locality_id = ${place.locality} WHERE id = ${late.id}`;
        await tx`INSERT INTO app.buyer_zone (user_id, zone_id, locality_id, created_at)
                 VALUES (${late.id}, ${place.zone}, ${place.locality}, ${AT})`;
      },
    );
    expect(answer.statusCode).toBe(409);
    expect(answer.json<Json>()).toMatchObject({ code: "PREVIEW_STALE" });
    expect(await versionNow(kit)).toBe(before);
  });

  it("applies a preview once: two applies with their own keys racing get one change and one PREVIEW_STALE", async () => {
    const admin = await operator(kit);
    const place = await town();
    const shown = await previewed(admin.access, "archive_zone", place.zone);
    const answers = await Promise.all([
      apply(admin.access, shown["preview_id"] as string, "Un"),
      apply(admin.access, shown["preview_id"] as string, "Deux"),
    ]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect(answers.find((answer) => answer.statusCode === 409)?.json<Json>()["code"]).toBe("PREVIEW_STALE");
  });

  it("answers PREVIEW_STALE when the preview expired, the geography moved, or the count changed, writing nothing, receipt included", async () => {
    const admin = await operator(kit);
    const place = await town(1);
    // Expired: ten minutes on the server's clock (T1).
    const old = await previewed(admin.access, "archive_zone", place.zone);
    kit.clock.advance(10 * 60_000);
    const fresh = await operator(kit);
    const key = randomUUID();
    const before = await versionNow(kit);
    const oldAnswer = await apply(admin.access, old["preview_id"] as string, "Trop tard", key);
    expect(oldAnswer.json<Json>()["code"]).toBe("PREVIEW_STALE");
    const [receipt] = await kit.sql`SELECT 1 FROM app.idempotency_record WHERE idempotency_key = ${key}`;
    expect(receipt).toBeUndefined();

    // Moved: another change since the preview.
    const moved = await previewed(fresh.access, "archive_zone", place.zone);
    const elsewhere = await town();
    const other = await previewed(fresh.access, "archive_zone", elsewhere.zone);
    expect((await apply(fresh.access, other["preview_id"] as string, "Ailleurs")).statusCode).toBe(201);
    expect((await apply(fresh.access, moved["preview_id"] as string, "Dépassé")).json<Json>()["code"]).toBe(
      "PREVIEW_STALE",
    );

    // Counted differently: one more buyer chose the zone since.
    const counted = await previewed(fresh.access, "archive_zone", place.zone);
    const newcomer = await buyer(kit);
    await places.choose(newcomer.id, place.locality, [place.zone]);
    expect((await apply(fresh.access, counted["preview_id"] as string, "Recompté")).json<Json>()["code"]).toBe(
      "PREVIEW_STALE",
    );
    expect(await versionNow(kit)).toBe(before + 1);
    const [zone] = await kit.sql<{ active: boolean }[]>`SELECT active FROM app.zone WHERE id = ${place.zone}`;
    expect(zone?.active).toBe(true);

    // The refused key is judged afresh: with a new preview it applies.
    const retry = await previewed(fresh.access, "archive_zone", place.zone);
    expect((await apply(fresh.access, retry["preview_id"] as string, "Enfin", key)).statusCode).toBe(201);
  });

  it("answers another operator's preview, or none, NOT_FOUND naming it, and a missing key INVALID_REQUEST", async () => {
    const owner = await operator(kit);
    const other = await operator(kit);
    const place = await town();
    const shown = await previewed(owner.access, "archive_zone", place.zone);
    for (const id of [shown["preview_id"] as string, "gpv_inconnu"]) {
      const answer = await apply(other.access, id, "Pas le mien");
      expect(answer.statusCode).toBe(404);
      expect(answer.json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "preview_id" });
      expect(answer.body).not.toContain(id);
    }
    for (const key of [undefined, "pas-une-cle"]) {
      const answer = await call(kit, "POST", "/v1/studio/geography-changes", owner.access, {
        payload: { preview_id: shown["preview_id"], reason: "Sans clé" },
        headers: key === undefined ? {} : { "idempotency-key": key },
      });
      expect(answer.statusCode).toBe(422);
      expect(answer.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "Idempotency-Key" });
    }
    const [zone] = await kit.sql<{ active: boolean }[]>`SELECT active FROM app.zone WHERE id = ${place.zone}`;
    expect(zone?.active).toBe(true);
  });

  it("keeps a receipt to its caller: another operator's same key is another command", async () => {
    const one = await operator(kit);
    const two = await operator(kit);
    const key = randomUUID();
    const first = await town();
    const second = await town();
    const a = await previewed(one.access, "archive_zone", first.zone);
    expect((await apply(one.access, a["preview_id"] as string, "Un", key)).statusCode).toBe(201);
    // Previewed after the first change, so it counts against the version that change made.
    const b = await previewed(two.access, "archive_zone", second.zone);
    const theirs = await apply(two.access, b["preview_id"] as string, "Deux", key);
    expect(theirs.statusCode).toBe(201);
    expect(theirs.json<Json>()["target_id"]).toBe(second.zone);
  });

  it("refuses a reason the contract doesn't take, and is the admin's alone", async () => {
    const admin = await operator(kit);
    const place = await town();
    const shown = await previewed(admin.access, "archive_zone", place.zone);
    for (const reason of ["", " motif", "x".repeat(501)]) {
      const answer = await apply(admin.access, shown["preview_id"] as string, reason);
      expect(answer.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "reason" });
    }
    const support = await operator(kit, "support");
    expect((await apply(support.access, shown["preview_id"] as string, "Support")).statusCode).toBe(403);
  });

  it("refuses a text holding U+0000, which the database can't keep, INVALID_REQUEST naming its field", async () => {
    const admin = await operator(kit);
    const place = await town();
    const shown = await previewed(admin.access, "archive_zone", place.zone);
    const before = await versionNow(kit);
    const logged = kit.logs.length;
    const reason = await apply(admin.access, shown["preview_id"] as string, "Motif\u0000caché");
    expect(reason.statusCode).toBe(422);
    expect(reason.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "reason" });
    const cursor = await call(kit, "GET", "/v1/studio/geography-changes?cursor=%00", admin.access);
    expect(cursor.statusCode).toBe(422);
    expect(cursor.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "cursor" });
    expect(await versionNow(kit)).toBe(before);
    expect(kit.logs.slice(logged).join("\n")).not.toContain("unexpected_failure");
  });
});

describe("the geography's history (S01, S14)", () => {
  it("lists the changes newest first, each with its operator, page by page, to admin and support", async () => {
    const admin = await operator(kit);
    const made: string[] = [];
    for (let n = 0; n < 3; n += 1) {
      const place = await town();
      const shown = await previewed(admin.access, "archive_zone", place.zone);
      made.unshift(
        (await apply(admin.access, shown["preview_id"] as string, `Motif ${String(n)}`)).json<Json>()["id"] as string,
      );
    }
    const support = await operator(kit, "support");
    const first = await call(kit, "GET", "/v1/studio/geography-changes?limit=2", support.access);
    expect(first.statusCode).toBe(200);
    const page = first.json<{ items: Json[]; next_cursor?: string }>();
    expect(page.items.map((item) => item["id"])).toEqual(made.slice(0, 2));
    expect(page.items[0]).toMatchObject({ reason: "Motif 2", by: { user_id: admin.id } });
    expect(page.next_cursor).toBe(made[1]);
    const next = await call(
      kit,
      "GET",
      `/v1/studio/geography-changes?limit=2&cursor=${page.next_cursor ?? ""}`,
      support.access,
    );
    expect(next.json<{ items: Json[] }>().items[0]?.["id"]).toBe(made[2]);
    const versions = [...page.items, ...next.json<{ items: Json[] }>().items].map(
      (item) => item["geography_version"] as number,
    );
    expect([...versions].sort((a, b) => b - a)).toEqual(versions);
  });

  it("answers an unknown cursor INVALID_REQUEST naming it, and finance FORBIDDEN", async () => {
    const admin = await operator(kit);
    const answer = await call(kit, "GET", "/v1/studio/geography-changes?cursor=gch_inconnu", admin.access);
    expect(answer.statusCode).toBe(422);
    expect(answer.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "cursor" });
    const finance = await operator(kit, "finance");
    expect((await call(kit, "GET", "/v1/studio/geography-changes", finance.access)).statusCode).toBe(403);
  });
});
