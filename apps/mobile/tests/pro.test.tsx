// Espace Pro's set-up as a person uses it (docs/plans/stage-1-app-pro-setup.md), over Expo Router's
// testing library and the fake API in tests/fake-api.ts.
// - M20 by state (D3), M01's first step kept on the phone, never sent alone.
// - One `POST /v1/merchants` with the business and its first branch in one zone, with its
//   idempotency key kept for a retry (T54); the submission, and what it says is missing (F23).
// - A phone number in public text is refused on its field (T13).
// - The owner reads the merchant's verification, the eligibility apart (spec §18); staff never read
//   it, and see their role; a role without the right to answer sees Demandes refused.
// - Switching branch sends nothing, asks about a draft first, and grants nothing (T20); a branch no
//   longer listed is never active; sign-out deletes Espace Pro's notes.
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tp } from "../src/copy/index.ts";
import { forgetDrafts, registerDraft } from "../src/pro/drafts.ts";
import type { Decided } from "../src/pro/words.ts";
import {
  addMerchant,
  app,
  ben,
  CATEGORIES,
  gounghin,
  installFakeApi,
  ouaga2000,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  world,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(() => {
  forgetDrafts();
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const TAG = "tag-ben";
/** Ben signed in, with his session's cache tag, so the notes Espace Pro keeps can be named. */
function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: TAG }));
  world.profile = ben();
}
const note = (key: string) => {
  const raw = SecureStore.__items.get(key);
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
};
const writesSent = () => world.calls.filter((call) => call.method !== "GET");

async function openBoutique() {
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique" });
  return router;
}

async function fillBusiness() {
  await fireEvent.changeText(await screen.findByTestId("register-name"), "Maison Awa");
  await fireEvent.changeText(screen.getByTestId("register-phone"), "70 00 00 27");
  await fireEvent.press(await screen.findByTestId("register-category-cat_electronique"));
}

