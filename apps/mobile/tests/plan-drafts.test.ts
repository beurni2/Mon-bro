// The Plans d'offre a shop is writing, as the phone keeps them (src/pro/planDrafts.ts; Stage 6, slice 7; T20, T52, T54):
// the key of a plan already sent outlives everything but its own answer, so no plan is ever published twice.
import { discardDraft, draftKindsFor, forgetDrafts } from "../src/pro/drafts.ts";
import {
  beginAlone,
  beginAnswer,
  changePlan,
  dropPlan,
  forgetPlans,
  holdSent,
  planDraft,
  releaseSent,
  restorePlans,
} from "../src/pro/planDrafts.ts";
import { NEW_PLAN } from "../src/pro/planForm.ts";

const SecureStore = jest.requireMock<{
  __items: Map<string, string>;
  getItemAsync: jest.Mock<Promise<string | null>, [string]>;
  setItemAsync: jest.Mock<Promise<void>, [string, string]>;
}>("expo-secure-store");

const TAG = "tag-ben";
const NOTE = "mb.pro.plans.v1";
const HASH = "a".repeat(64);
const sent = (n: number) => ({ key: `00000000-0000-4000-8000-00000000000${String(n)}`, hash: HASH });
const typed = (places: string) => ({ ...NEW_PLAN, places });
const noted = () =>
  Object.keys(
    (JSON.parse(SecureStore.__items.get(NOTE) ?? '{"drafts":{}}') as { drafts: Record<string, unknown> }).drafts,
  );
/** The app closed, and opened again. */
async function again() {
  forgetPlans();
  await restorePlans(TAG);
}

beforeEach(async () => {
  jest.useFakeTimers();
  SecureStore.__items.clear();
  await restorePlans(TAG);
});
afterEach(() => {
  forgetPlans();
  forgetDrafts();
  jest.useRealTimers();
});

test("three drafts are kept, the newest; one already sent is kept whatever comes after", async () => {
  await holdSent(TAG, "brn_1", "bpr_sent", typed("30"), sent(1));
  for (const one of ["a", "b", "c", "d", "e"]) changePlan(TAG, "brn_1", `bpr_${one}`, { places: "12" });
  await jest.advanceTimersByTimeAsync(700);
  expect(noted()).toEqual(["brn_1 bpr_sent", "brn_1 bpr_c", "brn_1 bpr_d", "brn_1 bpr_e"]);
  await again();
  expect(planDraft("brn_1", "bpr_sent").sent).toEqual(sent(1));
  expect(planDraft("brn_1", "bpr_a")).toEqual({ fields: NEW_PLAN, sent: null, answers: null });
});

test("one already sent isn't a draft that leaving the branch gives up (M03)", async () => {
  changePlan(TAG, "brn_1", "bpr_a", { places: "12" });
  expect(draftKindsFor("brn_1")).toEqual(["plan"]);
  await holdSent(TAG, "brn_1", "bpr_a", typed("12"), sent(1));
  expect(draftKindsFor("brn_1")).toBeNull();
  discardDraft("brn_1");
  expect(planDraft("brn_1", "bpr_a").sent).toEqual(sent(1));
  await again();
  expect(draftKindsFor("brn_1")).toBeNull();
});

test("while one waits for its answer, its terms don't change and no other key takes its place", async () => {
  await holdSent(TAG, "brn_1", "bpr_a", typed("30"), sent(1));
  changePlan(TAG, "brn_1", "bpr_a", { places: "99" });
  await expect(holdSent(TAG, "brn_1", "bpr_a", typed("99"), sent(2))).rejects.toThrow();
  expect(planDraft("brn_1", "bpr_a")).toEqual({ fields: typed("30"), sent: sent(1), answers: null });
});

test("only the answer to its own key takes it off", async () => {
  await holdSent(TAG, "brn_1", "bpr_a", typed("30"), sent(2));
  await releaseSent("brn_1", "bpr_a", sent(1).key);
  await dropPlan("brn_1", "bpr_a", sent(1).key);
  expect(planDraft("brn_1", "bpr_a").sent).toEqual(sent(2));
  // Refused: the draft is back as it was typed.
  await releaseSent("brn_1", "bpr_a", sent(2).key, { pickupFrom: "" });
  expect(planDraft("brn_1", "bpr_a")).toEqual({ fields: typed("30"), sent: null, answers: null });
  await dropPlan("brn_1", "bpr_a", sent(2).key);
  expect(noted()).toEqual(["brn_1 bpr_a"]);
  await holdSent(TAG, "brn_1", "bpr_a", typed("30"), sent(3));
  await dropPlan("brn_1", "bpr_a", sent(3).key);
  expect(SecureStore.__items.has(NOTE)).toBe(false);
});

