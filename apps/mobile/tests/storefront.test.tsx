// M20 as a person uses it (docs/plans/stage-1-app-pro-storefront.md), over Expo Router's testing
// library and the fake API in tests/fake-api.ts:
// - the fiche and the hours open with `manage_branches` at the active branch, and send only what
//   changed, If-Match the version the form started from; a conflict reads the branch again;
// - the public preview shows the server's projection and nothing else (T9);
// - the owner adds a further branch with F22's form, once (T54);
// - anyone else sees no link, and a link typed by hand reads nothing; offline, nothing is sent (T52).
import { onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tp } from "../src/copy/index.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  installFakeApi,
  pissy,
  removeFakeApi,
  reply,
  sent,
  session,
  world,
} from "./fake-api.ts";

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
const PATH = `/v1/branches/${BRANCH}`;
const NBSP = " ";
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Ben owns Maison Awa, approved, with one branch in Gounghin open Monday to Saturday, 8 h to 18 h. */
async function openAs(url: string, status = "approved") {
  addMerchant("Maison Awa", [gounghin], status);
  const branch = world.branches.get(BRANCH);
  if (branch) branch.hours = WEEKDAYS.map((day) => ({ day, opens: "08:00", closes: "18:00" }));
  signIn();
  return renderRouter(app, { initialUrl: url });
}

/** Ben works at Maison Awa's branch with a role given these capabilities. */
function staff(capabilities: string[], roles = ["manager"]) {
  addMerchant("Maison Awa", [gounghin], "approved");
  const access = world.pro.branches[0];
  if (access) Object.assign(access, { roles, capabilities });
  signIn();
}

const patches = () => sent("PATCH", PATH);

