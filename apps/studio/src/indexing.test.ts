// S02 / Indexation's pickers and words (ai §17, §17.1; cat §3.2, §11.2; ADR-048; T9, T13, T57, T69): the
// contract's examples picked field by field, an answer the contract doesn't allow refused rather than
// guessed, a failure named in Studio's words, the state filter and cursor as the address carries them,
// a job's age, why indexing is suspended, from the budget and `ai_embeddings`'s switch, a new model's
// progress, and the retry's reason.
import { describe, expect, it } from "vitest";

import { pickSpending } from "./ai.ts";
import { contractExample } from "./contract-examples.ts";
import {
  ageWords,
  cursorOf,
  embeddingsSwitch,
  failureWords,
  indexingHref,
  indexingPath,
  indexStatusOf,
  indexStatusWords,
  jobHref,
  jobIdOf,
  jobPath,
  pickJob,
  pickJobPage,
  modelWords,
  pickReindex,
  progressOf,
  progressWords,
  retryBody,
  retryTypedOf,
  stateFilterOf,
  STATES,
  statusHref,
  stateWords,
  suspensionOf,
  versionWords,
  type PickedJobPage,
} from "./indexing.ts";

const NBSP = "\u00A0";
const present = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new Error("absent");
  return value;
};
const health = () => contractExample("listStudioIndexingJobs", "health");
const suspendedPage = () => contractExample("listStudioIndexingJobs", "suspended");
const failed = () => contractExample("getStudioIndexingJob", "failed");
const reindex = (example: "running" | "suspended" | "done" | "none") => contractExample("getStudioReindex", example);
const GEMMA = "@cf/google/embeddinggemma-2";
const with_ = (base: Record<string, unknown>, fields: Record<string, unknown>) => ({ ...base, ...fields });
const without = (base: Record<string, unknown>, field: string) =>
  Object.fromEntries(Object.entries(base).filter(([key]) => key !== field));

describe("a job", () => {
  it("picks the contract's failed job, with its reason, its end and its entry", () => {
    expect(pickJob(failed())).toEqual({
      id: "idx_telesahel_43ts_2",
      version: 1,
      entry: { id: "var_telesahel_43ts", kind: "variant", title: "Télésahel 43TS · 43 pouces" },
      catalogVersion: 2,
      model: GEMMA,
      state: "failed",
      failure: "provider_unavailable",
      attempts: 3,
      queuedAt: "2026-12-02T08:00:00Z",
      finishedAt: "2026-12-02T08:03:00Z",
    });
  });

  it("refuses a failed job without its reason, or with one the contract doesn't name", () => {
    expect(pickJob(without(failed(), "failure"))).toBeNull();
    expect(pickJob(with_(failed(), { failure: "Upstream 503: Workers AI capacity" }))).toBeNull();
    expect(pickJob(with_(failed(), { state: "done", failure: "quota" }))).toBeNull();
  });

  it("keeps a reason only on a failed job, and an end only on one that ended", () => {
    const retried = present(pickJob(with_(failed(), { state: "pending" })));
    expect(retried.failure).toBeNull();
    expect(retried.finishedAt).toBeNull();
    expect(present(pickJob(with_(failed(), { state: "stale", failure: undefined }))).finishedAt).toBe(
      "2026-12-02T08:03:00Z",
    );
    expect(present(pickJob(without(with_(failed(), { state: "done" }), "finished_at"))).finishedAt).toBeNull();
  });

  it("refuses every field the contract wouldn't write", () => {
    const base = failed();
    for (const changed of [
      without(base, "model"),
      with_(base, { model: "" }),
      with_(base, { model: "embedding gemma" }),
      with_(base, { model: "m".repeat(121) }),
      with_(base, { model: 2 }),
      with_(base, { state: "queued" }),
      with_(base, { id: "idx 1" }),
      with_(base, { version: 0 }),
      with_(base, { catalog_version: 1.5 }),
      with_(base, { attempts: -1 }),
      with_(base, { queued_at: "2026-12-02 08:00" }),
      with_(base, { finished_at: "hier" }),
      with_(base, { entry: { id: "var_x", kind: "product", title: "X" } }),
      with_(base, { entry: { id: "var_x", kind: "variant", title: "" } }),
      with_(base, { entry: { id: "var_x", kind: "variant", title: "TV\u202e43" } }),
      without(base, "entry"),
      without(base, "queued_at"),
      null,
      [],
    ]) {
      expect(pickJob(changed)).toBeNull();
    }
  });
});

