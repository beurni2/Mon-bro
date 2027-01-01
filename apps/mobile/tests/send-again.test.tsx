// M02 / Informations demandées (spec §18; F25; docs/plans/app-send-again.md): whatever Studio asks a
// shop for, the page has a field for it, and « Renvoyer les éléments demandés » is there. What
// changed goes to the business and to the branch first, each at its version, then the application.
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import { AccessibilityInfo, TextInput } from "react-native";

import { asAnswered, persistOptions } from "../src/api/cache.ts";
import { appTokens, queryClient } from "../src/api/client.ts";
import { tp } from "../src/copy/index.ts";
import { forgetDrafts } from "../src/pro/drafts.ts";
import {
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  json,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  SERVER_TIME,
  session,
  world,
} from "./fake-api.ts";
import { nextDocument, nextPhoto } from "./files.ts";
import { forgetLayout, laidOut } from "./laid-out.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(installFakeApi);
afterEach(() => {
  onlineManager.setOnline(true);
  forgetDrafts();
  forgetLayout();
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const BUSINESS = "/v1/merchants/mer_1";
const BRANCH = "/v1/branches/brn_mer_1_1";
const APPLICATION = "/v1/merchants/mer_1/verification-submissions";
const ITEMS = [
  "business_name",
  "business_phone",
  "categories",
  "branch_address",
  "branch_zone",
  "branch_hours",
  "branch_photo",
  "identity_document",
  "branch_document",
] as const;
const workweek = (["monday", "tuesday", "wednesday", "thursday", "friday"] as const).map((day) => ({
  day,
  opens: "08:00",
  closes: "18:00",
}));

/** Ben's shop, whose file Studio sent back asking for `items`, open on Boutique at its first branch. */
async function asked(items: readonly string[], zones = [gounghin]) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  addMerchant("Maison Awa", zones, "needs_information", {
    reason: "Vérifiez ces éléments.",
    requested_items: [...items],
  });
  for (const branch of world.branches.values()) branch.hours = [...workweek];
  await renderRouter(app, { initialUrl: "/pro/boutique" });
  expect(await screen.findByTestId("verification-needs_information")).toBeTruthy();
}
const shop = () => {
  const merchant = world.merchants.get("mer_1");
  if (!merchant) throw new Error("no business");
  return merchant;
};
const place = (id = "brn_mer_1_1") => {
  const branch = world.branches.get(id);
  if (!branch) throw new Error("no branch");
  return branch;
};
const valueOf = (testID: string) => (screen.getByTestId(testID).props as { value: string }).value;
const checked = (testID: string) =>
  (screen.getByTestId(testID).props as { accessibilityState: { checked: boolean } }).accessibilityState.checked;
const type = (testID: string, text: string) => fireEvent.changeText(screen.getByTestId(testID), text);
const press = async (testID: string) => {
  await fireEvent.press(await screen.findByTestId(testID));
};
const sendAgain = () => press("verification-resend");
const isSent = () => screen.findByTestId("verification-submitted");
/** The inputs that asked for the focus, by their testID (as tests/compose.test.tsx). */
const focus = (TextInput.prototype as unknown as { focus: jest.Mock }).focus;
const focused = () => focus.mock.contexts.map((input) => (input as { props: { testID?: string } }).props.testID);
/** What a screen reader was told since `said.mockClear()`. */
const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
const told = () => said.mock.calls.map(([one]) => one);
/** M03: another branch chosen, then Boutique again. */
const switchTo = async (id: string) => {
  await press("pro-switch");
  await press(`switch-branch-${id}`);
  await press("switch-open");
  await act(() => {
    navigation.dismissTo("/pro/boutique");
  });
};
/** The writes, in the order they went. */
const writes = () => world.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.path}`);
const lostAfterDone = (next: () => Response) => {
  next();
  return Promise.reject(new TypeError("Network request failed"));
};

/** For each item, what the page has to answer it. */
const answers: Record<(typeof ITEMS)[number], () => Promise<unknown>> = {
  business_name: () => type("verification-name", "Maison Awa Électronique"),
  business_phone: () => type("verification-phone", "70112233"),
  categories: () => press("verification-category-cat_alimentation"),
  branch_address: async () => {
    await waitFor(() => {
      expect(valueOf("verification-address")).toBe("Adresse · Gounghin");
    });
    await type("verification-address", "Rue 12.34, près du marché");
  },
  branch_zone: () =>
    waitFor(() => {
      expect(screen.getByTestId("verification-zone")).toHaveTextContent(/Gounghin/);
    }),
  branch_hours: async () => within(await screen.findByTestId("verification-hours")).findByText(/8 h–18 h/),
  branch_photo: () => {
    nextPhoto();
    return press("verification-photo-gallery");
  },
  identity_document: () => {
    nextDocument({ name: "cnib.pdf" });
    return press("verification-document-identity_document-add");
  },
  branch_document: () => {
    nextDocument({ name: "registre.pdf" });
    return press("verification-document-branch_document-add");
  },
};

test.each(ITEMS)("Studio asks for %s: the page has what it takes to answer, and sends the file again", async (item) => {
  await asked([item]);
  // Nothing is said to come later.
  expect(screen.queryByText(/prochainement|pas encore/)).toBeNull();
  await answers[item]();
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(sent("POST", APPLICATION)).toHaveLength(1);
});

test("a request that names nothing is still answered: the file goes again", async () => {
  await asked([]);
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(writes()).toEqual([`POST ${APPLICATION}`]);
});

test("the name, the number and the categories: changed on the business at its version, then the file sent", async () => {
  await asked(["business_name", "business_phone", "categories"]);
  expect(valueOf("verification-name")).toBe("Maison Awa");
  // The number isn't known to the phone, only its last two digits: said, and typed again.
  expect(valueOf("verification-phone")).toBe("");
  expect(screen.getByText(tp("resend.phoneNow", { suffix: "27" }))).toBeTruthy();
  await screen.findByTestId("verification-category-cat_alimentation");
  expect(checked("verification-category-cat_electronique")).toBe(true);
  expect(checked("verification-category-cat_alimentation")).toBe(false);
  await type("verification-name", "  Maison Awa Électronique ");
  await type("verification-phone", "70 11 22 33");
  await press("verification-category-cat_alimentation");
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(writes()).toEqual([`PATCH ${BUSINESS}`, `POST ${APPLICATION}`]);
  const [change] = sent("PATCH", BUSINESS);
  expect(change?.ifMatch).toBe('"1"');
  expect(change?.body).toEqual({
    business_name: "Maison Awa Électronique",
    business_phone: "+22670112233",
    category_ids: ["cat_electronique", "cat_alimentation"],
  });
  // Espace Pro's header reads the new name.
  expect((await screen.findAllByText(/^Maison Awa Électronique/u)).length).toBeGreaterThan(0);
});

test("what the shop finds right as it is goes again unchanged: no write but the file's", async () => {
  await asked(["business_name", "categories", "branch_address", "branch_hours"]);
  await waitFor(() => {
    expect(valueOf("verification-address")).toBe("Adresse · Gounghin");
  });
  await screen.findByTestId("verification-category-cat_alimentation");
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(writes()).toEqual([`POST ${APPLICATION}`]);
});

test("a field left empty is said on it, and nothing is sent", async () => {
  await asked(["business_name", "business_phone", "categories"]);
  await screen.findByTestId("verification-category-cat_alimentation");
  await type("verification-name", "   ");
  await press("verification-category-cat_electronique");
  await sendAgain();
  expect(await screen.findByText(tp("register.errors.name"))).toBeTruthy();
  expect(screen.getByText(tp("register.errors.phone"))).toBeTruthy();
  expect(screen.getByText(tp("register.errors.categories"))).toBeTruthy();
  expect(writes()).toEqual([]);
  // Each goes once its field is answered.
  await type("verification-name", "Maison Awa");
  expect(screen.queryByText(tp("register.errors.name"))).toBeNull();
  await type("verification-phone", "70112233");
  expect(screen.queryByText(tp("register.errors.phone"))).toBeNull();
  await press("verification-category-cat_alimentation");
  expect(screen.queryByText(tp("register.errors.categories"))).toBeNull();
});

test("the first item refused is the one that takes the focus and is said, on every try (ux §03)", async () => {
  await asked(ITEMS);
  await waitFor(() => {
    expect(valueOf("verification-address")).toBe("Adresse · Gounghin");
  });
  await press("verification-category-cat_electronique");
  place().hours = [];
  await act(() => queryClient.refetchQueries());
  await screen.findByText(tp("storefront.hoursNone"));
  await type("verification-name", "");
  await type("verification-address", "");
  const send = async () => {
    const scrolls = laidOut("verification-needs_information");
    focus.mockClear();
    said.mockClear();
    await sendAgain();
    return scrolls();
  };
  const NEEDED = tp("attach.errors.documentNeeded");
  for (const [answer, input, words] of [
    [() => type("verification-name", "Maison Awa"), "verification-name", null],
    [() => type("verification-phone", "70112233"), "verification-phone", null],
    [() => press("verification-category-cat_alimentation"), null, tp("register.errors.categories")],
    [() => type("verification-address", "Rue 12.34"), "verification-address", null],
    [
      async () => {
        place().hours = [...workweek];
        await act(() => queryClient.refetchQueries());
      },
      null,
      tp("resend.errors.hours"),
    ],
    [answers.branch_photo, null, tp("attach.errors.photoNeeded")],
    [answers.identity_document, null, NEEDED],
    [answers.branch_document, null, NEEDED],
  ] as const) {
    // Twice: an error that was already there counts again.
    for (const time of ["first", "again"]) {
      const scrolls = await send();
      expect([time, focused()]).toEqual([time, input === null ? [] : [input]]);
      // A field's own error is said with its focus; an item's, once, and no other's.
      expect([time, told()]).toEqual([time, words === null ? [] : [words]]);
      // A field's focus brings it into view; an item is brought up.
      expect([time, scrolls]).toEqual([time, words === null ? [] : [{ y: 628, animated: false }]]);
    }
    await answer();
  }
  expect(writes().filter((one) => !one.includes("/upload"))).toEqual([]);
  await sendAgain();
  expect(await isSent()).toBeTruthy();
});

const zoneShown = () => within(screen.getByTestId("verification-zone"));
const chooseZone = async (id: string) => {
  await press("verification-zone");
  await press(`verification-zone-${id}`);
};

test("the zone: found right as it is, the file goes with nothing written", async () => {
  await asked(["branch_zone"]);
  await answers.branch_zone();
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(writes()).toEqual([`POST ${APPLICATION}`]);
});

test("the zone chosen again goes on the branch, with the address, before the file", async () => {
  await asked(["branch_zone", "branch_address"]);
  await answers.branch_address();
  await answers.branch_zone();
  await chooseZone(pissy.id);
  expect(zoneShown().getByText("Pissy")).toBeTruthy();
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(writes()).toEqual([`PATCH ${BRANCH}`, `POST ${APPLICATION}`]);
  expect(sent("PATCH", BRANCH)[0]?.body).toEqual({ address: "Rue 12.34, près du marché", zone_id: pissy.id });
  expect(place().ref.zone).toEqual(pissy);
});

test("a zone that can't change any more: said on it, and the file goes with the zone as it was", async () => {
  await asked(["branch_zone"]);
  await answers.branch_zone();
  place().told = true;
  await chooseZone(pissy.id);
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.zoneKept"))).toBeTruthy();
  expect(zoneShown().getByText("Gounghin")).toBeTruthy();
  expect(sent("POST", APPLICATION)).toHaveLength(0);
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(place().ref.zone).toEqual(gounghin);
});

test("the zone chosen closes meanwhile: said on it, and another is chosen", async () => {
  await asked(["branch_zone"]);
  await answers.branch_zone();
  await chooseZone(pissy.id);
  world.openZones = [gounghin];
  await sendAgain();
  expect(await screen.findByText(tp("register.errors.zoneClosed"))).toBeTruthy();
  expect(sent("POST", APPLICATION)).toHaveLength(0);
  await press("verification-zone");
  await waitFor(() => {
    expect(screen.queryByTestId(`verification-zone-${pissy.id}`)).toBeNull();
  });
  await press(`verification-zone-${gounghin.id}`);
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(place().ref.zone).toEqual(gounghin);
});

test("the zone changed on another phone since: shown as it is now, and said before anything goes", async () => {
  await asked(["branch_zone"]);
  await answers.branch_zone();
  const third = world.openZones.find((one) => one.id !== gounghin.id && one.id !== pissy.id);
  if (!third) throw new Error("no third zone");
  await chooseZone(pissy.id);
  place().ref.zone = third;
  place().version += 1;
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
  expect(zoneShown().getByText(third.name)).toBeTruthy();
  expect(writes()).toEqual([]);
});

test("a phone number in the name is refused on the name (T13), and the file isn't sent", async () => {
  await asked(["business_name"]);
  await type("verification-name", "Maison Awa 70 11 22 33");
  await sendAgain();
  expect(await screen.findByText(tp("register.errors.noNumber"))).toBeTruthy();
  expect(sent("POST", APPLICATION)).toHaveLength(0);
  expect(valueOf("verification-name")).toBe("Maison Awa 70 11 22 33");
});

test("a number the server refuses is said on the number", async () => {
  await asked(["business_phone"]);
  await type("verification-phone", "70112233");
  reply(`PATCH ${BUSINESS}`, refusal(422, "INVALID_REQUEST", { param: "business_phone" }));
  await sendAgain();
  expect(await screen.findByText(tp("register.errors.phoneInvalid"))).toBeTruthy();
  expect(sent("POST", APPLICATION)).toHaveLength(0);
});

test("a category no longer offered: said on the categories, the list read again, and the choice kept without it", async () => {
  await asked(["categories"]);
  await press("verification-category-cat_alimentation");
  reply(`PATCH ${BUSINESS}`, refusal(404, "NOT_FOUND", { param: "category_ids" }));
  reply(
    "GET /v1/categories",
    json(200, { items: [{ id: "cat_electronique", name: "Électronique" }], server_time: SERVER_TIME }),
  );
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.category"))).toBeTruthy();
  expect(sent("POST", APPLICATION)).toHaveLength(0);
  await waitFor(() => {
    expect(screen.queryByTestId("verification-category-cat_alimentation")).toBeNull();
  });
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(shop().category_ids).toEqual(["cat_electronique"]);
});

test("the hours: what's saved is shown, changed on their own page, and what was typed here is kept", async () => {
  await asked(["business_name", "branch_hours"]);
  const hours = await screen.findByTestId("verification-hours");
  expect(within(hours).getByText(/^Lundi–vendredi · 8 h–18 h$/)).toBeTruthy();
  await type("verification-name", "Maison Awa Électronique");
  await press("verification-hours-edit");
  await type("hours-0-0-closes", "19 h");
  await act(async () => {
    await fireEvent.press(await screen.findByTestId("hours-save"));
  });
  expect(await within(await screen.findByTestId("verification-hours")).findByText(/8 h–19 h/)).toBeTruthy();
  expect(valueOf("verification-name")).toBe("Maison Awa Électronique");
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(writes()).toEqual([`PATCH ${BRANCH}`, `PATCH ${BUSINESS}`, `POST ${APPLICATION}`]);
});

test("a branch with no hours: they're asked for before the file goes", async () => {
  await asked(["branch_hours"]);
  const branch = world.branches.get("brn_mer_1_1");
  if (branch) branch.hours = [];
  await act(() => queryClient.refetchQueries());
  expect(await screen.findByText(tp("storefront.hoursNone"))).toBeTruthy();
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.hours"))).toBeTruthy();
  expect(writes()).toEqual([]);
});

test("everything asked at once: the business, the branch in one write, the documents, then the file", async () => {
  await asked(ITEMS);
  await waitFor(() => {
    expect(valueOf("verification-address")).toBe("Adresse · Gounghin");
  });
  await screen.findByTestId("verification-category-cat_alimentation");
  await type("verification-name", "Maison Awa Électronique");
  await type("verification-phone", "70112233");
  await type("verification-address", "Rue 12.34, près du marché");
  nextPhoto();
  await press("verification-photo-gallery");
  nextDocument({ name: "cnib.pdf" });
  await press("verification-document-identity_document-add");
  nextDocument({ name: "registre.pdf" });
  await press("verification-document-branch_document-add");
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(writes().filter((one) => !one.includes("/upload"))).toEqual([
    `PATCH ${BUSINESS}`,
    `PATCH ${BRANCH}`,
    `POST ${APPLICATION}`,
  ]);
  expect(sent("PATCH", BRANCH)[0]?.ifMatch).toBe('"1"');
  expect(sent("PATCH", BRANCH)[0]?.body).toEqual({
    address: "Rue 12.34, près du marché",
    photo_upload_ids: ["upl_1"],
  });
});

test("the business saved, then the file refused: the retry doesn't send the business again", async () => {
  await asked(["business_name", "business_phone"]);
  await type("verification-name", "Maison Awa Électronique");
  await type("verification-phone", "70112233");
  reply(`POST ${APPLICATION}`, refusal(503, "UNAVAILABLE"));
  await sendAgain();
  expect(await screen.findByTestId("verification-stopped")).toBeTruthy();
  await press("verification-retry");
  expect(await isSent()).toBeTruthy();
  expect(sent("PATCH", BUSINESS)).toHaveLength(1);
  expect(sent("POST", APPLICATION)).toHaveLength(2);
});

test("the business's answer lost: the retry finds it changed already, and the file goes", async () => {
  await asked(["business_name", "business_phone"]);
  await type("verification-name", "Maison Awa Électronique");
  await type("verification-phone", "70112233");
  reply(`PATCH ${BUSINESS}`, lostAfterDone);
  await sendAgain();
  expect(await screen.findByTestId("verification-stopped")).toBeTruthy();
  expect(sent("POST", APPLICATION)).toHaveLength(0);
  await press("verification-retry");
  expect(await isSent()).toBeTruthy();
  expect(shop().business_name).toBe("Maison Awa Électronique");
  expect(shop().business_phone_suffix).toBe("33");
  expect(screen.queryByText(tp("resend.errors.conflict"))).toBeNull();
});

test("the name changed elsewhere meanwhile: shown as it is now for the person to check, nothing written over", async () => {
  await asked(["business_name", "business_phone"]);
  await type("verification-name", "Maison Awa Électronique");
  await type("verification-phone", "70112233");
  Object.assign(shop(), { business_name: "Awa et Fils", version: 2 });
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
  await waitFor(() => {
    expect(valueOf("verification-name")).toBe("Awa et Fils");
  });
  // The number, which the phone can't compare, stays as typed.
  expect(valueOf("verification-phone")).toBe("70 11 22 33");
  expect(sent("POST", APPLICATION)).toHaveLength(0);
  expect(shop().business_name).toBe("Awa et Fils");
  await type("verification-name", "Maison Awa Électronique");
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  // Nothing was written before the person had looked.
  expect(sent("PATCH", BUSINESS).map((call) => call.ifMatch)).toEqual(['"2"']);
});

test("the number changed elsewhere meanwhile: its new last digits are shown, and it isn't written over unseen", async () => {
  await asked(["business_phone"]);
  await type("verification-phone", "70112233");
  Object.assign(shop(), { business_phone_suffix: "88", version: 2 });
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
  expect(await screen.findByText(tp("resend.phoneNow", { suffix: "88" }))).toBeTruthy();
  expect(shop().business_phone_suffix).toBe("88");
  expect(sent("POST", APPLICATION)).toHaveLength(0);
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(shop().business_phone_suffix).toBe("33");
});

test("the number saved here, then changed elsewhere before the file went: shown, and put back on the next try", async () => {
  await asked(["business_phone"]);
  await answers.business_phone();
  reply(`POST ${APPLICATION}`, refusal(503, "UNAVAILABLE"));
  await sendAgain();
  await screen.findByTestId("verification-stopped");
  expect(shop().business_phone_suffix).toBe("33");
  // Put back elsewhere to what it was before this page.
  Object.assign(shop(), { business_phone_suffix: "27", version: 3 });
  await press("verification-retry");
  expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
  expect(await screen.findByText(tp("resend.phoneNow", { suffix: "27" }))).toBeTruthy();
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(shop().business_phone_suffix).toBe("33");
});

test("the categories changed elsewhere meanwhile: shown as they are now, and not written over", async () => {
  await asked(["categories"]);
  await press("verification-category-cat_alimentation");
  await press("verification-category-cat_electronique");
  Object.assign(shop(), { category_ids: ["cat_electronique", "cat_alimentation"], version: 2 });
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
  expect(checked("verification-category-cat_electronique")).toBe(true);
  expect(checked("verification-category-cat_alimentation")).toBe(true);
  expect(writes()).toEqual([]);
});

test("only what changed elsewhere is shown again: the rest stays as it was typed", async () => {
  await asked(["business_name", "business_phone", "categories", "branch_address"]);
  await answers.branch_address();
  await answers.business_name();
  await answers.business_phone();
  await answers.categories();
  Object.assign(shop(), { business_phone_suffix: "88", version: 2 });
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
  expect(valueOf("verification-name")).toBe("Maison Awa Électronique");
  expect(checked("verification-category-cat_alimentation")).toBe(true);
  expect(valueOf("verification-address")).toBe("Rue 12.34, près du marché");
  expect(writes()).toEqual([]);
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(shop().business_name).toBe("Maison Awa Électronique");
  expect(place().address).toBe("Rue 12.34, près du marché");
});

test("what wasn't touched here is never written back: the page shows what another phone changed", async () => {
  await asked(["business_name", "categories", "branch_address"]);
  await waitFor(() => {
    expect(valueOf("verification-address")).toBe("Adresse · Gounghin");
  });
  Object.assign(shop(), { business_name: "Awa et Fils", category_ids: ["cat_alimentation"], version: 2 });
  Object.assign(place(), { address: "Rue 56.78", version: 2 });
  await act(() => queryClient.refetchQueries());
  await waitFor(() => {
    expect(valueOf("verification-address")).toBe("Rue 56.78");
  });
  expect(valueOf("verification-name")).toBe("Awa et Fils");
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(writes()).toEqual([`POST ${APPLICATION}`]);
});

test("a change read in the background while this one is typed is shown before anything is written", async () => {
  await asked(["business_name", "branch_address"]);
  await answers.branch_address();
  await answers.business_name();
  Object.assign(shop(), { business_name: "Awa et Fils", version: 2 });
  Object.assign(place(), { address: "Rue 56.78", version: 2 });
  await act(() => queryClient.refetchQueries());
  // What's typed stays while it's typed.
  expect(valueOf("verification-name")).toBe("Maison Awa Électronique");
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
  expect(valueOf("verification-name")).toBe("Awa et Fils");
  expect(valueOf("verification-address")).toBe("Rue 56.78");
  expect(writes()).toEqual([]);
});

test("a change made between the read and the write is refused by the server, and said", async () => {
  await asked(["business_name", "branch_address"]);
  await answers.business_name();
  reply(`PATCH ${BUSINESS}`, refusal(409, "VERSION_CONFLICT", { current_version: 3 }));
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
  expect(sent("POST", APPLICATION)).toHaveLength(0);
  await sendAgain();
  expect(await isSent()).toBeTruthy();
});

test("the branch changed elsewhere while its photo goes up: its new address isn't written over", async () => {
  await asked(["branch_address", "branch_photo"]);
  await answers.branch_address();
  await answers.branch_photo();
  reply("POST /v1/uploads", (next: () => Response) => {
    Object.assign(place(), { address: "Rue 56.78", version: 2 });
    return Promise.resolve(next());
  });
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
  expect(place()).toMatchObject({ address: "Rue 56.78", photos: [] });
  expect(sent("POST", APPLICATION)).toHaveLength(0);
});

test("the address's answer lost: the retry finds it changed already, and the file goes", async () => {
  await asked(["branch_address"]);
  await answers.branch_address();
  await type("verification-address", "Rue 12.34, près du marché ");
  reply(`PATCH ${BRANCH}`, lostAfterDone);
  await sendAgain();
  await press("verification-retry");
  expect(await isSent()).toBeTruthy();
  expect(sent("PATCH", BRANCH)).toHaveLength(1);
  expect(place().address).toBe("Rue 12.34, près du marché");
});

test("a category under a top one has no chip here: it stays the business's", async () => {
  await asked(["categories"]);
  shop().category_ids = ["cat_electronique", "cat_tv"];
  await act(() => queryClient.refetchQueries());
  await press("verification-category-cat_alimentation");
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(sent("PATCH", BUSINESS)[0]?.body).toEqual({
    category_ids: ["cat_electronique", "cat_tv", "cat_alimentation"],
  });
});

test("the file already sent from another phone: neither the business nor the branch is changed under review", async () => {
  await asked(["business_name", "branch_address"]);
  await answers.branch_address();
  await answers.business_name();
  // As the server does it: the file's own version moves, not the business's.
  const merchant = shop();
  merchant.verification = { ...merchant.verification, status: "submitted", requested_items: [], version: 2 };
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(writes()).toEqual([]);
});

test("the file sent from another phone between two writes: the second doesn't go", async () => {
  await asked(["business_name", "branch_address"]);
  await answers.branch_address();
  await answers.business_name();
  reply(`PATCH ${BUSINESS}`, (next: () => Response) => {
    const merchant = shop();
    merchant.verification = { ...merchant.verification, status: "submitted", requested_items: [], version: 2 };
    return Promise.resolve(next());
  });
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(writes()).toEqual([`PATCH ${BUSINESS}`]);
});

test("the file lacks more than Studio asked for: this branch's photo has its card, and the file goes with it", async () => {
  world.missing = ["branch_photo"];
  await asked(["business_name"]);
  expect(screen.queryByTestId("verification-photo")).toBeNull();
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.incomplete"))).toBeTruthy();
  await screen.findByTestId("verification-photo");
  await answers.branch_photo();
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(place().photos).toHaveLength(1);
});

test("another branch lacks its photo: it's named, and has the card for it; what was typed for the business stays", async () => {
  world.missing = ["branch_photo"];
  await asked(["business_name", "business_phone", "branch_address", "identity_document"], [gounghin, pissy]);
  place().photos = [{ id: "pho_0", url: "https://photos.example/0", url_expires_at: "2026-12-08T11:00:00.000Z" }];
  await answers.branch_address();
  await answers.business_phone();
  await answers.identity_document();
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.incompleteAt", { branch: "Maison Awa · Pissy" }))).toBeTruthy();
  expect(screen.queryByTestId("verification-photo")).toBeNull();
  await type("verification-name", "Maison Awa Électronique");
  // Not sent yet: it's Gounghin's, and stays behind.
  await type("verification-address", "Rue 99");

  await switchTo("brn_mer_1_2");
  expect(await screen.findByTestId("verification-photo")).toBeTruthy();
  expect(valueOf("verification-name")).toBe("Maison Awa Électronique");
  expect(valueOf("verification-phone")).toBe("70 11 22 33");
  expect(screen.getByTestId("verification-document-identity_document-replace")).toBeTruthy();
  // The address is this branch's own.
  await waitFor(() => {
    expect(valueOf("verification-address")).toBe("Adresse · Pissy");
  });
  await answers.branch_photo();
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(place().address).toBe("Rue 12.34, près du marché");
  expect(place("brn_mer_1_2")).toMatchObject({ address: "Adresse · Pissy" });
  expect(place("brn_mer_1_2").photos).toHaveLength(1);
  // The number went once.
  expect(sent("PATCH", BUSINESS).filter((call) => "business_phone" in (call.body as object))).toHaveLength(1);
});

test("the business's only category withdrawn since: the page offers the others, though Studio didn't ask", async () => {
  world.missing = ["categories"];
  await asked(["branch_hours"]);
  await answers.branch_hours();
  shop().category_ids = [];
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.incomplete"))).toBeTruthy();
  await press("verification-category-cat_alimentation");
  world.missing = [];
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(shop().category_ids).toEqual(["cat_alimentation"]);
});

test("the branch's zone closed since: offered to choose again, though Studio didn't ask", async () => {
  world.missing = ["branch_zone"];
  await asked(["business_name"]);
  world.openZones = world.openZones.filter((one) => one.id !== gounghin.id);
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.incomplete"))).toBeTruthy();
  expect(await screen.findByText(tp("register.errors.zoneClosed"))).toBeTruthy();
  await sendAgain();
  expect(sent("POST", APPLICATION)).toHaveLength(1);
  await chooseZone(pissy.id);
  world.missing = [];
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(place().ref.zone).toEqual(pissy);
});

test("another branch's zone closed: said with that branch, whose own page offers it", async () => {
  world.missing = ["branch_zone"];
  await asked(["business_name"], [gounghin, pissy]);
  world.openZones = world.openZones.filter((one) => one.id !== pissy.id);
  await sendAgain();
  const branch = "Maison Awa · Pissy";
  expect(await screen.findByText(tp("resend.errors.zoneAt", { branch }))).toBeTruthy();
  expect(screen.queryByTestId("verification-zone")).toBeNull();
});

test("Studio asked again since, for something else: said, shown, and nothing goes before it's answered", async () => {
  await asked(["branch_hours"]);
  await answers.branch_hours();
  const merchant = shop();
  merchant.verification = { ...merchant.verification, requested_items: ["business_name"], version: 4 };
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.askedAgain"))).toBeTruthy();
  expect(await screen.findByTestId("verification-name")).toBeTruthy();
  expect(writes()).toEqual([]);
  await sendAgain();
  expect(await isSent()).toBeTruthy();
});

test("a branch's document stays the one it was picked at, when another branch still lacks something", async () => {
  world.missing = ["branch_photo"];
  await asked(["branch_document"], [gounghin, pissy]);
  place().photos = [{ id: "pho_0", url: "https://photos.example/0", url_expires_at: "2026-12-08T11:00:00.000Z" }];
  await answers.branch_document();
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.incompleteAt", { branch: "Maison Awa · Pissy" }))).toBeTruthy();
  await switchTo("brn_mer_1_2");
  await screen.findByTestId("verification-photo");
  await answers.branch_photo();
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(sent("POST", APPLICATION).at(-1)?.body).toEqual({
    documents: [{ upload_id: "upl_1", kind: "branch_document", branch_id: "brn_mer_1_1" }],
  });
});

test("the picker opened at another branch, then closed without choosing: the document stays the first one's (T20)", async () => {
  await asked(["branch_document"], [gounghin, pissy]);
  await answers.branch_document();
  await switchTo("brn_mer_1_2");
  await press("verification-document-branch_document-replace");
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  expect(sent("POST", APPLICATION).at(-1)?.body).toEqual({
    documents: [{ upload_id: "upl_1", kind: "branch_document", branch_id: "brn_mer_1_1" }],
  });
});

test("what an address with its own check lacks isn't the file's: it's never named for it", async () => {
  world.missing = ["branch_photo"];
  await asked(["branch_address"], [gounghin, pissy]);
  place("brn_mer_1_2").check = { state: "to_send", requested_items: [] };
  place().photos = [{ id: "pho_0", url: "https://photos.example/0", url_expires_at: "2026-12-08T11:00:00.000Z" }];
  await act(() => queryClient.refetchQueries({ queryKey: ["merchant", "mer_1"], exact: true }));
  reply(`POST ${APPLICATION}`, refusal(422, "VERIFICATION_INCOMPLETE", { missing: ["branch_photo"] }));
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.incomplete"))).toBeTruthy();
});

test("Studio's next request is another send: the key kept from a lost answer isn't used for it (T54)", async () => {
  await asked(["branch_address"]);
  reply(`POST ${APPLICATION}`, (next) => {
    next();
    const { verification } = shop();
    // It got there, its answer didn't, and Studio has asked again before the phone read anything.
    Object.assign(verification, {
      status: "needs_information",
      requested_items: ["branch_address"],
      version: verification.version + 1,
    });
    return Promise.reject(new TypeError("Network request failed"));
  });
  await sendAgain();
  expect(await screen.findByTestId("verification-stopped")).toBeTruthy();
  await sendAgain();
  expect(await screen.findByText(tp("resend.errors.askedAgain"))).toBeTruthy();
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  const [one, two] = sent("POST", APPLICATION);
  expect(two?.key).toBeTruthy();
  expect(two?.key).not.toBe(one?.key);
});

test("a read of the business begun before the file went doesn't bring the request back", async () => {
  await asked(["branch_zone"]);
  world.openZones = [gounghin, pissy];
  await act(() => queryClient.refetchQueries({ queryKey: ["zones"] }));
  await press("verification-zone");
  await press(`verification-zone-${pissy.id}`);
  let letGo: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  // The read asked for once the zone has moved answers after everything else.
  reply(
    `GET ${BUSINESS}`,
    (next) => Promise.resolve(next()),
    (next) => {
      const before = next();
      return gate.then(() => before);
    },
  );
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  await act(async () => {
    letGo();
    await gate;
  });
  await act(() => jest.advanceTimersByTimeAsync(1_000));
  expect(screen.getByTestId("verification-submitted")).toBeTruthy();
});

test("another business chosen: nothing typed or picked for the first is on its page", async () => {
  addMerchant("Wend Électronique", [pissy], "needs_information", {
    requested_items: ["business_phone", "identity_document"],
  });
  await asked(["business_phone", "identity_document"]);
  // Both read once already, so that one's page gives way to the other's at once.
  await switchTo("brn_mer_1_1");
  await screen.findByTestId("verification-needs_information");
  await switchTo("brn_mer_2_1");
  await screen.findByTestId("verification-needs_information");
  await answers.business_phone();
  await answers.identity_document();
  await switchTo("brn_mer_1_1");
  await screen.findByTestId("verification-needs_information");
  expect(valueOf("verification-phone")).toBe("");
  expect(await screen.findByTestId("verification-document-identity_document-add")).toBeTruthy();
});

describe("another branch chosen while the file is being sent: nothing more goes for the first (T20)", () => {
  const two = [gounghin, pissy];
  test("between the business and the branch: what's typed at the second stays, and goes when it's sent there", async () => {
    await asked(["business_name", "business_phone", "branch_address"], two);
    await answers.branch_address();
    await answers.business_name();
    await answers.business_phone();
    const sending = held();
    reply(`PATCH ${BUSINESS}`, sending.reply);
    await sendAgain();
    await waitFor(() => {
      expect(sent("PATCH", BUSINESS)).toHaveLength(1);
    });
    await switchTo("brn_mer_1_2");
    await waitFor(() => {
      expect(valueOf("verification-address")).toBe("Adresse · Pissy");
    });
    await type("verification-name", "Awa et Fils");
    await type("verification-phone", "70445566");
    await sending.release();
    await act(() => jest.advanceTimersByTimeAsync(1_000));
    expect(writes()).toEqual([`PATCH ${BUSINESS}`]);
    expect(valueOf("verification-name")).toBe("Awa et Fils");
    expect(valueOf("verification-phone")).toBe("70 44 55 66");
    await sendAgain();
    expect(await isSent()).toBeTruthy();
    expect(shop()).toMatchObject({ business_name: "Awa et Fils", business_phone_suffix: "66" });
    expect(place().address).toBe("Adresse · Gounghin");
  });

  test("before anything is written: nothing goes, and what was typed for the business stays", async () => {
    await asked(["business_name"], two);
    await answers.business_name();
    const reading = held();
    reply(`GET ${BUSINESS}`, reading.reply);
    await sendAgain();
    await switchTo("brn_mer_1_2");
    await reading.release();
    await act(() => jest.advanceTimersByTimeAsync(1_000));
    expect(writes()).toEqual([]);
    expect(valueOf("verification-name")).toBe("Maison Awa Électronique");
  });

  test("while the photo goes up: it isn't put on the first branch", async () => {
    await asked(["branch_photo"], two);
    await answers.branch_photo();
    const sending = held();
    reply("POST /v1/uploads", sending.reply);
    await sendAgain();
    await switchTo("brn_mer_1_2");
    await sending.release();
    await act(() => jest.advanceTimersByTimeAsync(5_000));
    expect(writes().filter((one) => !one.includes("/upload"))).toEqual([]);
    expect(place().photos).toHaveLength(0);
  });

  test("while the identity document goes up, then taken back: the file isn't sent with it", async () => {
    await asked(["identity_document"], two);
    await answers.identity_document();
    const sending = held();
    reply("POST /v1/uploads", sending.reply);
    await sendAgain();
    await switchTo("brn_mer_1_2");
    await press("verification-document-identity_document-remove");
    await sending.release();
    await act(() => jest.advanceTimersByTimeAsync(5_000));
    expect(sent("POST", APPLICATION)).toHaveLength(0);
    expect(screen.getByTestId("verification-needs_information")).toBeTruthy();
  });
});

test.each(["branch_photo", "identity_document"] as const)(
  "signed out while the file is being sent (%s): the page closes, and nothing more goes for it",
  async (item) => {
    await asked([item]);
    await answers[item]();
    const sending = held();
    reply("POST /v1/uploads", sending.reply);
    await sendAgain();
    await waitFor(() => {
      expect(sent("POST", "/v1/uploads")).toHaveLength(1);
    });
    const tokens = await appTokens.read();
    await act(async () => {
      if (tokens) await appTokens.ended(tokens);
    });
    await act(() => jest.advanceTimersByTimeAsync(1_000));
    expect(screen.queryByTestId("verification-needs_information")).toBeNull();
    const before = world.calls.length;
    await sending.release();
    await act(() => jest.advanceTimersByTimeAsync(5_000));
    expect(world.calls.slice(before).filter((call) => call.method !== "GET")).toEqual([]);
    expect(world.calls.slice(before).filter((call) => call.path.startsWith(BUSINESS))).toEqual([]);
    expect(place().photos).toHaveLength(0);
    expect(shop().verification).toMatchObject({ status: "needs_information" });
  },
);

test("a document refused once it has gone up: brought up and said once", async () => {
  await asked(["identity_document"]);
  await answers.identity_document();
  reply(`POST ${APPLICATION}`, refusal(404, "NOT_FOUND", { param: "documents" }));
  const scrolls = laidOut("verification-needs_information");
  said.mockClear();
  await sendAgain();
  expect(await screen.findByText(tp("attach.errors.again"))).toBeTruthy();
  expect(told()).toEqual([tp("attach.errors.again")]);
  expect(scrolls()).toEqual([{ y: 628, animated: false }]);
});

test("putting the first refused item right says nothing of the next while it's typed", async () => {
  await asked(["business_name", "categories", "branch_photo"]);
  await press("verification-category-cat_electronique");
  await type("verification-name", "");
  await sendAgain();
  expect(await screen.findByText(tp("register.errors.categories"))).toBeTruthy();
  said.mockClear();
  await type("verification-name", "Maison Awa");
  await press("verification-category-cat_electronique");
  expect(told()).toEqual([]);
});

test("a photo that can't be used is said as it's picked, whatever else is still to answer", async () => {
  await asked(["business_name", "branch_photo"]);
  await type("verification-name", "");
  await sendAgain();
  said.mockClear();
  nextPhoto({ name: "facade.gif", head: [0x47, 0x49, 0x46, 0x38] });
  await press("verification-photo-gallery");
  expect(await screen.findByText(tp("attach.errors.photoType"))).toBeTruthy();
  expect(told()).toEqual([tp("attach.errors.photoType")]);
});

test("too many tries: said as such, not as something to correct", async () => {
  await asked(["business_name"]);
  await answers.business_name();
  reply(`PATCH ${BUSINESS}`, refusal(429, "RATE_LIMITED", { retry_after_seconds: 60 }));
  await sendAgain();
  expect(await screen.findByText(tp("cases.tooManyLater"))).toBeTruthy();
});

test("a read of the page already on its way doesn't answer for the one before the writes", async () => {
  await asked(["business_name"]);
  const late = held();
  reply(`GET ${BUSINESS}`, late.reply);
  await act(() => {
    void queryClient.refetchQueries({ queryKey: ["merchant", "mer_1"], exact: true });
  });
  await answers.business_name();
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  await late.release();
});

test("the network goes in the middle: it's said, and nothing goes by itself once it's back (T52)", async () => {
  await asked(["business_name"]);
  await answers.business_name();
  reply(`GET ${BUSINESS}`, () => {
    onlineManager.setOnline(false);
    return Promise.reject(new TypeError("Network request failed"));
  });
  await sendAgain();
  expect(await screen.findByTestId("verification-stopped")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(true);
  });
  await act(() => jest.advanceTimersByTimeAsync(1_000));
  expect(writes()).toEqual([]);
  expect(valueOf("verification-name")).toBe("Maison Awa Électronique");
});

test("the network gone after the file was refused: the page says so, and doesn't wait on « Envoi… »", async () => {
  world.missing = ["branch_photo"];
  await asked(["business_name"]);
  reply(`POST ${APPLICATION}`, (next: () => Response) => {
    const answer = next();
    onlineManager.setOnline(false);
    reply(`GET ${BRANCH}`, new TypeError("Network request failed"));
    return Promise.resolve(answer);
  });
  await sendAgain();
  expect(await screen.findByTestId("verification-stopped")).toBeTruthy();
  expect(screen.getByTestId("verification-resend").props.accessibilityState).not.toMatchObject({ busy: true });
});

test("while it's being sent, nothing on the page changes what goes", async () => {
  await asked(["business_name", "business_phone", "categories", "branch_address", "branch_hours"]);
  await answers.branch_address();
  await answers.business_name();
  await answers.business_phone();
  await answers.categories();
  await answers.branch_hours();
  const sending = held();
  reply(`PATCH ${BUSINESS}`, sending.reply);
  await sendAgain();
  await waitFor(() => {
    expect(sent("PATCH", BUSINESS)).toHaveLength(1);
  });
  for (const field of ["name", "phone", "address"])
    expect(screen.getByTestId(`verification-${field}`).props.editable).toBe(false);
  for (const control of ["category-cat_electronique", "hours-edit"])
    expect(screen.getByTestId(`verification-${control}`).props.accessibilityState).toMatchObject({ disabled: true });
  await sendAgain();
  await sending.release();
  expect(await isSent()).toBeTruthy();
  expect(writes()).toEqual([`PATCH ${BUSINESS}`, `PATCH ${BRANCH}`, `POST ${APPLICATION}`]);
});

test("the categories can't be read: said with « Réessayer », and nothing goes without them", async () => {
  // The read and its two quiet retries (src/api/cache.ts).
  reply("GET /v1/categories", ...[1, 2, 3].map(() => refusal(503, "UNAVAILABLE")));
  await asked(["categories"]);
  // While it's read, nothing can be sent yet.
  expect(screen.getByTestId("verification-resend").props.accessibilityState).toMatchObject({ disabled: true });
  expect(await screen.findByTestId("verification-stopped", {}, { timeout: 8000 })).toBeTruthy();
  await press("verification-retry");
  expect(await screen.findByTestId("verification-category-cat_alimentation")).toBeTruthy();
  expect(screen.queryByTestId("verification-stopped")).toBeNull();
  expect(writes()).toEqual([]);
});

test("offline: the button waits with its reason, and what was typed stays (T52)", async () => {
  await asked(["business_name", "business_phone"]);
  await type("verification-phone", "70112233");
  await act(() => {
    onlineManager.setOnline(false);
  });
  expect(await screen.findByText(tp("stopped.offlineReason"))).toBeTruthy();
  expect(screen.getByTestId("verification-resend").props.accessibilityState).toMatchObject({ disabled: true });
  expect(valueOf("verification-phone")).toBe("70 11 22 33");
});

test("the number typed is kept nowhere but on the page (T13)", async () => {
  await asked(["business_phone"]);
  await type("verification-phone", "70112233");
  await sendAgain();
  expect(await isSent()).toBeTruthy();
  const cached = JSON.stringify(
    asAnswered({ timestamp: 0, buster: "", clientState: dehydrate(queryClient, persistOptions.dehydrateOptions) }),
  );
  const held = JSON.stringify(
    queryClient
      .getQueryCache()
      .getAll()
      .map((query) => [query.queryKey, query.state.data]),
  );
  for (const place of [cached, held, JSON.stringify([...SecureStore.__items])]) {
    expect(place).not.toContain("70112233");
  }
});

test("another way out and back keeps what was typed: « Voir mon dossier », then back", async () => {
  await asked(["business_name"]);
  await type("verification-name", "Maison Awa Électronique");
  await press("verification-file");
  await act(() => {
    navigation.back();
  });
  await screen.findByTestId("verification-needs_information");
  expect(valueOf("verification-name")).toBe("Maison Awa Électronique");
});
