// M05, « Signaler cette demande » (docs/plans/stage-2-app-pro-demandes.md), over Expo Router's testing
// library and the fake API in tests/fake-api.ts:
// - a request open to the branch may be reported, answered or not: one report naming the branch, under its
//   key, thanked, then « Demande signalée » for the session (spec §19; T20);
// - « Ne concerne pas notre boutique » takes no comment, sends none, and its thanks promise no review
//   (cat §13.3; FQ102);
// - the panel takes the dock's place: nothing else is the screen's main action while it's open;
// - a report whose answer was lost goes again under the same key, once (T54), its panel held as it was;
//   nothing goes offline (T52); too many tries and a refusal are said;
// - a request no longer the branch's reads « Demande indisponible » (T7), and offers no report once ended,
//   expired or paused;
// - nothing of a report reaches the phone's storage (T14), nor anything planted in its receipt the screen.
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter } from "expo-router/testing-library";

import { purgeLostAccess } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { tooManyPro } from "../src/pro/ProductsFlow.tsx";
import {
  addLead,
  addMerchant,
  addOffer,
  app,
  ben,
  gounghin,
  installFakeApi,
  LEAD_SENTINELS,
  pissy,
  pressBack,
  refusal,
  registered,
  removeFakeApi,
  reply,
  sent,
  session,
  TCL,
  world,
} from "./fake-api.ts";
import { persisted } from "./persisted.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const BRANCH = "brn_mer_1_1";
const NOTE = "La description contient un numéro de téléphone.";

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

/** Ben owns Maison Awa, approved, in Gounghin, with the TCL registered and one request received. */
function awa(more: Parameters<typeof addLead>[1] = {}, zones = [gounghin]) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  addMerchant("Maison Awa", zones, "approved");
  registered(BRANCH, TCL);
  const lead = addLead(BRANCH, more);
  return { lead, path: `/v1/branches/${BRANCH}/leads/${lead.id}/reports` };
}

async function open(id: string) {
  await renderRouter(app, { initialUrl: `/pro/demandes/demande?id=${id}` });
  await settle();
}

async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}

async function note(words: string) {
  await fireEvent.changeText(screen.getByTestId("lead-report-note"), words);
  await settle();
}

const held = (testID: string) =>
  (screen.getByTestId(testID).props as { accessibilityState?: { disabled?: boolean } }).accessibilityState?.disabled ===
  true;
const shown = () => JSON.stringify(screen.toJSON());

test("a request is reported with a reason and a comment, once, naming the branch; thanked, then « Demande signalée » for the session", async () => {
  const { lead, path } = awa();
  await open(lead.id);
  expect(screen.queryByTestId("lead-report-panel")).toBeNull();
  await press("lead-report");
  expect(screen.getByText(tp("leads.report.question"))).toBeTruthy();
  expect(screen.getByText(tp("leads.report.private"))).toBeTruthy();
  // The panel takes the dock's place: one main action at a time (part 6's F20).
  expect(screen.queryByTestId("offer-preview")).toBeNull();
  expect(screen.queryByTestId("lead-thread")).toBeNull();
  expect(held("lead-report-send")).toBe(true);
  // « Autre motif » needs its words.
  await press("lead-report-reason-other");
  expect(held("lead-report-send")).toBe(true);
  await press("lead-report-reason-contact_details");
  await note(NOTE);
  await press("lead-report-send");

  const reports = sent("POST", path);
  expect(reports).toHaveLength(1);
  expect(reports[0]?.body).toEqual({ reason: "contact_details", note: NOTE });
  expect(reports[0]?.key).toBeTruthy();
  expect(world.intentReports).toMatchObject([{ branch_id: BRANCH, intent_id: lead.id, reason: "contact_details" }]);
  expect(screen.getByTestId("lead-report-thanks").props.accessibilityLabel).toBe(
    `${tp("leads.report.done")}. ${tp("leads.report.thanks")}`,
  );
  // Said once: the thanks alone, then the words alone when the page opens again.
  expect(screen.queryByTestId("lead-reported")).toBeNull();
  expect(screen.queryByTestId("lead-report")).toBeNull();
  // The request can still be answered.
  expect(screen.getByTestId("offer-preview")).toBeTruthy();
  for (const one of [String(LEAD_SENTINELS.budget), LEAD_SENTINELS.name, LEAD_SENTINELS.phone])
    expect(shown()).not.toContain(one);
  expect(persisted()).not.toContain(NOTE);
  expect(persisted()).not.toContain("contact_details");

  // Opened again in the same session: said, not thanked twice.
  await screen.unmount();
  await open(lead.id);
  expect(screen.getByTestId("lead-reported").props.children).toBe(tp("leads.report.done"));
  expect(screen.queryByTestId("lead-report-thanks")).toBeNull();
  // Under the branch, so it goes when the branch's access to its requests does (T20).
  const kept = keys.reported(keys.branch(BRANCH, "lead", lead.id));
  expect(queryClient.getQueryData(kept)).toEqual([lead.id]);
  purgeLostAccess(queryClient, {
    merchants: [],
    branches: [{ branch: { id: BRANCH }, capabilities: ["confirm_pickups"] }],
  });
  expect(queryClient.getQueryData(kept)).toBeUndefined();
});

