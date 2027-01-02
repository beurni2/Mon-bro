// S02 / Archivage on Studio's server (app/(studio)/catalogue/produits/[id]/archiver/steps.ts and
// actions.ts), with the API client, the viewer's roles, the cookies and the sign-out replaced: the
// preview changes nothing and starts the archive's key (T54); the archive goes out only with a
// reason, its key kept while the body is the same; each answer the contract allows (PREVIEW_STALE,
// NOT_FOUND, STATE_CONFLICT, FORBIDDEN, 401) leads to its own state; an archive that got no answer
// stays in doubt until an answer to its own key settles it; an answer about another entry shows
// nothing as done; and the state the browser sends back is checked, for the entry the form names.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { archiveStep } from "../app/(studio)/catalogue/produits/[id]/archiver/actions.ts";
import {
  applyArchive,
  archiveEntryOf,
  previewArchive,
  staleFrom,
  stateOf,
  type ArchiveState,
  type Outcome,
  type Previewed,
} from "../app/(studio)/catalogue/produits/[id]/archiver/steps.ts";
import { call, type ApiResult, type ArchiveBody, type ArchivePreviewBody, type CatalogEntryBody } from "./api.ts";
import { mockCookie, sessionState } from "./cookies.ts";
import { endSession } from "./sign-out.ts";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect ${to}`);
  }),
}));
vi.mock("./cookies.ts", () => ({ sessionState: vi.fn(), mockCookie: vi.fn() }));
vi.mock("./sign-out.ts", () => ({ endSession: vi.fn() }));
vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);
const NB = "\u00a0";
const KEY = "0f8b6c1e-6a4e-4c1f-9a51-3b8d1c2e4f70";
const ENTRY = "var_tcl_43_smart_tv";
const START: ArchiveState = { view: "start", entryId: ENTRY };

const PREVIEW: ArchivePreviewBody = {
  preview_id: "cap_tcl_43",
  entry: { id: ENTRY, kind: "variant", title: "TCL 43″ Smart TV Wi-Fi" },
  affected: { variants: 0, registrations: 2, open_requests: 1, open_offers: 3 },
  expires_at: "2026-12-02T08:50:00Z",
  server_time: "2026-12-02T08:40:00Z",
};
const PREVIEWED: Previewed = { body: PREVIEW, at: `2${NB}décembre à 08:40` };

const ARCHIVED: ArchiveBody = {
  id: "car_tcl_43",
  entry: PREVIEW.entry,
  reason: "Retirer cette référence des nouvelles activités.",
  by: { display_name: "Ben" },
  archived_at: "2026-12-02T08:41:00Z",
};

// The archive as the page keeps it: the entry by id and title, the reason, the name, the time.
const SHOWN = {
  entry: { id: ENTRY, title: "TCL 43″ Smart TV Wi-Fi" },
  reason: "Retirer cette référence des nouvelles activités.",
  name: "Ben",
  at: `2${NB}décembre à 08:41`,
};

const previewing = (fields: Partial<Extract<ArchiveState, { view: "preview" }>> = {}) =>
  ({ view: "preview", preview: PREVIEWED, command: { key: KEY, sentFor: null }, reason: "", ...fields }) as const;

const refusal = (status: number, code: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}` } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };

const stateIn = (outcome: Outcome): ArchiveState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue("code=201");
});