describe("a page of jobs", () => {
  it("picks the contract's page with its counts, its latency and no age with nothing pending", () => {
    const page = present(pickJobPage(health(), null));
    expect(page.items.map((job) => [job.id, job.state])).toEqual([
      ["idx_telesahel_43ts_2", "failed"],
      ["idx_ecranor_43ex1_1", "done"],
    ]);
    expect(page).toMatchObject({
      next: null,
      pending: 0,
      running: 0,
      suspended: 0,
      failed: 1,
      oldestPendingAt: null,
      latencyP95Ms: 21_000,
      serverTime: "2026-12-02T08:40:00Z",
    });
    expect(present(pickJobPage(suspendedPage(), "suspended")).latencyP95Ms).toBeNull();
  });

  it("keeps the oldest pending job's publication only while one is pending", () => {
    const oldest = "2026-12-01T16:25:00Z";
    expect(present(pickJobPage(with_(health(), { pending: 3, oldest_pending_at: oldest }), null)).oldestPendingAt).toBe(
      oldest,
    );
    expect(present(pickJobPage(with_(health(), { oldest_pending_at: oldest }), null)).oldestPendingAt).toBeNull();
  });

  it("refuses a page for another state than the one asked for", () => {
    expect(pickJobPage(health(), "failed")).toBeNull();
    expect(pickJobPage(suspendedPage(), "suspended")).not.toBeNull();
  });

  it("refuses a page Studio can't read whole", () => {
    const base = health();
    const items = base["items"] as readonly unknown[];
    for (const changed of [
      with_(base, { items: [items[0], items[0]] }),
      with_(base, { items: [...items, { id: "idx_x" }] }),
      with_(base, { items: Array.from({ length: 101 }, () => items[0]) }),
      with_(base, { pending: -1 }),
      with_(base, { failed: "1" }),
      with_(base, { running: -1 }),
      without(base, "running"),
      with_(base, { running: null }),
      with_(base, { latency_p95_ms: 2.5 }),
      with_(base, { oldest_pending_at: "demain" }),
      with_(base, { next_cursor: "" }),
      with_(base, { next_cursor: "x".repeat(513) }),
      without(base, "server_time"),
      without(base, "suspended"),
    ]) {
      expect(pickJobPage(changed, null)).toBeNull();
    }
  });

  it("follows the API's cursor", () => {
    expect(present(pickJobPage(with_(health(), { next_cursor: "c_2" }), null)).next).toBe("c_2");
  });
});

describe("the reindex", () => {
  it("picks the contract's reindex in each state, with its progress and its start", () => {
    expect(pickReindex(reindex("running"))).toEqual({
      state: "running",
      done: 18,
      total: 24,
      startedAt: "2026-12-02T08:00:00Z",
    });
    expect(present(pickReindex(reindex("suspended"))).state).toBe("suspended");
    expect(pickReindex(reindex("done"))).toMatchObject({ state: "done", done: 24, total: 24 });
    expect(pickReindex(reindex("none"))).toMatchObject({ state: "none", startedAt: null });
    // Versions published since a reindex was done: read, whatever the card makes of it.
    expect(present(pickReindex(with_(reindex("done"), { total: 25 }))).total).toBe(25);
  });

  it("keeps a start only on a reindex", () => {
    expect(present(pickReindex(with_(reindex("none"), { started_at: "2026-12-02T08:00:00Z" }))).startedAt).toBeNull();
  });

  it("refuses a reindex the contract wouldn't write, or whose figures don't hold together", () => {
    const base = reindex("running");
    for (const changed of [
      with_(base, { state: "paused" }),
      with_(base, { done: 25 }),
      with_(base, { done: -1 }),
      with_(base, { total: 2.5 }),
      with_(base, { started_at: "hier" }),
      with_(base, { finished_at: "demain" }),
      without(base, "server_time"),
      without(base, "total"),
      null,
      [],
    ]) {
      expect(pickReindex(changed)).toBeNull();
    }
  });

  it("shows only a reindex under way, never none, one done or an empty one", () => {
    expect(progressOf(pickReindex(reindex("running")))).toBe("running");
    expect(progressOf(pickReindex(reindex("suspended")))).toBe("suspended");
    expect(progressOf(pickReindex(reindex("done")))).toBeNull();
    expect(progressOf(pickReindex(reindex("none")))).toBeNull();
    // `none` with versions left may be the first indexing or a version published since: not told apart.
    expect(progressOf(pickReindex(with_(reindex("none"), { done: 3 })))).toBeNull();
    expect(progressOf(pickReindex(with_(reindex("running"), { done: 0, total: 0 })))).toBeNull();
    expect(progressOf(null)).toBeNull();
  });

  it("says how far it has come, one version or several, since when, or paused", () => {
    const running = present(pickReindex(reindex("running")));
    const when = () => "2 décembre";
    expect(progressWords(running, when)).toBe("18 versions prêtes sur 24, depuis le 2 décembre");
    expect(progressWords({ ...running, startedAt: null }, when)).toBe("18 versions prêtes sur 24");
    expect(progressWords({ ...running, done: 1, state: "suspended" }, when)).toBe("1 version prête sur 24, en pause");
    expect(progressWords({ ...running, done: 0, startedAt: null }, when)).toBe("0 version prête sur 24");
  });

  it("names the test adapter's model by its words, any other by its name", () => {
    expect(modelWords("fake")).toBe("Adaptateur de test");
    expect(modelWords(GEMMA)).toBe(GEMMA);
  });
});