test("« Ne concerne pas notre boutique » takes no comment, drops one typed before, and its thanks promise no review (FQ102)", async () => {
  const { lead, path } = awa();
  await open(lead.id);
  await press("lead-report");
  await press("lead-report-reason-other");
  await note(NOTE);
  await press("lead-report-reason-not_relevant");
  expect(screen.queryByTestId("lead-report-note")).toBeNull();
  await press("lead-report-send");
  expect(sent("POST", path).map((one) => one.body)).toEqual([{ reason: "not_relevant" }]);
  expect(world.intentReports).toHaveLength(1);
  expect(screen.getByText(tp("leads.report.thanksNotRelevant"))).toBeTruthy();
  expect(screen.queryByText(tp("leads.report.thanks"))).toBeNull();
  // It stays in the list and can still be answered.
  expect(screen.getByTestId("offer-preview")).toBeTruthy();
});

test("a report whose answer was lost holds its panel and goes again under the same key, once (T54); nothing goes offline (T52)", async () => {
  const { lead, path } = awa();
  await open(lead.id);
  await press("lead-report");
  await press("lead-report-reason-abusive");
  reply(`POST ${path}`, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await press("lead-report-send");
  expect(screen.getByTestId("lead-report-stopped")).toBeTruthy();
  for (const one of ["lead-report-send", "lead-report-cancel", "lead-report", "lead-report-reason-spam"])
    expect([one, held(one)]).toEqual([one, true]);
  await act(() => {
    onlineManager.setOnline(false);
  });
  await press("lead-report-retry");
  expect(sent("POST", path)).toHaveLength(1);
  await act(() => {
    onlineManager.setOnline(true);
  });
  // Too many tries judged nothing: still in doubt, the same key.
  reply(`POST ${path}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 42 }));
  await press("lead-report-retry");
  expect(screen.getByTestId("lead-report-refusal").props.children).toBe(tooManyPro(42));
  expect(screen.getByTestId("lead-report-stopped")).toBeTruthy();
  await press("lead-report-retry");
  const tries = sent("POST", path);
  expect(tries).toHaveLength(3);
  expect(new Set(tries.map((one) => one.key)).size).toBe(1);
  // The lost answer's report was made; the retry answered it, without a second one.
  expect(world.intentReports).toHaveLength(1);
  expect(screen.getByTestId("lead-report-thanks")).toBeTruthy();
});

test("offline, a report can be filled but not sent, and says why (T52)", async () => {
  const { lead, path } = awa();
  await open(lead.id);
  await press("lead-report");
  await press("lead-report-reason-spam");
  expect(held("lead-report-send")).toBe(false);
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(held("lead-report-send")).toBe(true);
  expect(screen.getByText(tp("stopped.offlineReason"))).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
  expect(sent("POST", path)).toHaveLength(0);
});

test("a request that left the branch meanwhile reads « Demande indisponible », its report with it (T7)", async () => {
  const { lead, path } = awa();
  await open(lead.id);
  await press("lead-report");
  await press("lead-report-reason-spam");
  world.leads.set(BRANCH, []);
  await press("lead-report-send");
  expect(sent("POST", path)).toHaveLength(1);
  expect(screen.getByTestId("lead-gone")).toBeTruthy();
  expect(screen.queryByTestId("lead-report")).toBeNull();
  expect(screen.queryByTestId("lead-report-panel")).toBeNull();
  expect(world.intentReports).toHaveLength(0);
});

test("a request read again as ended closes its open panel, nothing sent", async () => {
  const { lead, path } = awa();
  addOffer(lead);
  await open(lead.id);
  await press("lead-report");
  await press("lead-report-reason-spam");
  lead.state = "ended";
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: keys.branch(BRANCH, "lead", lead.id), exact: true });
  });
  await settle();
  expect(screen.getByTestId("lead-closed")).toBeTruthy();
  expect(screen.queryByTestId("lead-report-panel")).toBeNull();
  expect(screen.queryByTestId("lead-report")).toBeNull();
  expect(sent("POST", path)).toHaveLength(0);
});

test("a FORBIDDEN report is said and the access read again (T20)", async () => {
  const { lead, path } = awa();
  await open(lead.id);
  await press("lead-report");
  await press("lead-report-reason-spam");
  const reads = sent("GET", "/v1/me/pro").length;
  reply(`POST ${path}`, refusal(403, "FORBIDDEN"));
  await press("lead-report-send");
  expect(screen.getByTestId("lead-report-refusal").props.children).toBe(tp("thread.report.refused"));
  expect(sent("GET", "/v1/me/pro").length).toBeGreaterThan(reads);
});

test("Android's Back closes the panel and keeps what was filled; « Annuler » lets it go, and the page's action comes back", async () => {
  const { lead } = awa();
  await open(lead.id);
  await press("lead-report");
  await press("lead-report-reason-other");
  await note(NOTE);
  expect(await pressBack()).toBe(true);
  await settle();
  expect(screen).toHavePathname("/pro/demandes/demande");
  expect(screen.getByTestId("offer-preview")).toBeTruthy();
  await press("lead-report");
  expect(screen.getByTestId("lead-report-note").props.value).toBe(NOTE);
  await press("lead-report-cancel");
  await press("lead-report");
  expect(screen.getByTestId("lead-report-note").props.value).toBe("");
});

test("Android's Back on another tab leaves the panel of the tab behind as it is", async () => {
  const { lead } = awa();
  await open(lead.id);
  await press("lead-report");
  await press("lead-report-reason-spam");
  await act(() => {
    void testRouter.navigate("/pro/boutique");
  });
  await settle();
  expect(screen).toHavePathname("/pro/boutique");
  await pressBack();
  await settle();
  await act(() => {
    void testRouter.navigate(`/pro/demandes/demande?id=${lead.id}`);
  });
  await settle();
  expect(screen.getByTestId("lead-report-panel")).toBeTruthy();
  expect(screen.getByTestId("lead-report-reason-spam").props.accessibilityState).toMatchObject({ checked: true });
});

test("another branch chosen closes the request and its panel, nothing sent (T20)", async () => {
  const { lead, path } = awa({}, [gounghin, pissy]);
  await open(lead.id);
  await press("lead-report");
  await press("lead-report-reason-spam");
  await act(() => {
    void testRouter.navigate("/pro/boutique/changer");
  });
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
  await press("switch-open");
  await act(() => {
    void testRouter.navigate("/pro/demandes");
  });
  await settle();
  expect(screen).toHavePathname("/pro/demandes");
  expect(screen.queryByTestId("lead-report-panel")).toBeNull();
  expect(sent("POST", path)).toHaveLength(0);
  expect(world.intentReports).toHaveLength(0);
});

test("an answered request may still be reported; one that ended, expired or paused may not", async () => {
  const { lead } = awa();
  addOffer(lead);
  await open(lead.id);
  expect(screen.getByTestId("lead-report")).toBeTruthy();
  await press("lead-report");
  expect(screen.queryByTestId("lead-offer-open")).toBeNull();
  await screen.unmount();
  for (const more of [
    { state: "ended" as const },
    { state: "paused" as const },
    { expires_at: "2026-12-01T08:00:00.000Z" },
  ]) {
    world.leads.set(BRANCH, []);
    queryClient.clear();
    const other = addLead(BRANCH, more);
    await open(other.id);
    expect(screen.queryByTestId(/^lead-(closed|paused|expired)$/)).toBeTruthy();
    expect(screen.queryByTestId("lead-report")).toBeNull();
    await screen.unmount();
  }
});