describe("a preview", () => {
  it("asks the contract's preview for the entry, and starts the archive with a new key", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: PREVIEW });
    const state = stateIn(await previewArchive(START, ENTRY, "", "tok", undefined));
    expect(called).toHaveBeenCalledWith("previewCatalogArchive", {
      method: "post",
      path: "/v1/studio/catalog-archive-previews",
      body: { entry_id: ENTRY },
      token: "tok",
      mock: undefined,
    });
    expect(state).toMatchObject({ view: "preview", preview: PREVIEWED, command: { sentFor: null }, reason: "" });
    if (state.view !== "preview") throw new Error("the preview");
    expect(state.command.key).toMatch(/^[0-9a-f-]{36}$/u);
  });

  it("opens nothing from a preview of another entry", async () => {
    called.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { ...PREVIEW, entry: { ...PREVIEW.entry, id: "var_autre" } },
    });
    expect(stateIn(await previewArchive(START, ENTRY, "", "tok", undefined))).toEqual({
      view: "start",
      entryId: ENTRY,
      problem: { kind: "unreachable" },
    });
  });

  it("from an out-of-date preview, keeps the reason typed for the new one", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: PREVIEW });
    const stale = { view: "stale", entryId: ENTRY, preview: PREVIEWED, reason: "Doublon retiré" } as const;
    expect(stateIn(await previewArchive(stale, ENTRY, "Doublon retiré", "tok", undefined))).toMatchObject({
      view: "preview",
      reason: "Doublon retiré",
    });
  });

  it("says an entry archived meanwhile or never published can't be archived from here", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await previewArchive(START, ENTRY, "", "tok", undefined))).toEqual({
      view: "decided",
      entryId: ENTRY,
    });
  });

  it("says the entry is gone when the API doesn't show it (T7)", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(stateIn(await previewArchive(START, ENTRY, "", "tok", undefined))).toEqual({
      view: "start",
      entryId: ENTRY,
      problem: { kind: "gone" },
    });
  });

  it("says what failed where it was asked: the start, or the out-of-date preview with its reason", async () => {
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await previewArchive(START, ENTRY, "", "tok", undefined))).toEqual({
      view: "start",
      entryId: ENTRY,
      problem: { kind: "unreachable" },
    });
    called.mockResolvedValueOnce(refusal(400, "INVALID_REQUEST"));
    const stale = { view: "stale", entryId: ENTRY, preview: null, reason: "" } as const;
    expect(stateIn(await previewArchive(stale, ENTRY, "Doublon retiré", "tok", undefined))).toEqual({
      ...stale,
      reason: "Doublon retiré",
      problem: { kind: "refused", reference: "req_invalid_request" },
    });
  });

  it("shows the refusal without signing out, and ends the session the API no longer takes", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await previewArchive(START, ENTRY, "", "tok", undefined))).toEqual({
      view: "refused",
      entryId: ENTRY,
      operation: "previewCatalogArchive",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await previewArchive(START, ENTRY, "", "tok", undefined)).toEqual({ ended: true });
  });
});

describe("an archive", () => {
  it("sends the preview's id and the trimmed reason with the preview's key", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: ARCHIVED, answeredAt: "2026-12-02T08:41:01Z" });
    const outcome = await applyArchive(
      previewing(),
      "  Retirer cette référence des nouvelles activités. ",
      "tok",
      undefined,
    );
    expect(called).toHaveBeenCalledWith("archiveCatalogEntry", {
      method: "post",
      path: "/v1/studio/catalog-archives",
      body: { preview_id: "cap_tcl_43", reason: "Retirer cette référence des nouvelles activités." },
      token: "tok",
      idempotencyKey: KEY,
      mock: undefined,
    });
    expect(outcome).toEqual({
      ended: false,
      state: { view: "archived", archive: SHOWN },
    });
  });

  it("isn't sent without a reason, and says so, keeping the key and the doubt", async () => {
    expect(stateIn(await applyArchive(previewing(), "   ", "tok", undefined))).toEqual(
      previewing({ reason: "   ", reasonMissing: true }),
    );
    expect(stateIn(await applyArchive(previewing({ unanswered: KEY }), "", "tok", undefined))).toEqual(
      previewing({ unanswered: KEY, reasonMissing: true }),
    );
    expect(called).not.toHaveBeenCalled();
  });

  it("isn't sent with a reason longer than the contract takes", async () => {
    const long = "x".repeat(501);
    expect(stateIn(await applyArchive(previewing(), long, "tok", undefined))).toEqual(
      previewing({ reason: long, reasonMissing: true }),
    );
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps the key for a retry of the same body, and makes a new one once the reason changed (T54)", async () => {
    called.mockResolvedValue(unreachable);
    const first = stateIn(await applyArchive(previewing(), "Doublon retiré", "tok", undefined));
    if (first.view !== "preview") throw new Error("still the preview");
    expect(first).toMatchObject({ problem: { kind: "unreachable" }, reason: "Doublon retiré", unanswered: KEY });
    expect(first.command.key).toBe(KEY);
    const again = stateIn(await applyArchive(first, "Doublon retiré", "tok", undefined));
    if (again.view !== "preview") throw new Error("still the preview");
    expect(again.command).toEqual(first.command);
    const edited = stateIn(await applyArchive(again, "Référence retirée", "tok", undefined));
    if (edited.view !== "preview") throw new Error("still the preview");
    expect(edited.command.key).not.toBe(KEY);
    expect(called.mock.calls.map(([, request]) => request.idempotencyKey)).toEqual([KEY, KEY, edited.command.key]);
  });

  it("shows a preview the API no longer takes as out of date, with its counts and the reason kept", async () => {
    for (const code of ["PREVIEW_STALE", "NOT_FOUND"]) {
      called.mockResolvedValueOnce(refusal(code === "NOT_FOUND" ? 404 : 409, code));
      expect(await applyArchive(previewing(), "Doublon retiré", "tok", undefined)).toEqual({
        ended: false,
        state: { view: "stale", entryId: ENTRY, preview: PREVIEWED, reason: "Doublon retiré" },
      });
    }
  });

  it("says an entry archived meanwhile can't be archived again", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await applyArchive(previewing(), "Doublon retiré", "tok", undefined))).toEqual({
      view: "decided",
      entryId: ENTRY,
    });
  });

  it("shows nothing as done when the answer is about another entry, and stays in doubt", async () => {
    called.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: { ...ARCHIVED, entry: { ...ARCHIVED.entry, id: "var_autre" } },
    });
    const state = stateIn(await applyArchive(previewing(), "Doublon retiré", "tok", undefined));
    expect(state).toMatchObject({
      view: "preview",
      reason: "Doublon retiré",
      unanswered: KEY,
      problem: { kind: "unreachable" },
      command: { key: KEY },
    });
  });

  it("shows the refusal, ends a session the API no longer takes, and starts a new key after IDEMPOTENCY_MISMATCH", async () => {
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await applyArchive(previewing(), "Doublon retiré", "tok", undefined))).toEqual({
      view: "refused",
      entryId: ENTRY,
      operation: "archiveCatalogEntry",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await applyArchive(previewing(), "Doublon retiré", "tok", undefined)).toEqual({ ended: true });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const state = stateIn(await applyArchive(previewing(), "Doublon retiré", "tok", undefined));
    if (state.view !== "preview") throw new Error("still the preview");
    expect(state.command.key).not.toBe(KEY);
    expect(state.problem).toEqual({ kind: "refused", reference: "req_idempotency_mismatch" });
  });
});

