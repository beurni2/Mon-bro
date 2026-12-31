// M02 / Vérification d'une boutique ajoutée (FQ146; docs/plans/app-address-check.md): an address added
// after the business's file was sent has its own check. Its owner sees it in Boutique, answers and sends
// it there; everyone who works there is told while it isn't verified.
import { onlineManager } from "@tanstack/react-query";
import { router as navigation } from "expo-router";
import { act, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";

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
  patteDoie,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  ROLE_CAPABILITIES,
  sent,
  SERVER_TIME,
  session,
  world,
  type BranchCheck,
} from "./fake-api.ts";
import { filesLeft, nextDocument, nextPhoto } from "./files.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

const DocumentPicker = jest.requireMock<{
  getDocumentAsync: jest.Mock<Promise<unknown>, unknown[]>;
  __queue: unknown[];
}>("expo-document-picker");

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
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const FIRST = "brn_mer_1_1";
const ADDED = "brn_mer_1_2";
const BRANCH = `/v1/branches/${ADDED}`;
const CHECK = `${BRANCH}/check-submissions`;
const BUSINESS = "/v1/merchants/mer_1";
const REASON = "La façade n’est pas visible sur la photo.";
const photoNow = { id: "pho_0", url: "https://photos.example/0", url_expires_at: "2026-12-08T11:00:00.000Z" };