describe("the retry's reason", () => {
  it("sends the reason trimmed, and nothing without one or with one too long", () => {
    expect(retryBody({ reason: "  Le service répond de nouveau.\n" })).toEqual({
      reason: "Le service répond de nouveau.",
    });
    expect(retryBody({ reason: "" })).toBeNull();
    expect(retryBody({ reason: " \n " })).toBeNull();
    expect(retryBody({ reason: "a".repeat(501) })).toBeNull();
    expect(retryBody({ reason: "a".repeat(500) })).toEqual({ reason: "a".repeat(500) });
  });

  it("reads anything the browser sends that isn't text as empty", () => {
    expect(retryTypedOf({ reason: "Motif" })).toEqual({ reason: "Motif" });
    expect(retryTypedOf({ reason: null })).toEqual({ reason: "" });
    expect(retryTypedOf({})).toEqual({ reason: "" });
  });
});

describe("an entry's index status", () => {
  it("names the four statuses, and no other", () => {
    expect(["current", "pending", "failed", "suspended"].map(indexStatusOf)).toEqual([
      "current",
      "pending",
      "failed",
      "suspended",
    ]);
    expect(indexStatusOf("stale")).toBeNull();
    expect(indexStatusOf(undefined)).toBeNull();
    expect(
      ["current", "pending", "failed", "suspended"].map((s) => indexStatusWords(present(indexStatusOf(s)))),
    ).toEqual(["À jour", "En attente", "En échec", "Suspendue"]);
  });

  it("leads to the jobs in the state it names", () => {
    expect(statusHref("current")).toBe("/reglages/ia/indexation");
    expect(statusHref("pending")).toBe("/reglages/ia/indexation");
    expect(statusHref("failed")).toBe("/reglages/ia/indexation?etat=en-echec");
    expect(statusHref("suspended")).toBe("/reglages/ia/indexation?etat=suspendus");
  });
});

describe("the page's address", () => {
  it("reads each state's French word, and nothing else, as a filter", () => {
    expect(STATES.map((state) => stateFilterOf(indexingHref(state).split("etat=")[1]))).toEqual([...STATES]);
    expect(stateFilterOf("failed")).toBeNull();
    expect(stateFilterOf(["en-echec"])).toBeNull();
    expect(stateFilterOf(undefined)).toBeNull();
  });

  it("carries the state and the cursor, to the API in its own words", () => {
    expect(indexingHref(null)).toBe("/reglages/ia/indexation");
    expect(indexingHref("stale", "c 2")).toBe("/reglages/ia/indexation?etat=perimes&curseur=c+2");
    expect(indexingPath(null)).toBe("/v1/studio/indexing-jobs");
    expect(indexingPath("failed", "c_2")).toBe("/v1/studio/indexing-jobs?state=failed&cursor=c_2");
    expect(cursorOf("c_2")).toBe("c_2");
    expect(cursorOf("")).toBeNull();
    expect(cursorOf(["c_2"])).toBeNull();
  });

  it("names a job by an id the contract allows", () => {
    expect(jobIdOf("idx_telesahel_43ts_2")).toBe("idx_telesahel_43ts_2");
    expect(jobIdOf("../x")).toBeNull();
    expect(jobHref("idx_1")).toBe("/reglages/ia/indexation/idx_1");
    // The list's place, for the way back.
    expect(jobHref("idx_1", "failed", "c_2")).toBe("/reglages/ia/indexation/idx_1?etat=en-echec&curseur=c_2");
    expect(jobPath("idx_1")).toBe("/v1/studio/indexing-jobs/idx_1");
  });
});