describe("an archive that got no answer", () => {
  it("leaves it in doubt: an out-of-date or decided answer to an edited body says it may have been made", async () => {
    for (const [status, code, view] of [
      [409, "PREVIEW_STALE", "stale"],
      [404, "NOT_FOUND", "stale"],
      [409, "STATE_CONFLICT", "decided"],
    ] as const) {
      called.mockResolvedValueOnce(unreachable);
      const first = stateIn(await applyArchive(previewing(), "Doublon retiré", "tok", undefined));
      expect(first).toMatchObject({ view: "preview", unanswered: KEY, problem: { kind: "unreachable" } });
      if (first.view !== "preview") throw new Error("still the preview");
      called.mockResolvedValueOnce(refusal(status, code));
      const after = stateIn(await applyArchive(first, "Référence retirée", "tok", undefined));
      expect(after).toMatchObject({ view, uncertain: true });
    }
  });

  it("is settled by the same key's answer: then nothing was archived", async () => {
    called.mockResolvedValueOnce(unreachable);
    const first = stateIn(await applyArchive(previewing(), "Doublon retiré", "tok", undefined));
    if (first.view !== "preview") throw new Error("still the preview");
    called.mockResolvedValueOnce(refusal(409, "PREVIEW_STALE"));
    expect(stateIn(await applyArchive(first, "Doublon retiré", "tok", undefined))).toEqual({
      view: "stale",
      entryId: ENTRY,
      preview: PREVIEWED,
      reason: "Doublon retiré",
    });
  });

  it("keeps the doubt after IDEMPOTENCY_MISMATCH, which says the key was taken with another body", async () => {
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const state = stateIn(await applyArchive(previewing({ unanswered: KEY }), "Doublon retiré", "tok", undefined));
    expect(state).toMatchObject({ view: "preview", unanswered: KEY });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    expect(stateIn(await applyArchive(previewing(), "Doublon retiré", "tok", undefined))).toMatchObject({
      unanswered: KEY,
    });
  });

  it("keeps the doubt through a refusal, and as * once two keys went unanswered", async () => {
    called.mockResolvedValueOnce(unreachable);
    const doubtful = stateIn(await applyArchive(previewing(), "Doublon retiré", "tok", undefined));
    if (doubtful.view !== "preview") throw new Error("still the preview");
    called.mockResolvedValueOnce(refusal(400, "INVALID_REQUEST"));
    const refused = stateIn(await applyArchive(doubtful, "Autre motif", "tok", undefined));
    expect(refused).toMatchObject({ unanswered: KEY, problem: { kind: "refused" } });
    if (refused.view !== "preview") throw new Error("still the preview");
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await applyArchive(refused, "Autre motif", "tok", undefined))).toMatchObject({
      unanswered: "*",
    });
  });

  it("keeps the doubt through a throttle, which the API answers before it looks up the key", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const doubtful = stateIn(await applyArchive(previewing(), "Doublon retiré", "tok", undefined));
    if (doubtful.view !== "preview") throw new Error("still the preview");
    expect(stateIn(await applyArchive(doubtful, "Doublon retiré", "tok", undefined))).toMatchObject({
      unanswered: KEY,
    });
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = stateIn(await applyArchive(previewing(), "Doublon retiré", "tok", undefined));
    expect(throttled).toMatchObject({ view: "preview", problem: { kind: "refused" } });
    expect(throttled).not.toHaveProperty("unanswered");
  });
});