const place = (id = ADDED) => {
  const branch = world.branches.get(id);
  if (!branch) throw new Error("no branch");
  return branch;
};
const shop = () => {
  const merchant = world.merchants.get("mer_1");
  if (!merchant) throw new Error("no business");
  return merchant;
};
const press = async (testID: string) => {
  await act(() => fireEvent.press(screen.getByTestId(testID)));
};
const settle = (ms = 1_000) => act(() => jest.advanceTimersByTimeAsync(ms));
const switchTo = async (id: string) => {
  await act(() => {
    navigation.push("/pro/boutique/changer");
  });
  await press(`switch-branch-${id}`);
  await press("switch-open");
  await act(() => {
    navigation.dismissTo("/pro/boutique");
  });
};
const writes = () => world.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.path}`);
const send = () => press("verification-resend");
const valueOf = (testID: string) => (screen.getByTestId(testID).props as { value: string }).value;

/** Ben's business, approved at Gounghin; its shop at Pissy, added since, whose check stands at `check`. */
function business(check: BranchCheck | null, file = "approved", asked: string[] = []) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  const merchant = addMerchant("Maison Awa", [gounghin, pissy], file, { requested_items: asked });
  for (const one of world.branches.values()) {
    one.hours = [{ day: "monday", opens: "08:00", closes: "18:00" }];
    one.photos = [photoNow];
  }
  if (check) place().check = check;
  return merchant;
}
const open = async (path = "/pro/boutique") => {
  await renderRouter(app, { initialUrl: path });
  await settle();
};
/** Boutique, at the shop added since. */
async function atAdded(check: BranchCheck | null, file?: string, asked?: string[], prepare?: () => void) {
  business(check, file, asked);
  prepare?.();
  await open();
  await switchTo(ADDED);
  await settle();
}
const TO_SEND: BranchCheck = { state: "to_send", requested_items: [] };
const asking = (...items: string[]): BranchCheck => ({
  state: "needs_information",
  requested_items: items,
  reason: REASON,
  submitted_at: "2026-12-08T09:05:00.000Z",
  decided_at: "2026-12-08T10:05:00.000Z",
  version: 1,
});

describe("à envoyer", () => {
  test("a shop that has everything is sent as it is, and Boutique says it's being looked at", async () => {
    await atAdded(TO_SEND);
    expect(screen.getByTestId("address-check-to_send")).toBeTruthy();
    expect(screen.getByText(tp("addressCheck.title.to_send"))).toBeTruthy();
    expect(screen.getByTestId("address-check-meanwhile")).toHaveTextContent(tp("addressCheck.meanwhile"));
    expect(valueOf("verification-address")).toBe("Adresse · Pissy");
    expect(screen.getByTestId("verification-zone")).toHaveTextContent(/Pissy/);
    expect(screen.getByTestId("verification-photo-line")).toHaveTextContent(tp("attach.photoSaved"));
    await send();
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    expect(writes()).toEqual([`POST ${CHECK}`]);
    expect(sent("POST", CHECK)[0]?.body).toEqual({ document_upload_ids: [] });
    expect(place().check).toMatchObject({ state: "submitted", version: 1 });
    expect(screen.queryByTestId("verification-resend")).toBeNull();
  });

  test("its address, its zone and its photo changed go together, before it's sent", async () => {
    await atAdded(TO_SEND);
    await act(() => fireEvent.changeText(screen.getByTestId("verification-address"), " Rue 12.34 "));
    await press("verification-zone");
    await press(`verification-zone-${gounghin.id}`);
    nextPhoto();
    await press("verification-photo-replace");
    await send();
    await settle(5_000);
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    expect(writes().filter((one) => !one.includes("/upload"))).toEqual([`PATCH ${BRANCH}`, `POST ${CHECK}`]);
    expect(sent("PATCH", BRANCH)[0]?.body).toEqual({
      address: "Rue 12.34",
      zone_id: gounghin.id,
      photo_upload_ids: ["upl_1"],
    });
    // The business and Espace Pro's lists name the new zone.
    expect(sent("GET", "/v1/me/pro").length).toBeGreaterThan(1);
  });

  test("without hours or a photo nothing goes: each is said on its own card", async () => {
    await atAdded(TO_SEND, undefined, undefined, () => {
      Object.assign(place(), { hours: [], photos: [] });
    });
    await send();
    expect(screen.getByText(tp("resend.errors.hours"))).toBeTruthy();
    expect(screen.getByText(tp("attach.errors.photoMissing"))).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  test("its hours are changed on their own page, and show here after", async () => {
    await atAdded(TO_SEND, undefined, undefined, () => {
      place().hours = [];
    });
    await press("verification-hours-edit");
    expect((screen as unknown as { getPathname(): string }).getPathname()).toBe("/pro/boutique/horaires");
    place().hours = [{ day: "tuesday", opens: "09:00", closes: "17:00" }];
    place().version += 1;
    await act(() => {
      navigation.back();
    });
    await act(() => queryClient.refetchQueries({ queryKey: ["branch", ADDED], exact: true }));
    expect(within(screen.getByTestId("verification-hours")).getByText(/9 h–17 h/)).toBeTruthy();
  });

  test("the answer lost: the same key goes again, and it's sent once", async () => {
    await atAdded(TO_SEND);
    reply(`POST ${CHECK}`, new TypeError("Network request failed"));
    await send();
    expect(await screen.findByTestId("verification-stopped")).toBeTruthy();
    expect(screen.getByTestId("address-check-to_send")).toBeTruthy();
    await send();
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    const [one, two] = sent("POST", CHECK);
    expect(one?.key).toBeTruthy();
    expect(two?.key).toBe(one?.key);
  });

  test("sent from another phone meanwhile: nothing goes, and the page shows where it stands", async () => {
    await atAdded(TO_SEND);
    place().check = { state: "submitted", requested_items: [], submitted_at: SERVER_TIME, version: 1 };
    await send();
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  test("refused as already sent: the business is read again and says so", async () => {
    await atAdded(TO_SEND);
    reply(`POST ${CHECK}`, () => {
      place().check = { state: "submitted", requested_items: [], submitted_at: SERVER_TIME, version: 1 };
      return Promise.resolve(refusal(409, "STATE_CONFLICT"));
    });
    await send();
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    expect(sent("POST", CHECK)).toHaveLength(1);
  });

  test("its zone closed since: said at once on the zone, and another one sends it", async () => {
    await atAdded(TO_SEND, undefined, undefined, () => {
      world.openZones = world.openZones.filter((one) => one.id !== pissy.id);
    });
    expect(await screen.findByText(tp("register.errors.zoneClosed"))).toBeTruthy();
    await send();
    expect(writes()).toEqual([]);
    await press("verification-zone");
    await press(`verification-zone-${gounghin.id}`);
    expect(screen.queryByText(tp("register.errors.zoneClosed"))).toBeNull();
    await send();
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    expect(place().ref.zone).toEqual(gounghin);
  });

  test("its words are about this shop: never the business's file, which is another thing", async () => {
    await atAdded(TO_SEND, undefined, undefined, () => {
      place().photos = [];
    });
    expect(screen.getByText(tp("addressCheck.send"))).toBeTruthy();
    await send();
    expect(screen.queryByText(/dossier/)).toBeNull();
    nextPhoto();
    await press("verification-photo-gallery");
    expect(screen.getByTestId("verification-photo-line")).toHaveTextContent(tp("attach.photoReady"));
    expect(screen.queryByText(/dossier/)).toBeNull();
  });

  test("its zone closed, or its hours and its photo gone, since the page was read: shown as they are now", async () => {
    await atAdded(TO_SEND);
    world.openZones = world.openZones.filter((one) => one.id !== pissy.id);
    Object.assign(place(), { hours: [], photos: [], version: 2 });
    await send();
    await settle();
    expect(screen.getByText(tp("resend.errors.incomplete"))).toBeTruthy();
    expect(screen.getByText(tp("register.errors.zoneClosed"))).toBeTruthy();
    expect(within(screen.getByTestId("verification-hours")).queryByText(/8 h/)).toBeNull();
    expect(screen.getByTestId("verification-photo-line")).toHaveTextContent(tp("attach.photoNone"));
    await send();
    expect(screen.getByText(tp("resend.errors.hours"))).toBeTruthy();
    expect(sent("POST", CHECK)).toHaveLength(1);
  });

  test("its city closed: said in the zone's place, and nothing goes", async () => {
    await atAdded(TO_SEND, undefined, undefined, () => {
      world.open = {};
    });
    expect(await screen.findByText(tp("register.noZone"))).toBeTruthy();
    await send();
    expect(writes()).toEqual([]);
  });

  test("a read of the business begun before it was sent doesn't bring « À envoyer » back", async () => {
    await atAdded(TO_SEND);
    await press("verification-zone");
    await press(`verification-zone-${gounghin.id}`);
    // The second read of the business, asked for once its zone has moved, answers after everything else.
    let let_go: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      let_go = resolve;
    });
    const late = (next: () => Response) => {
      const said = next();
      return gate.then(() => said);
    };
    reply(`GET ${BUSINESS}`, (next) => Promise.resolve(next()), late);
    await send();
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    await act(async () => {
      let_go();
      await gate;
    });
    await settle();
    expect(screen.getByTestId("address-check-submitted")).toBeTruthy();
    // Its new zone is read again, for the page's header and the business's other pages.
    expect(within(screen.getByTestId("pro-switch")).getByText("Gounghin")).toBeTruthy();
    const kept = queryClient.getQueryData<{ data: { branches: { id: string; zone: { name: string } }[] } }>([
      "merchant",
      "mer_1",
    ]);
    expect(kept?.data.branches.find((one) => one.id === ADDED)?.zone.name).toBe("Gounghin");
  });

  test("sent, the page says so from the answer alone, when the business can't be read after", async () => {
    await atAdded(TO_SEND);
    const lost = Array.from({ length: 8 }, () => new TypeError("Network request failed"));
    reply(`GET ${BUSINESS}`, (next) => Promise.resolve(next()), ...lost);
    await send();
    await settle(20_000);
    expect(screen.getByTestId("address-check-submitted")).toBeTruthy();
    expect(screen.queryByTestId("shop-menu")).toBeNull();
  });

  test("being looked at, a reason from before isn't shown again", async () => {
    await atAdded({ ...asking(), state: "submitted" });
    expect(
      within(screen.getByTestId("address-check-status")).getByText(tp("addressCheck.body.submitted")),
    ).toBeTruthy();
    expect(screen.queryByText(REASON)).toBeNull();
  });

  test("an answer about another shop isn't taken for this one's", async () => {
    await atAdded(TO_SEND);
    reply(`POST ${CHECK}`, () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            branch: { ...place(FIRST).ref },
            state: "submitted",
            requested_items: [],
            version: 1,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    await send();
    expect(await screen.findByTestId("verification-stopped")).toBeTruthy();
    expect(screen.getByTestId("address-check-to_send")).toBeTruthy();
  });

  test("what it needs can't be read: said with « Réessayer », and read again", async () => {
    business(TO_SEND);
    await open();
    reply(`GET ${BRANCH}`, ...Array.from({ length: 8 }, () => new TypeError("Network request failed")));
    await switchTo(ADDED);
    await settle(20_000);
    expect(screen.getByTestId("verification-stopped")).toBeTruthy();
    world.replies.delete(`GET ${BRANCH}`);
    await press("verification-retry");
    await settle();
    expect(screen.queryByTestId("verification-stopped")).toBeNull();
    expect(valueOf("verification-address")).toBe("Adresse · Pissy");
  });

  test("offline the button waits with its reason, and nothing goes once the network is back (T52)", async () => {
    await atAdded(TO_SEND);
    await act(() => {
      onlineManager.setOnline(false);
    });
    expect(screen.getByTestId("verification-resend")).toBeDisabled();
    await act(() => {
      onlineManager.setOnline(true);
    });
    await settle();
    expect(writes()).toEqual([]);
  });
});

describe("informations demandées", () => {
  test("what Studio asks, in its words, with a field for each of the five items; sent again with the document", async () => {
    await atAdded(asking("branch_address", "branch_zone", "branch_hours", "branch_photo", "branch_document"));
    expect(screen.getByTestId("address-check-needs_information")).toBeTruthy();
    expect(within(screen.getByTestId("address-check-status")).getByText(REASON)).toBeTruthy();
    for (const item of ["address", "zone", "hours", "photo", "document-branch_document"])
      expect(screen.getByTestId(`verification-${item}`)).toBeTruthy();
    // The photo and the document are needed: a photo the shop had isn't the one asked for.
    await send();
    expect(screen.getByText(tp("attach.errors.photoMissing"))).toBeTruthy();
    expect(screen.getByText(tp("attach.errors.documentMissing"))).toBeTruthy();
    expect(writes()).toEqual([]);
    nextPhoto();
    await press("verification-photo-gallery");
    nextDocument({ name: "bail.pdf" });
    await press("verification-document-branch_document-add");
    await send();
    await settle(5_000);
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    expect(sent("PATCH", BRANCH)[0]?.body).toEqual({ photo_upload_ids: ["upl_1"] });
    expect(sent("POST", CHECK)[0]?.body).toEqual({ document_upload_ids: ["upl_2"] });
  });

  test("only what's asked shows, and what was found right as it is goes again", async () => {
    await atAdded(asking("branch_address"));
    for (const item of ["zone", "hours", "photo", "document-branch_document"])
      expect(screen.queryByTestId(`verification-${item}`)).toBeNull();
    await send();
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    expect(writes()).toEqual([`POST ${CHECK}`]);
  });

  test("what else is missing, said by the server, is offered too", async () => {
    await atAdded(asking("branch_address"), undefined, undefined, () => {
      place().photos = [];
    });
    await send();
    expect(await screen.findByText(tp("resend.errors.incomplete"))).toBeTruthy();
    nextPhoto();
    await press("verification-photo-gallery");
    await send();
    await settle(5_000);
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
  });

  test("asked again since for something else: shown and said, and nothing goes before it's answered", async () => {
    await atAdded(asking("branch_address"));
    place().check = { ...asking("branch_hours"), version: 3 };
    await send();
    expect(await screen.findByText(tp("resend.errors.askedAgain"))).toBeTruthy();
    expect(screen.getByTestId("verification-hours")).toBeTruthy();
    expect(screen.queryByTestId("verification-address")).toBeNull();
    expect(writes()).toEqual([]);
    await send();
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
  });

  test("a later request is another send: the key kept from a lost answer isn't used for it (T54)", async () => {
    await atAdded(asking("branch_address"));
    // It got there, its answer didn't, and Studio has asked again before the phone read anything.
    reply(`POST ${CHECK}`, (next) => {
      next();
      place().check = { ...asking("branch_address"), version: 3 };
      return Promise.reject(new TypeError("Network request failed"));
    });
    await send();
    expect(await screen.findByTestId("verification-stopped")).toBeTruthy();
    await send();
    expect(await screen.findByText(tp("resend.errors.askedAgain"))).toBeTruthy();
    await send();
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    const [one, two] = sent("POST", CHECK);
    expect(two?.key).toBeTruthy();
    expect(two?.key).not.toBe(one?.key);
    expect(two?.body).toEqual(one?.body);
  });

  test("a photo picked for a request that has changed since doesn't go: the page no longer shows it", async () => {
    await atAdded(asking("branch_photo"));
    nextPhoto();
    await press("verification-photo-gallery");
    place().check = { ...asking("branch_hours"), version: 3 };
    await send();
    expect(await screen.findByText(tp("resend.errors.askedAgain"))).toBeTruthy();
    expect(screen.queryByTestId("verification-photo")).toBeNull();
    await send();
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    expect(writes()).toEqual([`POST ${CHECK}`]);
    expect(place().photos).toEqual([photoNow]);
  });

  test("another photo put there from another phone: said before the one picked here replaces it", async () => {
    await atAdded(asking("branch_photo"));
    nextPhoto();
    await press("verification-photo-gallery");
    Object.assign(place(), { photos: [{ ...photoNow, id: "pho_9" }], version: 2 });
    await send();
    expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
    expect(writes()).toEqual([]);
    await send();
    await settle(5_000);
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    expect(place().photos).toMatchObject([{ id: "upl_1" }]);
  });

  test("its photo's answer lost: the retry finds it there, says nothing changed, and sends it", async () => {
    await atAdded(asking("branch_photo"));
    nextPhoto();
    await press("verification-photo-gallery");
    reply(`PATCH ${BRANCH}`, (next) => {
      next();
      return Promise.reject(new TypeError("Network request failed"));
    });
    await send();
    await settle(5_000);
    expect(await screen.findByTestId("verification-stopped")).toBeTruthy();
    await send();
    await settle(5_000);
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    expect(screen.queryByText(tp("resend.errors.conflict"))).toBeNull();
    expect(place().photos).toMatchObject([{ id: "upl_1" }]);
  });

  test("its zone changed on another phone: only it is shown again, and the address typed stays", async () => {
    await atAdded(asking("branch_address", "branch_zone"), undefined, undefined, () => {
      world.openZones = [gounghin, pissy, patteDoie];
    });
    await act(() => fireEvent.changeText(screen.getByTestId("verification-address"), "Rue 12.34"));
    await press("verification-zone");
    await press(`verification-zone-${gounghin.id}`);
    place().ref.zone = patteDoie;
    place().version += 1;
    await send();
    expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
    expect(valueOf("verification-address")).toBe("Rue 12.34");
    expect(screen.getByTestId("verification-zone")).toHaveTextContent(new RegExp(patteDoie.name));
    expect(writes()).toEqual([]);
  });

  test("changed between the read and the write: refused by the server, said, and read again", async () => {
    await atAdded(asking("branch_address"));
    await act(() => fireEvent.changeText(screen.getByTestId("verification-address"), "Rue 12.34"));
    reply(`PATCH ${BRANCH}`, () => {
      Object.assign(place(), { address: "Avenue Kwame-Nkrumah", version: 2 });
      return Promise.resolve(refusal(409, "VERSION_CONFLICT", { current_version: 2 }));
    });
    await send();
    expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
    await settle();
    expect(queryClient.getQueryData(["branch", ADDED])).toMatchObject({ data: { version: 2 } });
    expect(sent("POST", CHECK)).toHaveLength(0);
  });

  test("a document still being checked: said on its card, which keeps it", async () => {
    await atAdded(asking("branch_document"));
    nextDocument({ name: "bail.pdf" });
    await press("verification-document-branch_document-add");
    expect(screen.getByTestId("verification-document-branch_document-line")).toHaveTextContent(
      tp("attach.documentReady"),
    );
    reply(`POST ${CHECK}`, refusal(409, "MEDIA_NOT_READY", { param: "document_upload_ids.0" }));
    await send();
    await settle(5_000);
    expect(await screen.findByText(tp("attach.errors.slow"))).toBeTruthy();
    await send();
    await settle(5_000);
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
  });

  test("its address changed on another phone: shown as it is now, and said first", async () => {
    await atAdded(asking("branch_address"));
    await act(() => fireEvent.changeText(screen.getByTestId("verification-address"), "Rue 12.34"));
    Object.assign(place(), { address: "Avenue Kwame-Nkrumah", version: 2 });
    await send();
    expect(await screen.findByText(tp("resend.errors.conflict"))).toBeTruthy();
    expect(valueOf("verification-address")).toBe("Avenue Kwame-Nkrumah");
    expect(writes()).toEqual([]);
  });

  test("a phone number in the address is refused on it (T13), and nothing is sent", async () => {
    await atAdded(asking("branch_address"));
    await act(() => fireEvent.changeText(screen.getByTestId("verification-address"), "Appelez le 70 11 22 33"));
    reply(`PATCH ${BRANCH}`, refusal(422, "INVALID_REQUEST", { param: "address" }));
    await send();
    expect(await screen.findByText(tp("register.errors.noNumber"))).toBeTruthy();
    expect(sent("POST", CHECK)).toHaveLength(0);
  });

  test("a document the server doesn't know: said on its card, to pick again", async () => {
    await atAdded(asking("branch_document"));
    nextDocument({ name: "bail.pdf" });
    await press("verification-document-branch_document-add");
    reply(`POST ${CHECK}`, refusal(404, "NOT_FOUND", { param: "document_upload_ids" }));
    await send();
    await settle(5_000);
    expect(await screen.findByText(tp("attach.errors.again"))).toBeTruthy();
    expect(screen.queryByText(tp("register.errors.gone"))).toBeNull();
  });

  test.each([
    ["another branch chosen", () => switchTo(FIRST)],
    [
      "signed out",
      async () => {
        const tokens = await appTokens.read();
        await act(async () => {
          if (tokens) await appTokens.ended(tokens);
        });
      },
    ],
  ] as const)("%s while its photo goes up: nothing more goes for it (T20)", async (_, leave) => {
    await atAdded(asking("branch_photo"));
    nextPhoto();
    await press("verification-photo-gallery");
    const sending = held();
    reply("POST /v1/uploads", sending.reply);
    await send();
    await leave();
    await sending.release();
    await settle(5_000);
    expect(writes().filter((one) => !one.includes("/upload"))).toEqual([]);
    expect(place().check?.state).toBe("needs_information");
    expect(place().photos).toEqual([photoNow]);
  });

  test("another branch chosen before anything is written: nothing goes for it (T20)", async () => {
    await atAdded(asking("branch_address"));
    await act(() => fireEvent.changeText(screen.getByTestId("verification-address"), "Rue 12.34"));
    const reading = held();
    reply(`GET ${BUSINESS}`, reading.reply);
    await send();
    await switchTo(FIRST);
    await reading.release();
    await settle();
    expect(writes()).toEqual([]);
    expect(place().address).toBe("Adresse · Pissy");
  });

  test("another branch chosen while its address is written: its document doesn't go up (T20)", async () => {
    await atAdded(asking("branch_address", "branch_document"));
    await act(() => fireEvent.changeText(screen.getByTestId("verification-address"), "Rue 12.34"));
    nextDocument({ name: "bail.pdf" });
    await press("verification-document-branch_document-add");
    const writing = held();
    reply(`PATCH ${BRANCH}`, writing.reply);
    await send();
    await switchTo(FIRST);
    await writing.release();
    await settle(5_000);
    expect(writes()).toEqual([`PATCH ${BRANCH}`]);
  });

  test("another branch chosen while its document goes up: it isn't sent (T20)", async () => {
    await atAdded(asking("branch_document"));
    nextDocument({ name: "bail.pdf" });
    await press("verification-document-branch_document-add");
    const sending = held();
    reply("POST /v1/uploads", sending.reply);
    await send();
    await switchTo(FIRST);
    await sending.release();
    await settle(5_000);
    expect(sent("POST", CHECK)).toHaveLength(0);
    expect(place().check?.state).toBe("needs_information");
  });

  test("two shops to answer for: what's typed or picked for one never goes for the other (T20)", async () => {
    business(asking("branch_address", "branch_document"));
    const third = "brn_mer_1_3";
    shop().branches.push({ ...place().ref, id: third, zone: patteDoie });
    world.openZones = [gounghin, pissy, patteDoie];
    world.branches.set(third, {
      ...place(),
      ref: { ...place().ref, id: third, zone: patteDoie },
      address: "Adresse · Patte d’Oie",
      check: asking("branch_address", "branch_document"),
    });
    const access = world.pro.branches.find((one) => one.branch.id === ADDED);
    if (access) world.pro.branches.push({ ...access, branch: { ...access.branch, id: third, zone: patteDoie } });
    await open();
    await switchTo(ADDED);
    await settle();
    await act(() => fireEvent.changeText(screen.getByTestId("verification-address"), "Rue 12.34"));
    const bail = nextDocument({ name: "bail.pdf" });
    await press("verification-document-branch_document-add");
    await switchTo(third);
    await settle();
    expect(valueOf("verification-address")).toBe("Adresse · Patte d’Oie");
    expect(filesLeft()).not.toContain(bail);
    await send();
    expect(screen.getByText(tp("attach.errors.documentMissing"))).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  test("the page closed with the picker still open: what's chosen after is deleted from the phone (T14)", async () => {
    await atAdded(asking("branch_document"));
    const bail = nextDocument({ name: "bail.pdf" });
    let choose: (one: unknown) => void = () => undefined;
    DocumentPicker.getDocumentAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          choose = resolve;
        }),
    );
    await press("verification-document-branch_document-add");
    place().check = { state: "submitted", requested_items: [], submitted_at: SERVER_TIME, version: 2 };
    await act(() => queryClient.refetchQueries({ queryKey: ["merchant", "mer_1"], exact: true }));
    expect(screen.getByTestId("address-check-submitted")).toBeTruthy();
    await act(() => {
      choose(DocumentPicker.__queue.shift());
    });
    await settle();
    expect(filesLeft()).not.toContain(bail);
  });
});

test("refusée: Studio's reason, and adding the shop again; nothing to send", async () => {
  await atAdded({ ...asking(), state: "rejected" });
  expect(screen.getByTestId("address-check-rejected")).toBeTruthy();
  expect(within(screen.getByTestId("address-check-status")).getByText(REASON)).toBeTruthy();
  expect(screen.getByTestId("address-check-meanwhile")).toHaveTextContent(tp("addressCheck.again"));
  expect(screen.queryByTestId("verification-resend")).toBeNull();
  expect(screen.queryByTestId("shop-way-products")).toBeNull();
  await press("shop-way-add-branch");
  expect((screen as unknown as { getPathname(): string }).getPathname()).toBe("/pro/boutique/ajouter");
});

describe("which page Boutique shows", () => {
  test("approved, the shop is the business's like the others", async () => {
    await atAdded({ ...asking(), state: "approved" });
    expect(screen.getByTestId("shop-menu")).toBeTruthy();
  });

  test("a shop the business's file covers shows the business's page, whatever another one waits for", async () => {
    business(TO_SEND);
    await open();
    expect(screen.getByTestId("shop-menu")).toBeTruthy();
  });

  test("the business's file waits for an answer too: said with the branch it's given from", async () => {
    await atAdded(TO_SEND, "needs_information", ["business_name"]);
    expect(screen.getByTestId("address-check-to_send")).toBeTruthy();
    expect(screen.getByTestId("address-check-file")).toHaveTextContent(
      tp("addressCheck.fileAsked", { branch: "Maison Awa · Gounghin" }),
    );
    await switchTo(FIRST);
    expect(await screen.findByTestId("verification-needs_information")).toBeTruthy();
  });

  test.each([
    ["a photo", "branch_photo"],
    ["a document", "branch_document"],
    ["an address", "branch_address"],
    ["a zone", "branch_zone"],
    ["the hours", "branch_hours"],
  ])("approved by its own check, and the file asks for %s: it's answered from a shop of the file", async (_, item) => {
    await atAdded({ ...asking(), state: "approved" }, "needs_information", ["business_name", item]);
    expect(screen.getByTestId("verification-needs_information")).toBeTruthy();
    expect(screen.getByTestId("verification-answered-at")).toHaveTextContent(
      tp("addressCheck.answerAt", { branch: "Maison Awa · Gounghin" }),
    );
    // Nothing to fill in or send here, and its own pages stay open.
    for (const id of ["resend", "name", "photo", "address", "zone", "hours", "document-branch_document"])
      expect(screen.queryByTestId(`verification-${id}`)).toBeNull();
    expect(screen.getByTestId("shop-way-products")).toBeTruthy();
    await switchTo(FIRST);
    expect(await screen.findByTestId("verification-resend")).toBeTruthy();
    expect(screen.queryByTestId("verification-answered-at")).toBeNull();
  });

  test("approved by its own check, and the file asks only about the business: answered from here too", async () => {
    await atAdded({ ...asking(), state: "approved" }, "needs_information", ["business_name"]);
    await act(() => fireEvent.changeText(screen.getByTestId("verification-name"), "Maison Awa Mode"));
    await send();
    expect(await screen.findByTestId("verification-submitted")).toBeTruthy();
    expect(shop().business_name).toBe("Maison Awa Mode");
    expect(writes().some((one) => one.includes("/branches/"))).toBe(false);
  });

  test("what's typed for the business's file stays while an added shop is looked at", async () => {
    business(TO_SEND, "needs_information", ["business_name"]);
    await open();
    await act(() => fireEvent.changeText(screen.getByTestId("verification-name"), "Maison Awa Mode"));
    await switchTo(ADDED);
    expect(await screen.findByTestId("address-check-to_send")).toBeTruthy();
    await switchTo(FIRST);
    await settle();
    expect(valueOf("verification-name")).toBe("Maison Awa Mode");
  });

  test("the shop named for the file is one it covers, whatever the order", async () => {
    business(TO_SEND, "needs_information", ["business_name"]);
    shop().branches.reverse();
    await open();
    await switchTo(ADDED);
    await settle();
    expect(screen.getByTestId("address-check-file")).toHaveTextContent(/Gounghin/);
  });

  test("the business refused: its own page, since nothing can be sent for a shop of it", async () => {
    await atAdded(TO_SEND, "rejected");
    expect(screen.getByTestId("verification-rejected")).toBeTruthy();
  });

  test("the business's copy is from before the shop was added: read again, never shown as approved", async () => {
    business(null);
    const { branches } = shop();
    shop().branches = branches.slice(0, 1);
    await open();
    expect(screen.getByTestId("shop-menu")).toBeTruthy();
    const reading = held();
    reply(`GET ${BUSINESS}`, reading.reply);
    shop().branches = branches;
    place().check = TO_SEND;
    await switchTo(ADDED);
    expect(screen.queryByTestId("shop-menu")).toBeNull();
    await reading.release();
    expect(await screen.findByTestId("address-check-to_send")).toBeTruthy();
  });

  test("that copy, offline: said as offline, and read once the network is back", async () => {
    business(null);
    const { branches } = shop();
    shop().branches = branches.slice(0, 1);
    await open();
    shop().branches = branches;
    place().check = TO_SEND;
    await act(() => {
      onlineManager.setOnline(false);
    });
    await switchTo(ADDED);
    await settle();
    expect(screen.getByTestId("pro-shop-waiting")).toBeTruthy();
    expect(screen.queryByTestId("shop-menu")).toBeNull();
    expect(screen.getByText(tp("stopped.offlineTitle"))).toBeTruthy();
    await act(() => {
      onlineManager.setOnline(true);
    });
    await settle();
    expect(screen.getByTestId("address-check-to_send")).toBeTruthy();
  });
});

describe("whoever works there is told while it isn't verified", () => {
  const asStaff = (role: string) => {
    world.pro.branches = [{ branch: place().ref, roles: [role], capabilities: ROLE_CAPABILITIES[role] ?? [] }];
  };
  test.each(["manager", "sales_clerk", "cashier", "finance"])(
    "a %s, on Boutique, without what Studio asks",
    async (role) => {
      business(asking("branch_photo"));
      asStaff(role);
      await open();
      const card = within(await screen.findByTestId("shop-unchecked"));
      expect(card.getByText(tp("addressCheck.role.title"))).toBeTruthy();
      expect(screen.queryByText(REASON)).toBeNull();
      expect(sent("GET", BUSINESS)).toHaveLength(0);
    },
  );

  test.each([
    ["approved", { ...asking(), state: "approved" as const }],
    ["covered by the business's file", null],
  ])("nothing once it's %s", async (_, check) => {
    business(check);
    asStaff("manager");
    await open();
    expect(screen.getByTestId("shop-menu")).toBeTruthy();
    expect(screen.queryByTestId("shop-unchecked")).toBeNull();
  });

  test("the owner who changes to it is on its check at once", async () => {
    business(TO_SEND);
    await open();
    await act(() => {
      navigation.push("/pro/boutique/changer");
    });
    await press(`switch-branch-${ADDED}`);
    await press("switch-open");
    await settle();
    expect(await screen.findByTestId("address-check-to_send")).toBeTruthy();
    // Boutique itself, never a second one over it.
    expect(screen.getAllByTestId("address-check-to_send", { includeHiddenElements: true })).toHaveLength(1);
  });

  test.each([
    ["rejected", false],
    ["submitted", true],
  ] as const)("a manager at a shop %s: something to add there or not", async (state, adds) => {
    business({ ...asking(), state });
    asStaff("manager");
    await open();
    expect(await screen.findByTestId("shop-unchecked")).toBeTruthy();
    expect(screen.queryByTestId("shop-add-product") !== null).toBe(adds);
    expect(screen.getByTestId("shop-way-products")).toBeTruthy();
  });

  test("a shop that was refused is said refused, not « pas encore vérifiée »", async () => {
    business({ ...asking(), state: "rejected" });
    asStaff("cashier");
    await open();
    const card = within(await screen.findByTestId("shop-unchecked"));
    expect(card.getByText(tp("addressCheck.title.rejected"))).toBeTruthy();
    expect(card.getByText(tp("addressCheck.role.refused"))).toBeTruthy();
    expect(screen.queryByText(REASON)).toBeNull();
  });

  test("what's kept of the branch on their phone: never more than its page shows", async () => {
    business(asking("branch_photo"));
    asStaff("cashier");
    reply(`GET ${BRANCH}`, (next) =>
      next()
        .json()
        .then(
          (body: object) =>
            new Response(JSON.stringify({ ...body, reason: REASON, requested_items: ["branch_photo"] }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            }),
        ),
    );
    await open();
    expect(await screen.findByTestId("shop-unchecked")).toBeTruthy();
    const kept = queryClient.getQueryData<{ data: object }>(["branch", ADDED]);
    expect(Object.keys(kept?.data ?? {}).sort()).toEqual(
      ["address", "check_state", "hours", "id", "locality", "merchant_id", "name", "photos", "version", "zone"].sort(),
    );
    expect(JSON.stringify(kept)).not.toContain(photoNow.url);
  });
});

describe("Accueil", () => {
  test.each([
    ["to_send", TO_SEND],
    ["needs_information", asking("branch_photo")],
  ] as const)("the owner's turn (%s) is the first line, and opens Boutique", async (state, check) => {
    business(check);
    await open();
    await switchTo(ADDED);
    await act(() => {
      navigation.navigate("/pro/accueil");
    });
    await settle();
    expect(screen.getByTestId("pro-home-check")).toHaveTextContent(tp(`addressCheck.todo.${state}`));
    expect(screen.queryByTestId("pro-home-none")).toBeNull();
    await press("pro-home-check");
    expect(screen.getByTestId(`address-check-${state}`)).toBeTruthy();
  });

  test("sent, the line goes", async () => {
    await atAdded(TO_SEND);
    await act(() => {
      navigation.navigate("/pro/accueil");
    });
    expect(screen.getByTestId("pro-home-check")).toBeTruthy();
    await press("pro-home-check");
    await send();
    expect(await screen.findByTestId("address-check-submitted")).toBeTruthy();
    await act(() => {
      navigation.navigate("/pro/accueil");
    });
    expect(screen.queryByTestId("pro-home-check")).toBeNull();
  });

  test("a manager of both shops: no line, and the business isn't read (T9)", async () => {
    business(TO_SEND);
    world.pro.branches = shop().branches.map((branch) => ({
      branch,
      roles: ["manager"],
      capabilities: ROLE_CAPABILITIES["manager"] ?? [],
    }));
    await open();
    await switchTo(ADDED);
    await act(() => {
      navigation.navigate("/pro/accueil");
    });
    await settle();
    expect(screen.getByTestId("pro-home")).toBeTruthy();
    expect(screen.queryByTestId("pro-home-check")).toBeNull();
    expect(sent("GET", BUSINESS)).toHaveLength(0);
  });

  test.each([
    ["Studio's turn", { ...asking(), state: "submitted" as const }, "approved"],
    ["the business refused, which can't send it", TO_SEND, "rejected"],
  ])("%s: no line", async (_, check, file) => {
    business(check, file);
    await open();
    await switchTo(ADDED);
    await act(() => {
      navigation.navigate("/pro/accueil");
    });
    await settle();
    expect(screen.queryByTestId("pro-home-check")).toBeNull();
  });
});

test("a business with one shop reads nothing more on Accueil", async () => {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
  addMerchant("Maison Awa", [gounghin], "approved");
  await open("/pro/accueil");
  expect(screen.getByTestId("pro-home")).toBeTruthy();
  expect(sent("GET", BUSINESS)).toHaveLength(0);
});

test("a shop just added opens on its check", async () => {
  business(null);
  shop().branches = shop().branches.slice(0, 1);
  world.pro.branches = world.pro.branches.slice(0, 1);
  await open();
  await press("shop-way-add-branch");
  await settle();
  await act(() => fireEvent.changeText(screen.getByTestId("register-address"), "Rue 12.34"));
  await press("register-zone");
  await press(`register-zone-${pissy.id}`);
  await press("register-add-branch");
  await settle(3_000);
  expect(await screen.findByTestId("address-check-to_send")).toBeTruthy();
  expect(valueOf("verification-address")).toBe("Rue 12.34");
  await waitFor(() => {
    expect(screen.queryByTestId("shop-menu")).toBeNull();
  });
});

describe("Changer de boutique", () => {
  const lines = async () => {
    await act(() => {
      navigation.push("/pro/boutique/changer");
    });
    return screen
      .getAllByTestId(/^switch-branch-/)
      .map((row) => (row.props as { accessibilityLabel: string }).accessibilityLabel);
  };

  test("a refused shop and the same one added again are told apart, never why", async () => {
    business({ ...asking(), state: "rejected" });
    const first = place();
    const again = "brn_again";
    world.branches.set(again, {
      ...first,
      ref: { ...first.ref, id: again },
      check: { ...asking(), state: "submitted" },
    });
    const access = world.pro.branches.find((one) => one.branch.id === ADDED);
    if (!access) throw new Error("no access");
    world.pro.branches.push({ ...access, branch: { ...access.branch, id: again } });
    await open();
    const role = tp("roles.owner");
    const said = await lines();
    expect(said.filter((one) => one.includes(tp("branches.roleRefused", { role })))).toHaveLength(1);
    expect(said.filter((one) => one.includes(tp("branches.roleWaiting", { role })))).toHaveLength(1);
    expect(screen.queryByText(REASON)).toBeNull();
  });

  test("an approved shop, and one judged with the business's file, say nothing more than the role", async () => {
    business({ ...asking(), state: "approved" });
    await open();
    for (const one of await lines()) expect(one).toContain(tp("branches.role", { role: tp("roles.owner") }));
    expect(screen.queryByText(tp("branches.roleWaiting", { role: tp("roles.owner") }))).toBeNull();
  });
});
