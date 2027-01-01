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
import AsyncStorage from "@react-native-async-storage/async-storage";
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { queryClient } from "../src/api/client.ts";
import { keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { forgetDrafts, registerDraft } from "../src/pro/drafts.ts";
import { hoursLine, type Standing } from "../src/pro/words.ts";
import {
  addMerchant,
  app,
  ben,
  CATEGORIES,
  gounghin,
  held,
  installFakeApi,
  json,
  ouaga2000,
  photoOf,
  pissy,
  pressBack,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  STORAGE,
  world,
} from "./fake-api.ts";
import { CACHE, filesLeft, nextDocument, nextPhoto, putFile, refuseCamera } from "./files.ts";
import { proBranch } from "./header.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

// Each new command its own key, as on a phone (tests/setup.ts gives every one the same): a retry of
// one action can be told from a new action.
let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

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

/** What the cache's next save writes to AsyncStorage: its queries as the app's own filter and
 * serializer keep them (src/api/cache.ts `persistOptions`), without waiting for the persister's
 * throttle, whose clock runs across tests. */
const savedCache = () =>
  JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );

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

/** Picks the façade's photo from the gallery on step 2 (tests/files.ts puts its copy in the cache). */
async function addPhoto(name = "facade.jpg", size = 240_000) {
  const uri = nextPhoto({ name, size });
  await fireEvent.press(screen.getByTestId("register-photo-gallery"));
  expect(await screen.findByText(tp("attach.photoChosen"))).toBeTruthy();
  return uri;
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
  expect(proBranch()).toBe(tp("header.noBusiness"));
  await fireEvent.press(screen.getByTestId("pro-no-shop-start"));
  expect(await screen.findByTestId("register-business")).toBeTruthy();
  expect(proBranch()).toBe(tp("header.firstBranch"));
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
  expect(screen.getByLabelText(`${tp("attach.kind.identity_document")}, ${tp("file.toAdd")}`)).toBeTruthy();
  expect(screen.queryByText(tp("file.later"))).toBeNull();
  // Step 2 adds the photo and the documents: "Compléter mon dossier" opens it again.
  expect(screen.getByTestId("file-complete")).toBeTruthy();
  // F23's rows name the business and the branch's zone; the header carries the same two.
  expect(screen.getByLabelText(`${tp("file.business")}, Maison Awa`)).toBeTruthy();
  expect(screen.getByLabelText(`${tp("file.branch")}, Gounghin`)).toBeTruthy();
  expect(screen.getAllByText("Maison Awa")).toHaveLength(1);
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

test("a shop that closes after midnight is told to write midnight, which is recorded as the day's last minute", async () => {
  await throughStepOne();
  await fireEvent.press(screen.getByTestId("register-hours"));
  await fireEvent.press(screen.getByTestId("register-day-friday"));
  await fireEvent.changeText(screen.getByTestId("register-opens"), "17 h");
  await fireEvent.changeText(screen.getByTestId("register-closes"), "1 h");
  await fireEvent.press(screen.getByTestId("register-hours-done"));
  expect(screen.getByText(tp("hours.afterMidnight"))).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("register-closes"), "minuit");
  await fireEvent.press(screen.getByTestId("register-hours-done"));
  expect(screen.queryByTestId("register-closes")).toBeNull();
  expect(screen.getByText(hoursLine([{ day: "friday", opens: "17:00", closes: "23:59" }]) ?? "")).toBeTruthy();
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

/** The server does it, and its answer is lost on the way back. */
const lostAfterDone = (next: () => Response) => {
  next();
  return Promise.reject(new TypeError("Network request failed"));
};

test("a new action gets a new key: Enregistrer then Soumettre from F23 are two commands", async () => {
  await throughStepOne();
  await fillBranch();
  await addPhoto();
  await fireEvent.press(screen.getByTestId("register-save-later"));
  expect(await screen.findByTestId("file")).toBeTruthy();
  await fireEvent.press(await screen.findByTestId("file-submit"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  const [created] = sent("POST", "/v1/merchants");
  const [submitted] = sent("POST", "/v1/merchants/mer_1/verification-submissions");
  expect(created?.key).toBeDefined();
  expect(submitted?.key).toBeDefined();
  expect(submitted?.key).not.toBe(created?.key);
});

test("the creation's key is written with step 1 before it's sent, so a try after the app was closed is the same command (T54)", async () => {
  // Espace Pro's context answers as it was before the business: the phone can't learn of it.
  const before = { merchants: [], branches: [], invitations: [] };
  reply("GET /v1/me/pro", ...Array.from({ length: 20 }, () => json(200, before)));
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique" });
  await fireEvent.press(await screen.findByTestId("pro-no-shop-start"));
  await fillBusiness();
  await fireEvent.press(screen.getByTestId("register-continue"));
  await fillBranch();
  reply("POST /v1/merchants", lostAfterDone);
  await fireEvent.press(screen.getByTestId("register-save-later"));
  expect(await screen.findByTestId("register-stopped")).toBeTruthy();
  const first = sent("POST", "/v1/merchants")[0]?.key;
  expect(first).toBeDefined();
  expect(note("mb.pro.draft.v1")?.key).toBe(first);

  // The app closed, then opened again on step 2: the same details, from the same note.
  await router.unmount();
  await act(() => {
    queryClient.clear();
  });
  await renderRouter(app, { initialUrl: "/inscription/boutique" });
  expect(await screen.findByTestId("register-branch")).toBeTruthy();
  await fillBranch();
  await fireEvent.press(screen.getByTestId("register-save-later"));
  await waitFor(() => {
    expect(sent("POST", "/v1/merchants")).toHaveLength(2);
  });
  expect(sent("POST", "/v1/merchants")[1]?.key).toBe(first);
  // The server answered with its first receipt: one business.
  expect(world.merchants.size).toBe(1);
});

test("a lost answer, then the details changed: the same key answers IDEMPOTENCY_MISMATCH, said as saved meanwhile; one business", async () => {
  await throughStepOne();
  await fillBranch();
  reply("POST /v1/merchants", lostAfterDone);
  await fireEvent.press(screen.getByTestId("register-save-later"));
  expect(await screen.findByTestId("register-stopped")).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("register-address"), "Rue 56.78");
  await fireEvent.press(screen.getByTestId("register-retry"));
  expect(await screen.findByText(tp("register.errors.alreadySaved"))).toBeTruthy();
  const keys = sent("POST", "/v1/merchants").map((call) => call.key);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  expect(world.merchants.size).toBe(1);
});

test("back on step 1 after a lost answer, the business now listed takes the person to Boutique, not to a second business", async () => {
  await throughStepOne();
  await fillBranch();
  reply("POST /v1/merchants", lostAfterDone);
  await fireEvent.press(screen.getByTestId("register-save-later"));
  expect(await screen.findByTestId("register-stopped")).toBeTruthy();
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("file")).toBeTruthy();
  expect(sent("POST", "/v1/merchants")).toHaveLength(1);
  expect(world.merchants.size).toBe(1);
  // Boutique lists the business as the person's: step 1's copy, with its number, is deleted.
  await waitFor(() => {
    expect(note("mb.pro.draft.v1")).toBeNull();
  });
});

test("while the application is sent, step 2 stays as it was with its buttons held: one submission", async () => {
  await throughStepOne();
  await fillBranch();
  const gate = held();
  reply("POST /v1/merchants/mer_1/verification-submissions", gate.reply);
  await fireEvent.press(screen.getByTestId("register-submit"));
  await waitFor(() => {
    expect(sent("POST", "/v1/merchants/mer_1/verification-submissions")).toHaveLength(1);
  });
  // The business exists now, but the screen is still the form it opened as.
  expect(screen.getByTestId("register-branch")).toBeTruthy();
  expect(screen.queryByTestId("register-place-kept")).toBeNull();
  await fireEvent.press(screen.getByTestId("register-submit"));
  await gate.release();
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(sent("POST", "/v1/merchants/mer_1/verification-submissions")).toHaveLength(1);
});

test("a branch changed meanwhile (VERSION_CONFLICT): the form shows it as it is now, and the next save names the new version", async () => {
  await throughStepOne();
  await fireEvent.press(await screen.findByTestId("register-zone"));
  await fireEvent.press(await screen.findByTestId(`register-zone-${gounghin.id}`));
  await fireEvent.changeText(screen.getByTestId("register-address"), "Rue 12.34");
  await fireEvent.press(screen.getByTestId("register-save-later"));
  await fireEvent.press(await screen.findByTestId("file-complete"));
  expect(await screen.findByTestId("register-place-kept")).toBeTruthy();
  // Someone else changes the address meanwhile.
  const branch = world.branches.get("brn_mer_1_1");
  if (!branch) throw new Error("no branch");
  Object.assign(branch, { address: "Rue 99, près de la pharmacie", version: branch.version + 1 });
  await fireEvent.press(screen.getByTestId("register-hours"));
  await fireEvent.press(screen.getByTestId("register-day-monday"));
  await fireEvent.changeText(screen.getByTestId("register-opens"), "8");
  await fireEvent.changeText(screen.getByTestId("register-closes"), "17");
  await fireEvent.press(screen.getByTestId("register-hours-done"));
  await fireEvent.press(screen.getByTestId("register-save-later"));
  expect(await screen.findByText(tp("register.errors.conflict"))).toBeTruthy();
  await waitFor(() => {
    expect((screen.getByTestId("register-address").props as { value: string }).value).toBe(
      "Rue 99, près de la pharmacie",
    );
  });
  await fireEvent.press(screen.getByTestId("register-hours"));
  await fireEvent.press(screen.getByTestId("register-day-monday"));
  await fireEvent.changeText(screen.getByTestId("register-opens"), "8");
  await fireEvent.changeText(screen.getByTestId("register-closes"), "17");
  await fireEvent.press(screen.getByTestId("register-hours-done"));
  await fireEvent.press(screen.getByTestId("register-save-later"));
  expect(await screen.findByTestId("file")).toBeTruthy();
  expect(sent("PATCH", "/v1/branches/brn_mer_1_1").map((call) => [call.ifMatch, call.body])).toEqual([
    ['"1"', { hours: [{ day: "monday", opens: "08:00", closes: "17:00" }] }],
    ['"2"', { hours: [{ day: "monday", opens: "08:00", closes: "17:00" }] }],
  ]);
});

test("a submission that didn't reach the server: F23 says so and offers Soumettre le dossier again", async () => {
  await throughStepOne();
  await fillBranch();
  await addPhoto();
  reply("POST /v1/merchants/mer_1/verification-submissions", new TypeError("Network request failed"));
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("file-not-sent")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("file-submit"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(sent("POST", "/v1/merchants/mer_1/verification-submissions")).toHaveLength(2);
});

test("step 2 reached for an application already submitted, or by staff, goes back to Boutique", async () => {
  addMerchant("Maison Awa", [gounghin], "submitted");
  signIn();
  const router = await renderRouter(app, { initialUrl: "/inscription/boutique" });
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique");
  expect(writesSent()).toEqual([]);
});

test("staff opening step 2 by a link go back to Boutique, with their role", async () => {
  twoBusinesses();
  signIn();
  const router = await renderRouter(app, { initialUrl: "/inscription/boutique" });
  expect(await screen.findByTestId("shop-menu")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique");
});

test("offline, F23 shows what was read with the time of its last answer", async () => {
  addMerchant("Maison Awa", [gounghin]);
  await openBoutique();
  expect(await screen.findByTestId("file")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("file-stale")).toBeTruthy();
  // Nothing can be submitted offline (T52).
  expect(screen.queryByTestId("file-submit")).toBeNull();
});

const statuses: [Standing, NonNullable<Parameters<typeof addMerchant>[3]>][] = [
  ["submitted", {}],
  ["needs_information", { reason: "Remplacez la photo de la façade.", requested_items: ["branch_photo"] }],
  ["restricted", { reason: "Publication suspendue.", permitted_activities: ["answer_requests"] }],
  ["rejected", { reason: "L’adresse n’a pas pu être vérifiée." }],
];

test.each(statuses)(
  "the owner's Boutique shows the verification %s, and the Plans d'offre in their own card",
  async (status, more) => {
    addMerchant("Maison Awa", [gounghin], status, more);
    await openBoutique();
    expect(await screen.findByTestId(`verification-${status}`)).toBeTruthy();
    expect(screen.getByText(tp("verification.card", { status: tp(`verification.status.${status}`) }))).toBeTruthy();
    if ("reason" in more) expect(screen.getByText(more.reason)).toBeTruthy();
    const plans = status === "rejected" ? "ineligible" : "not_started";
    expect(
      screen.getByText(tp("verification.plans", { status: tp(`verification.plansStatus.${plans}`) })),
    ).toBeTruthy();
    if (status === "needs_information") {
      // F25: the photo asked for, to send again from here.
      expect(screen.getByText(tp("resend.photoAdd"))).toBeTruthy();
      expect(screen.getByText(tp("attach.readable"))).toBeTruthy();
      expect(screen.getByTestId("verification-resend")).toBeTruthy();
      expect(screen.getByText(tp("verification.plansBody.waiting"))).toBeTruthy();
    }
    if (status === "restricted") expect(screen.getByText(tp("verification.activity.answer_requests"))).toBeTruthy();
    // No appeal route in Stage 1, no stock gap before slice 6, no settlement profile before Stage 5.
    expect(screen.queryByText("Demander un réexamen")).toBeNull();
    expect(screen.queryByText("Voir l’écart de stock")).toBeNull();
    expect(screen.queryByText("Compléter le profil de règlement")).toBeNull();
  },
);

test("staff never read the merchant: Boutique and the tabs hold what their role opens, and nothing more", async () => {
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
  expect(await screen.findByTestId("shop-menu")).toBeTruthy();
  // The lines their role opens, and nothing of what it doesn't (ADR-103).
  expect(screen.queryAllByTestId(/^shop-way-/u)).toEqual([]);
  // Nor a tab: nothing in Produits is theirs to do (FQ104, ADR-108), and there's no other shop to change to.
  expect(screen.getAllByTestId(/^tab-(?!bar)/u).map((one) => one.props.testID as string)).toEqual(
    ["accueil", "ventes", "boutique"].map((tab) => `tab-${tab}`),
  );
  expect(screen.queryByTestId("pro-switch")).toBeNull();
  expect(world.calls.filter((call) => call.path.startsWith("/v1/merchants"))).toEqual([]);
});

/** Someone at Maison Awa · Gounghin who holds this alone. */
function onlyWith(role: string, capabilities: string[]) {
  world.pro = {
    merchants: [{ id: "mer_awa", business_name: "Maison Awa" }],
    branches: [
      {
        branch: { id: "brn_awa", merchant_id: "mer_awa", name: "Maison Awa", zone: gounghin },
        roles: [role],
        capabilities,
      },
    ],
    invitations: [],
  };
  signIn();
}

test.each([
  ["sales_clerk", ["answer_requests", "confirm_prices"], ["accueil", "produits", "boutique"]],
  ["cashier", ["confirm_pickups"], ["accueil", "ventes", "boutique"]],
  ["finance", ["view_settlements"], ["accueil", "produits", "boutique"]],
])("%s has the tabs that lead somewhere for them (FQ104, ADR-108)", async (role, capabilities, tabs) => {
  onlyWith(role, capabilities);
  await renderRouter(app, { initialUrl: "/pro/accueil" });
  expect(await screen.findByTestId("pro-branch")).toBeTruthy();
  await waitFor(() => {
    expect(screen.getAllByTestId(/^tab-(?!bar)/u).map((one) => one.props.testID as string)).toEqual(
      tabs.map((tab) => `tab-${tab}`),
    );
  });
});

test("Android's Back on a refusal leads to Boutique, as its button and the header's arrow do (handoff 4's part 6, F06)", async () => {
  onlyWith("finance", ["view_settlements"]);
  const router = await renderRouter(app, { initialUrl: "/pro/ventes/remise?id=pur_1" });
  expect(await screen.findByTestId("denied-sales")).toBeTruthy();
  // Another tab in view: the refusal kept behind it leaves Android's Back alone.
  await act(() => {
    navigation.navigate("/pro/accueil");
  });
  expect(router.getPathname()).toBe("/pro/accueil");
  await pressBack();
  expect(router.getPathname()).not.toBe("/pro/boutique");
  await act(() => {
    navigation.navigate("/pro/ventes/remise?id=pur_1");
  });
  expect(await screen.findByTestId("denied-sales")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("pro-header-back"));
  expect(router.getPathname()).toBe("/pro/boutique");
});

test("the header's arrow stands on a page opened over a tab's first alone, and leads back to it (ADR-108)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  await openBoutique();
  expect(await screen.findByTestId("shop-menu")).toBeTruthy();
  expect(screen.queryByTestId("pro-header-back")).toBeNull();
  await fireEvent.press(screen.getByTestId("shop-way-team"));
  await fireEvent.press(await screen.findByTestId("pro-header-back"));
  expect(screen).toHavePathname("/pro/boutique");
});

test("Produits holds the shop's products and its Plans d'offre, one press apart (ADR-108)", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  await renderRouter(app, { initialUrl: "/pro/produits" });
  expect(await screen.findByTestId("products-none")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-view-plans"));
  expect(screen.queryByTestId("products-none")).toBeNull();
  expect(screen.getByTestId("offers-new-plan")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("products-view-shop"));
  expect(await screen.findByTestId("products-none")).toBeTruthy();
  expect(screen).toHavePathname("/pro/produits");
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

test.each([
  ["eligible", null],
  ["pending", "Plans d’offre · En attente"],
] as const)(
  "once approved, the owner's Boutique is its menu (ADR-103); Plans d'offre %s",
  async (eligibility, said) => {
    const merchant = addMerchant("Maison Awa", [gounghin], "approved", {
      permitted_activities: ["answer_requests", "confirm_daily_prices"],
    });
    merchant.campaign_eligibility = {
      status: eligibility,
      missing: eligibility === "pending" ? ["settlement_identity", "operational_readiness"] : [],
    };
    await openBoutique();
    expect(await screen.findByTestId("shop-menu")).toBeTruthy();
    expect(screen.getAllByTestId(/^shop-way-/u).map((one) => one.props.testID as string)).toEqual(
      ["fiche", "money", "audience", "team"].map((way) => `shop-way-${way}`),
    );
    expect(screen.queryByTestId("verification-status")).toBeNull();
    expect(screen.queryByTestId("shop-menu-activities")).toBeNull();
    if (said) {
      // What they wait for, in the words of the page that creates one.
      const card = within(screen.getByTestId("shop-menu-plans"));
      expect(card.getByText(said)).toBeTruthy();
      expect(card.getByText(tp("plans.waits.missing"))).toBeTruthy();
      expect(card.getByText(tp("plans.waits.check.settlement_identity"))).toBeTruthy();
      expect(card.getByText(tp("plans.waits.check.operational_readiness"))).toBeTruthy();
      expect(card.queryByText(tp("plans.waits.check.paid_feature"))).toBeNull();
    } else expect(screen.queryByTestId("shop-menu-plans")).toBeNull();
  },
);

test("an approved shop reads which activity Mon Bro left out, and nothing of those it has", async () => {
  const merchant = addMerchant("Maison Awa", [gounghin], "approved", {
    permitted_activities: ["confirm_daily_prices", "offer_plans"],
  });
  merchant.campaign_eligibility = { status: "suspended", missing: [] };
  await openBoutique();
  const card = within(await screen.findByTestId("shop-menu-activities"));
  expect(card.getByText(tp("shopMenu.notAllowed"))).toBeTruthy();
  expect(card.getByText(tp("verification.activity.answer_requests"))).toBeTruthy();
  expect(screen.queryByText(tp("verification.activity.confirm_daily_prices"))).toBeNull();
  // Suspended, its plans say so, and what stays.
  expect(within(screen.getByTestId("shop-menu-plans")).getByText(tp("verification.plansBody.suspended"))).toBeTruthy();
});

test("offline, the menu shows what was read with its time", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  await openBoutique();
  expect(await screen.findByTestId("shop-menu")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByTestId("shop-menu-stale")).toBeTruthy();
  expect(screen.getByTestId("shop-way-fiche")).toBeTruthy();
});

test("« Ajouter un produit » pressed twice opens the search once, and again once back on Produits", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  await renderRouter(app, { initialUrl: "/pro/produits" });
  const add = await screen.findByTestId("products-add");
  for (let visit = 0; visit < 2; visit += 1) {
    await fireEvent.press(add);
    await fireEvent.press(add);
    expect(screen).toHavePathname("/pro/produits/recherche");
    await act(() => {
      navigation.back();
    });
    expect(screen).toHavePathname("/pro/produits");
  }
});

test("the shop that's shown already, chosen on Changer de boutique, is the page they came from", async () => {
  twoBusinesses();
  signIn();
  const router = await renderRouter(app, { initialUrl: "/pro/boutique" });
  await fireEvent.press(await screen.findByTestId("tab-produits"));
  expect(router.getPathname()).toBe("/pro/produits");
  await fireEvent.press(await screen.findByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-open"));
  expect(router.getPathname()).toBe("/pro/produits");
});

test("a page left open in Boutique is still there after « Changer de boutique », closed or answered with the same shop", async () => {
  twoBusinesses();
  world.pro.branches.reverse();
  signIn();
  await renderRouter(app, { initialUrl: "/pro/boutique/dossier" });
  await screen.findByTestId("pro-switch");
  // Closed with the arrow.
  await fireEvent.press(screen.getByTestId("pro-switch"));
  expect(screen).toHavePathname("/pro/boutique/changer");
  await fireEvent.press(await screen.findByTestId("pro-header-back"));
  expect(screen).toHavePathname("/pro/boutique/dossier");
  // Opened from another tab, and the shop shown chosen.
  await fireEvent.press(screen.getByTestId("tab-accueil"));
  await fireEvent.press(await screen.findByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-open"));
  expect(screen).toHavePathname("/pro/accueil");
  await fireEvent.press(screen.getByTestId("tab-boutique"));
  expect(screen).toHavePathname("/pro/boutique/dossier");
});

test("another shop chosen from a tab their role there doesn't have leads to Accueil", async () => {
  twoBusinesses();
  // A clerk at Pissy, a cashier at Gounghin.
  const there = world.pro.branches[1];
  if (!there) throw new Error("no branch");
  world.pro.branches[1] = { ...there, roles: ["cashier"], capabilities: ["confirm_pickups"] };
  signIn();
  await renderRouter(app, { initialUrl: "/pro/produits" });
  await fireEvent.press(await screen.findByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_1"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  expect(await screen.findByTestId("pro-home-counter")).toBeTruthy();
  expect(screen).toHavePathname("/pro/accueil");
  // And back, from Ventes, which the clerk doesn't have.
  await fireEvent.press(screen.getByTestId("tab-ventes"));
  await fireEvent.press(await screen.findByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_wend"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  expect(await screen.findByTestId("pro-home")).toBeTruthy();
  expect(screen).toHavePathname("/pro/accueil");
});

test.each(["submitted", "needs_information", "restricted", "suspended", "rejected", "approved"])(
  "Boutique has the way back to one's purchases, the shop %s (iOS has no Back key)",
  async (status) => {
    addMerchant("Maison Awa", [gounghin], status);
    await openBoutique();
    await fireEvent.press(await screen.findByTestId("pro-back"));
    expect(screen).toHavePathname("/moi");
  },
);

test("« Ajouter une boutique » has its arrow back; a business still writing its file isn't offered it", async () => {
  addMerchant("Maison Awa", [gounghin], "approved");
  signIn();
  const view = await renderRouter(app, { initialUrl: "/pro/boutique/changer" });
  await fireEvent.press(await screen.findByTestId("switch-add"));
  expect(screen).toHavePathname("/pro/boutique/ajouter");
  await fireEvent.press(await screen.findByTestId("pro-header-back"));
  expect(screen).toHavePathname("/pro/boutique/changer");
  await view.unmount();
  queryClient.clear();
  const [merchant] = world.merchants.values();
  if (!merchant) throw new Error("no business");
  merchant.verification.status = "draft";
  await renderRouter(app, { initialUrl: "/pro/boutique/changer" });
  expect(await screen.findByTestId("switch")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.queryByTestId("switch-add")).toBeNull();
});

test("switching branch lists each business's branches with the role there, sends nothing, and the next screen names the new branch", async () => {
  twoBusinesses();
  const router = await renderRouter(app, { initialUrl: "/pro/accueil" });
  signIn();
  await router.unmount();
  await renderRouter(app, { initialUrl: "/pro/accueil" });
  // Wend Électronique · Pissy is listed first: the active branch until another is chosen.
  expect(await screen.findByTestId("pro-switch")).toHaveTextContent(/^Wend Électronique · Pissy/u);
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

  expect(await screen.findByTestId("pro-home")).toBeTruthy();
  expect(proBranch()).toBe("Gounghin");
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
  // Named, not counted, when there's one (F31); counted by kind when there are more (F05, below).
  expect(screen.queryByTestId("switch-drafts")).toBeNull();
  await fireEvent.press(screen.getByTestId("switch-stay"));
  expect(await screen.findByTestId("switch")).toBeTruthy();
  expect(discard).not.toHaveBeenCalled();
  expect(note("mb.pro.branch.v1")).toBeNull();

  await fireEvent.press(screen.getByTestId("switch-open"));
  await fireEvent.press(await screen.findByTestId("switch-drop-draft"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(discard).toHaveBeenCalledTimes(1);
  expect(writesSent()).toEqual([]);
});

test("switching with several drafts counts them by kind (F05); Android's Back closes the question and keeps them, at the same branch; keeping them switches and deletes none", async () => {
  twoBusinesses();
  signIn();
  const discards = [jest.fn(), jest.fn(), jest.fn()] as const;
  registerDraft("brn_wend", { kind: "proposal", discard: discards[0] });
  registerDraft("brn_wend", { kind: "answer", discard: discards[1] });
  registerDraft("brn_wend", { kind: "answer", discard: discards[2] });
  const router = await renderRouter(app, { initialUrl: "/pro/boutique/changer" });
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_1"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  expect(await screen.findByTestId("switch-keep")).toBeTruthy();
  expect(screen.getByText(tp("branches.keepTitleMany", { zone: "Pissy" }))).toBeTruthy();
  expect(screen.getByTestId("switch-drafts-answer").props.accessibilityLabel).toBe(
    "Réponse à une demande, 2 brouillons",
  );
  expect(screen.getByTestId("switch-drafts-proposal").props.accessibilityLabel).toBe(
    "Proposition de produit, 1 brouillon",
  );

  expect(await pressBack()).toBe(true);
  expect(screen.queryByTestId("switch-keep")).toBeNull();
  expect(screen.getByTestId("switch")).toBeTruthy();
  expect(router.getPathname()).toBe("/pro/boutique/changer");
  expect(note("mb.pro.branch.v1")).toBeNull();

  await fireEvent.press(screen.getByTestId("switch-open"));
  await fireEvent.press(await screen.findByTestId("switch-keep-draft"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  for (const discard of discards) expect(discard).not.toHaveBeenCalled();
  expect(writesSent()).toEqual([]);
});

test("a question whose draft went meanwhile is closed: the first Android Back leaves the page, and a later draft doesn't reopen it", async () => {
  twoBusinesses();
  signIn();
  const sentMeanwhile = registerDraft("brn_wend", { kind: "answer", discard: jest.fn() });
  const router = await renderRouter(app, { initialUrl: "/pro/boutique" });
  await fireEvent.press(await screen.findByTestId("pro-switch"));
  await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_1"));
  await fireEvent.press(screen.getByTestId("switch-open"));
  expect(await screen.findByTestId("switch-keep")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("tab-accueil"));
  expect(router.getPathname()).toBe("/pro/accueil");
  sentMeanwhile();
  await fireEvent.press(screen.getByTestId("tab-boutique"));
  expect(router.getPathname()).toBe("/pro/boutique/changer");
  expect(await screen.findByTestId("switch")).toBeTruthy();
  registerDraft("brn_wend", { kind: "answer", discard: jest.fn() });
  await fireEvent.press(screen.getByTestId("switch-branch-brn_wend"));
  await fireEvent.press(screen.getByTestId("switch-branch-brn_mer_1_1"));
  expect(screen.queryByTestId("switch-keep")).toBeNull();
  await pressBack();
  expect(router.getPathname()).toBe("/pro/boutique");
});

test("with no question asked, Android's Back leaves Changer de boutique, as any page of Boutique", async () => {
  twoBusinesses();
  signIn();
  registerDraft("brn_wend", { kind: "answer", discard: jest.fn() });
  const router = await renderRouter(app, { initialUrl: "/pro/boutique" });
  await fireEvent.press(await screen.findByTestId("pro-switch"));
  expect(await screen.findByTestId("switch")).toBeTruthy();
  await pressBack();
  expect(router.getPathname()).toBe("/pro/boutique");
});

test("a branch the context no longer lists is never active: the first listed is", async () => {
  addMerchant("Maison Awa", [gounghin], "submitted");
  SecureStore.__items.set("mb.pro.branch.v1", JSON.stringify({ tag: TAG, branch_id: "brn_closed" }));
  await openBoutique();
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(proBranch()).toBe("Gounghin");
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

// Slice 5b: the façade's photo and the documents (docs/plans/stage-1-app-pro-documents.md).

/** Every call after `from`, as `METHOD host path`, the API's host left out. */
const trail = (from = 0) =>
  world.calls.slice(from).map((call) => `${call.method} ${call.host === STORAGE ? `${STORAGE} ` : ""}${call.path}`);

test("step 2 with a photo: the business, then the upload to the signed URL, then the photo on the branch with If-Match, then the submission", async () => {
  await throughStepOne();
  await fillBranch();
  const uri = await addPhoto("facade.jpg", 240_000);
  const before = world.calls.length;
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();

  expect(
    // Less what Boutique reads for itself once it's in front, its « Assistance » among it.
    trail(before).filter(
      (call) => !/^GET \/v1\/(?:me\/pro|merchants\/)/u.test(call) && !/^GET .*\/support-cases$/u.test(call),
    ),
  ).toEqual([
    "POST /v1/merchants",
    "POST /v1/uploads",
    `PUT ${STORAGE} /upload/sign/pending/upl_1`,
    "GET /v1/uploads/upl_1",
    "GET /v1/branches/brn_mer_1_1",
    "PATCH /v1/branches/brn_mer_1_1",
    "POST /v1/merchants/mer_1/verification-submissions",
  ]);
  const [ticket] = sent("POST", "/v1/uploads");
  expect(ticket?.body).toEqual({
    purpose: "branch_photo",
    content_type: "image/jpeg",
    byte_size: 240_000,
    merchant_id: "mer_1",
  });
  expect(ticket?.key).toMatch(/^[0-9a-f-]{36}$/);
  // The file goes to storage with exactly the ticket's headers: no token, no key, no cookie.
  const put = world.calls.find((call) => call.host === STORAGE);
  expect(put?.headers).toEqual({ "Content-Type": "image/jpeg", "Cache-Control": "no-store" });
  expect(put?.bytes).toBe(240_000);
  const [patch] = sent("PATCH", "/v1/branches/brn_mer_1_1");
  expect([patch?.ifMatch, patch?.body]).toEqual(['"1"', { photo_upload_ids: ["upl_1"] }]);
  expect(world.branches.get("brn_mer_1_1")?.photos).toHaveLength(1);
  // The picker's copy is deleted once the screen is done with it; the ticket's URL was never kept.
  expect(filesLeft()).not.toContain(uri);
  const stored = await AsyncStorage.multiGet(await AsyncStorage.getAllKeys());
  expect(JSON.stringify(stored)).not.toContain("ticket-sentinel");
  expect(JSON.stringify([...SecureStore.__items])).not.toContain("ticket-sentinel");
  expect(
    JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
    ),
  ).not.toContain("ticket-sentinel");
  // The photo's address, a signed read address that lasts about an hour (the api lane's slice 5v),
  // is kept nowhere: the branch keeps its photo by id alone, in the cache and so on the phone.
  const address = photoOf("upl_1").url;
  expect(queryClient.getQueryData<{ data: { photos: unknown[] } }>(keys.branch("brn_mer_1_1"))?.data.photos).toEqual([
    { id: "upl_1" },
  ]);
  expect(
    JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
    ),
  ).not.toContain(address);
  // Once saved: the branch is on the phone, without the address or the ticket.
  const saved = savedCache();
  expect(saved).toContain('"brn_mer_1_1"');
  expect(saved).toContain('"upl_1"');
  expect(saved).not.toContain(address);
  expect(saved).not.toContain("ticket-sentinel");
});

test("a branch read with its photo keeps it by id alone: the photo's signed address in neither the cache nor the phone (the api lane's 5v)", async () => {
  addMerchant("Maison Awa", [gounghin], "needs_information", asking);
  const branch = world.branches.get("brn_mer_1_1");
  if (branch) branch.photos = [photoOf("upl_9")];
  await openBoutique();
  expect(await screen.findByTestId("verification-resend")).toBeTruthy();
  await waitFor(() => {
    expect(queryClient.getQueryData<{ data: { photos: unknown[] } }>(keys.branch("brn_mer_1_1"))?.data.photos).toEqual([
      { id: "pho_upl_9" },
    ]);
  });
  const saved = savedCache();
  expect(saved).toContain('"pho_upl_9"');
  expect(saved).not.toContain(photoOf("upl_9").url);
});

test("a photo the check refuses: said on its card, step 2 stays with the place kept; another photo goes, and the business is created once", async () => {
  await throughStepOne();
  await fillBranch();
  world.verdicts = ["unreadable"];
  const first = await addPhoto("floue.jpg");
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("register-photo-error")).toBeTruthy();
  expect(screen.getByText(tp("attach.errors.unreadable"))).toBeTruthy();
  expect(screen.getByTestId("register-place-kept")).toBeTruthy();
  expect(world.merchants.size).toBe(1);
  expect(sent("PATCH", "/v1/branches/brn_mer_1_1")).toHaveLength(0);
  expect(sent("POST", "/v1/merchants/mer_1/verification-submissions")).toHaveLength(0);
  // The branch exists: the header names it.
  expect(proBranch()).toBe("Gounghin");
  // The refused copy is deleted at once: another must be picked.
  expect(filesLeft()).not.toContain(first);
  await addPhoto("nette.jpg");
  // While the next try goes, the place stays kept.
  const gate = held();
  reply("PATCH /v1/branches/brn_mer_1_1", gate.reply);
  await fireEvent.press(screen.getByTestId("register-submit"));
  await waitFor(() => {
    expect(sent("PATCH", "/v1/branches/brn_mer_1_1")).toHaveLength(1);
  });
  expect(screen.getByTestId("register-submit").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByTestId("register-place-kept")).toBeTruthy();
  expect(screen.queryByTestId("register-zone")).toBeNull();
  await gate.release();
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(sent("POST", "/v1/merchants")).toHaveLength(1);
  expect(sent("POST", "/v1/uploads")).toHaveLength(2);
  expect(sent("PATCH", "/v1/branches/brn_mer_1_1").map((call) => call.body)).toEqual([{ photo_upload_ids: ["upl_2"] }]);
});

test("a photo still being checked: said on its card; the next try only asks, and puts nothing twice", async () => {
  await throughStepOne();
  await fillBranch();
  world.verdicts = ["processing"];
  // The check outlasts the screen's wait: every answer about upl_1 says it's still being checked.
  const processing = () =>
    json(200, {
      id: "upl_1",
      purpose: "branch_photo",
      content_type: "image/jpeg",
      status: "processing",
      created_at: "2026-12-09T08:00:00.000Z",
    });
  reply("GET /v1/uploads/upl_1", ...Array.from({ length: 30 }, processing));
  await addPhoto();
  await fireEvent.press(screen.getByTestId("register-save-later"));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(70_000);
  });
  expect(await screen.findByText(tp("attach.errors.slow"))).toBeTruthy();
  expect(screen.getByText(tp("attach.photoChosen"))).toBeTruthy();
  const upload = world.uploads.get("upl_1");
  if (upload) upload.status = "ready";
  await fireEvent.press(screen.getByTestId("register-save-later"));
  expect(await screen.findByTestId("file")).toBeTruthy();
  expect(world.calls.filter((call) => call.host === STORAGE)).toHaveLength(1);
  expect(sent("POST", "/v1/uploads")).toHaveLength(1);
  expect(screen.getByLabelText(`${tp("file.photo")}, ${tp("file.added")}`)).toBeTruthy();
});

test("documents asked: F23 lists them, step 2 asks for each before sending, and the submission carries them with their kind", async () => {
  world.missing = ["identity_document", "branch_document"];
  await throughStepOne();
  await fillBranch();
  await addPhoto();
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("file")).toBeTruthy();
  expect(screen.getByLabelText(`${tp("attach.kind.branch_document")}, ${tp("file.toAdd")}`)).toBeTruthy();
  await fireEvent.press(screen.getByTestId("file-complete"));
  expect(await screen.findByTestId("register-document-identity_document")).toBeTruthy();
  expect(screen.getByText(tp("attach.documentsTitle"))).toBeTruthy();
  expect(proBranch()).toBe("Gounghin");
  expect(screen.getByText(tp("attach.photoSaved"))).toBeTruthy();

  // Nothing goes until each document asked is chosen.
  const before = writesSent().length;
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("register-document-identity_document-error")).toBeTruthy();
  expect(screen.getAllByText(tp("attach.errors.documentNeeded"))).toHaveLength(2);
  expect(writesSent()).toHaveLength(before);

  const identity = nextDocument({ name: "cnib.pdf", size: 180_000 });
  await fireEvent.press(screen.getByTestId("register-document-identity_document-add"));
  nextDocument({ name: "registre.png", size: 90_000, mimeType: "image/png" });
  await fireEvent.press(screen.getByTestId("register-document-branch_document-add"));
  expect(await screen.findAllByText(tp("attach.documentChosen"))).toHaveLength(2);
  // A document is shown only by its kind: never its file's name.
  expect(screen.queryByText(/cnib\.pdf|registre\.png/)).toBeNull();
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();

  const tickets = sent("POST", "/v1/uploads").slice(1);
  expect(tickets.map((call) => call.body)).toEqual([
    { purpose: "verification_document", content_type: "application/pdf", byte_size: 180_000, merchant_id: "mer_1" },
    { purpose: "verification_document", content_type: "image/png", byte_size: 90_000, merchant_id: "mer_1" },
  ]);
  expect(new Set(tickets.map((call) => call.key)).size).toBe(2);
  const submissions = sent("POST", "/v1/merchants/mer_1/verification-submissions");
  expect(submissions.at(-1)?.body).toEqual({
    documents: [
      { upload_id: "upl_2", kind: "identity_document" },
      { upload_id: "upl_3", kind: "branch_document", branch_id: "brn_mer_1_1" },
    ],
  });
  expect(filesLeft()).not.toContain(identity);
});

test("a submission refused for its document (NOT_FOUND naming documents): its card asks for another pick, never the business's refusal, and the next goes under a new key", async () => {
  world.missing = ["identity_document"];
  await throughStepOne();
  await fillBranch();
  await addPhoto();
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("file")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("file-complete"));
  nextDocument({ name: "cnib.pdf", size: 180_000 });
  await fireEvent.press(await screen.findByTestId("register-document-identity_document-add"));
  // One document asked for: its heading in the singular, as M02's « Pièce demandée ».
  expect(screen.getByText(tp("attach.documentTitle"))).toBeTruthy();
  expect(screen.queryByText(tp("attach.documentsTitle"))).toBeNull();
  reply("POST /v1/merchants/mer_1/verification-submissions", refusal(404, "NOT_FOUND", { param: "documents" }));
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("register-document-identity_document-error")).toBeTruthy();
  expect(screen.getByText(tp("attach.errors.again"))).toBeTruthy();
  expect(screen.queryByText(tp("register.errors.gone"))).toBeNull();
  nextDocument({ name: "cnib-2.pdf", size: 170_000 });
  await fireEvent.press(screen.getByTestId("register-document-identity_document-add"));
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  const submissions = sent("POST", "/v1/merchants/mer_1/verification-submissions").slice(-2);
  expect(submissions.map((call) => call.body)).toEqual([
    { documents: [{ upload_id: "upl_2", kind: "identity_document" }] },
    { documents: [{ upload_id: "upl_3", kind: "identity_document" }] },
  ]);
  expect(new Set(submissions.map((call) => call.key)).size).toBe(2);
});

test("a submission refused while one document is still being checked (MEDIA_NOT_READY naming documents.1): said on that card alone, the files kept, and the retry sends the same", async () => {
  world.missing = ["identity_document", "branch_document"];
  await throughStepOne();
  await fillBranch();
  await addPhoto();
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("file")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("file-complete"));
  nextDocument({ name: "cnib.pdf", size: 180_000 });
  await fireEvent.press(await screen.findByTestId("register-document-identity_document-add"));
  nextDocument({ name: "registre.png", size: 90_000, mimeType: "image/png" });
  await fireEvent.press(screen.getByTestId("register-document-branch_document-add"));
  reply("POST /v1/merchants/mer_1/verification-submissions", refusal(409, "MEDIA_NOT_READY", { param: "documents.1" }));
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("register-document-branch_document-error")).toBeTruthy();
  expect(screen.getByText(tp("attach.errors.slow"))).toBeTruthy();
  expect(screen.queryByTestId("register-document-identity_document-error")).toBeNull();
  expect(screen.getAllByText(tp("attach.documentChosen"))).toHaveLength(2);
  await fireEvent.press(screen.getByTestId("register-submit"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  const bodies = sent("POST", "/v1/merchants/mer_1/verification-submissions")
    .slice(-2)
    .map((call) => call.body);
  expect(bodies[0]).toEqual(bodies[1]);
  expect(sent("POST", "/v1/uploads")).toHaveLength(3);
});

test("a file of another type or over 10 MB is refused on its card, and nothing is sent", async () => {
  await throughStepOne();
  nextPhoto({ name: "facade.heic", mimeType: "image/heic" });
  await fireEvent.press(screen.getByTestId("register-photo-gallery"));
  expect(await screen.findByText(tp("attach.errors.photoType"))).toBeTruthy();
  nextPhoto({ name: "lourde.jpg", size: 10_000_001 });
  await fireEvent.press(screen.getByTestId("register-photo-gallery"));
  expect(await screen.findByText(tp("attach.errors.size"))).toBeTruthy();
  expect(screen.getByTestId("register-photo-gallery")).toBeTruthy();
  expect(filesLeft()).toEqual([]);
  expect(writesSent()).toEqual([]);
});

test("the camera refused: the card says so and offers the gallery; allowed, the photo taken is chosen", async () => {
  await throughStepOne();
  refuseCamera();
  await fireEvent.press(screen.getByTestId("register-photo-camera"));
  expect(await screen.findByText(tp("attach.errors.camera"))).toBeTruthy();
  expect(screen.getByTestId("register-photo-gallery")).toBeTruthy();
  await addPhoto();
  await fireEvent.press(screen.getByTestId("register-photo-remove"));
  expect(await screen.findByText(tp("attach.photoNone"))).toBeTruthy();
  expect(filesLeft()).toEqual([]);
});

test("leaving step 2 deletes the photo picked there", async () => {
  await throughStepOne();
  const uri = await addPhoto();
  expect(filesLeft()).toContain(uri);
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("register-business")).toBeTruthy();
  expect(filesLeft()).not.toContain(uri);
});

const asking = {
  reason: "Remplacez la photo de la façade illisible.",
  requested_items: ["branch_photo", "branch_address"],
};

test("F25: Renvoyer sends the address and the new photo in one PATCH with If-Match, then submits again, and Boutique shows En examen", async () => {
  addMerchant("Maison Awa", [gounghin], "needs_information", asking);
  const branch = world.branches.get("brn_mer_1_1");
  if (branch) branch.photos = [photoOf("upl_old")];
  await openBoutique();
  expect(await screen.findByTestId("verification-needs_information")).toBeTruthy();
  expect(screen.getByText(tp("resend.photoReplace"))).toBeTruthy();
  await waitFor(() => {
    expect((screen.getByTestId("verification-address").props as { value: string }).value).toBe("Adresse · Gounghin");
  });
  await fireEvent.changeText(screen.getByTestId("verification-address"), "Rue 12.34, près du marché");
  nextPhoto({ name: "lisible.jpg" });
  await fireEvent.press(screen.getByTestId("verification-photo-gallery"));
  expect(await screen.findByText(tp("attach.photoChosenRequest"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  const patches = sent("PATCH", "/v1/branches/brn_mer_1_1");
  expect(patches.map((call) => [call.ifMatch, call.body])).toEqual([
    ['"1"', { address: "Rue 12.34, près du marché", photo_upload_ids: ["upl_1"] }],
  ]);
  expect(sent("POST", "/v1/merchants/mer_1/verification-submissions").map((call) => call.body)).toEqual([
    { documents: [] },
  ]);
  expect(filesLeft()).toEqual([]);
});

test("F25 asks for the photo before anything is sent, and says a number in the address on the field (T13)", async () => {
  addMerchant("Maison Awa", [gounghin], "needs_information", asking);
  await openBoutique();
  expect(await screen.findByTestId("verification-resend")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(await screen.findByText(tp("attach.errors.photoNeeded"))).toBeTruthy();
  expect(writesSent()).toEqual([]);
  await waitFor(() => {
    expect((screen.getByTestId("verification-address").props as { value: string }).value).not.toBe("");
  });
  reply("PATCH /v1/branches/brn_mer_1_1", refusal(422, "INVALID_REQUEST", { param: "address" }));
  nextPhoto();
  await fireEvent.press(screen.getByTestId("verification-photo-gallery"));
  await fireEvent.changeText(screen.getByTestId("verification-address"), "Appeler le 70 00 00 27");
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(await screen.findByText(tp("register.errors.noNumber"))).toBeTruthy();
  expect(sent("POST", "/v1/merchants/mer_1/verification-submissions")).toHaveLength(0);
});

test("F25 with documents asked: each sent for the merchant, then the submission with their kinds", async () => {
  addMerchant("Maison Awa", [gounghin], "needs_information", {
    reason: "Ajoutez votre pièce d’identité.",
    requested_items: ["identity_document", "business_name"],
  });
  await openBoutique();
  expect(await screen.findByTestId("verification-document-identity_document")).toBeTruthy();
  // The business's name, asked for too, has its field (tests/send-again.test.tsx).
  expect(screen.getByTestId("verification-name")).toBeTruthy();
  expect(screen.queryByTestId("verification-address")).toBeNull();
  // Asked for by its kind until one is chosen, and again once it's taken back (F04).
  const asked = tp("resend.documentAdd", { kind: tp("attach.kind.identity_document") });
  expect(within(screen.getByTestId("verification-pieces")).getByText(asked)).toBeTruthy();
  nextDocument();
  await fireEvent.press(screen.getByTestId("verification-document-identity_document-add"));
  expect(screen.queryByText(asked)).toBeNull();
  await fireEvent.press(screen.getByTestId("verification-document-identity_document-remove"));
  expect(screen.getByText(asked)).toBeTruthy();
  nextDocument();
  await fireEvent.press(screen.getByTestId("verification-document-identity_document-add"));
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(sent("PATCH", "/v1/branches/brn_mer_1_1")).toHaveLength(0);
  expect(sent("POST", "/v1/merchants/mer_1/verification-submissions").map((call) => call.body)).toEqual([
    { documents: [{ upload_id: "upl_1", kind: "identity_document" }] },
  ]);
});

test("F25 offline: Renvoyer is held with the reason, and the cards' actions too (T52)", async () => {
  addMerchant("Maison Awa", [gounghin], "needs_information", asking);
  await openBoutique();
  expect(await screen.findByTestId("verification-resend")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await waitFor(() => {
    expect(screen.getByText(tp("stopped.offlineReason"))).toBeTruthy();
  });
  expect(screen.getByTestId("verification-photo-gallery").props.accessibilityState).toMatchObject({ disabled: true });
});

const addressValue = () => (screen.getByTestId("verification-address").props as { value: string }).value;

test("F25: the branch changed elsewhere meanwhile: the field shows its address as it is now, and nothing is sent", async () => {
  addMerchant("Maison Awa", [gounghin], "needs_information", {
    reason: "Précisez l’adresse de retrait.",
    requested_items: ["branch_address"],
  });
  await openBoutique();
  await waitFor(() => {
    expect(addressValue()).toBe("Adresse · Gounghin");
  });
  await fireEvent.changeText(screen.getByTestId("verification-address"), "Rue 12.34, près du marché");
  const branch = world.branches.get("brn_mer_1_1");
  if (branch) Object.assign(branch, { address: "Rue 56.78, changée ailleurs", version: 2 });
  // The branch is read again before anything is written, slowly: until it answers, the field keeps what was typed.
  const reread = held();
  reply("GET /v1/branches/brn_mer_1_1", reread.reply);
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(addressValue()).toBe("Rue 12.34, près du marché");
  await reread.release();
  expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
  await waitFor(() => {
    expect(addressValue()).toBe("Rue 56.78, changée ailleurs");
  });
  expect(sent("PATCH", "/v1/branches/brn_mer_1_1")).toHaveLength(0);
  expect(sent("POST", "/v1/merchants/mer_1/verification-submissions")).toHaveLength(0);
  // Sent again from what it is now: the new version, and the submission.
  await fireEvent.changeText(screen.getByTestId("verification-address"), "Rue 12.34, près du marché");
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(sent("PATCH", "/v1/branches/brn_mer_1_1").map((call) => call.ifMatch)).toEqual(['"2"']);
});

test("F25: a submission refused for another reason is said, never left silent", async () => {
  addMerchant("Maison Awa", [gounghin], "needs_information", {
    reason: "Ajoutez votre pièce d’identité.",
    requested_items: ["identity_document"],
  });
  await openBoutique();
  nextDocument();
  await fireEvent.press(await screen.findByTestId("verification-document-identity_document-add"));
  reply(
    "POST /v1/merchants/mer_1/verification-submissions",
    refusal(409, "MEDIA_NOT_READY", { param: "documents" }),
    refusal(403, "FORBIDDEN"),
  );
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(await screen.findByText(tp("attach.errors.slow"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(await screen.findByText(tp("register.errors.forbidden"))).toBeTruthy();
  // The document was sent once: each retry named the same upload.
  expect(sent("POST", "/v1/uploads")).toHaveLength(1);
});

test("F25: a submission refused for its document (NOT_FOUND naming documents): its card asks for another pick, and the next goes", async () => {
  addMerchant("Maison Awa", [gounghin], "needs_information", {
    reason: "Ajoutez votre pièce d’identité.",
    requested_items: ["identity_document"],
  });
  await openBoutique();
  nextDocument();
  await fireEvent.press(await screen.findByTestId("verification-document-identity_document-add"));
  reply("POST /v1/merchants/mer_1/verification-submissions", refusal(404, "NOT_FOUND", { param: "documents" }));
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(await screen.findByText(tp("attach.errors.again"))).toBeTruthy();
  expect(screen.queryByText(tp("register.errors.gone"))).toBeNull();
  nextDocument();
  await fireEvent.press(screen.getByTestId("verification-document-identity_document-add"));
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(sent("POST", "/v1/merchants/mer_1/verification-submissions").map((call) => call.body)).toEqual([
    { documents: [{ upload_id: "upl_1", kind: "identity_document" }] },
    { documents: [{ upload_id: "upl_2", kind: "identity_document" }] },
  ]);
});

test("F25: a submission refused while its document is still being checked (MEDIA_NOT_READY naming documents): said on its card, the file kept, and the retry sends the same", async () => {
  addMerchant("Maison Awa", [gounghin], "needs_information", {
    reason: "Ajoutez votre pièce d’identité.",
    requested_items: ["identity_document"],
  });
  await openBoutique();
  nextDocument();
  await fireEvent.press(await screen.findByTestId("verification-document-identity_document-add"));
  reply("POST /v1/merchants/mer_1/verification-submissions", refusal(409, "MEDIA_NOT_READY", { param: "documents" }));
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(await screen.findByTestId("verification-document-identity_document-error")).toBeTruthy();
  expect(screen.getByText(tp("attach.errors.slow"))).toBeTruthy();
  expect(screen.getByText(tp("attach.documentChosenRequest"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  expect(sent("POST", "/v1/merchants/mer_1/verification-submissions").map((call) => call.body)).toEqual([
    { documents: [{ upload_id: "upl_1", kind: "identity_document" }] },
    { documents: [{ upload_id: "upl_1", kind: "identity_document" }] },
  ]);
  expect(sent("POST", "/v1/uploads")).toHaveLength(1);
});

test.each([
  ["whose answer was lost: the next try reads that it's sent, and sends nothing more", lostAfterDone, 1],
  [
    "that never arrived, then another document chosen: a new key (never IDEMPOTENCY_MISMATCH)",
    new TypeError("lost"),
    2,
  ],
] as const)("F25: a submission %s, and Boutique shows it", async (_, answer, tries) => {
  addMerchant("Maison Awa", [gounghin], "needs_information", {
    reason: "Ajoutez votre pièce d’identité.",
    requested_items: ["identity_document"],
  });
  await openBoutique();
  const first = nextDocument({ name: "cnib.pdf" });
  await fireEvent.press(await screen.findByTestId("verification-document-identity_document-add"));
  reply("POST /v1/merchants/mer_1/verification-submissions", answer);
  await fireEvent.press(screen.getByTestId("verification-resend"));
  expect(await screen.findByTestId("verification-stopped")).toBeTruthy();
  // Said as offline, as it was; and the document, accepted, isn't kept on the phone any longer.
  expect(screen.getByText(tp("stopped.offlineTitle"))).toBeTruthy();
  expect(filesLeft()).not.toContain(first);
  expect(screen.getByText(tp("attach.documentChosenRequest"))).toBeTruthy();
  nextDocument({ name: "cnib-nette.pdf" });
  await fireEvent.press(screen.getByTestId("verification-document-identity_document-replace"));
  await fireEvent.press(screen.getByTestId("verification-retry"));
  expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
  const submissions = sent("POST", "/v1/merchants/mer_1/verification-submissions");
  expect(submissions).toHaveLength(tries);
  expect(new Set(submissions.map((call) => call.key)).size).toBe(tries);
  // Submitted once.
  expect(world.merchants.get("mer_1")?.verification.version).toBe(2);
  expect(filesLeft()).toEqual([]);
});

test("a file the server refuses by its type when asked for its URL is said on its card, not as the business's", async () => {
  await throughStepOne();
  await fillBranch();
  reply("POST /v1/uploads", refusal(422, "INVALID_REQUEST", { param: "content_type" }));
  await addPhoto();
  await fireEvent.press(screen.getByTestId("register-save-later"));
  expect(await screen.findByText(tp("attach.errors.photoType"))).toBeTruthy();
  expect(screen.queryByTestId("register-refusal")).toBeNull();
  expect(filesLeft()).toEqual([]);
});

test("a photo the branch refuses (NOT_FOUND naming photo_upload_ids): said on its card, to choose again; the business is kept", async () => {
  await throughStepOne();
  await fillBranch();
  reply("PATCH /v1/branches/brn_mer_1_1", refusal(404, "NOT_FOUND", { param: "photo_upload_ids" }));
  await addPhoto();
  await fireEvent.press(screen.getByTestId("register-save-later"));
  expect(await screen.findByText(tp("attach.errors.again"))).toBeTruthy();
  expect(screen.getByTestId("register-place-kept")).toBeTruthy();
  expect(world.merchants.size).toBe(1);
  expect(filesLeft()).toEqual([]);
});

test("a first branch whose answer was lost, then the details changed: said as saved meanwhile, and no try makes a second branch", async () => {
  addMerchant("Maison Awa", []);
  signIn();
  await renderRouter(app, { initialUrl: "/inscription/boutique" });
  expect(await screen.findByTestId("register-branch")).toBeTruthy();
  await fillBranch();
  reply("POST /v1/merchants/mer_1/branches", lostAfterDone);
  await fireEvent.press(screen.getByTestId("register-save-later"));
  expect(await screen.findByTestId("register-stopped")).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId("register-address"), "Rue 56.78");
  await fireEvent.press(screen.getByTestId("register-retry"));
  expect(await screen.findByText(tp("register.errors.alreadySaved"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("register-save-later"));
  await waitFor(() => {
    expect(sent("POST", "/v1/merchants/mer_1/branches")).toHaveLength(3);
  });
  expect(new Set(sent("POST", "/v1/merchants/mer_1/branches").map((call) => call.key)).size).toBe(1);
  expect(world.merchants.get("mer_1")?.branches).toHaveLength(1);
});

test("signing out deletes the copies the pickers left in the app's cache", async () => {
  signIn();
  reply("POST /v1/auth/sign-out", refusal(401, "UNAUTHENTICATED"));
  await renderRouter(app, { initialUrl: "/moi" });
  const photoCopy = `${CACHE}ImagePicker/facade.jpg`;
  const documentCopy = `${CACHE}DocumentPicker/cnib.pdf`;
  putFile(photoCopy, 10);
  putFile(documentCopy, 10);
  await fireEvent.press(await screen.findByTestId("me-sign-out"));
  expect(await screen.findByTestId("me-sign-in")).toBeTruthy();
  expect(filesLeft()).toEqual([]);
});