describe("what goes to the browser (T9)", () => {
  it("keeps only the preview's and the archive's fields the page shows", async () => {
    called.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { ...PREVIEW, note: "x", entry: { ...PREVIEW.entry, aliases: ["tv"] } },
    });
    const previewed = stateIn(await previewArchive(START, ENTRY, "", "tok", undefined));
    if (previewed.view !== "preview") throw new Error("the preview");
    expect(previewed.preview).toEqual(PREVIEWED);
    called.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: { ...ARCHIVED, by: { ...ARCHIVED.by, phone: "70000000" }, extra: 1 },
      answeredAt: "2026-12-02T08:41:01Z",
    });
    expect(stateIn(await applyArchive(previewing(), "Retirer.", "tok", undefined))).toEqual({
      view: "archived",
      archive: SHOWN,
    });
    called.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: { ...ARCHIVED, by: {} },
      answeredAt: "2026-12-02T08:41:01Z",
    });
    expect(stateIn(await applyArchive(previewing(), "Retirer.", "tok", undefined))).toMatchObject({
      archive: { name: null },
    });
  });

  it("keeps the counts of a product Le Prix du Jour follows, and nothing about anyone (cat §9.3, T8)", async () => {
    const daily = { registrations: 2, prices: 2, price_inquiries: 1, price_alerts: 3 };
    called.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        ...PREVIEW,
        affected: { ...PREVIEW.affected, daily_pack: { ...daily, buyers: ["usr_deb"] } as never },
      },
    });
    expect(stateIn(await previewArchive(START, ENTRY, "", "tok", undefined))).toMatchObject({
      preview: { body: { affected: { ...PREVIEW.affected, daily_pack: daily } } },
    });
    // What the browser sends back is checked the same, and a count that isn't one is dropped.
    const kept = { ...PREVIEW, affected: { ...PREVIEW.affected, daily_pack: { ...daily, prices: -2 } } };
    expect(stateOf({ ...previewing(), preview: { ...PREVIEWED, body: kept } }, ENTRY)).toMatchObject({
      preview: { body: { affected: { daily_pack: { registrations: 2, price_inquiries: 1, price_alerts: 3 } } } },
    });
  });

  it("keeps the reservations held, the units on hand and the plans that sell it or ask for it, and drops a count that isn't one (T8)", async () => {
    const affected = { ...PREVIEW.affected, reservations: 1, units: 4, campaigns: 2, open_buying_plans: 3 };
    called.mockResolvedValueOnce({ ok: true, status: 200, data: { ...PREVIEW, affected } });
    expect(stateIn(await previewArchive(START, ENTRY, "", "tok", undefined))).toMatchObject({
      preview: { body: { affected } },
    });
    const sent = {
      ...PREVIEW,
      affected: { ...affected, units: 1.5, campaigns: -1, open_buying_plans: "3", buyers: ["usr_deb"] },
    };
    const state = stateOf({ ...previewing(), preview: { ...PREVIEWED, body: sent } }, ENTRY);
    expect(state.view === "preview" && state.preview.body.affected).toEqual({ ...PREVIEW.affected, reservations: 1 });
  });

  it("opens nothing from a preview Studio can't read", async () => {
    called.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { ...PREVIEW, affected: { ...PREVIEW.affected, open_offers: -1 } },
    });
    expect(stateIn(await previewArchive(START, ENTRY, "", "tok", undefined))).toEqual({
      view: "start",
      entryId: ENTRY,
      problem: { kind: "unreachable" },
    });
  });

  it("gives the page the published version's title alone, and nothing for a product never published", () => {
    const version = {
      number: 1,
      title: "TCL 43″ Smart TV Wi-Fi",
      brand: "TCL",
      model: "43S5400",
      attributes: [],
      placeholder: true,
    };
    const entry = {
      id: ENTRY,
      kind: "variant",
      state: "published",
      published: version,
      draft: { ...version, number: 2, title: "TCL 43 pouces (brouillon)" },
    } as unknown as CatalogEntryBody;
    const card = archiveEntryOf(entry);
    expect(card).toEqual({ id: ENTRY, kind: "variant", title: "TCL 43″ Smart TV Wi-Fi" });
    expect(archiveEntryOf({ ...entry, published: undefined } as unknown as CatalogEntryBody)).toBeNull();
  });
});