describe("words", () => {
  it("names each state and failure", () => {
    expect(STATES.map(stateWords)).toEqual(["En attente", "En cours", "Suspendu", "En échec", "Périmé", "Terminé"]);
    expect(failureWords("timed_out")).toBe("Le service de calcul n’a pas répondu à temps.");
    expect(failureWords("provider_refused")).toBe("Le service de calcul a refusé l’appel.");
    expect(versionWords(2)).toBe("Version 2");
  });

  it("says a job's age in its two larger units, never broken", () => {
    const now = "2026-12-18T10:15:00Z";
    expect(ageWords("2026-12-17T18:00:00Z", now)).toBe(`16${NBSP}h${NBSP}15${NBSP}min`);
    expect(ageWords("2026-12-18T09:15:00Z", now)).toBe(`1${NBSP}h`);
    expect(ageWords("2026-12-18T10:03:30Z", now)).toBe(`11${NBSP}min`);
    expect(ageWords("2026-12-18T10:14:15Z", now)).toBe(`45${NBSP}s`);
    expect(ageWords("2026-12-16T06:15:00Z", now)).toBe(`2${NBSP}j${NBSP}4${NBSP}h`);
    expect(ageWords("2026-12-16T10:15:00Z", now)).toBe(`2${NBSP}j`);
    expect(ageWords("2026-12-18T10:16:00Z", now)).toBe(`0${NBSP}s`);
  });
});

describe("why indexing is suspended", () => {
  const switches = (name: string) => contractExample("listFeatureSwitches", name);
  const page = (fields: Partial<PickedJobPage> = {}): PickedJobPage => ({
    ...present(pickJobPage(health(), null)),
    ...fields,
  });
  const spending = (name: string) => present(pickSpending(contractExample("getStudioAiBudget", name)));

  it("reads `ai_embeddings` at the platform: on, off, or off by default", () => {
    expect(embeddingsSwitch(switches("ai"))).toEqual({ enabled: true, since: "2026-12-01T10:00:00Z" });
    expect(embeddingsSwitch(switches("pilot"))).toEqual({ enabled: false, since: null });
    const off = {
      items: [
        {
          key: "ai_embeddings",
          scope: "platform",
          scope_id: "platform",
          enabled: false,
          changed_at: "2026-12-02T08:00:00Z",
        },
      ],
    };
    expect(embeddingsSwitch(off)).toEqual({ enabled: false, since: "2026-12-02T08:00:00Z" });
  });

  it("can't read a switch list the contract wouldn't write", () => {
    const item = {
      key: "ai_embeddings",
      scope: "platform",
      scope_id: "platform",
      enabled: true,
      changed_at: "2026-12-02T08:00:00Z",
    };
    expect(embeddingsSwitch({ items: [item, item] })).toBeNull();
    expect(embeddingsSwitch({ items: [{ ...item, enabled: "yes" }] })).toBeNull();
    expect(embeddingsSwitch({ items: [{ ...item, changed_at: undefined }] })).toBeNull();
    expect(embeddingsSwitch({})).toBeNull();
    expect(embeddingsSwitch(null)).toBeNull();
  });

  it("runs with nothing suspended, the budget under its limit and the switch on", () => {
    expect(suspensionOf(page(), spending("under"), { enabled: true, since: null })).toBeNull();
    // What Studio couldn't read says nothing: the jobs' count decides.
    expect(suspensionOf(page(), null, null)).toBeNull();
  });

  it("names the budget's stop with when it's renewed, and the switch off", () => {
    expect(suspensionOf(page(), spending("stopped"), { enabled: true, since: null })).toEqual({
      budget: { month: "2026-12", resumesAt: "2027-01-01T00:00:00Z" },
      switchOff: null,
      resuming: false,
    });
    expect(suspensionOf(page({ suspended: 4 }), spending("under"), { enabled: false, since: null })).toEqual({
      budget: null,
      switchOff: { since: null },
      resuming: false,
    });
  });

  it("tells jobs that go back in the queue, once nothing stops them, from a reason Studio couldn't read", () => {
    const nothing = { budget: null, switchOff: null };
    const on = { enabled: true, since: null };
    expect(suspensionOf(page({ suspended: 1 }), spending("under"), on)).toEqual({ ...nothing, resuming: true });
    expect(suspensionOf(page({ suspended: 1 }), null, null)).toEqual({ ...nothing, resuming: false });
    expect(suspensionOf(page({ suspended: 1 }), spending("under"), null)).toEqual({ ...nothing, resuming: false });
    expect(suspensionOf(page({ suspended: 1 }), null, on)).toEqual({ ...nothing, resuming: false });
  });
});
