// The catalog's indexing by meaning (Stage 2A slice 3b, part 2; ai §6.3, §14.1, §17, §17.1; cat §3.2, §11.2,
// §13.2; CAT-05, CAT-06, CAT-10; ADR-048, ADR-061, ADR-062; T1, T13, T24, T54, T57, T68, T69;
// db/migrations/0040; services/api/src/catalog-index.ts, studio-indexing.ts), against Postgres as
// `monbro_app`, with the fake clock and the fake embedding adapter: a publication queues its job in its own
// transaction and the worker writes one vector per entry, model and text; a version that changed only what
// isn't searched keeps its vector with no call; a superseded, archived or raced version's job goes stale
// and its vector is never written; inference stopped suspends jobs with no call, and the upkeep resumes them;
// three tries, then failed in Studio's words, and Studio's retry with its reason; the upkeep's repairs (a job
// whose call died, a job that lost its call); a reindex for a new model, the old one serving until the new one
// covers every current version, held by a failed job until Studio retries it, dropped once the serving model is
// active again; S02 / Indexation's four reads for the admin alone. A text's hash is its folded words' (cat
// §11.2's normalized identity). Other files' jobs share the database: each test settles them first, so its
// claims meet its own.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import {
  ensureCatalogUpkeep,
  fakeEmbedding,
  fakeLanguage,
  fakeVector,
  workOnce,
  type ActiveModel,
  type EmbeddingAdapter,
  type FakeEmbedding,
  type WorkerDeps,
} from "@monbro/api/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, label, operator, Places } from "../geography/places.ts";
import { addBranch, shop } from "../pro/shops.ts";
import { Catalog, word } from "./published.ts";

const kit = makeKit();
const places = new Places(kit);
const logs: string[] = [];
const log = { write: (line: string) => void logs.push(line) };
let embedding: FakeEmbedding;
let deps: WorkerDeps;
let tag: string;
let catalog: Catalog;
let screens: string;
let admin: { access: string; id: string };
let support: { access: string; id: string };
let finance: { access: string; id: string };
let wasOn: boolean;

interface JobFacts {
  id: string;
  number: number;
  model: string;
  state: string;
  queued_by: string;
  failure: string | null;
  attempts: number;
  tries: number;
  version: number;
  queued_us: string;
  finished_us: string | null;
}

const idOf = (entry: Json) => entry["id"] as string;

/** The hash a job and a vector keep of `text`: its folded words' (0040's `app.index_catalog_entry`). */
async function textHash(text: string): Promise<Buffer> {
  const [row] = await kit.sql<{ hash: Buffer }[]>`
    SELECT pg_catalog.sha256(pg_catalog.convert_to(app.fold(${text}), 'UTF8')) AS hash`;
  if (row === undefined) throw new Error("indexing: the hash answered no row");
  return row.hash;
}

