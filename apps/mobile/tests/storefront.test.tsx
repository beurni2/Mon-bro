// M20 as a person uses it (docs/plans/stage-1-app-pro-storefront.md), over Expo Router's testing
// library and the fake API in tests/fake-api.ts:
// - the fiche and the hours open with `manage_branches` at the active branch, and send only what
//   changed, If-Match the version the form started from; a conflict reads the branch again;
// - the public preview shows the server's projection and nothing else (T9);
// - the owner adds a further branch with F22's form, once (T54);
// - anyone else sees no link, and a link typed by hand reads nothing; offline, nothing is sent (T52).
import openapi from "@monbro/contracts/openapi.json";
import { onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { isPersistedKey, keys } from "../src/api/keys.ts";
import { tp } from "../src/copy/index.ts";
import { typedKey } from "../src/pro/FicheFlow.tsx";
import { typedWeekKey } from "../src/pro/StorefrontFlow.tsx";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  held,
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
/** Characters a pasted text brings that a public one-line text can't hold (the contract's `displayText`). */
const ZERO_WIDTH = String.fromCharCode(0x200b);
const TAB = String.fromCharCode(9);

const refusal = (code: string, status: number, param?: string) => () =>
  Promise.resolve(
    new Response(JSON.stringify({ code, message: "x", request_id: "r", ...(param ? { param } : {}) }), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );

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
    await fireEvent.press(await screen.findByTestId("shop-way-fiche"));
    expect(await screen.findByText(tp("storefront.link"))).toBeTruthy();
    expect(screen.getByTestId("fiche-name").props.value).toBe("Maison Awa");
    expect(screen.getByText(tp("storefront.addressIn", { zone: "Gounghin" }))).toBeTruthy();
    expect(screen.getByText(tp("storefront.toPreview"))).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "  Rue 12.34, près du marché ");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    expect(await screen.findByTestId("shop-way-fiche")).toBeTruthy();
    expect(patches()).toHaveLength(1);
    expect(patches()[0]?.ifMatch).toBe('"1"');
    expect(patches()[0]?.body).toEqual({ address: "Rue 12.34, près du marché" });
    expect(world.branches.get(BRANCH)?.address).toBe("Rue 12.34, près du marché");
  });

  test("a new address with a plan that runs: it's said that new buyers wait for it to be confirmed there (FQ176)", async () => {
    await openAs("/pro/boutique/fiche");
    const plans = `${PATH}/campaigns`;
    const waits = () => screen.queryByText(tp("storefront.plansWait"));
    await screen.findByTestId("fiche-address");
    const { running } =
      openapi.paths["/v1/branches/{branch_id}/campaigns/{campaign_id}"].get.responses["200"].content["application/json"]
        .examples;
    const plan = structuredClone(running.value);
    Object.assign(plan.pickup.place, { id: BRANCH });
    world.planDesk.published.push(plan);
    world.priceTime = plan.server_time;
    // Its plans are read only once an address is typed that isn't its own.
    await fireEvent.changeText(screen.getByTestId("fiche-name"), "Awa Maison");
    expect(sent("GET", plans)).toHaveLength(0);
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "Avenue de la Liberté");
    expect(await screen.findByText(tp("storefront.plansWait"))).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("fiche-address"), ` ${String(world.branches.get(BRANCH)?.address)} `);
    expect(waits()).toBeNull();
    // Saved, its plans are read again.
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "Avenue de la Liberté");
    const read = sent("GET", plans).length;
    await fireEvent.press(screen.getByTestId("fiche-save"));
    await waitFor(() => {
      expect(patches()).toHaveLength(1);
      expect(sent("GET", plans).length).toBeGreaterThan(read);
    });
  });

  test("nor is anything said of it when none of its plans takes buyers any more (FQ176)", async () => {
    const closed = structuredClone(
      openapi.paths["/v1/branches/{branch_id}/campaigns/{campaign_id}"].get.responses["200"].content["application/json"]
        .examples.running.value,
    );
    Object.assign(closed, { state: "verifying", free: 0 });
    Object.assign(closed.pickup.place, { id: BRANCH });
    world.planDesk.published.push(closed);
    world.priceTime = closed.server_time;
    await openAs("/pro/boutique/fiche");
    await fireEvent.changeText(await screen.findByTestId("fiche-address"), "Avenue de la Liberté");
    await waitFor(() => {
      expect(sent("GET", `${PATH}/campaigns`)).toHaveLength(1);
    });
    expect(screen.queryByText(tp("storefront.plansWait"))).toBeNull();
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
    await screen.findByTestId("shop-way-fiche");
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
    expect(await screen.findByTestId("shop-way-fiche")).toBeTruthy();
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

describe("the fiche left with changes (handoff 4's part 6, F47)", () => {
  /** M02, then the fiche, as a person comes to it. */
  async function fromM02() {
    const router = await openAs("/pro/boutique");
    await fireEvent.press(await screen.findByTestId("shop-way-fiche"));
    await screen.findByTestId("fiche-name");
    return router;
  }
  async function leaveAndReturn() {
    await act(() => {
      navigation.back();
    });
    await fireEvent.press(await screen.findByTestId("shop-way-fiche"));
    await screen.findByTestId("fiche-name");
  }

  test("what's typed is there on the way back, in memory only, and goes once saved", async () => {
    await fromM02();
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "Rue 7");
    await leaveAndReturn();
    expect(screen.getByTestId("fiche-address").props.value).toBe("Rue 7");
    expect(screen.getByTestId("fiche-name").props.value).toBe("Maison Awa");
    // Nothing changed on the server meanwhile, so nothing is said; and nothing was sent.
    expect(screen.queryByText(tp("storefront.conflict"))).toBeNull();
    expect(patches()).toHaveLength(0);
    expect(isPersistedKey(typedKey(BRANCH))).toBe(false);
    await fireEvent.press(screen.getByTestId("fiche-save"));
    expect(await screen.findByTestId("shop-way-fiche")).toBeTruthy();
    expect(patches().map((call) => call.body)).toEqual([{ address: "Rue 7" }]);
    expect(queryClient.getQueryData(typedKey(BRANCH))).toBeUndefined();
    await fireEvent.press(screen.getByTestId("shop-way-fiche"));
    expect((await screen.findByTestId("fiche-address")).props.value).toBe("Rue 7");
    expect(screen.queryByText(tp("storefront.conflict"))).toBeNull();
  });

  test("changed from another phone meanwhile: said, the typed address kept, the server's name shown", async () => {
    await fromM02();
    // A name typed then put back is no change: the server's new one shows.
    await fireEvent.changeText(screen.getByTestId("fiche-name"), "Maison");
    await fireEvent.changeText(screen.getByTestId("fiche-name"), "Maison Awa");
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "Rue 7");
    const branch = world.branches.get(BRANCH);
    if (branch) Object.assign(branch, { ref: { ...branch.ref, name: "Awa Centre" }, version: 2 });
    await leaveAndReturn();
    expect(screen.getByText(tp("storefront.conflict"))).toBeTruthy();
    expect(screen.getByTestId("fiche-name").props.value).toBe("Awa Centre");
    expect(screen.getByTestId("fiche-address").props.value).toBe("Rue 7");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    await screen.findByTestId("shop-way-fiche");
    expect(patches().map((call) => [call.ifMatch, call.body])).toEqual([['"2"', { address: "Rue 7" }]]);
  });

  test("saved, but the answer lost: back on the fiche nothing is said to have changed, and nothing is kept", async () => {
    await fromM02();
    reply(`PATCH ${PATH}`, (next) => {
      next();
      return Promise.reject(new TypeError("Network request failed"));
    });
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "Rue 7");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    expect(await screen.findByTestId("fiche-stopped")).toBeTruthy();
    await leaveAndReturn();
    expect(screen.getByTestId("fiche-address").props.value).toBe("Rue 7");
    expect(screen.queryByText(tp("storefront.conflict"))).toBeNull();
    expect(queryClient.getQueryData(typedKey(BRANCH))).toBeUndefined();
  });

  test("after the notice, the old name typed again is there on the way back", async () => {
    await fromM02();
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "Rue 7");
    const branch = world.branches.get(BRANCH);
    if (branch) Object.assign(branch, { ref: { ...branch.ref, name: "Awa Centre" }, version: 2 });
    await leaveAndReturn();
    expect(screen.getByText(tp("storefront.conflict"))).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("fiche-name"), "Maison Awa");
    await leaveAndReturn();
    expect(screen.getByTestId("fiche-name").props.value).toBe("Maison Awa");
    expect(screen.getByTestId("fiche-address").props.value).toBe("Rue 7");
  });

  test("a save answered once the person went back closes nothing, and what was typed goes", async () => {
    await fromM02();
    const { reply: hold, release } = held();
    reply(`PATCH ${PATH}`, hold);
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "Rue 7");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    await leaveAndReturn();
    await release();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(400);
    });
    expect(screen.getByTestId("fiche-address").props.value).toBe("Rue 7");
    expect(queryClient.getQueryData(typedKey(BRANCH))).toBeUndefined();
  });

  test("what a second visit typed stays, once another phone made the first one's change", async () => {
    await fromM02();
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "Rue 7");
    await leaveAndReturn();
    await fireEvent.changeText(screen.getByTestId("fiche-name"), "Awa Centre");
    const branch = world.branches.get(BRANCH);
    if (branch) Object.assign(branch, { address: "Rue 7", version: 2 });
    await fireEvent.press(screen.getByTestId("fiche-save"));
    expect(await screen.findByText(tp("storefront.conflict"))).toBeTruthy();
    await leaveAndReturn();
    expect(screen.getByTestId("fiche-name").props.value).toBe("Awa Centre");
  });

  test("what a second visit typed stays, once the first one's save is answered", async () => {
    await fromM02();
    const { reply: hold, release } = held();
    reply(`PATCH ${PATH}`, hold);
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "Rue 7");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    await leaveAndReturn();
    await fireEvent.changeText(screen.getByTestId("fiche-name"), "Awa Centre");
    await release();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(400);
    });
    expect(world.branches.get(BRANCH)?.address).toBe("Rue 7");
    await leaveAndReturn();
    expect(screen.getByTestId("fiche-name").props.value).toBe("Awa Centre");
  });

  test("everything put back: nothing is kept", async () => {
    await fromM02();
    await fireEvent.changeText(screen.getByTestId("fiche-name"), "Maison");
    expect(queryClient.getQueryData(typedKey(BRANCH))).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("fiche-name"), "Maison Awa");
    expect(queryClient.getQueryData(typedKey(BRANCH))).toBeUndefined();
  });

  test("the right gone meanwhile takes it off the phone with the branch's fiche (T20)", async () => {
    await fromM02();
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "Rue 7");
    const access = world.pro.branches[0];
    if (access) Object.assign(access, { roles: ["cashier"], capabilities: ["confirm_pickups"] });
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: keys.pro(), exact: true });
    });
    expect(queryClient.getQueryData(typedKey(BRANCH))).toBeUndefined();
  });
});