describe("a preview whose time ran out in the page", () => {
  it("becomes the out-of-date step with the reason typed, in doubt if an archive went unanswered", () => {
    expect(staleFrom(previewing(), "Doublon retiré")).toEqual({
      view: "stale",
      entryId: ENTRY,
      preview: PREVIEWED,
      reason: "Doublon retiré",
    });
    expect(staleFrom(previewing({ unanswered: KEY }), "")).toMatchObject({ view: "stale", uncertain: true });
  });

  it("keeps the doubt where the new preview fails or finds the entry decided, and drops it with a new preview", async () => {
    const stale = staleFrom(previewing({ unanswered: KEY }), "Doublon retiré");
    called.mockResolvedValueOnce(unreachable);
    expect(stateIn(await previewArchive(stale, ENTRY, "Doublon retiré", "tok", undefined))).toMatchObject({
      view: "stale",
      uncertain: true,
      problem: { kind: "unreachable" },
    });
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await previewArchive(stale, ENTRY, "Doublon retiré", "tok", undefined))).toEqual({
      view: "decided",
      entryId: ENTRY,
      uncertain: true,
    });
    called.mockResolvedValueOnce({ ok: true, status: 200, data: PREVIEW });
    const fresh = stateIn(await previewArchive(stale, ENTRY, "Doublon retiré", "tok", undefined));
    expect(fresh).toMatchObject({ view: "preview", reason: "Doublon retiré" });
    expect(fresh).not.toHaveProperty("unanswered");
  });
});

describe("the state the browser sends back", () => {
  it("keeps a well-formed preview, and an out-of-date one with or without its counts", () => {
    expect(stateOf(previewing({ reason: "Doublon retiré" }), ENTRY)).toEqual(previewing({ reason: "Doublon retiré" }));
    const stale = { view: "stale", entryId: ENTRY, preview: PREVIEWED, reason: "" };
    expect(stateOf(stale, ENTRY)).toEqual(stale);
    expect(stateOf({ ...stale, preview: { at: "x" } }, ENTRY)).toEqual({ ...stale, preview: null });
  });

  it("keeps the doubt only as a key or *, and `uncertain` only as true", () => {
    expect(stateOf(previewing({ unanswered: KEY }), ENTRY)).toEqual(previewing({ unanswered: KEY }));
    expect(stateOf(previewing({ unanswered: "*" }), ENTRY)).toEqual(previewing({ unanswered: "*" }));
    expect(stateOf(previewing({ unanswered: "yes" }), ENTRY)).toEqual(previewing());
    const stale = { view: "stale", entryId: ENTRY, preview: null, reason: "" } as const;
    expect(stateOf({ ...stale, uncertain: true }, ENTRY)).toEqual({ ...stale, uncertain: true });
    expect(stateOf({ ...stale, uncertain: "true" }, ENTRY)).toEqual(stale);
  });

  it("rebuilds a preview from its checked fields, dropping anything else", () => {
    const extra = { ...PREVIEWED, body: { ...PREVIEW, secret: "x", entry: { ...PREVIEW.entry, note: "y" } } };
    expect(stateOf({ ...previewing(), preview: extra }, ENTRY)).toEqual(previewing());
  });

  it("is the start for another entry than the form's, and for anything malformed", () => {
    for (const value of [
      null,
      "preview",
      { view: "preview" },
      previewing({ reason: 5 as never }),
      { ...previewing(), command: { key: "x", sentFor: null } },
      {
        ...previewing(),
        preview: { ...PREVIEWED, body: { ...PREVIEW, entry: { ...PREVIEW.entry, id: "var_autre" } } },
      },
      { ...previewing(), preview: { ...PREVIEWED, body: { ...PREVIEW, entry: { ...PREVIEW.entry, kind: "brand" } } } },
      { ...previewing(), preview: { ...PREVIEWED, body: { ...PREVIEW, entry: { ...PREVIEW.entry, id: "../x" } } } },
      {
        ...previewing(),
        preview: { ...PREVIEWED, body: { ...PREVIEW, affected: { ...PREVIEW.affected, registrations: 1.5 } } },
      },
      {
        ...previewing(),
        preview: { ...PREVIEWED, body: { ...PREVIEW, affected: { ...PREVIEW.affected, open_offers: -1 } } },
      },
      { ...previewing(), reason: "x".repeat(601) },
      { view: "stale", entryId: "var_autre", preview: null, reason: "" },
      { view: "archived", archive: SHOWN },
      { view: "decided", entryId: ENTRY },
      { view: "refused", entryId: ENTRY, operation: "archiveCatalogEntry", roles: ["admin"], reference: "r" },
    ]) {
      expect(stateOf(value, ENTRY)).toEqual(START);
    }
  });

  it("drops a stale step's counts when they name another entry", () => {
    const other = { ...PREVIEWED, body: { ...PREVIEW, entry: { ...PREVIEW.entry, id: "var_autre" } } };
    expect(stateOf({ view: "stale", entryId: ENTRY, preview: other, reason: "" }, ENTRY)).toEqual({
      view: "stale",
      entryId: ENTRY,
      preview: null,
      reason: "",
    });
  });
});