/** Whether the serving model's vector of `entryId`'s current text is there: what index_status and a reindex count. */
async function counted(entryId: string, model = "fake"): Promise<boolean> {
  const [row] = await kit.sql<{ found: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM app.catalog_search s JOIN app.catalog_embedding x
                     ON x.entry_id = s.entry_id AND x.model = ${model} AND x.text_sha256 = s.text_sha256
                   WHERE s.entry_id = ${entryId}) AS found`;
  return row?.found ?? false;
}

/** The server's time now, as a Date. */
const nowDate = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n));

/** The indexing jobs of `entryId`, oldest version first. */
const jobsOf = (entryId: string) => kit.sql<JobFacts[]>`
  SELECT id, number, model, state, queued_by, failure, attempts, tries, version,
         (EXTRACT(EPOCH FROM queued_at) * 1000000)::int8::text AS queued_us,
         (EXTRACT(EPOCH FROM finished_at) * 1000000)::int8::text AS finished_us
  FROM app.catalog_index_job WHERE entry_id = ${entryId} ORDER BY number, queued_at, id`;

/** The vectors of `entryId`: their model and text hash. */
const vectorsOf = (entryId: string) => kit.sql<{ model: string; text_sha256: Buffer; embedding: string }[]>`
  SELECT model, text_sha256, embedding::text AS embedding FROM app.catalog_embedding WHERE entry_id = ${entryId}`;

/** Every queued or running job of the worker's, done: this file's claims meet only its own. */
const settleOthers = () =>
  kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state IN ('queued', 'running')`;

/** Works due jobs until none is due, at most `most` of them. */
async function drain(workers: WorkerDeps = deps, most = 50): Promise<number> {
  for (let worked = 0; worked < most; worked += 1) {
    if ((await workOnce(workers, { log })) === "idle") return worked;
  }
  throw new Error("indexing: jobs still due after the most this drain works");
}

/** Studio's read of an entry as the admin. */
async function studioEntry(entryId: string): Promise<Json> {
  const answer = await call(kit, "GET", `/v1/studio/catalog-entries/${entryId}`, admin.access);
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json<Json>();
}

/** Past the platform's last switch change: its history never runs backwards (studio/switches.test.ts). */
async function pastPlatform(): Promise<void> {
  const [last] = await kit.sql<{ ms: number | null }[]>`
    SELECT (extract(epoch FROM max(changed_at)) * 1000)::float8 AS ms FROM app.feature_switch WHERE scope = 'platform'`;
  const now = Number(kit.clock.peek().epochMicroseconds / 1000n);
  if (last?.ms != null && last.ms >= now) kit.clock.advance(Math.ceil(last.ms - now) + 1000);
}

/** The file's admin, support and finance, signed in past the platform's last switch change. */
async function signedIn(): Promise<void> {
  await pastPlatform();
  admin = await operator(kit, "admin");
  support = await operator(kit, "support");
  finance = await operator(kit, "finance");
}

/**
 * Previews and applies `ai_embeddings` (S14), past the platform's last change, as a fresh admin who stays the
 * file's (the clock may have moved past the last one's session), with support and finance signed in again too.
 */
async function embeddings(enabled: boolean): Promise<void> {
  await signedIn();
  if ((await embeddingsOn()) === enabled) return;
  const preview = await call(kit, "POST", "/v1/studio/feature-switch-previews", admin.access, {
    payload: { key: "ai_embeddings", scope: "platform", scope_id: "platform", enabled },
  });
  if (preview.statusCode !== 200) throw new Error(`indexing: the switch's preview answered ${preview.body}`);
  const applied = await call(kit, "POST", "/v1/studio/feature-switch-changes", admin.access, {
    payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Essai de l'indexation" },
    headers: { "idempotency-key": randomUUID() },
  });
  if (applied.statusCode !== 201) throw new Error(`indexing: the switch answered ${applied.body}`);
}

const embeddingsOn = async () =>
  (
    await kit.sql<{ enabled: boolean }[]>`
      SELECT enabled FROM app.feature_switch WHERE key = 'ai_embeddings' AND scope = 'platform'`
  )[0]?.enabled ?? false;

const embeddingUsage = async () =>
  (
    await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.ai_usage WHERE role = 'embedding' AND mode IS NULL`
  )[0]?.n ?? 0;

beforeAll(async () => {
  tag = label();
  admin = await operator(kit, "admin");
  catalog = new Catalog(kit, places, () => admin);
  screens = await catalog.category(`Écrans ${tag}`);
  embedding = fakeEmbedding({ keep: true });
  deps = { sql: kit.sql, clock: kit.clock, storage: kit.storage, language: fakeLanguage(), embedding };
  wasOn = await embeddingsOn();
  if (wasOn) await signedIn();
  else await embeddings(true);
});

afterAll(async () => {
  // A reindex test that stopped mid-way leaves another model serving: give the files after this one the fake back.
  const [left] = await kit.sql<{ serving_model: string; running: boolean }[]>`
    SELECT serving_model, reindex_model IS NOT NULL AND finished_at IS NULL AS running FROM app.catalog_reindex`;
  if (left?.serving_model !== "fake" || left.running) {
    await embeddings(true);
    await settleOthers();
    await ensureCatalogUpkeep(deps);
    await drain(deps, 10_000);
    kit.clock.advance(61_000);
    await drain(deps, 10_000);
  }
  if (!wasOn) await embeddings(false);
  await places.remove();
  await kit.close();
});

beforeEach(async () => {
  await settleOthers();
});

describe("a publication's indexing (cat §11.2, §13.2; ADR-048)", () => {
  it("queues one job for the serving model in the publication's own transaction, which the worker makes one vector of", async () => {
    const title = `Téléviseur ${word("t")} ${tag}`;
    const family = await catalog.family(screens, title, { aliases: ["Télé de salon"] });
    const [queued] = await jobsOf(idOf(family));
    expect(queued).toMatchObject({ number: 1, model: "fake", state: "pending", queued_by: "publication", attempts: 0 });
    // Queued at the publication's instant, which the command read after its locks (T1), and so is its
    // `catalog.embed`: never the database's own clock.
    const published = Date.parse((family["published"] as Json)["published_at"] as string) * 1000;
    expect(Number(queued?.queued_us)).toBe(published);
    const [embed] = await kit.sql<{ state: string; run_us: string }[]>`
      SELECT state, (EXTRACT(EPOCH FROM run_at) * 1000000)::int8::text AS run_us
      FROM app.job WHERE kind = 'catalog.embed' AND subject_id = ${queued?.id ?? ""}`;
    expect(embed).toEqual({ state: "queued", run_us: String(published) });
    expect((await studioEntry(idOf(family)))["index_status"]).toBe("pending");

    const calls = embedding.received.length;
    const used = await embeddingUsage();
    expect(await drain()).toBe(1);
    // The searchable text alone: the title and the aliases (a family has no brand, model or grade).
    expect(embedding.received.slice(calls)).toEqual([`${title} Télé de salon`]);
    expect(await jobsOf(idOf(family))).toMatchObject([{ state: "done", attempts: 1, tries: 1, failure: null }]);
    const [vector] = await vectorsOf(idOf(family));
    expect(vector?.model).toBe("fake");
    expect(vector?.text_sha256.equals(await textHash(`${title} Télé de salon`))).toBe(true);
    const stored = JSON.parse(vector?.embedding ?? "[]") as number[];
    const expected = fakeVector(`${title} Télé de salon`);
    expect(stored).toHaveLength(768);
    stored.forEach((value, i) => {
      expect(value).toBeCloseTo(expected[i] ?? 0, 5);
    });
    // Charged with no mode, the indexing's (ADR-061).
    expect(await embeddingUsage()).toBe(used + 1);
    expect((await studioEntry(idOf(family)))["index_status"]).toBe("current");
  });

  it("keeps the vector of a version that changed only what isn't searched, with no call (CAT-05)", async () => {
    const family = await catalog.family(screens, `Écran ${word("e")} ${tag}`);
    let variant = await catalog.variant(idOf(family), `Écran ${word("v")} ${tag}`);
    await drain();
    const calls = embedding.received.length;
    // Also sold used: a condition more, which no search reads.
    variant = await catalog.save(variant, { conditions: ["new", "used"] });
    variant = await catalog.publish(variant);
    const jobs = await jobsOf(idOf(variant));
    expect(jobs.map((job) => [job.number, job.state, job.attempts])).toEqual([
      [1, "done", 1],
      [2, "done", 0],
    ]);
    expect(await drain()).toBe(0);
    expect(embedding.received.length).toBe(calls);
    expect(await vectorsOf(idOf(variant))).toHaveLength(1);
    expect((await studioEntry(idOf(variant)))["index_status"]).toBe("current");
  });

  it("makes an older version's job stale once a version with another text is published, so only the current text is embedded (cat §11.2)", async () => {
    let family = await catalog.family(screens, `Moniteur ${word("m")} ${tag}`);
    const renamed = `Moniteur renommé ${word("r")} ${tag}`;
    family = await catalog.save(family, { title: renamed });
    family = await catalog.publish(family);
    const [first, second] = await jobsOf(idOf(family));
    const republished = Date.parse((family["published"] as Json)["published_at"] as string) * 1000;
    expect(first).toMatchObject({ number: 1, state: "stale", finished_us: String(republished) });
    expect(second).toMatchObject({ number: 2, state: "pending" });
    const calls = embedding.received.length;
    // The stale job's `catalog.embed` finds it stale and calls nothing.
    expect(await drain()).toBe(2);
    expect(embedding.received.slice(calls)).toEqual([renamed]);
    const vectors = await vectorsOf(idOf(family));
    const hash = await textHash(renamed);
    expect(vectors.map((v) => v.text_sha256.equals(hash))).toEqual([true]);
  });

  it("keeps the vector of a version whose text folds as the last one's, an accent apart, with no call (cat §11.2)", async () => {
    let family = await catalog.family(screens, `Télécommande ${word("t")} ${tag}`);
    await drain();
    const kept = await vectorsOf(idOf(family));
    const calls = embedding.received.length;
    const title = (family["published"] as Json)["title"] as string;
    family = await catalog.save(family, { title: title.replace("Télécommande", "Telecommande") });
    family = await catalog.publish(family);
    expect((await jobsOf(idOf(family))).map((job) => [job.number, job.state, job.attempts])).toEqual([
      [1, "done", 1],
      [2, "done", 0],
    ]);
    expect(await drain()).toBe(0);
    expect(embedding.received.length).toBe(calls);
    expect(await vectorsOf(idOf(family))).toEqual(kept);
    expect((await studioEntry(idOf(family)))["index_status"]).toBe("current");
  });

  it("drops the vector of a call a publication made stale while it ran, on real connections (CAT-10)", async () => {
    let family = await catalog.family(screens, `Projecteur ${word("p")} ${tag}`);
    const before = (family["published"] as Json)["title"] as string;
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    embedding.script({ wait: gate });
    const calls = embedding.received.length;
    const used = await embeddingUsage();
    const working = workOnce(deps, { log });
    // The call runs, with no transaction open: the publication of a new text takes the entry's locks meanwhile.
    for (let i = 0; i < 200 && embedding.received.length === calls; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(embedding.received.slice(calls)).toEqual([before]);
    family = await catalog.save(family, { title: `Projecteur neuf ${word("n")} ${tag}` });
    family = await catalog.publish(family);
    release();
    expect(await working).toBe("worked");
    const [raced, current] = await jobsOf(idOf(family));
    expect(raced).toMatchObject({ number: 1, state: "stale", attempts: 1 });
    expect(current).toMatchObject({ number: 2, state: "pending" });
    expect(await vectorsOf(idOf(family))).toEqual([]);
    // The call was made: charged all the same.
    expect(await embeddingUsage()).toBe(used + 1);
    await drain();
    expect(await jobsOf(idOf(family))).toMatchObject([{ state: "stale" }, { state: "done" }]);
    expect((await studioEntry(idOf(family)))["index_status"]).toBe("current");
  });

  it("never reads the vector a worker wrote as a publication of a new text began, and drops it with the new one's (CAT-10)", async () => {
    let family = await catalog.family(screens, `Imprimante ${word("i")} ${tag}`);
    const before = (family["published"] as Json)["title"] as string;
    const after = `Imprimante neuve ${word("n")} ${tag}`;
    family = await catalog.save(family, { title: after });
    const entry = idOf(family);
    const calls = embedding.received.length;
    // The entry held harder than any command holds it: the worker's write, its job locked and its text found
    // current, waits on its vector's reference to the entry, and the publication on the entry. Let go, the
    // worker's key share and the publication's lock both hold (T24; ADR-062): the publication then waits on the
    // job, so the worker commits first, with no deadlock.
    const started: [Promise<string>?, Promise<Json>?] = [];
    await kit.sql.begin(async (tx) => {
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await tx`SELECT 1 FROM app.catalog_entry WHERE id = ${entry} FOR UPDATE`;
      const waiting = async (count: number) => {
        for (let look = 0; ; look += 1) {
          const [row] = await kit.sql<{ waiting: number }[]>`
            SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
            WHERE ${me?.pid ?? 0}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
          if ((row?.waiting ?? 0) >= count) return;
          if (look === 250) throw new Error("indexing: no one waited on the held entry");
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      };
      started[0] = workOnce(deps, { log });
      await waiting(1);
      started[1] = catalog.publish(family);
      await waiting(2);
    });
    const [working, publishing] = started;
    expect(await working).toBe("worked");
    family = (await publishing) ?? {};
    expect(embedding.received.slice(calls)).toEqual([before]);
    expect(await jobsOf(entry)).toMatchObject([
      { number: 1, state: "done", attempts: 1 },
      { number: 2, state: "pending" },
    ]);
    // The old text's vector is there, but nothing reads it: no index_status, no reindex counts it.
    const [old] = await vectorsOf(entry);
    expect(old?.text_sha256.equals(await textHash(before))).toBe(true);
    expect(await counted(entry)).toBe(false);
    expect((await studioEntry(entry))["index_status"]).toBe("pending");
    expect(await drain()).toBe(1);
    const hash = await textHash(after);
    expect((await vectorsOf(entry)).map((v) => v.text_sha256.equals(hash))).toEqual([true]);
    expect((await studioEntry(entry))["index_status"]).toBe("current");
  });

  it("takes an archived entry out of retrieval in the archive's transaction, its jobs stale", async () => {
    const family = await catalog.family(screens, `Barre de son ${word("b")} ${tag}`);
    await catalog.archive(idOf(family));
    expect(await kit.sql`SELECT 1 FROM app.catalog_search WHERE entry_id = ${idOf(family)}`).toHaveLength(0);
    expect(await jobsOf(idOf(family))).toMatchObject([{ state: "stale" }]);
    const calls = embedding.received.length;
    await drain();
    expect(embedding.received.length).toBe(calls);
    expect((await studioEntry(idOf(family)))["index_status"]).toBeUndefined();
  });

  it("is queued by a publication or an archive alone: no price, stock, registration or branch change makes a job (CAT-06)", async () => {
    // Every function that writes a job, and every trigger that calls one: 0040's, on a version's state and an
    // entry's archive.
    const writers = await kit.sql<{ name: string }[]>`
      SELECT p.proname AS name FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'app' AND p.prosrc ~ 'INSERT INTO app\\.catalog_index_job'
      ORDER BY 1`;
    expect(writers.map((row) => row.name)).toEqual(["queue_catalog_index"]);
    const callers = await kit.sql<{ name: string }[]>`
      SELECT p.proname AS name FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'app' AND p.prosrc ~ 'queue_catalog_index' AND p.proname <> 'queue_catalog_index'
      ORDER BY 1`;
    expect(callers.map((row) => row.name)).toEqual(["index_archived_entry", "index_published_version"]);
    const triggers = await kit.sql<{ name: string; table: string }[]>`
      SELECT t.tgname AS name, c.relname AS table
      FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
      JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
      WHERE p.proname IN ('index_archived_entry', 'index_published_version') ORDER BY 1`;
    expect(triggers).toEqual([
      { name: "catalog_entry_indexed", table: "catalog_entry" },
      { name: "catalog_version_indexed", table: "catalog_version" },
    ]);
  });

  it("queues nothing on registrations, a pause, a stock receipt or a new branch: one vector, no call (CAT-05, CAT-06)", async () => {
    const family = await catalog.family(screens, `Lecteur ${word("l")} ${tag}`);
    const variant = await catalog.variant(idOf(family), `Lecteur ${word("v")} ${tag}`);
    await drain();
    const jobs = async () => [...(await jobsOf(idOf(family))), ...(await jobsOf(idOf(variant)))];
    const before = await jobs();
    const calls = embedding.received.length;
    const city = await places.locality(true);
    const zone = await places.zone(city.id, true, `Gounghin ${tag}`);
    const boutique = await shop(kit, zone.id, [screens]);
    const rival = await shop(kit, zone.id, [screens]);
    const send = async (path: string, token: string, payload: Json) => {
      const answer = await call(kit, "POST", path, token, { payload, headers: { "idempotency-key": randomUUID() } });
      expect(answer.statusCode, answer.body).toBe(201);
      return answer.json<Json>();
    };
    const registrations: Json[] = [];
    for (const at of [boutique, rival]) {
      const batch = await send(`/v1/branches/${at.branchId}/products`, at.owner.access, {
        selections: [{ variant_id: idOf(variant), condition: "new" }],
        confirmed: true,
      });
      registrations.push((batch["results"] as Json[])[0]?.["registration"] as Json);
    }
    await send(`/v1/branches/${rival.branchId}/product-changes`, rival.owner.access, {
      changes: [{ action: "pause", registration_id: registrations[1]?.["id"], expected_version: 1 }],
      confirmed: true,
    });
    await send(`/v1/branches/${boutique.branchId}/stock-movements`, boutique.owner.access, {
      variant_id: idOf(variant),
      reason: "received",
      quantity: 4,
    });
    await addBranch(kit, boutique, zone.id, `Annexe ${tag}`);
    await drain();
    expect(await jobs()).toEqual(before);
    expect(embedding.received.length).toBe(calls);
    expect(await vectorsOf(idOf(variant))).toHaveLength(1);
    expect((await studioEntry(idOf(variant)))["index_status"]).toBe("current");
  });
});