describe("who sees it", () => {
  test("a manager with manage_branches sees the link on Boutique; a cashier sees none, and a typed link reads nothing", async () => {
    staff(["confirm_pickups"], ["cashier"]);
    await renderRouter(app, { initialUrl: "/pro/boutique" });
    expect(await screen.findByTestId("shop-menu")).toBeTruthy();
    expect(screen.queryByTestId("shop-way-fiche")).toBeNull();
    expect(screen.queryByTestId("pro-switch")).toBeNull();
    // Boutique itself reads the branch, for whether it's verified (FQ146).
    const reads = sent("GET", PATH).length;
    await act(() => {
      navigation.push("/pro/boutique/fiche");
    });
    expect(await screen.findByText(tp("branches.denied.storefrontTitle"))).toBeTruthy();
    expect(sent("GET", PATH)).toHaveLength(reads);
    await act(() => {
      navigation.back();
    });
    await act(() => {
      navigation.push("/pro/boutique/apercu");
    });
    expect(await screen.findByText(tp("branches.denied.storefrontTitle"))).toBeTruthy();
    expect(sent("GET", PATH)).toHaveLength(reads);
    expect(sent("GET", `${PATH}/storefront-preview`)).toHaveLength(0);
  });

  test("a manager with manage_branches gets the fiche from Boutique, but no further branch", async () => {
    staff(["manage_branches", "adjust_stock"]);
    await renderRouter(app, { initialUrl: "/pro/boutique" });
    await fireEvent.press(await screen.findByTestId("shop-way-fiche"));
    expect(await screen.findByText(tp("storefront.link"))).toBeTruthy();
    expect(screen.queryByTestId("pro-switch")).toBeNull();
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
    await screen.findByTestId("shop-way-fiche");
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
  test("shows the server's projection: unpublished badge, no standing claimed yet, address, hours, categories", async () => {
    await openAs("/pro/boutique/apercu", "submitted");
    expect(await screen.findByText(tp("storefront.previewBadge"))).toBeTruthy();
    expect(screen.getByTestId("preview-name").props.children).toBe("Maison Awa");
    expect(screen.getByText(tp("storefront.previewPlace", { zone: "Gounghin", city: "Ouagadougou" }))).toBeTruthy();
    // The server's projection says "verified" for a shop still in review: nothing claims it before
    // publication (T47; FQ42).
    expect(screen.getByText(tp("storefront.unpublished.title"))).toBeTruthy();
    expect(screen.queryByText(tp("storefront.standing.verified.title"))).toBeNull();
    expect(screen.getByText(`Lundi–samedi · 8${NBSP}h–18${NBSP}h`)).toBeTruthy();
    expect(screen.getByText("Dimanche · fermé")).toBeTruthy();
    expect(await screen.findByText("Électronique")).toBeTruthy();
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

  test("published and verified: F42's standing card", async () => {
    await openAs("/pro/boutique/apercu", "approved");
    expect(await screen.findByText(tp("storefront.previewBadgePublished"))).toBeTruthy();
    expect(screen.getByText(tp("storefront.standing.verified.title"))).toBeTruthy();
    expect(screen.getByText(tp("storefront.standing.verified.line"))).toBeTruthy();
  });

  test("offline: the preview read before, with the time of its answer (T52)", async () => {
    await openAs("/pro/boutique/apercu");
    await screen.findByTestId("preview-name");
    await act(() => {
      onlineManager.setOnline(false);
    });
    expect(await screen.findByText(tp("stopped.staleTitle"))).toBeTruthy();
    expect(screen.getByTestId("preview-name")).toBeTruthy();
  });

  test("a read refused because the right is gone reads Espace Pro again, then shows the refusal", async () => {
    staff(["manage_branches"]);
    reply(`GET ${PATH}/storefront-preview`, () => {
      const access = world.pro.branches[0];
      if (access) access.capabilities = ["answer_requests"];
      return refusal("FORBIDDEN", 403)();
    });
    await renderRouter(app, { initialUrl: "/pro/boutique/apercu" });
    expect(await screen.findByText(tp("branches.denied.storefrontTitle"))).toBeTruthy();
    expect(sent("GET", "/v1/me/pro").length).toBeGreaterThan(1);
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
    await fireEvent.press(await screen.findByTestId("pro-switch"));
    await fireEvent.press(await screen.findByTestId("switch-add"));
    expect(await screen.findByText(tp("storefront.addBranch"))).toBeTruthy();
    expect(screen.queryByTestId("register-submit")).toBeNull();
    await fireEvent.press(await screen.findByLabelText(tp("register.cityField", { city: "Ouagadougou" })));
    await fireEvent.press(await screen.findByLabelText(tp("register.zoneField", { zone: tp("register.zoneNone") })));
    await fireEvent.press(await screen.findByText("Pissy"));
    expect(screen.getByTestId("register-branch-name").props.value).toBe("Maison Awa");
    await fireEvent.changeText(screen.getByTestId("register-branch-name"), " ");
    await fireEvent.changeText(screen.getByTestId("register-address"), "Rue de Pissy");
    await fireEvent.press(screen.getByTestId("register-add-branch"));
    expect(screen.getByText(tp("storefront.errors.name"))).toBeTruthy();
    expect(sent("POST", "/v1/merchants/mer_1/branches")).toHaveLength(0);
    await fireEvent.changeText(screen.getByTestId("register-branch-name"), `Awa Pissy${ZERO_WIDTH}`);
    await fireEvent.press(screen.getByTestId("register-add-branch"));
    await screen.findByTestId("address-check-to_send");
    const posts = sent("POST", "/v1/merchants/mer_1/branches");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toMatchObject({ name: "Awa Pissy", address: "Rue de Pissy", zone_id: pissy.id });
    expect(screen.getByTestId("pro-switch")).toHaveTextContent(/ · Pissy/u);
  });

  test("a manager who types its address is sent back to Boutique, and nothing is read or sent", async () => {
    staff(["manage_branches", "adjust_stock"]);
    const router = await renderRouter(app, { initialUrl: "/pro/boutique" });
    await screen.findByTestId("shop-menu");
    await act(() => {
      navigation.push("/pro/boutique/ajouter");
    });
    expect(router.getPathname()).toBe("/pro/boutique");
    expect(screen.queryByTestId("register-branch")).toBeNull();
    expect(world.calls.filter((call) => call.method !== "GET")).toEqual([]);
  });
});

describe("the hours left with changes", () => {
  /** M02, the fiche, then the hours, as a person comes to them. */
  async function fromFiche() {
    await openAs("/pro/boutique/fiche");
    await fireEvent.press(await screen.findByTestId("fiche-hours"));
    await screen.findByTestId("hours-0-0-closes");
  }
  async function leaveAndReturn() {
    await act(() => {
      navigation.back();
    });
    await fireEvent.press(await screen.findByTestId("fiche-hours"));
    await screen.findByTestId("hours-0-0-closes");
  }
  const kept = () => queryClient.getQueryData(typedWeekKey(BRANCH));
  const elsewhere = (hours: { day: string; opens: string; closes: string }[]) => {
    const branch = world.branches.get(BRANCH);
    if (branch) Object.assign(branch, { hours, version: branch.version + 1 });
  };
  const weekdays = (closes: string) => WEEKDAYS.map((day) => ({ day, opens: "08:00", closes }));
  const SUNDAY = { day: "sunday", opens: "09:00", closes: "13:00" };

  test("what's typed is there on the way back, a day set apart and a time not finished too, in memory only, and goes once saved", async () => {
    await fromFiche();
    await fireEvent.press(screen.getByTestId("hours-0-split"));
    await fireEvent.changeText(screen.getByTestId("hours-5-0-closes"), "1");
    await fireEvent.changeText(screen.getByTestId("hours-0-0-opens"), "");
    await leaveAndReturn();
    expect(screen.getByTestId("hours-5-0-closes").props.value).toBe("1");
    expect(screen.getByTestId("hours-0-0-opens").props.value).toBe("");
    expect(screen.queryByText(tp("storefront.hoursConflict"))).toBeNull();
    expect(patches()).toHaveLength(0);
    expect(isPersistedKey(typedWeekKey(BRANCH))).toBe(false);
    await fireEvent.changeText(screen.getByTestId("hours-0-0-opens"), "7 h 30");
    await fireEvent.changeText(screen.getByTestId("hours-5-0-closes"), "12 h");
    await fireEvent.press(screen.getByTestId("hours-save"));
    expect(await screen.findByTestId("fiche-hours")).toBeTruthy();
    const { hours } = patches()[0]?.body as { hours: { day: string; opens: string; closes: string }[] };
    expect(hours.find((one) => one.day === "monday")).toEqual({ day: "monday", opens: "07:30", closes: "18:00" });
    expect(hours.find((one) => one.day === "saturday")).toEqual({ day: "saturday", opens: "08:00", closes: "12:00" });
    expect(kept()).toBeUndefined();
  });

  test("changed from another phone meanwhile: said, the days typed kept, the others the server's, saved at the new version", async () => {
    await fromFiche();
    await fireEvent.press(screen.getByTestId("hours-0-split"));
    await fireEvent.changeText(screen.getByTestId("hours-0-0-closes"), "17 h");
    elsewhere([...weekdays("19:00"), SUNDAY]);
    await leaveAndReturn();
    expect(await screen.findByText(tp("storefront.hoursConflict"))).toBeTruthy();
    expect(screen.getByTestId("hours-0-0-closes").props.value).toBe("17:00");
    expect(screen.getByTestId("hours-1-0-closes").props.value).toBe("19:00");
    await fireEvent.press(screen.getByTestId("hours-save"));
    await screen.findByTestId("fiche-hours");
    expect(patches().map((call) => call.ifMatch)).toEqual(['"2"']);
    const { hours } = patches()[0]?.body as { hours: { day: string; opens: string; closes: string }[] };
    expect(hours).toEqual([{ day: "monday", opens: "08:00", closes: "17:00" }, ...weekdays("19:00").slice(1), SUNDAY]);
  });

  test("a save that met another phone's change once the person had gone back: said on return, nothing overwritten", async () => {
    await fromFiche();
    await fireEvent.press(screen.getByTestId("hours-0-split"));
    await fireEvent.changeText(screen.getByTestId("hours-0-0-closes"), "17 h");
    elsewhere(weekdays("19:00"));
    const slow = held("answer");
    reply(`PATCH ${PATH}`, slow.reply);
    await fireEvent.press(screen.getByTestId("hours-save"));
    await act(() => {
      navigation.back();
    });
    await act(slow.release);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(400);
    });
    await fireEvent.press(await screen.findByTestId("fiche-hours"));
    expect((await screen.findByTestId("hours-0-0-closes")).props.value).toBe("17:00");
    expect(await screen.findByText(tp("storefront.hoursConflict"))).toBeTruthy();
    expect(screen.getByTestId("hours-1-0-closes").props.value).toBe("19:00");
    expect(world.branches.get(BRANCH)?.hours).toEqual(weekdays("19:00"));
  });

  test("what a second visit typed stays, once another phone made the first one's change", async () => {
    await fromFiche();
    await fireEvent.press(screen.getByTestId("hours-0-split"));
    await fireEvent.changeText(screen.getByTestId("hours-0-0-closes"), "17 h");
    await leaveAndReturn();
    await fireEvent.changeText(screen.getByTestId("hours-1-0-closes"), "16 h");
    elsewhere([{ day: "monday", opens: "08:00", closes: "17:00" }, ...weekdays("18:00").slice(1)]);
    await fireEvent.press(screen.getByTestId("hours-save"));
    expect(await screen.findByText(tp("storefront.hoursConflict"))).toBeTruthy();
    await leaveAndReturn();
    expect(screen.getByTestId("hours-0-0-closes").props.value).toBe("17:00");
    expect(screen.getByTestId("hours-1-0-closes").props.value).toBe("16:00");
  });

  test("what a second visit typed stays, once the first one's save is answered", async () => {
    await fromFiche();
    await fireEvent.press(screen.getByTestId("hours-0-split"));
    await fireEvent.changeText(screen.getByTestId("hours-0-0-closes"), "17 h");
    const slow = held("answer");
    reply(`PATCH ${PATH}`, slow.reply);
    await fireEvent.press(screen.getByTestId("hours-save"));
    await leaveAndReturn();
    await fireEvent.changeText(screen.getByTestId("hours-1-0-closes"), "16 h");
    await act(slow.release);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(400);
    });
    expect(world.branches.get(BRANCH)?.hours.find((one) => one.day === "monday")?.closes).toBe("17:00");
    await leaveAndReturn();
    expect(screen.getByTestId("hours-0-0-closes").props.value).toBe("17:00");
    expect(screen.getByTestId("hours-1-0-closes").props.value).toBe("16 h");
  });

  test("the same change made from another phone, with one more: nothing is left to save, and nothing is said", async () => {
    await fromFiche();
    await fireEvent.changeText(screen.getByTestId("hours-0-0-closes"), "17 h");
    elsewhere([...weekdays("17:00"), SUNDAY]);
    await leaveAndReturn();
    expect(screen.queryByText(tp("storefront.hoursConflict"))).toBeNull();
    expect(screen.getByTestId("hours-0-0-closes").props.value).toBe("17:00");
    expect(screen.getByTestId("hours-1-0-opens").props.value).toBe("09:00");
    expect(kept()).toBeUndefined();
  });

  test("saved, but the answer lost: on the way back nothing is said to have changed, and nothing is kept", async () => {
    await fromFiche();
    reply(`PATCH ${PATH}`, (next) => {
      next();
      return Promise.reject(new TypeError("Network request failed"));
    });
    await fireEvent.changeText(screen.getByTestId("hours-0-0-closes"), "17 h");
    await fireEvent.press(screen.getByTestId("hours-save"));
    expect(await screen.findByTestId("hours-stopped")).toBeTruthy();
    await leaveAndReturn();
    expect(screen.getByTestId("hours-0-0-closes").props.value).toBe("17:00");
    expect(screen.queryByText(tp("storefront.hoursConflict"))).toBeNull();
    expect(kept()).toBeUndefined();
  });

  test("put back as they were: nothing is kept", async () => {
    await fromFiche();
    await fireEvent.changeText(screen.getByTestId("hours-0-0-closes"), "17 h");
    expect(kept()).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("hours-0-0-closes"), "18 h");
    expect(kept()).toBeUndefined();
  });

  test("the right gone meanwhile takes them off the phone (T20)", async () => {
    await fromFiche();
    await fireEvent.changeText(screen.getByTestId("hours-0-0-closes"), "17 h");
    const access = world.pro.branches[0];
    if (access) Object.assign(access, { roles: ["cashier"], capabilities: ["confirm_pickups"] });
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: keys.pro(), exact: true });
    });
    expect(kept()).toBeUndefined();
  });
});