test("a note the phone couldn't read is neither written over nor deleted; read again, it's all there", async () => {
  await holdSent(TAG, "brn_1", "bpr_a", typed("30"), sent(1));
  const before = SecureStore.__items.get(NOTE);
  forgetPlans();
  SecureStore.getItemAsync.mockRejectedValueOnce(new Error("keystore"));
  await expect(restorePlans(TAG)).rejects.toThrow("keystore");
  changePlan(TAG, "brn_1", "bpr_b", { places: "12" });
  await expect(holdSent(TAG, "brn_1", "bpr_a", typed("30"), sent(2))).rejects.toThrow();
  await jest.advanceTimersByTimeAsync(700);
  expect(SecureStore.__items.get(NOTE)).toBe(before);
  await restorePlans(TAG);
  expect(planDraft("brn_1", "bpr_a").sent).toEqual(sent(1));
});

test("one draft the app didn't write goes, and those beside it stay", async () => {
  await holdSent(TAG, "brn_1", "bpr_a", typed("30"), sent(1));
  const note = JSON.parse(SecureStore.__items.get(NOTE) ?? "") as { drafts: Record<string, unknown> };
  note.drafts["brn_1 bpr_b"] = { fields: { places: 12 }, sent: null };
  SecureStore.__items.set(NOTE, JSON.stringify(note));
  await again();
  expect(noted()).toEqual(["brn_1 bpr_a"]);
  expect(planDraft("brn_1", "bpr_a").sent).toEqual(sent(1));
});

test("a draft kept with a starting price of its own loses it, but one already sent keeps it (T54, ADR-106)", async () => {
  await holdSent(TAG, "brn_1", "bpr_a", typed("30"), sent(1));
  const note = JSON.parse(SecureStore.__items.get(NOTE) ?? "") as {
    drafts: Record<string, { fields: object; sent: unknown }>;
  };
  const fields = { ...typed("30"), starting: "18000" };
  note.drafts = { "brn_1 bpr_a": { fields, sent: sent(1) }, "brn_1 bpr_b": { fields, sent: null } };
  SecureStore.__items.set(NOTE, JSON.stringify(note));
  await again();
  expect(planDraft("brn_1", "bpr_a").fields.starting).toBe("18000");
  expect(planDraft("brn_1", "bpr_b").fields.starting).toBe("");
});

test("a key the phone can't keep leaves the draft as it was, and the plan unsent", async () => {
  changePlan(TAG, "brn_1", "bpr_a", { places: "12" });
  SecureStore.setItemAsync.mockRejectedValueOnce(new Error("full"));
  await expect(holdSent(TAG, "brn_1", "bpr_a", typed("12"), sent(1))).rejects.toThrow("full");
  expect(planDraft("brn_1", "bpr_a")).toEqual({ fields: typed("12"), sent: null, answers: null });
});

test("the Plan d'achat it answers is kept with it, beyond the launch, until the server takes no answer for it", async () => {
  beginAnswer(TAG, "brn_1", "bpr_a", "pa_ben");
  // Nothing written: there's no draft to come back to, and none to give up.
  expect(noted()).toEqual([]);
  expect(draftKindsFor("brn_1")).toBeNull();
  changePlan(TAG, "brn_1", "bpr_a", { places: "12" });
  await jest.advanceTimersByTimeAsync(700);
  await again();
  expect(planDraft("brn_1", "bpr_a").answers).toBe("pa_ben");
  // Begun again from Produits, what was written stays as it was.
  beginAlone("brn_1", "bpr_a");
  expect(planDraft("brn_1", "bpr_a").answers).toBe("pa_ben");
  await holdSent(TAG, "brn_1", "bpr_a", typed("12"), sent(1), "pa_ben");
  // Sent, it stays as it went, whatever is pressed (T54).
  beginAnswer(TAG, "brn_1", "bpr_a", "pa_other");
  await again();
  expect(planDraft("brn_1", "bpr_a")).toMatchObject({ sent: sent(1), answers: "pa_ben" });
  await releaseSent("brn_1", "bpr_a", sent(1).key, {}, true);
  expect(planDraft("brn_1", "bpr_a")).toMatchObject({ sent: null, answers: null });
});

test("a note that holds no Plan d'achat, or nonsense in its place, is still read", async () => {
  await holdSent(TAG, "brn_1", "bpr_a", typed("12"), sent(1), "pa_ben");
  const note = SecureStore.__items.get(NOTE) ?? "";
  for (const other of [
    note.replace('"answers":"pa_ben"', '"answers":"<b>"'),
    note.replace(',"answers":"pa_ben"', ""),
  ]) {
    expect(other).not.toBe(note);
    SecureStore.__items.set(NOTE, other);
    await again();
    expect(planDraft("brn_1", "bpr_a")).toMatchObject({ sent: sent(1), answers: null });
  }
});