describe("inference stopped and failures (ai §17; T69; ADR-061)", () => {
  it("suspends a job while ai_embeddings is off, with no call and no try, and resumes it once it's on", async () => {
    await embeddings(false);
    const family = await catalog.family(screens, `Enceinte ${word("s")} ${tag}`);
    const calls = embedding.received.length;
    await drain();
    expect(embedding.received.length).toBe(calls);
    expect(await jobsOf(idOf(family))).toMatchObject([{ state: "suspended", attempts: 0, tries: 0 }]);
    expect((await studioEntry(idOf(family)))["index_status"]).toBe("suspended");
    await embeddings(true);
    await settleOthers();
    await ensureCatalogUpkeep(deps);
    // The upkeep resumes it, and every other suspended job the database holds, then the worker makes them.
    await drain(deps, 5_000);
    expect(await jobsOf(idOf(family))).toMatchObject([{ state: "done", attempts: 1 }]);
    expect((await studioEntry(idOf(family)))["index_status"]).toBe("current");
  });

  it("fails a job after three tries, in Studio's words, never the provider's; Studio's retry, with its reason, makes it pending again (F25)", async () => {
    const family = await catalog.family(screens, `Décodeur ${word("d")} ${tag}`);
    embedding.script({ fail: "provider_unavailable" }, { vector: [1, 2, 3] }, { fail: "provider_refused" });
    for (let i = 0; i < 3; i += 1) {
      await drain();
      kit.clock.advance(15_000);
    }
    const [failed] = await jobsOf(idOf(family));
    expect(failed).toMatchObject({ state: "failed", failure: "provider_refused", attempts: 3, tries: 3 });
    expect((await studioEntry(idOf(family)))["index_status"]).toBe("failed");
    const id = failed?.id ?? "";
    const read = await call(kit, "GET", `/v1/studio/indexing-jobs/${id}`, admin.access);
    expect(read.statusCode, read.body).toBe(200);
    expect(read.json<Json>()).toMatchObject({
      id,
      entry: { id: idOf(family), kind: "family" },
      catalog_version: 1,
      model: "fake",
      state: "failed",
      failure: "provider_refused",
      attempts: 3,
    });

    const retry = (headers: Record<string, string>, payload: Json | undefined, token = admin.access) =>
      call(kit, "POST", `/v1/studio/indexing-jobs/${id}/retry`, token, {
        ...(payload === undefined ? {} : { payload }),
        headers,
      });
    const reason = { reason: "Le fournisseur répond de nouveau" };
    const key = randomUUID();
    const version = `"${String(failed?.version)}"`;
    expect((await retry({ "idempotency-key": key, "if-match": version }, undefined)).statusCode).toBe(422);
    expect((await retry({ "idempotency-key": randomUUID(), "if-match": version }, { reason: "" })).statusCode).toBe(
      422,
    );
    const keyless = await retry({ "if-match": version }, reason);
    expect(keyless.statusCode).toBe(422);
    expect(keyless.json<Json>()["param"]).toBe("Idempotency-Key");
    const stale = await retry(
      { "idempotency-key": randomUUID(), "if-match": `"${String((failed?.version ?? 0) + 5)}"` },
      reason,
    );
    expect(stale.statusCode).toBe(409);
    expect(stale.json<Json>()).toMatchObject({ code: "VERSION_CONFLICT", current_version: failed?.version });
    expect(
      (await retry({ "idempotency-key": randomUUID(), "if-match": version }, reason, support.access)).statusCode,
    ).toBe(403);
    const retried = await retry({ "idempotency-key": key, "if-match": version }, reason);
    expect(retried.statusCode, retried.body).toBe(201);
    expect(retried.json<Json>()).toMatchObject({
      id,
      state: "pending",
      attempts: 3,
      version: (failed?.version ?? 0) + 1,
    });
    expect(retried.json<Json>()["failure"]).toBeUndefined();
    // The same key answers the retry it made; another, the job no longer failed.
    const again = await retry({ "idempotency-key": key, "if-match": version }, reason);
    expect(again.statusCode).toBe(201);
    expect(again.body).toBe(retried.body);
    const twice = await retry(
      { "idempotency-key": randomUUID(), "if-match": `"${String((failed?.version ?? 0) + 1)}"` },
      reason,
    );
    expect(twice.statusCode).toBe(409);
    expect(twice.json<Json>()["code"]).toBe("STATE_CONFLICT");
    const [audited] = await kit.sql<{ actor_id: string; reason: string }[]>`
      SELECT actor_id, reason FROM app.audit_event WHERE action = 'indexing_job.retry' AND target_id = ${id}`;
    expect(audited).toEqual({ actor_id: admin.id, reason: reason.reason });

    await drain();
    expect(await jobsOf(idOf(family))).toMatchObject([{ state: "done", attempts: 4, tries: 1, failure: null }]);
  });

  it("counts the try of a worker that stopped mid-call, and fails a job left running past its tries, timed out", async () => {
    const family = await catalog.family(screens, `Routeur ${word("w")} ${tag}`);
    const [job] = await jobsOf(idOf(family));
    // As three claims leave it that each stopped during the call: running, three tries made, its lease run out.
    await kit.sql`
      UPDATE app.catalog_index_job SET state = 'running', attempts = 3, tries = 3, version = version + 1
      WHERE id = ${job?.id ?? ""}`;
    await kit.sql`
      UPDATE app.job SET state = 'running', claims = 3, attempts = 3,
             lease_until = ${new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) - 1000)}
      WHERE kind = 'catalog.embed' AND subject_id = ${job?.id ?? ""}`;
    const calls = embedding.received.length;
    await drain();
    expect(embedding.received.length).toBe(calls);
    expect(await jobsOf(idOf(family))).toMatchObject([{ state: "failed", failure: "timed_out", attempts: 3 }]);
  });

  it("has the upkeep fail a job whose call died while running, timed out, and give a job that lost its call a new one", async () => {
    const died = await catalog.family(screens, `Modem ${word("m")} ${tag}`);
    const lostTitle = `Répéteur ${word("r")} ${tag}`;
    const lost = await catalog.family(screens, lostTitle);
    const [running] = await jobsOf(idOf(died));
    const [pending] = await jobsOf(idOf(lost));
    // A claim that stopped mid-call, whose `catalog.embed` the worker then gave up on (dead); a pending job whose
    // `catalog.embed` was lost (a restore, a hand-made row).
    await kit.sql`
      UPDATE app.catalog_index_job SET state = 'running', attempts = 1, tries = 1, version = version + 1
      WHERE id = ${running?.id ?? ""}`;
    await kit.sql`
      UPDATE app.job SET state = 'dead', lease_until = NULL WHERE kind = 'catalog.embed' AND subject_id = ${running?.id ?? ""}`;
    await kit.sql`
      UPDATE app.job SET state = 'done', lease_until = NULL WHERE kind = 'catalog.embed' AND subject_id = ${pending?.id ?? ""}`;
    expect(await drain()).toBe(0);
    const calls = embedding.received.length;
    await ensureCatalogUpkeep(deps);
    await drain(deps, 5_000);
    expect(await jobsOf(idOf(died))).toMatchObject([{ state: "failed", failure: "timed_out", attempts: 1 }]);
    expect((await studioEntry(idOf(died)))["index_status"]).toBe("failed");
    expect(await jobsOf(idOf(lost))).toMatchObject([{ state: "done", attempts: 1, failure: null }]);
    expect(embedding.received.slice(calls)).toContain(lostTitle);
    expect((await studioEntry(idOf(lost)))["index_status"]).toBe("current");
  });
});