describe('after the review (the plan\'s "After the independent review")', () => {
  test("the hours saved from the fiche, then the fiche: each at its own version, no conflict said", async () => {
    await openAs("/pro/boutique/fiche");
    await fireEvent.changeText(await screen.findByTestId("fiche-address"), "Rue 7");
    await fireEvent.press(screen.getByTestId("fiche-hours"));
    await fireEvent.changeText(await screen.findByTestId("hours-0-0-closes"), "17 h");
    await fireEvent.press(screen.getByTestId("hours-save"));
    expect(await screen.findByTestId("fiche-address")).toBeTruthy();
    expect(screen.getByTestId("fiche-address").props.value).toBe("Rue 7");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    await screen.findByTestId("shop-way-fiche");
    expect(screen.queryByText(tp("storefront.conflict"))).toBeNull();
    expect(patches().map((call) => [call.ifMatch, Object.keys(call.body as object)])).toEqual([
      ['"1"', ["hours"]],
      ['"2"', ["address"]],
    ]);
    expect(world.branches.get(BRANCH)?.address).toBe("Rue 7");
  });

  test("the hours changed elsewhere meanwhile: the fiche's change is sent again at the new version, nothing said", async () => {
    await openAs("/pro/boutique/fiche");
    await screen.findByTestId("fiche-name");
    const branch = world.branches.get(BRANCH);
    if (branch) Object.assign(branch, { hours: [{ day: "sunday", opens: "09:00", closes: "13:00" }], version: 2 });
    await fireEvent.changeText(screen.getByTestId("fiche-address"), "Rue 7");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    await screen.findByTestId("shop-way-fiche");
    expect(screen.queryByText(tp("storefront.conflict"))).toBeNull();
    expect(patches().map((call) => [call.ifMatch, call.body])).toEqual([
      ['"1"', { address: "Rue 7" }],
      ['"2"', { address: "Rue 7" }],
    ]);
    expect(world.branches.get(BRANCH)?.hours).toEqual([{ day: "sunday", opens: "09:00", closes: "13:00" }]);
  });

  test("the hours changed elsewhere too: the days changed here keep what was typed, Sunday shows the server's, then both are saved", async () => {
    await openAs("/pro/boutique/horaires");
    await fireEvent.changeText(await screen.findByTestId("hours-0-0-closes"), "17 h");
    const branch = world.branches.get(BRANCH);
    if (branch)
      Object.assign(branch, {
        hours: [...branch.hours, { day: "sunday", opens: "09:00", closes: "13:00" }],
        version: 2,
      });
    await fireEvent.press(screen.getByTestId("hours-save"));
    expect(await screen.findByText(tp("storefront.hoursConflict"))).toBeTruthy();
    expect(screen.getByTestId("hours-0-0-closes").props.value).toBe("17:00");
    expect(screen.getByTestId("hours-1-0-opens").props.value).toBe("09:00");
    expect(patches()).toHaveLength(1);
    await fireEvent.press(screen.getByTestId("hours-save"));
    await screen.findByTestId("shop-way-fiche");
    const second = patches()[1];
    expect(second?.ifMatch).toBe('"2"');
    const hours = (second?.body as { hours: { day: string; opens: string; closes: string }[] }).hours;
    expect(hours).toHaveLength(7);
    expect(hours.find((one) => one.day === "monday")).toEqual({ day: "monday", opens: "08:00", closes: "17:00" });
    expect(hours.find((one) => one.day === "sunday")).toEqual({ day: "sunday", opens: "09:00", closes: "13:00" });
  });

  test("hours the server refuses are said for the week, even when the first card is closed", async () => {
    await openAs("/pro/boutique/horaires");
    reply(`PATCH ${PATH}`, refusal("INVALID_REQUEST", 422, "hours"));
    await fireEvent.press(await screen.findByTestId("hours-0-closed"));
    await fireEvent.press(screen.getByTestId("hours-1-closed"));
    await fireEvent.changeText(screen.getByTestId("hours-1-0-opens"), "9");
    await fireEvent.changeText(screen.getByTestId("hours-1-0-closes"), "13");
    await fireEvent.press(screen.getByTestId("hours-save"));
    expect(await screen.findByText(tp("storefront.errors.hoursRefused"))).toBeTruthy();
  });

  test("a second tap while the save is under way sends nothing more", async () => {
    await openAs("/pro/boutique/fiche");
    const gate = held();
    reply(`PATCH ${PATH}`, gate.reply);
    await fireEvent.changeText(await screen.findByTestId("fiche-address"), "Rue 7");
    await fireEvent.press(screen.getByTestId("fiche-save"));
    await fireEvent.press(screen.getByTestId("fiche-save"));
    await gate.release();
    await screen.findByTestId("shop-way-fiche");
    expect(patches()).toHaveLength(1);
  });

  test("a pasted text's tab and zero-width space are cleaned before it's sent", async () => {
    await openAs("/pro/boutique/fiche");
    await fireEvent.changeText(await screen.findByTestId("fiche-address"), `Rue 7${TAB}Gounghin${ZERO_WIDTH}`);
    await fireEvent.press(screen.getByTestId("fiche-save"));
    await screen.findByTestId("shop-way-fiche");
    expect(patches()[0]?.body).toEqual({ address: "Rue 7 Gounghin" });
  });

  test("another branch chosen with the fiche open: the fiche is the new branch's, and nothing typed is sent (T20)", async () => {
    addMerchant("Maison Awa", [gounghin, pissy], "approved");
    signIn();
    await renderRouter(app, { initialUrl: "/pro/boutique/fiche" });
    await fireEvent.changeText(await screen.findByTestId("fiche-address"), "Rue 7");
    await fireEvent.press(screen.getByTestId("pro-switch"));
    await fireEvent.press(await screen.findByTestId("switch-branch-brn_mer_1_2"));
    await fireEvent.press(screen.getByTestId("switch-open"));
    // On the new branch's Boutique, with nothing of the page left behind it (ADR-103).
    expect(await screen.findByTestId("shop-menu")).toBeTruthy();
    expect(screen.queryByTestId("fiche-address", { includeHiddenElements: true })).toBeNull();
    await fireEvent.press(screen.getByTestId("shop-way-fiche"));
    expect((await screen.findByTestId("fiche-address")).props.value).toBe("Adresse · Pissy");
    expect(world.calls.filter((call) => call.method === "PATCH")).toEqual([]);
  });

  test("another branch under the open fiche: the fiche is that branch's, and nothing typed is sent (T20)", async () => {
    addMerchant("Maison Awa", [gounghin, pissy], "approved");
    signIn();
    await renderRouter(app, { initialUrl: "/pro/boutique/fiche" });
    await fireEvent.changeText(await screen.findByTestId("fiche-address"), "Rue 7");
    world.pro.branches.shift();
    await act(() => queryClient.refetchQueries({ queryKey: keys.pro(), exact: true }));
    expect((await screen.findByTestId("fiche-address")).props.value).toBe("Adresse · Pissy");
    expect(world.calls.filter((call) => call.method === "PATCH")).toEqual([]);
  });
});