describe("the fiche (F40)", () => {
  test("opens from M02 for the owner; sends only what changed, at the version it started from, then goes back", async () => {
    await openAs("/pro/boutique");
    await fireEvent.press(await screen.findByTestId("verification-fiche"));
    expect(await screen.findByText(tp("storefront.ficheTitle"))).toBeTruthy();
    expect(screen.getByTestId("fiche-name").props.value).toBe("Maison Awa");
    expect(screen.getByLabelText(tp("storefront.placeSpoken", { city: "Ouagadougou", zone: "Gounghin" }))).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "  Rue 12.34, près du marché ");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    expect(await screen.findByTestId("verification-fiche")).toBeTruthy();
    expect(patches()).toHaveLength(1);
    expect(patches()[0]?.ifMatch).toBe('"1"');
    expect(patches()[0]?.body).toEqual({ address: "Rue 12.34, près du marché" });
    expect(world.branches.get(BRANCH)?.address).toBe("Rue 12.34, près du marché");
  });

  test("nothing changed: nothing is sent; an empty name or address is refused on its field", async () => {
    await openAs("/pro/boutique/fiche");
    await fireEvent.changeText(await screen.findByTestId("fiche-name"), "  ");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    expect(screen.getByText(tp("storefront.errors.name"))).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("fiche-name"), "Maison Awa");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    expect(patches()).toHaveLength(0);
  });

  test("changed elsewhere meanwhile: read again, the server's name shown, the typed address kept, saved at the new version", async () => {
    await openAs("/pro/boutique/fiche");
    await screen.findByTestId("fiche-name");
    const branch = world.branches.get(BRANCH);
    if (branch) Object.assign(branch, { ref: { ...branch.ref, name: "Awa Centre" }, version: 2 });
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "Rue 7");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    expect(await screen.findByText(tp("storefront.conflict"))).toBeTruthy();
    expect(screen.getByTestId("fiche-name").props.value).toBe("Awa Centre");
    expect(screen.getByTestId("fiche-address").props.value).toBe("Rue 7");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    await screen.findByTestId("verification-fiche");
    expect(patches().map((call) => [call.ifMatch, call.body])).toEqual([
      ['"1"', { address: "Rue 7" }],
      ['"2"', { address: "Rue 7" }],
    ]);
  });

  test("a save whose answer was lost: the retry's conflict finds the branch saved, and says no more", async () => {
    await openAs("/pro/boutique/fiche");
    reply(`PATCH ${PATH}`, (next) => {
      next();
      return Promise.reject(new TypeError("Network request failed"));
    });
    await fireEvent.changeText(await screen.findByTestId("fiche-address"), "Rue 7");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    expect(await screen.findByTestId("fiche-stopped")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("fiche-retry"));
    expect(await screen.findByTestId("verification-fiche")).toBeTruthy();
    expect(screen.queryByText(tp("storefront.conflict"))).toBeNull();
    expect(world.branches.get(BRANCH)?.version).toBe(2);
  });

  test("a name the server refuses (a phone number in it) is said on its field", async () => {
    await openAs("/pro/boutique/fiche");
    reply(`PATCH ${PATH}`, () =>
      Promise.resolve(
        new Response(JSON.stringify({ code: "INVALID_REQUEST", message: "x", request_id: "r", param: "name" }), {
          status: 422,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    await fireEvent.changeText(await screen.findByTestId("fiche-name"), "Awa 70 00 00 27");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    expect(await screen.findByText(tp("storefront.errors.noNumber"))).toBeTruthy();
  });

  test("offline: the branch as last read, with its time, and the save held with the reason (T52)", async () => {
    await openAs("/pro/boutique/fiche");
    await screen.findByTestId("fiche-name");
    await act(() => {
      onlineManager.setOnline(false);
    });
    expect(await screen.findByText(tp("stopped.staleTitle"))).toBeTruthy();
    expect(screen.getByTestId("fiche-save").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText(tp("stopped.offlineReason"))).toBeTruthy();
    expect(patches()).toHaveLength(0);
  });
});

describe("who sees it", () => {
  test("a manager with manage_branches sees the link on Rôle actif; a cashier sees none, and a typed link reads nothing", async () => {
    staff(["confirm_pickups"], ["cashier"]);
    await renderRouter(app, { initialUrl: "/pro/boutique/role" });
    expect(await screen.findByTestId("role")).toBeTruthy();
    expect(screen.queryByTestId("role-fiche")).toBeNull();
    expect(screen.queryByTestId("role-add-branch")).toBeNull();
    await act(() => {
      navigation.push("/pro/boutique/fiche");
    });
    expect(await screen.findByText(tp("branches.denied.storefrontTitle"))).toBeTruthy();
    await act(() => {
      navigation.back();
    });
    await act(() => {
      navigation.push("/pro/boutique/apercu");
    });
    expect(await screen.findByText(tp("branches.denied.storefrontTitle"))).toBeTruthy();
    expect(sent("GET", PATH)).toHaveLength(0);
    expect(sent("GET", `${PATH}/storefront-preview`)).toHaveLength(0);
  });

  test("a manager with manage_branches gets the fiche from Rôle actif, but no further branch", async () => {
    staff(["manage_branches", "adjust_stock"]);
    await renderRouter(app, { initialUrl: "/pro/boutique/role" });
    await fireEvent.press(await screen.findByTestId("role-fiche"));
    expect(await screen.findByText(tp("storefront.ficheTitle"))).toBeTruthy();
    expect(screen.queryByTestId("role-add-branch")).toBeNull();
  });
});

describe("the hours (F41)", () => {
  test("F41's week; Saturday set apart with a second period, sent as the contract's periods", async () => {
    await openAs("/pro/boutique/horaires");
    expect(await screen.findByText(tp("storefront.daysRange", { from: "Lundi", to: "samedi" }))).toBeTruthy();
    expect(screen.getByText("Dimanche")).toBeTruthy();
    expect(screen.getByTestId("hours-1-closed").props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByTestId("hours-0-split"));
    // Saturday is now the sixth card: morning, then a second period in the afternoon.
    await fireEvent.changeText(screen.getByTestId("hours-5-0-closes"), "12 h");
    await fireEvent.press(screen.getByTestId("hours-5-add"));
    await fireEvent.changeText(screen.getByTestId("hours-5-1-opens"), "14h");
    await fireEvent.changeText(screen.getByTestId("hours-5-1-closes"), "18 h 30");
    await fireEvent.press(screen.getByTestId("hours-6-closed"));
    await fireEvent.changeText(screen.getByTestId("hours-6-0-opens"), "9");
    await fireEvent.changeText(screen.getByTestId("hours-6-0-closes"), "13");
    await fireEvent.press(screen.getByTestId("hours-save"));
    await screen.findByTestId("verification-fiche");
    const body = patches()[0]?.body as { hours: { day: string; opens: string; closes: string }[] };
    expect(Object.keys(body)).toEqual(["hours"]);
    expect(body.hours.filter((one) => one.day === "saturday")).toEqual([
      { day: "saturday", opens: "08:00", closes: "12:00" },
      { day: "saturday", opens: "14:00", closes: "18:30" },
    ]);
    expect(body.hours.filter((one) => one.day === "sunday")).toEqual([
      { day: "sunday", opens: "09:00", closes: "13:00" },
    ]);
    expect(body.hours).toHaveLength(8);
  });

  test("an end before its start is refused on its field, and nothing is sent", async () => {
    await openAs("/pro/boutique/horaires");
    await fireEvent.changeText(await screen.findByTestId("hours-0-0-closes"), "7 h");
    await fireEvent.press(screen.getByTestId("hours-save"));
    expect(screen.getByText(tp("storefront.errors.order"))).toBeTruthy();
    expect(screen.getByTestId("hours-0-0-closes").props.accessibilityHint).toBe(tp("storefront.errors.order"));
    expect(patches()).toHaveLength(0);
  });

  test("each field names its days for a screen reader", async () => {
    await openAs("/pro/boutique/horaires");
    const days = tp("storefront.daysRange", { from: "Lundi", to: "samedi" });
    expect((await screen.findByTestId("hours-0-0-opens")).props.accessibilityLabel).toBe(
      tp("storefront.slotSpoken", { field: tp("storefront.opens"), days }),
    );
    expect(screen.getByTestId("hours-1-closed").props.accessibilityLabel).toBe(
      tp("storefront.closedOn", { days: "Dimanche" }),
    );
  });
});

describe("the public preview (F42)", () => {
  test("shows the server's projection: unpublished badge, standing, address, hours, categories", async () => {
    await openAs("/pro/boutique/apercu", "submitted");
    expect(await screen.findByText(tp("storefront.previewBadge"))).toBeTruthy();
    expect(screen.getByTestId("preview-name").props.children).toBe("Maison Awa");
    expect(screen.getByText(tp("storefront.previewPlace", { zone: "Gounghin", city: "Ouagadougou" }))).toBeTruthy();
    expect(screen.getByText(tp("storefront.standing.verified.title"))).toBeTruthy();
    expect(screen.getByText(`Lundi–samedi · 8${NBSP}h–18${NBSP}h`)).toBeTruthy();
    expect(screen.getByText("Dimanche · fermé")).toBeTruthy();
    expect(await screen.findByText("Électronique")).toBeTruthy();
    expect(screen.getByText(tp("storefront.noPlans"))).toBeTruthy();
  });

  test("a field the server adds and a planted value never reach the screen (T9)", async () => {
    world.preview = { phone: "+22670000027", owner_name: "SENTINEL-OWNER", members: ["SENTINEL-MEMBER"] };
    const { toJSON } = await openAs("/pro/boutique/apercu");
    await screen.findByTestId("preview-name");
    const shown = JSON.stringify(toJSON());
    expect(shown).not.toContain("SENTINEL");
    expect(shown).not.toContain("70000027");
    const cached = JSON.stringify(queryClient.getQueryData(["branch", BRANCH, "preview"]));
    expect(cached).not.toContain("SENTINEL");
    expect(cached).not.toContain("70000027");
  });

  test("published: no 'avant publication' badge; restricted: its own words (FQ42)", async () => {
    await openAs("/pro/boutique/apercu", "restricted");
    expect(await screen.findByText(tp("storefront.previewBadgePublished"))).toBeTruthy();
    expect(screen.queryByText(tp("storefront.previewBadge"))).toBeNull();
    expect(screen.getByText(tp("storefront.standing.restricted.line"))).toBeTruthy();
  });
});

describe("a further branch", () => {
  test("the owner adds one with F22's form, once; it becomes the active branch", async () => {
    await openAs("/pro/boutique");
    world.openZones = [gounghin, pissy];
    await fireEvent.press(await screen.findByTestId("verification-add-branch"));
    expect(await screen.findByText(tp("storefront.addBranch"))).toBeTruthy();
    expect(screen.queryByTestId("register-submit")).toBeNull();
    await fireEvent.press(await screen.findByLabelText(tp("register.cityField", { city: "Ouagadougou" })));
    await fireEvent.press(await screen.findByLabelText(tp("register.zoneField", { zone: tp("register.zoneNone") })));
    await fireEvent.press(await screen.findByText("Pissy"));
    await fireEvent.changeText(screen.getByTestId("register-address"), "Rue de Pissy");
    await fireEvent.press(screen.getByTestId("register-add-branch"));
    await screen.findByTestId("verification-fiche");
    const posts = sent("POST", "/v1/merchants/mer_1/branches");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toMatchObject({ name: "Maison Awa", address: "Rue de Pissy", zone_id: pissy.id });
    expect(await screen.findByText("Pissy")).toBeTruthy();
  });
});