async function fillBranch(address = "Rue 12.34, près du marché") {
  await fireEvent.press(await screen.findByTestId("register-zone"));
  await fireEvent.press(await screen.findByTestId(`register-zone-${gounghin.id}`));
  await fireEvent.changeText(screen.getByTestId("register-address"), address);
  await fireEvent.press(screen.getByTestId("register-hours"));
  for (const day of ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"])
    await fireEvent.press(screen.getByTestId(`register-day-${day}`));
  await fireEvent.changeText(screen.getByTestId("register-opens"), "8");
  await fireEvent.changeText(screen.getByTestId("register-closes"), "18 h");
  await fireEvent.press(screen.getByTestId("register-hours-done"));
}

async function throughStepOne() {
  await openBoutique();
  await fireEvent.press(await screen.findByTestId("pro-no-shop-start"));
  await fillBusiness();
  await fireEvent.press(screen.getByTestId("register-continue"));
  expect(await screen.findByTestId("register-branch")).toBeTruthy();
}

test("someone with no business opens Espace Pro on Boutique's M20, worded for no business, and starts M01", async () => {
  signIn();
  const router = await renderRouter(app, { initialUrl: "/moi" });
  await fireEvent.press(await screen.findByTestId("me-pro"));
  expect(await screen.findByTestId("pro-no-shop-none")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique");
  expect(screen.getByText(tp("noShop.noneTitle"))).toBeTruthy();
  expect(screen.getByText(tp("header.noBusiness"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("pro-no-shop-start"));
  expect(await screen.findByTestId("register-business")).toBeTruthy();
  expect(screen.getByText(tp("header.firstBranch"))).toBeTruthy();
  for (const category of CATEGORIES.filter((one) => one.parent_id === undefined))
    expect(screen.getByTestId(`register-category-${category.id}`)).toBeTruthy();
  // A business names what it sells broadly: the catalog's top categories only.
  expect(screen.queryByTestId("register-category-cat_tv")).toBeNull();
  expect(writesSent()).toEqual([]);
});

test("step 1 refuses what's missing, field by field, and sends nothing", async () => {
  await openBoutique();
  await fireEvent.press(await screen.findByTestId("pro-no-shop-start"));
  await fireEvent.press(await screen.findByTestId("register-continue"));
  expect(screen.getByText(tp("register.errors.name"))).toBeTruthy();
  expect(screen.getByText(tp("register.errors.phone"))).toBeTruthy();
  expect(screen.getByText(tp("register.errors.categories"))).toBeTruthy();
  expect(screen.getByTestId("register-business")).toBeTruthy();
  expect(writesSent()).toEqual([]);
});

test("Enregistrer le dossier keeps step 1 on this phone only, for this session; reopening comes back filled", async () => {
  await openBoutique();
  await fireEvent.press(await screen.findByTestId("pro-no-shop-start"));
  await fireEvent.changeText(await screen.findByTestId("register-name"), "Maison Awa");
  await fireEvent.press(screen.getByTestId("register-save-business"));

  expect(await screen.findByTestId("pro-no-shop-kept")).toBeTruthy();
  expect(screen.getByText(tp("noShop.business", { business: "Maison Awa" }))).toBeTruthy();
  expect(note("mb.pro.draft.v1")).toEqual({
    tag: TAG,
    business_name: "Maison Awa",
    business_phone: "",
    category_ids: [],
  });
  expect(writesSent()).toEqual([]);

  await fireEvent.press(screen.getByTestId("pro-no-shop-start"));
  expect((await screen.findByTestId("register-name")).props.value).toBe("Maison Awa");
});

test("a note kept by another session is never read", async () => {
  SecureStore.__items.set(
    "mb.pro.draft.v1",
    JSON.stringify({
      tag: "someone-else",
      business_name: "Wend Électronique",
      business_phone: "70000027",
      category_ids: [],
    }),
  );
  await openBoutique();
  expect(await screen.findByTestId("pro-no-shop-none")).toBeTruthy();
  expect(screen.queryByText("Wend Électronique")).toBeNull();
});

test("step 2 sends one POST /v1/merchants with the business and its first branch in one zone, then the submission; what's missing shows on F23", async () => {
  world.missing = ["branch_photo", "identity_document"];
  await throughStepOne();
  await fillBranch();
  expect(screen.getByText("Lundi–samedi · 8\u00A0h–18\u00A0h")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("register-submit"));

  expect(await screen.findByTestId("file")).toBeTruthy();
  const [created] = sent("POST", "/v1/merchants");
  expect(sent("POST", "/v1/merchants")).toHaveLength(1);
  expect(created?.key).toMatch(/^[0-9a-f-]{36}$/);
  expect(created?.body).toEqual({
    business_name: "Maison Awa",
    business_phone: "+22670000027",
    category_ids: ["cat_electronique"],
    first_branch: {
      name: "Maison Awa",
      address: "Rue 12.34, près du marché",
      hours: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].map((day) => ({
        day,
        opens: "08:00",
        closes: "18:00",
      })),
      zone_id: gounghin.id,
    },
  });
  expect(sent("POST", "/v1/merchants/mer_1/verification-submissions")).toHaveLength(1);
  expect(sent("POST", "/v1/merchants/mer_1/verification-submissions")[0]?.body).toEqual({ documents: [] });
  // The merchant exists: step 1's copy is deleted from the phone, and its branch is the active one.
  expect(note("mb.pro.draft.v1")).toBeNull();
  expect(note("mb.pro.branch.v1")).toEqual({ tag: TAG, branch_id: "brn_mer_1_1" });

  expect(screen.getByText(tp("file.title"))).toBeTruthy();
  expect(screen.getByLabelText(`${tp("file.photo")}, ${tp("file.toAdd")}`)).toBeTruthy();
  expect(screen.getByLabelText(`${tp("file.hours")}, Lundi–samedi · 8\u00A0h–18\u00A0h`)).toBeTruthy();
  expect(screen.getByText(tp("file.later"))).toBeTruthy();
  // Only photos and documents are missing, which 5b adds: no "Compléter" to a form that can't.
  expect(screen.queryByTestId("file-complete")).toBeNull();
  // F23's rows name the business and the branch's zone; the header carries the same two.
  expect(screen.getByLabelText(`${tp("file.business")}, Maison Awa`)).toBeTruthy();
  expect(screen.getByLabelText(`${tp("file.branch")}, Gounghin`)).toBeTruthy();
  expect(screen.getAllByText("Maison Awa")).toHaveLength(2);
});

test("Soumettre le dossier with nothing missing lands on M02 / En examen, the Plans d'offre apart", async () => {
  await throughStepOne();
  await fillBranch();
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(screen.getByText(tp("verification.card", { status: tp("verification.status.submitted") }))).toBeTruthy();
  expect(
    screen.getByText(tp("verification.plans", { status: tp("verification.plansStatus.not_started") })),
  ).toBeTruthy();
  expect(screen.getByText(tp("verification.plansBody.not_started"))).toBeTruthy();
});

test("Enregistrer et continuer plus tard saves without submitting; Compléter mon dossier changes only the hours, with If-Match, then submits", async () => {
  await throughStepOne();
  await fireEvent.press(await screen.findByTestId("register-zone"));
  await fireEvent.press(await screen.findByTestId(`register-zone-${gounghin.id}`));
  await fireEvent.changeText(screen.getByTestId("register-address"), "Rue 12.34");
  await fireEvent.press(screen.getByTestId("register-save-later"));

  expect(await screen.findByTestId("file")).toBeTruthy();
  expect(sent("POST", "/v1/merchants/mer_1/verification-submissions")).toHaveLength(0);
  expect(screen.getByLabelText(`${tp("file.hours")}, ${tp("file.toFill")}`)).toBeTruthy();

  await fireEvent.press(screen.getByTestId("file-complete"));
  expect(await screen.findByTestId("register-place-kept")).toBeTruthy();
  expect((screen.getByTestId("register-address").props as { value: string }).value).toBe("Rue 12.34");
  await fireEvent.press(screen.getByTestId("register-hours"));
  await fireEvent.press(screen.getByTestId("register-day-monday"));
  await fireEvent.changeText(screen.getByTestId("register-opens"), "08:30");
  await fireEvent.changeText(screen.getByTestId("register-closes"), "17 h");
  await fireEvent.press(screen.getByTestId("register-hours-done"));
  await fireEvent.press(screen.getByTestId("register-submit"));

  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(sent("POST", "/v1/merchants")).toHaveLength(1);
  const patches = sent("PATCH", "/v1/branches/brn_mer_1_1");
  expect(patches.map((call) => [call.ifMatch, call.body])).toEqual([
    ['"1"', { hours: [{ day: "monday", opens: "08:30", closes: "17:00" }] }],
  ]);
});

test("the hours editor refuses a time it can't read and a closing before the opening", async () => {
  await throughStepOne();
  await fireEvent.press(screen.getByTestId("register-hours"));
  await fireEvent.press(screen.getByTestId("register-hours-done"));
  expect(screen.getByText(tp("register.errors.days"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("register-day-sunday"));
  await fireEvent.changeText(screen.getByTestId("register-opens"), "midi");
  await fireEvent.changeText(screen.getByTestId("register-closes"), "8 h");
  await fireEvent.press(screen.getByTestId("register-hours-done"));
  expect(screen.getByText(tp("register.errors.time"))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("register-opens"), "9 h");
  await fireEvent.press(screen.getByTestId("register-hours-done"));
  expect(screen.getByText(tp("register.errors.closesBefore"))).toBeTruthy();
});

test("a phone number in the address is refused on the address field (T13), and nothing is created", async () => {
  await throughStepOne();
  await fillBranch("Appeler le 70 00 00 27");
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByText(tp("register.errors.noNumber"))).toBeTruthy();
  expect(world.merchants.size).toBe(0);
  expect(screen.getByTestId("register-branch")).toBeTruthy();
});

test("a zone closed meanwhile is said on the zone, and the zones are read again", async () => {
  await throughStepOne();
  await fillBranch();
  world.openZones = [ouaga2000, pissy];
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByText(tp("register.errors.zoneClosed"))).toBeTruthy();
  await waitFor(() => {
    expect(sent("GET", "/v1/zones").length).toBeGreaterThan(1);
  });
});

test("a lost answer: Réessayer sends the same Idempotency-Key, so the business is created once (T54)", async () => {
  world.missing = ["branch_photo"];
  await throughStepOne();
  await fillBranch();
  reply("POST /v1/merchants", new TypeError("Network request failed"));
  await fireEvent.press(screen.getByTestId("register-save-later"));
  expect(await screen.findByTestId("register-stopped")).toBeTruthy();
  expect(screen.getByText(tp("stopped.keptOffline"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("register-retry"));
  expect(await screen.findByTestId("file")).toBeTruthy();
  const keys = sent("POST", "/v1/merchants").map((call) => call.key);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  expect(world.merchants.size).toBe(1);
});

const statuses: [Decided, NonNullable<Parameters<typeof addMerchant>[3]>][] = [
  ["submitted", {}],
  ["needs_information", { reason: "Remplacez la photo de la façade.", requested_items: ["branch_photo"] }],
  ["approved", { permitted_activities: ["answer_requests", "confirm_daily_prices"] }],
  ["restricted", { reason: "Publication suspendue.", permitted_activities: ["answer_requests"] }],
  ["rejected", { reason: "L’adresse n’a pas pu être vérifiée." }],
];

test.each(statuses)(
  "the owner's Boutique shows the verification %s, and the Plans d'offre in their own card",
  async (status, more) => {
    const merchant = addMerchant("Maison Awa", [gounghin], status, more);
    if (status === "approved") merchant.campaign_eligibility = { status: "eligible", missing: [] };
    await openBoutique();
    expect(await screen.findByTestId(`verification-${status}`)).toBeTruthy();
    expect(screen.getByText(tp("verification.card", { status: tp(`verification.status.${status}`) }))).toBeTruthy();
    if ("reason" in more) expect(screen.getByText(more.reason)).toBeTruthy();
    const plans = status === "rejected" ? "ineligible" : status === "approved" ? "eligible" : "not_started";
    expect(
      screen.getByText(tp("verification.plans", { status: tp(`verification.plansStatus.${plans}`) })),
    ).toBeTruthy();
    if (status === "needs_information") {
      expect(screen.getByText(tp("verification.item.branch_photo"))).toBeTruthy();
      expect(screen.getByText(tp("verification.requestedLater"))).toBeTruthy();
      expect(screen.getByText(tp("verification.plansBody.waiting"))).toBeTruthy();
    }
    if (status === "approved" || status === "restricted")
      expect(screen.getByText(tp("verification.activity.answer_requests"))).toBeTruthy();
    // No appeal route in Stage 1, no stock gap before slice 6, no settlement profile before Stage 5.
    expect(screen.queryByText("Demander un réexamen")).toBeNull();
    expect(screen.queryByText("Voir l’écart de stock")).toBeNull();
    expect(screen.queryByText("Compléter le profil de règlement")).toBeNull();
  },
);

test("staff never read the merchant: Boutique shows their role at the branch, without settlements", async () => {
  world.pro = {
    merchants: [{ id: "mer_awa", business_name: "Maison Awa" }],
    branches: [
      {
        branch: { id: "brn_awa", merchant_id: "mer_awa", name: "Maison Awa", zone: gounghin },
        roles: ["cashier"],
        capabilities: ["confirm_pickups"],
      },
    ],
    invitations: [],
  };
  await openBoutique();
  expect(await screen.findByTestId("role")).toBeTruthy();
  expect(screen.getByText(tp("roles.cashier"))).toBeTruthy();
  expect(screen.getByText(tp("capabilities.confirm_pickups"))).toBeTruthy();
  expect(screen.getByText(tp("branches.branchOnly"))).toBeTruthy();
  expect(screen.getByText(tp("branches.settlementsDenied"))).toBeTruthy();
  expect(world.calls.filter((call) => call.path.startsWith("/v1/merchants"))).toEqual([]);
});

test("a role without the right to answer sees Demandes refused, with its role, and goes back to Boutique", async () => {
  world.pro = {
    merchants: [{ id: "mer_awa", business_name: "Maison Awa" }],
    branches: [
      {
        branch: { id: "brn_awa", merchant_id: "mer_awa", name: "Maison Awa", zone: gounghin },
        roles: ["finance"],
        capabilities: ["view_settlements"],
      },
    ],
    invitations: [],
  };
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/demandes" });
  expect(await screen.findByTestId("denied-requests")).toBeTruthy();
  expect(screen.getByText(tp("branches.denied.activeRole", { role: tp("roles.finance") }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("denied-back"));
  expect(router.getPathname()).toBe("/pro/boutique");
});

function twoBusinesses() {
  addMerchant("Maison Awa", [gounghin], "submitted");
  world.pro.merchants.push({ id: "mer_wend", business_name: "Wend Électronique" });
  world.pro.branches.unshift({
    branch: { id: "brn_wend", merchant_id: "mer_wend", name: "Wend Électronique", zone: pissy },
    roles: ["sales_clerk"],
    capabilities: ["answer_requests"],
  });
}

test("switching branch lists each business's branches with the role there, sends nothing, and the next screen names the new branch", async () => {
  twoBusinesses();
  const router = await renderRouter(app, { initialUrl: "/pro/accueil" });
  signIn();
  await router.unmount();
  await renderRouter(app, { initialUrl: "/pro/accueil" });
  // Wend Électronique · Pissy is listed first: the active branch until another is chosen.
  expect(await screen.findByText("Wend Électronique")).toBeTruthy();
  await fireEvent.press(await screen.findByTestId("pro-switch"));
  expect(await screen.findByTestId("switch")).toBeTruthy();
  expect(screen.getByText(tp("branches.business", { business: "Wend Électronique" }))).toBeTruthy();
  expect(screen.getByText(tp("branches.business", { business: "Maison Awa" }))).toBeTruthy();
  // The active branch is said to a screen reader as the badge shows it.
  expect(
    screen.getByLabelText(`Pissy, ${tp("branches.role", { role: tp("roles.sales_clerk") })}, ${tp("branches.active")}`),
  ).toBeTruthy();
  await fireEvent.press(screen.getByTestId("switch-branch-brn_mer_1_1"));
  expect(screen.getByText(tp("branches.open", { business: "Maison Awa", zone: "Gounghin" }))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("switch-open"));

  expect(await screen.findByTestId("role")).toBeTruthy();
  expect(screen.getByText(tp("roles.owner"))).toBeTruthy();
  expect(screen.getByText(tp("branches.scope", { business: "Maison Awa", zone: "Gounghin" }))).toBeTruthy();
  expect(note("mb.pro.branch.v1")).toEqual({ tag: TAG, branch_id: "brn_mer_1_1" });
  expect(writesSent()).toEqual([]);
});

test("switching asks first when the active branch holds a draft: Rester keeps everything; Supprimer et changer deletes it by its own screen's way", async () => {
  twoBusinesses();
  signIn();
  const discard = jest.fn();
  registerDraft("brn_wend", { kind: "answer", discard });
  await renderRouter(app, { initialUrl: "/pro/boutique/changer" });
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_1"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  expect(await screen.findByTestId("switch-keep")).toBeTruthy();
  expect(screen.getByText(tp("branches.keepTitle", { zone: "Pissy" }))).toBeTruthy();
  expect(
    screen.getByText(
      tp("branches.keepBody", { draft: tp("branches.drafts.answer"), business: "Wend Électronique", zone: "Pissy" }),
    ),
  ).toBeTruthy();
  await fireEvent.press(screen.getByTestId("switch-stay"));
  expect(await screen.findByTestId("switch")).toBeTruthy();
  expect(discard).not.toHaveBeenCalled();
  expect(note("mb.pro.branch.v1")).toBeNull();

  await fireEvent.press(screen.getByTestId("switch-open"));
  await fireEvent.press(await screen.findByTestId("switch-drop-draft"));
  expect(await screen.findByTestId("role")).toBeTruthy();
  expect(discard).toHaveBeenCalledTimes(1);
  expect(writesSent()).toEqual([]);
});

test("a branch the context no longer lists is never active: the first listed is", async () => {
  addMerchant("Maison Awa", [gounghin], "submitted");
  SecureStore.__items.set("mb.pro.branch.v1", JSON.stringify({ tag: TAG, branch_id: "brn_closed" }));
  await openBoutique();
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(screen.getAllByText("Gounghin").length).toBeGreaterThan(0);
  expect(world.calls.some((call) => call.path.includes("brn_closed"))).toBe(false);
});

test("offline, M02 read before shows with the time of its last answer", async () => {
  addMerchant("Maison Awa", [gounghin], "submitted");
  await openBoutique();
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("verification-stale")).toBeTruthy();
  expect(screen.getByText(tp("stopped.lastRefresh", { when: "9 décembre à 8\u00A0h" }))).toBeTruthy();
});

test("signing out deletes step 1's copy and the active branch from the phone", async () => {
  SecureStore.__items.set("mb.pro.branch.v1", JSON.stringify({ tag: TAG, branch_id: "brn_1" }));
  SecureStore.__items.set(
    "mb.pro.draft.v1",
    JSON.stringify({ tag: TAG, business_name: "Maison Awa", business_phone: "70000027", category_ids: [] }),
  );
  signIn();
  reply("POST /v1/auth/sign-out", refusal(401, "UNAUTHENTICATED"));
  await renderRouter(app, { initialUrl: "/moi" });
  await fireEvent.press(await screen.findByTestId("me-sign-out"));
  expect(await screen.findByTestId("me-sign-in")).toBeTruthy();
  expect(SecureStore.__items.has("mb.pro.branch.v1")).toBe(false);
  expect(SecureStore.__items.has("mb.pro.draft.v1")).toBe(false);
});