const formData = (fields: Readonly<Record<string, string>>): FormData => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
};

describe("the server action", () => {
  it("does nothing for a form that names no entry Studio would send", async () => {
    const previous = previewing();
    expect(await archiveStep(previous, formData({ intent: "archive", entry: "../x", reason: "Doublon" }))).toBe(
      previous,
    );
    expect(called).not.toHaveBeenCalled();
  });

  it("previews from the start with the session's token and the mock's cookie", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 200, data: PREVIEW });
    const state = await archiveStep(START, formData({ intent: "preview", entry: ENTRY }));
    expect(called).toHaveBeenCalledWith(
      "previewCatalogArchive",
      expect.objectContaining({ token: "tok", mock: "code=201", body: { entry_id: ENTRY } }),
    );
    expect(state).toMatchObject({ view: "preview", preview: PREVIEWED });
  });

  it("previews again from a preview whose time ran out, keeping the reason and the doubt", async () => {
    called.mockResolvedValueOnce(unreachable);
    const state = await archiveStep(
      previewing({ unanswered: KEY }),
      formData({ intent: "preview", entry: ENTRY, reason: "Doublon retiré" }),
    );
    expect(state).toEqual({
      view: "stale",
      entryId: ENTRY,
      preview: PREVIEWED,
      reason: "Doublon retiré",
      uncertain: true,
      problem: { kind: "unreachable" },
    });
  });

  it("archives only from a preview of the form's entry", async () => {
    called.mockResolvedValueOnce({ ok: true, status: 201, data: ARCHIVED });
    expect(
      await archiveStep(previewing(), formData({ intent: "archive", entry: ENTRY, reason: "Doublon retiré" })),
    ).toMatchObject({ view: "archived", archive: { entry: SHOWN.entry, reason: SHOWN.reason, name: "Ben" } });
    expect(called).toHaveBeenCalledTimes(1);
    // A preview of another entry is the start for this one: the archive isn't sent.
    const previous = previewing();
    expect(
      await archiveStep(previous, formData({ intent: "archive", entry: "var_autre", reason: "Doublon retiré" })),
    ).toBe(previous);
    expect(called).toHaveBeenCalledTimes(1);
  });

  it("does nothing for a form that no longer fits the step", async () => {
    const archived = { view: "archived", archive: SHOWN } as const;
    expect(await archiveStep(archived, formData({ intent: "archive", entry: ENTRY, reason: "x" }))).toBe(archived);
    const decided = { view: "decided", entryId: ENTRY } as const;
    expect(await archiveStep(decided, formData({ intent: "other", entry: ENTRY }))).toBe(decided);
    expect(called).not.toHaveBeenCalled();
  });

  it("forgets a session the API no longer takes and sends the page to the sign-in", async () => {
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    await expect(archiveStep(START, formData({ intent: "preview", entry: ENTRY }))).rejects.toThrow(
      "redirect /connexion?motif=session",
    );
    expect(endSession).toHaveBeenCalledTimes(1);
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    await expect(archiveStep(START, formData({ intent: "preview", entry: ENTRY }))).rejects.toThrow(
      "redirect /connexion",
    );
  });
});