describe("S02 / Indexation (ai §17, §17.1; F23 to F27)", () => {
  const list = (query: string, token = admin.access) => call(kit, "GET", `/v1/studio/indexing-jobs${query}`, token);
  const page = (answer: LightMyRequestResponse): Json => {
    expect(answer.statusCode, answer.body).toBe(200);
    return answer.json<Json>();
  };

  it("lists the jobs newest first, page by page, one state's when asked, with the index's health, to the admin alone", async () => {
    await embeddings(false);
    const families: Json[] = [];
    for (let i = 0; i < 3; i += 1) families.push(await catalog.family(screens, `Tablette ${word("a")} ${tag}`));
    await drain();
    await embeddings(true);
    const mine = new Set(families.map(idOf));
    const first = page(await list("?state=suspended&limit=2"));
    expect((first["items"] as Json[]).map((item) => (item["entry"] as Json)["id"])).toEqual(
      families.slice(1).reverse().map(idOf),
    );
    expect(first).toMatchObject({ suspended: expect.any(Number) as number, server_time: expect.any(String) as string });
    expect(first["suspended"] as number).toBeGreaterThanOrEqual(3);
    for (const count of ["pending", "running", "failed", "stale"])
      expect(first[count], count).toEqual(expect.any(Number));
    const second = page(await list(`?state=suspended&limit=2&cursor=${first["next_cursor"] as string}`));
    expect(((second["items"] as Json[])[0]?.["entry"] as Json)["id"]).toBe(idOf(families[0] ?? {}));
    expect((second["items"] as Json[]).every((item) => item["state"] === "suspended")).toBe(true);
    const all = page(await list("?limit=100"));
    const shown = (all["items"] as Json[]).filter((item) => mine.has((item["entry"] as Json)["id"] as string));
    expect(shown).toHaveLength(3);
    // No text, vector, hash or query in any job (T57, T68).
    expect(Object.keys(shown[0] ?? {}).sort()).toEqual([
      "attempts",
      "catalog_version",
      "entry",
      "id",
      "model",
      "queued_at",
      "state",
      "version",
    ]);
    expect((await list("?cursor=idx_nothing_here")).statusCode).toBe(422);
    expect((await list("", support.access)).statusCode).toBe(403);
    expect((await list("", finance.access)).statusCode).toBe(403);
    expect((await call(kit, "GET", "/v1/studio/indexing-jobs", undefined)).statusCode).toBe(401);
    const guessed = await call(kit, "GET", `/v1/studio/indexing-jobs/idx_${word("g")}`, admin.access);
    expect(guessed.statusCode).toBe(404);
    expect((await call(kit, "GET", `/v1/studio/indexing-jobs/idx_${word("g")}`, support.access)).statusCode).toBe(403);
    // The upkeep resumes them, so the next tests start with nothing of this file's suspended.
    await settleOthers();
    await ensureCatalogUpkeep(deps);
    await drain(deps, 5_000);
  });

  it("measures the P95 from queued to done over the jobs publications queued, a reindex's left out, however long (ai §17.1)", async () => {
    const family = await catalog.family(screens, `Clavier ${word("k")} ${tag}`);
    kit.clock.advance(4_000);
    await drain();
    const window = () => kit.sql`
      state = 'done' AND queued_by = 'publication'
      AND finished_at > ${new Date(nowDate().getTime() - 7 * 86_400_000)} AND finished_at <= ${nowDate()}`;
    // Enough jobs done an hour ago, queued 30 days before, for the P95 to fall among them: past what 32 bits hold
    // in milliseconds. Each for a model of its own, beside the family's one done job.
    const [inWindow] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.catalog_index_job WHERE ${window()}`;
    const [job] = await jobsOf(idOf(family));
    const finished = new Date(nowDate().getTime() - 3_600_000);
    for (let i = 0; i < Math.ceil((inWindow?.n ?? 0) / 10) + 2; i += 1) {
      await kit.sql`
        INSERT INTO app.catalog_index_job (id, entry_id, number, text_sha256, model, queued_by, state, attempts, tries,
                                           version, queued_at, finished_at)
        SELECT app.random_id('idx'), entry_id, number, text_sha256, ${`@cf/test/old-${word("o")}`}, 'publication',
               'done', 1, 1, 1, ${new Date(finished.getTime() - 30 * 86_400_000)}, ${finished}
        FROM app.catalog_index_job WHERE id = ${job?.id ?? ""}`;
    }
    const shown = page(await list("?limit=1"));
    expect(shown["latency_p95_ms"]).toEqual(expect.any(Number));
    expect(shown["latency_p95_ms"] as number).toBeGreaterThan(2 ** 31);
    const [p95] = await kit.sql<{ ms: number }[]>`
      SELECT round(percentile_cont(0.95) WITHIN GROUP (
               ORDER BY GREATEST(0, EXTRACT(EPOCH FROM (finished_at - queued_at)) * 1000)))::float8 AS ms
      FROM app.catalog_index_job WHERE ${window()}`;
    expect(shown["latency_p95_ms"]).toBe(p95?.ms);
  });

  it("reads the reindex: the serving model's progress, none before any reindex, to the admin alone", async () => {
    const answer = await call(kit, "GET", "/v1/studio/ai/reindex", admin.access);
    expect(answer.statusCode, answer.body).toBe(200);
    const reindex = answer.json<Json>();
    const [counts] = await kit.sql<{ total: number }[]>`SELECT count(*)::int AS total FROM app.catalog_search`;
    // None on a database no reindex has run on yet (ci's); done after this file's reindex below, run before.
    expect(["none", "done"]).toContain(reindex["state"]);
    expect(reindex).toMatchObject({ model: "fake", total: counts?.total });
    expect(reindex["done"] as number).toBeLessThanOrEqual(reindex["total"] as number);
    expect((await call(kit, "GET", "/v1/studio/ai/reindex", support.access)).statusCode).toBe(403);
  });
});

describe("a reindex (ai §17; F23, F26)", () => {
  // A model of its own each run, so a database this file ran on before holds none of its vectors.
  const NEXT: ActiveModel = {
    role: "embedding",
    provider: "fake",
    model: `@cf/test/${word("e")}`,
    since: "2026-12-20T00:00:00Z",
    prices: { inputPer1k: 0, outputPer1k: 0, perAudioSecond: 0 },
  };

  const reindex = async () => {
    const answer = await call(kit, "GET", "/v1/studio/ai/reindex", admin.access);
    expect(answer.statusCode, answer.body).toBe(200);
    return answer.json<Json>();
  };

  it("indexes every current version for a new model, the old one serving until the new one has them all, a failed job holding it until Studio retries it, then serving", async () => {
    const fake = fakeEmbedding();
    const next: EmbeddingAdapter = { model: NEXT, embed: (text, signal) => fake.embed(text, signal) };
    const nextDeps: WorkerDeps = { ...deps, embedding: next };
    const indexed = await catalog.family(screens, `Casque ${word("c")} ${tag}`);
    await drain();
    expect((await studioEntry(idOf(indexed)))["index_status"]).toBe("current");

    // The worker runs the new model: its upkeep starts the reindex and queues a job for every current version.
    await settleOthers();
    await ensureCatalogUpkeep(nextDeps);
    expect(await workOnce(nextDeps, { log })).toBe("worked");
    const started = await reindex();
    expect(started).toMatchObject({
      state: "running",
      model: NEXT.model,
      done: 0,
      started_at: expect.any(String) as string,
    });
    expect(started["total"] as number).toBeGreaterThan(0);
    expect((await jobsOf(idOf(indexed))).map((job) => [job.model, job.state, job.queued_by]).sort()).toEqual([
      [NEXT.model, "pending", "reindex"],
      ["fake", "done", "publication"],
    ]);
    // The new model's job for it fails, as three refused calls leave it: the reindex waits for it, however long.
    const held = (await jobsOf(idOf(indexed))).find((job) => job.model === NEXT.model);
    await kit.sql`
      UPDATE app.catalog_index_job
      SET state = 'failed', failure = 'provider_refused', attempts = 3, tries = 3, finished_at = ${nowDate()},
          version = version + 1
      WHERE id = ${held?.id ?? ""}`;
    await kit.sql`
      UPDATE app.job SET state = 'done', lease_until = NULL WHERE kind = 'catalog.embed' AND subject_id = ${held?.id ?? ""}`;
    // The old model still serves what it indexed; a version published meanwhile is indexed for the new one alone.
    expect((await studioEntry(idOf(indexed)))["index_status"]).toBe("current");
    const meanwhile = await catalog.family(screens, `Micro ${word("o")} ${tag}`);
    expect((await jobsOf(idOf(meanwhile))).map((job) => [job.model, job.state])).toEqual([[NEXT.model, "pending"]]);
    expect((await studioEntry(idOf(meanwhile)))["index_status"]).toBe("pending");

    // Inference stopped: suspended, its progress kept.
    await embeddings(false);
    expect(await reindex()).toMatchObject({ state: "suspended", model: NEXT.model });
    await embeddings(true);

    await drain(nextDeps, 10_000);
    kit.clock.advance(61_000);
    await drain(nextDeps, 10_000);
    const waiting = await reindex();
    expect(waiting).toMatchObject({ state: "running", model: NEXT.model });
    expect(waiting["done"]).toBe((waiting["total"] as number) - 1);
    expect(await counted(idOf(indexed), NEXT.model)).toBe(false);
    // The old model still serves it.
    expect((await studioEntry(idOf(indexed)))["index_status"]).toBe("current");
    const [failed] = (await jobsOf(idOf(indexed))).filter((job) => job.model === NEXT.model);
    expect(failed).toMatchObject({ state: "failed", failure: "provider_refused" });
    const retried = await call(kit, "POST", `/v1/studio/indexing-jobs/${failed?.id ?? ""}/retry`, admin.access, {
      payload: { reason: "Le fournisseur répond de nouveau" },
      headers: { "idempotency-key": randomUUID(), "if-match": `"${String(failed?.version)}"` },
    });
    expect(retried.statusCode, retried.body).toBe(201);
    await drain(nextDeps, 10_000);
    kit.clock.advance(61_000);
    await drain(nextDeps, 10_000);
    const done = await reindex();
    expect(done).toMatchObject({ state: "done", model: NEXT.model, finished_at: expect.any(String) as string });
    expect(done["done"]).toBe(done["total"]);
    expect((await studioEntry(idOf(meanwhile)))["index_status"]).toBe("current");
    expect((await vectorsOf(idOf(indexed))).map((v) => v.model).sort()).toEqual([NEXT.model, "fake"].sort());

    // Back to the test adapter's model: a reindex again, which finds the vectors it kept with no call.
    await settleOthers();
    await ensureCatalogUpkeep(deps);
    await drain(deps, 10_000);
    kit.clock.advance(61_000);
    await drain(deps, 10_000);
    expect(await reindex()).toMatchObject({ state: "done", model: "fake" });
    expect((await studioEntry(idOf(indexed)))["index_status"]).toBe("current");
    expect((await studioEntry(idOf(meanwhile)))["index_status"]).toBe("current");
  });

  it("drops a reindex once the serving model is the active one again: its jobs stale, the serving model's kept", async () => {
    const other: ActiveModel = { ...NEXT, model: `@cf/test/${word("d")}` };
    const fake = fakeEmbedding({ keep: true });
    const otherDeps: WorkerDeps = {
      ...deps,
      embedding: { model: other, embed: (text, signal) => fake.embed(text, signal) },
    };
    const family = await catalog.family(screens, `Webcam ${word("w")} ${tag}`);
    await drain();
    await settleOthers();
    await ensureCatalogUpkeep(otherDeps);
    expect(await workOnce(otherDeps, { log })).toBe("worked");
    expect(await reindex()).toMatchObject({ state: "running", model: other.model, done: 0 });
    expect((await jobsOf(idOf(family))).map((job) => [job.model, job.state]).sort()).toEqual([
      [other.model, "pending"],
      ["fake", "done"],
    ]);
    // The worker runs the serving model again before the reindex ends: its upkeep, alone due, drops it.
    await settleOthers();
    await ensureCatalogUpkeep(deps);
    expect(await workOnce(deps, { log })).toBe("worked");
    const dropped = await reindex();
    expect(dropped).toMatchObject({ state: "none", model: "fake" });
    expect(dropped).not.toHaveProperty("started_at");
    expect(dropped).not.toHaveProperty("finished_at");
    expect((await jobsOf(idOf(family))).map((job) => [job.model, job.state]).sort()).toEqual([
      [other.model, "stale"],
      ["fake", "done"],
    ]);
    expect((await studioEntry(idOf(family)))["index_status"]).toBe("current");
    expect(fake.received).toEqual([]);
    await drain(deps, 5_000);
  });
});
