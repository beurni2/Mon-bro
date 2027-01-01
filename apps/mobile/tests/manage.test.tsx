// B08's commands, as a buyer uses them (docs/plans/stage-2-app-requests.md, part 4e), over Expo
// Router's testing library and the fake API in tests/fake-api.ts:
// - an active request extends ("Prolonger ma recherche"), closes after a question ("Fermer ma
//   recherche"), and takes zones on its own screen ("Ajouter des zones à cette recherche"); an expired
//   one reopens ("Rouvrir ma recherche"); a fulfilled one reopens for another article after a
//   question, then F25 says so; a reserved, closed or removed one offers none;
// - each command under its key with `If-Match` (T54): a second press sends nothing, a try whose answer
//   was lost sends the same key again and is applied once, offline nothing goes; a request changed
//   meanwhile is read again and said, never written over;
// - zones added go alone, with no key and the version read; Mes zones never change (T17); a lost
//   answer then VERSION_CONFLICT reads the request again to say whether they were added.
import { formatDateTime } from "@monbro/domain/format";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, testRouter, within } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import type { IntentBody } from "../src/api/shapes.ts";
import { keys } from "../src/api/keys.ts";
import { tb } from "../src/copy/index.ts";
import { keepAnswer } from "../src/requests/ManageFlow.tsx";
import {
  app,
  ben,
  installFakeApi,
  json,
  ouaga2000,
  patteDoie,
  pressBack,
  published,
  removeFakeApi,
  reply,
  sent,
  SERVER_TIME,
  session,
  world,
  ZONES,
} from "./fake-api.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

// Each command its own key, as on a phone.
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

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(400);
  });

async function open(url: string) {
  await renderRouter(app, { initialUrl: url });
  await settle();
}

/** The server does it, and its answer is lost on the way back. */
const lostAfterDone = (next: () => Response) => {
  next();
  return Promise.reject(new TypeError("Network request failed"));
};

/** The state's badge says this. */
const stateIs = (key: "active" | "closed" | "expired" | "reserved") =>
  within(screen.getByTestId("request-state")).getByText(tb(`mine.states.${key}`));
const renewals = () => sent("POST", "/v1/intents/int_1/renewal");
const closures = () => sent("POST", "/v1/intents/int_1/closure");
const edits = () => sent("PATCH", "/v1/intents/int_1");
const reads = () => sent("GET", "/v1/intents/int_1").length;

test("an active request: Prolonger ma recherche extends it under its key and version, once", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  expect(await screen.findByTestId("manage-commands")).toBeTruthy();
  expect(screen.getByTestId("manage-zones")).toBeTruthy();
  expect(screen.getByTestId("manage-close")).toBeTruthy();
  expect(screen.queryByTestId("manage-reopen")).toBeNull();
  // Two quick presses: one command.
  const extend = screen.getByTestId("manage-extend");
  await act(async () => {
    void fireEvent.press(extend);
    void fireEvent.press(extend);
    await Promise.resolve();
  });
  await settle();
  expect(renewals()).toHaveLength(1);
  expect(renewals()[0]?.ifMatch).toBe('"1"');
  expect(renewals()[0]?.key).toEqual(expect.any(String));
  expect(await screen.findByTestId("manage-extended")).toBeTruthy();
  // Seven days from the server's time, as the answer says (T1).
  expect(world.intents[0]?.expires_at).toBe("2026-12-16T08:00:00.000Z");
  expect(String(screen.getByTestId("request-expires").props.accessibilityLabel)).toMatch(/16\sdécembre/u);
  expect(screen.getByTestId("manage-commands")).toBeTruthy();
});

test("a request sent to a category's shops says so in each of its commands, never that they registered the product (ADR-094)", async () => {
  signIn();
  published({ category: { id: "cat_electronique", name: "Électronique" } });
  const rayon = /du rayon Électronique/u;
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-extend"));
  await settle();
  expect(screen.getByTestId("manage-extended")).toHaveTextContent(rayon);
  await fireEvent.press(screen.getByTestId("manage-zones"));
  await settle();
  const form = screen.getByTestId("manage-zones-form");
  expect(within(form).getByText(rayon)).toBeTruthy();
  expect(within(form).queryByText(/enregistré un produit/u)).toBeNull();
  await fireEvent.press(screen.getByTestId(`publish-zone-${ouaga2000.id}`));
  await fireEvent.press(screen.getByTestId("manage-zones-send"));
  await settle();
  expect(screen.getByTestId("manage-zones-added")).toHaveTextContent(rayon);
});

test("nobody of its category now, and opened again for another article: the category's shops are named (ADR-094)", async () => {
  signIn();
  const category = { id: "cat_electronique", name: "Électronique" };
  const rayon = /du rayon Électronique/u;
  published({ category, expires_at: "2026-12-09T07:00:00.000Z" });
  published({ id: "int_2", category, state: "fulfilled", offers_received: 2 });
  world.eligible = 0;
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-reopen"));
  await settle();
  expect(screen.getByTestId("manage-noneNow")).toHaveTextContent(rayon);
  world.eligible = 2;
  await fireEvent.press(screen.getByTestId("manage-reopen"));
  await settle();
  expect(screen.getByTestId("manage-reopened")).toHaveTextContent(rayon);
  await screen.unmount();
  await open("/recherches/int_2");
  await fireEvent.press(await screen.findByTestId("manage-reopen"));
  expect(await screen.findByTestId("manage-ask-body")).toHaveTextContent(rayon);
});

test("Fermer ma recherche asks first; Garder ma recherche and Back keep it; confirmed, it closes", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-close"));
  expect(await screen.findByTestId("manage-ask-close")).toBeTruthy();
  expect(screen.getByText(tb("manage.closeTitle"))).toBeTruthy();
  expect(screen.getByText(tb("manage.closeNote"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("manage-keep"));
  expect(await screen.findByTestId("manage-commands")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("manage-close"));
  expect(await screen.findByTestId("manage-ask-close")).toBeTruthy();
  // Android's Back closes the question, not the request.
  expect(await pressBack()).toBe(true);
  expect(await screen.findByTestId("manage-commands")).toBeTruthy();
  expect(closures()).toHaveLength(0);

  await fireEvent.press(screen.getByTestId("manage-close"));
  await fireEvent.press(await screen.findByTestId("manage-confirm"));
  await settle();
  expect(closures()).toHaveLength(1);
  expect(closures()[0]?.ifMatch).toBe('"1"');
  expect(await screen.findByTestId("request-closed")).toBeTruthy();
  expect(stateIs("closed")).toBeTruthy();
  expect(screen.queryByTestId("manage-commands")).toBeNull();
  expect(screen.queryByTestId("manage-reopen")).toBeNull();
});

test("an expired request: Rouvrir ma recherche at the foot opens it again for seven days", async () => {
  signIn();
  published({ expires_at: "2026-12-09T07:00:00.000Z" });
  await open("/recherches/int_1");
  expect(await screen.findByTestId("request-expired")).toBeTruthy();
  expect(screen.getByText(tb("manage.reopen"))).toBeTruthy();
  expect(screen.queryByTestId("manage-commands")).toBeNull();
  await fireEvent.press(screen.getByTestId("manage-reopen"));
  await settle();
  expect(renewals()).toHaveLength(1);
  expect(await screen.findByTestId("manage-reopened")).toBeTruthy();
  expect(stateIs("active")).toBeTruthy();
  expect(screen.getByTestId("request-expires")).toBeTruthy();
  expect(screen.queryByTestId("manage-reopen")).toBeNull();
  expect(screen.getByTestId("manage-commands")).toBeTruthy();
});

test("a fulfilled request: Rouvrir pour un autre article asks, then F25 says it opened again", async () => {
  signIn();
  published({ state: "fulfilled", offers_received: 2 });
  await open("/recherches/int_1");
  expect(await screen.findByTestId("request-fulfilled")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("manage-reopen"));
  expect(await screen.findByTestId("manage-ask-reopen")).toBeTruthy();
  expect(screen.getByText(tb("manage.reopenNote"))).toBeTruthy();
  expect(renewals()).toHaveLength(0);
  await fireEvent.press(screen.getByTestId("manage-confirm"));
  await settle();
  expect(renewals()).toHaveLength(1);
  expect(await screen.findByTestId("manage-reopened-another")).toBeTruthy();
  expect(screen.getByText(tb("manage.reopenedTitle"))).toBeTruthy();
  expect(
    screen.getByText(tb("manage.reopenedAt", { date: formatDateTime(SERVER_TIME, { now: SERVER_TIME }) })),
  ).toBeTruthy();
  // A new revision: earlier offers wait for their shops (T26).
  expect(world.intents[0]?.revision).toBe(2);
  expect(screen.queryByTestId("request-offers")).toBeNull();
  expect(screen.getByTestId("manage-commands")).toBeTruthy();
});

test("a reserved, closed or removed request offers no command", async () => {
  signIn();
  published({ state: "reserved", offers_received: 1 });
  published({ state: "closed" });
  published({ state: "removed" });
  for (const id of ["int_1", "int_2", "int_3"]) {
    queryClient.clear();
    await open(`/recherches/${id}`);
    expect(await screen.findByTestId("request-state")).toBeTruthy();
    expect(screen.queryByTestId("manage-commands")).toBeNull();
    expect(screen.queryByTestId("manage-reopen")).toBeNull();
  }
});

test("the question shows the request's own product: its kind, title, brand and catalog photo (F12)", async () => {
  signIn();
  published({
    product: {
      kind: "variant",
      entry_id: "var_hisense_43",
      version: 1,
      title: "Hisense 43″ Smart TV Wi-Fi",
      brand: "Hisense",
      image: {
        id: "img_hisense_kept",
        kind: "exact",
        alt_text: "Téléviseur Hisense noir, de face",
        sizes: [160, 320, 640, 1200].map((width) => ({
          width,
          url: `https://storage.example/catalog/hisense/${String(width)}.webp`,
        })),
      },
      archived: false,
    },
  });
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-close"));
  const product = within(await screen.findByTestId("manage-ask-product"));
  expect(product.getByText(tb("compose.model"))).toBeTruthy();
  expect(product.getByText("Hisense 43″ Smart TV Wi-Fi")).toBeTruthy();
  expect(product.getByText("Hisense")).toBeTruthy();
  expect(product.getByTestId("find-photo-var_hisense_43")).toBeTruthy();
});

test("a request changed meanwhile: said, read again, and the next press goes with the new version", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  await screen.findByTestId("manage-commands");
  const before = reads();
  // Another phone changed it.
  Object.assign(world.intents[0] ?? {}, { version: 2 });
  await fireEvent.press(screen.getByTestId("manage-extend"));
  await settle();
  expect(await screen.findByTestId("manage-changed")).toBeTruthy();
  expect(reads()).toBeGreaterThan(before);
  expect(world.intents[0]?.version).toBe(2);
  await fireEvent.press(screen.getByTestId("manage-extend"));
  await settle();
  expect(renewals().map((call) => call.ifMatch)).toEqual(['"1"', '"2"']);
  // A new command: the refused one's key isn't kept.
  expect(renewals()[1]?.key).not.toBe(renewals()[0]?.key);
  expect(await screen.findByTestId("manage-extended")).toBeTruthy();
});

test("a closing that became impossible (reserved meanwhile) is said, and the question closes", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-close"));
  Object.assign(world.intents[0] ?? {}, { state: "reserved" });
  await fireEvent.press(await screen.findByTestId("manage-confirm"));
  await settle();
  expect(await screen.findByTestId("manage-changed")).toBeTruthy();
  expect(screen.queryByTestId("manage-ask-close")).toBeNull();
  expect(stateIs("reserved")).toBeTruthy();
  expect(screen.queryByTestId("manage-commands")).toBeNull();
});

test("an answer lost on the way: Action non confirmée; Réessayer sends the same key, applied once", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  reply("POST /v1/intents/int_1/renewal", lostAfterDone);
  await fireEvent.press(await screen.findByTestId("manage-extend"));
  await settle();
  expect(await screen.findByTestId("manage-lost")).toBeTruthy();
  expect(world.intents[0]?.version).toBe(2);
  await fireEvent.press(screen.getByTestId("manage-retry"));
  await settle();
  expect(renewals()).toHaveLength(2);
  expect(renewals()[1]?.key).toBe(renewals()[0]?.key);
  expect(renewals()[1]?.ifMatch).toBe('"1"');
  // The server answered the command it made: extended once.
  expect(world.intents[0]?.version).toBe(2);
  expect(await screen.findByTestId("manage-extended")).toBeTruthy();
});

test("too many tries after a try with no answer judge nothing: the next press sends that key, applied once", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  reply(
    "POST /v1/intents/int_1/renewal",
    lostAfterDone,
    json(429, { code: "RATE_LIMITED", message: "x", request_id: "r", retry_after_seconds: 42 }),
  );
  await fireEvent.press(await screen.findByTestId("manage-extend"));
  await settle();
  expect(await screen.findByTestId("manage-lost")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("manage-retry"));
  await settle();
  expect(await screen.findByTestId("manage-rateLimited")).toBeTruthy();
  // The lost try may have been applied: the wait doesn't say nothing changed.
  expect(within(screen.getByTestId("manage-rateLimited")).getByText(tb("manage.lostBody"))).toBeTruthy();
  // No « Réessayer » now: the try's own button is the way on, and no other command goes before its end
  // is known (F20).
  expect(screen.queryByTestId("manage-retry")).toBeNull();
  for (const id of ["manage-edit", "manage-zones", "manage-close"]) expect(screen.getByTestId(id)).toBeDisabled();
  expect(screen.getByTestId("manage-extend")).not.toBeDisabled();
  // Later, the same command again: the lost try's key and version, and the server answers what it did.
  await fireEvent.press(screen.getByTestId("manage-extend"));
  await settle();
  expect(renewals()).toHaveLength(3);
  expect(renewals().map((one) => one.key)).toEqual(Array(3).fill(renewals()[0]?.key));
  expect(renewals()[2]?.ifMatch).toBe('"1"');
  expect(world.intents[0]?.version).toBe(2);
  expect(await screen.findByTestId("manage-extended")).toBeTruthy();
});

test("offline nothing goes; after a try with no answer, offline it stays Action non confirmée", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  await screen.findByTestId("manage-commands");
  await act(() => {
    onlineManager.setOnline(false);
  });
  // Offline the commands wait (handoff 4's part 4 F05): nothing to press, nothing goes.
  for (const id of ["manage-edit", "manage-zones", "manage-extend", "manage-close"])
    expect(screen.getByTestId(id)).toBeDisabled();
  await fireEvent.press(screen.getByTestId("manage-extend"));
  await settle();
  expect(screen.queryByTestId("manage-offline")).toBeNull();
  expect(renewals()).toHaveLength(0);

  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  reply("POST /v1/intents/int_1/renewal", () => Promise.reject(new TypeError("Network request failed")));
  await fireEvent.press(screen.getByTestId("manage-extend"));
  await settle();
  expect(await screen.findByTestId("manage-lost")).toBeTruthy();
  // While « Réessayer » sends that try again, the other commands wait (F20), the time of the read said.
  for (const id of ["manage-edit", "manage-zones", "manage-extend", "manage-close"])
    expect(screen.getByTestId(id)).toBeDisabled();
  expect(screen.getByTestId("request-read-at")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  // Offline « Réessayer » waits too: nothing would go (F05); the stale panel alone says when it was read.
  expect(screen.getByTestId("manage-retry")).toBeDisabled();
  expect(screen.getByTestId("request-stale")).toBeTruthy();
  expect(screen.queryByTestId("request-read-at")).toBeNull();
  await fireEvent.press(screen.getByTestId("manage-retry"));
  await settle();
  expect(await screen.findByTestId("manage-lost")).toBeTruthy();
  expect(renewals()).toHaveLength(1);
});

test("no branch can answer now: Aucune boutique ne peut répondre maintenant, and nothing changed", async () => {
  signIn();
  published({ expires_at: "2026-12-09T07:00:00.000Z" });
  world.eligible = 0;
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-reopen"));
  await settle();
  expect(await screen.findByTestId("manage-noneNow")).toBeTruthy();
  expect(stateIs("expired")).toBeTruthy();
  expect(world.intents[0]?.version).toBe(1);
});

test("Ajouter des zones: the request's zones fixed, others to tick; sent alone, and the detail shows them", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-zones"));
  expect(await screen.findByTestId("manage-zones-form")).toBeTruthy();
  await settle();
  expect(screen.getByTestId("publish-default-zone_gounghin")).toBeTruthy();
  expect(screen.getByTestId("publish-default-zone_pissy")).toBeTruthy();
  expect(screen.queryByTestId("publish-zone-zone_gounghin")).toBeNull();
  expect(screen.getByTestId(`publish-zone-${ouaga2000.id}`)).toBeTruthy();
  expect(screen.queryByTestId("publish-add")).toBeNull();
  // Nothing ticked: nothing to send.
  await fireEvent.press(screen.getByTestId("manage-zones-send"));
  expect(edits()).toHaveLength(0);

  await fireEvent.press(screen.getByTestId(`publish-zone-${ouaga2000.id}`));
  await fireEvent.press(screen.getByTestId(`publish-zone-${patteDoie.id}`));
  await fireEvent.press(screen.getByTestId(`publish-zone-${patteDoie.id}`));
  await fireEvent.press(screen.getByTestId("manage-zones-send"));
  await settle();
  expect(edits()).toHaveLength(1);
  expect(edits()[0]?.body).toEqual({ extra_zone_ids: [ouaga2000.id] });
  expect(edits()[0]?.ifMatch).toBe('"1"');
  expect(edits()[0]?.key).toBeUndefined();
  expect(await screen.findByTestId("manage-zones-added")).toBeTruthy();
  expect(screen.getByText(tb("manage.zonesAddedTitle"))).toBeTruthy();
  // Mes zones never change here (T17).
  expect(world.calls.filter((call) => call.path.startsWith("/v1/me") && call.method !== "GET")).toHaveLength(0);

  await fireEvent.press(screen.getByTestId("manage-zones-done"));
  await settle();
  expect(await screen.findByTestId("manage-commands")).toBeTruthy();
  expect(within(screen.getByTestId("request-zones")).getByText(/Ouaga 2000/u)).toBeTruthy();
});

test("the request ends while its zones are being chosen: said at its last instant, and nothing goes (T1)", async () => {
  signIn();
  published({ expires_at: "2026-12-09T08:00:20.000Z" });
  await open("/recherches/int_1/zones");
  await fireEvent.press(await screen.findByTestId(`publish-zone-${ouaga2000.id}`));
  expect(screen.queryByText(tb("manage.zonesExpiredNowTitle"))).toBeNull();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(20_000);
  });
  expect(screen.getByText(tb("manage.zonesExpiredNowTitle"))).toBeTruthy();
  expect(edits()).toHaveLength(0);
});

test("zones added whose answer was lost, then the request ends: « Réessayer » still finds that they were added (T54)", async () => {
  signIn();
  const intent = published({ expires_at: "2026-12-09T08:00:20.000Z" });
  await open("/recherches/int_1/zones");
  await fireEvent.press(await screen.findByTestId(`publish-zone-${ouaga2000.id}`));
  reply(`PATCH /v1/intents/${intent.id}`, (next) => {
    next();
    return Promise.reject(new TypeError("Network request failed"));
  });
  await fireEvent.press(screen.getByTestId("manage-zones-send"));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(20_000);
  });
  expect(screen.getByTestId("manage-lost")).toBeTruthy();
  await fireEvent.press(screen.getByText(tb("find.retry")));
  await settle();
  expect(edits()).toHaveLength(2);
  expect(screen.getByTestId("manage-zones-added")).toBeTruthy();
});

test("zones added whose answer was lost: the retry's VERSION_CONFLICT reads the request, which holds them", async () => {
  signIn();
  published();
  await open("/recherches/int_1/zones");
  await fireEvent.press(await screen.findByTestId(`publish-zone-${ouaga2000.id}`));
  reply("PATCH /v1/intents/int_1", lostAfterDone);
  await fireEvent.press(screen.getByTestId("manage-zones-send"));
  await settle();
  expect(await screen.findByTestId("manage-lost")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("manage-retry"));
  await settle();
  expect(edits()).toHaveLength(2);
  expect(await screen.findByTestId("manage-zones-added")).toBeTruthy();
  expect(world.intents[0]?.zones.filter((zone) => zone.id === ouaga2000.id)).toHaveLength(1);
  expect(world.intents[0]?.version).toBe(2);
});

test("zones whose answer was lost, then too many tries: the next send still reads the request, which holds them", async () => {
  signIn();
  published();
  await open("/recherches/int_1/zones");
  await fireEvent.press(await screen.findByTestId(`publish-zone-${ouaga2000.id}`));
  reply(
    "PATCH /v1/intents/int_1",
    lostAfterDone,
    json(429, { code: "RATE_LIMITED", message: "x", request_id: "r", retry_after_seconds: 42 }),
  );
  await fireEvent.press(screen.getByTestId("manage-zones-send"));
  await settle();
  expect(await screen.findByTestId("manage-lost")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("manage-retry"));
  await settle();
  expect(await screen.findByTestId("manage-rateLimited")).toBeTruthy();
  // The lost try may have been applied: the wait doesn't say nothing changed.
  expect(within(screen.getByTestId("manage-rateLimited")).getByText(tb("manage.lostBody"))).toBeTruthy();
  await fireEvent.press(screen.getByTestId("manage-zones-send"));
  await settle();
  expect(edits()).toHaveLength(3);
  expect(await screen.findByTestId("manage-zones-added")).toBeTruthy();
  expect(world.intents[0]?.zones.filter((zone) => zone.id === ouaga2000.id)).toHaveLength(1);
  expect(world.intents[0]?.version).toBe(2);
});

test("zones on a request that expired meanwhile, or a zone that closed: said, and nothing added", async () => {
  signIn();
  published();
  await open("/recherches/int_1/zones");
  await fireEvent.press(await screen.findByTestId(`publish-zone-${ouaga2000.id}`));
  world.openZones = ZONES.filter((zone) => zone.id !== ouaga2000.id);
  await fireEvent.press(screen.getByTestId("manage-zones-send"));
  await settle();
  expect(await screen.findByTestId("manage-zoneClosed")).toBeTruthy();
  expect(world.intents[0]?.zones).toHaveLength(2);

  world.openZones = [...ZONES];
  Object.assign(world.intents[0] ?? {}, { expires_at: "2026-12-09T07:00:00.000Z" });
  await fireEvent.press(screen.getByTestId("manage-zones-send"));
  await settle();
  expect(await screen.findByTestId("manage-expired")).toBeTruthy();
  // Read again, now expired: nothing more can be sent.
  expect(screen.getByTestId("manage-zones-send").props.accessibilityState).toMatchObject({ disabled: true });
  expect(edits()).toHaveLength(2);
});

/** The request read again, as a reconnect or a return to the screen does. */
const readAgain = () =>
  act(async () => {
    await queryClient.invalidateQueries({ queryKey: keys.intent("int_1") });
    await jest.advanceTimersByTimeAsync(400);
  });
const noAnswer = () => Promise.reject(new TypeError("Network request failed"));

test("zones whose answer was lost, then too many tries: a read of the request that holds them says they were added", async () => {
  signIn();
  published();
  await open("/recherches/int_1/zones");
  await fireEvent.press(await screen.findByTestId(`publish-zone-${ouaga2000.id}`));
  reply(
    "PATCH /v1/intents/int_1",
    lostAfterDone,
    json(429, { code: "RATE_LIMITED", message: "x", request_id: "r", retry_after_seconds: 42 }),
  );
  await fireEvent.press(screen.getByTestId("manage-zones-send"));
  await settle();
  await fireEvent.press(await screen.findByTestId("manage-retry"));
  await settle();
  expect(await screen.findByTestId("manage-rateLimited")).toBeTruthy();
  await readAgain();
  expect(await screen.findByTestId("manage-zones-added")).toBeTruthy();
  expect(edits()).toHaveLength(2);
});

test("a try with no answer, the request read again unchanged: Réessayer sends the same key and version", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  reply("POST /v1/intents/int_1/renewal", noAnswer);
  await fireEvent.press(await screen.findByTestId("manage-extend"));
  await settle();
  expect(await screen.findByTestId("manage-lost")).toBeTruthy();
  await readAgain();
  expect(screen.getByTestId("manage-lost")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("manage-retry"));
  await settle();
  expect(renewals().map((call) => [call.key, call.ifMatch])).toEqual([
    [renewals()[0]?.key, '"1"'],
    [renewals()[0]?.key, '"1"'],
  ]);
  expect(world.intents[0]?.version).toBe(2);
  expect(await screen.findByTestId("manage-extended")).toBeTruthy();
});

test("a try with no answer that went through, then read again: said changed, and a press again replays it", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  reply("POST /v1/intents/int_1/renewal", lostAfterDone);
  await fireEvent.press(await screen.findByTestId("manage-extend"));
  await settle();
  expect(await screen.findByTestId("manage-lost")).toBeTruthy();
  await readAgain();
  // The read shows the request moved on: what it says now, with no Réessayer, and nothing waits.
  expect(await screen.findByTestId("manage-changed")).toBeTruthy();
  expect(screen.queryByTestId("manage-retry")).toBeNull();
  expect(screen.queryByTestId("request-read-at")).toBeNull();
  for (const id of ["manage-edit", "manage-zones", "manage-extend", "manage-close"])
    expect(screen.getByTestId(id)).not.toBeDisabled();
  await fireEvent.press(screen.getByTestId("manage-extend"));
  await settle();
  // The same command again: its key and its version, answered from the server's receipt.
  expect(renewals()[1]?.key).toBe(renewals()[0]?.key);
  expect(renewals()[1]?.ifMatch).toBe('"1"');
  expect(world.intents[0]?.version).toBe(2);
  expect(await screen.findByTestId("manage-extended")).toBeTruthy();
});

test("a try with no answer, then too many tries, then read again: said changed, as for the try alone", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  reply(
    "POST /v1/intents/int_1/renewal",
    lostAfterDone,
    json(429, { code: "RATE_LIMITED", message: "x", request_id: "r", retry_after_seconds: 42 }),
  );
  await fireEvent.press(await screen.findByTestId("manage-extend"));
  await settle();
  await fireEvent.press(await screen.findByTestId("manage-retry"));
  await settle();
  expect(await screen.findByTestId("manage-rateLimited")).toBeTruthy();
  await readAgain();
  expect(await screen.findByTestId("manage-changed")).toBeTruthy();
});

test("a close with no answer, then Garder ma recherche: still said, the request read again, no Réessayer on the detail", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-close"));
  reply("POST /v1/intents/int_1/closure", noAnswer);
  await fireEvent.press(await screen.findByTestId("manage-confirm"));
  await settle();
  expect(await screen.findByTestId("manage-lost")).toBeTruthy();
  expect(screen.getByTestId("manage-ask-close")).toBeTruthy();
  const before = reads();
  await fireEvent.press(screen.getByTestId("manage-keep"));
  await settle();
  expect(await screen.findByTestId("manage-commands")).toBeTruthy();
  expect(screen.getByTestId("manage-lost")).toBeTruthy();
  expect(screen.queryByTestId("manage-retry")).toBeNull();
  expect(reads()).toBeGreaterThan(before);
  // « Fermer ma recherche » is the way to send that try again; every other command waits for its end (F20).
  for (const id of ["manage-edit", "manage-zones", "manage-extend"]) expect(screen.getByTestId(id)).toBeDisabled();
  expect(screen.getByTestId("manage-close")).not.toBeDisabled();
  // Closing again asks again, then sends the same command.
  await fireEvent.press(screen.getByTestId("manage-close"));
  await fireEvent.press(await screen.findByTestId("manage-confirm"));
  await settle();
  expect(closures().map((call) => [call.key, call.ifMatch])).toEqual([
    [closures()[0]?.key, '"1"'],
    [closures()[0]?.key, '"1"'],
  ]);
  expect(await screen.findByTestId("request-closed")).toBeTruthy();
});

test("a question open while the request changes sends the version it asked about: refused, and said", async () => {
  signIn();
  published({ state: "fulfilled", offers_received: 2 });
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-reopen"));
  expect(await screen.findByTestId("manage-ask-reopen")).toBeTruthy();
  // Another phone reopens it, and the detail reads it again behind the question.
  Object.assign(world.intents[0] ?? {}, { state: "active", version: 2, revision: 2 });
  await readAgain();
  await fireEvent.press(screen.getByTestId("manage-confirm"));
  await settle();
  expect(renewals().map((call) => call.ifMatch)).toEqual(['"1"']);
  expect(world.intents[0]?.version).toBe(2);
  expect(await screen.findByTestId("manage-changed")).toBeTruthy();
  expect(screen.queryByTestId("manage-ask-reopen")).toBeNull();
  expect(screen.queryByTestId("manage-reopened-another")).toBeNull();
});

test("a command's answer older than the request as read leaves that read, and the time it came at, as they are (T1)", async () => {
  const intent = published();
  const client = new QueryClient();
  const key = keys.intent(intent.id);
  const version = (count: number) => ({ ...intent, version: count, server_time: SERVER_TIME }) as IntentBody;
  const read = { data: version(3), at: "2026-12-09T08:00:00.000Z" };
  client.setQueryData(key, read, { updatedAt: 1_000 });
  await keepAnswer(client, { data: version(2), at: "2026-12-09T08:00:30.000Z" });
  expect(client.getQueryState(key)).toMatchObject({ data: read, dataUpdatedAt: 1_000 });
  await keepAnswer(client, { data: version(4), at: "2026-12-09T08:01:00.000Z" });
  expect(client.getQueryData(key)).toMatchObject({ data: { version: 4 } });
  client.clear();
});

test("a read still out when a command answers can't draw the request as it was", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-close"));
  // A read answered now (the request still active) but arriving only later.
  let arrive: () => void = () => undefined;
  const late = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  reply("GET /v1/intents/int_1", (next) => {
    const asItWas = next();
    return late.then(() => asItWas);
  });
  await act(async () => {
    void queryClient.invalidateQueries({ queryKey: keys.intent("int_1") });
    await Promise.resolve();
  });
  await fireEvent.press(await screen.findByTestId("manage-confirm"));
  await settle();
  expect(await screen.findByTestId("request-closed")).toBeTruthy();
  await act(async () => {
    arrive();
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.getByTestId("request-closed")).toBeTruthy();
  expect(screen.queryByTestId("manage-commands")).toBeNull();
});

test("each result is said to a screen reader; closing a question gives focus back to its button", async () => {
  const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  signIn();
  published();
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-extend"));
  await settle();
  await screen.findByTestId("manage-extended");
  expect(announce).toHaveBeenCalledWith(`${tb("manage.extendedTitle")}. ${tb("manage.extendedBody")}`);
  await fireEvent.press(screen.getByTestId("manage-close"));
  await fireEvent.press(await screen.findByTestId("manage-keep"));
  await settle();
  expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
});

test("too many tries: the server's wait said, with nothing to press", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  reply(
    "POST /v1/intents/int_1/renewal",
    json(429, { code: "RATE_LIMITED", message: "x", request_id: "r", retry_after_seconds: 42 }),
  );
  await fireEvent.press(await screen.findByTestId("manage-extend"));
  await settle();
  expect(await screen.findByTestId("manage-rateLimited")).toBeTruthy();
  expect(screen.getByText(tb("manage.rateLimited", { time: "00:42" }))).toBeTruthy();
  expect(within(screen.getByTestId("manage-rateLimited")).getByText(tb("manage.rateLimitedBody"))).toBeTruthy();
  expect(screen.queryByTestId("manage-retry")).toBeNull();
});

test("an expired request has no room to open again: said, nothing to press (FQ173)", async () => {
  signIn();
  published({ state: "expired" });
  await open("/recherches/int_1");
  reply("POST /v1/intents/int_1/renewal", json(409, { code: "INTENT_LIMIT", message: "x", request_id: "r" }));
  await fireEvent.press(await screen.findByTestId("manage-reopen"));
  await settle();
  const said = await screen.findByTestId("manage-openLimit");
  expect(within(said).getByText(tb("manage.openLimitBody"))).toBeTruthy();
  expect(screen.getByText(tb("publish.openLimitTitle"))).toBeTruthy();
  expect(screen.queryByTestId("manage-retry")).toBeNull();
});

test("adding zones: offline nothing goes; a second press sends once; the detail shows the new count", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-zones"));
  await fireEvent.press(await screen.findByTestId(`publish-zone-${ouaga2000.id}`));
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.press(screen.getByTestId("manage-zones-send"));
  expect(await screen.findByTestId("manage-offline")).toBeTruthy();
  expect(edits()).toHaveLength(0);
  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  world.eligible = 5;
  const send = screen.getByTestId("manage-zones-send");
  await act(async () => {
    void fireEvent.press(send);
    void fireEvent.press(send);
    await Promise.resolve();
  });
  await settle();
  expect(edits()).toHaveLength(1);
  await fireEvent.press(await screen.findByTestId("manage-zones-done"));
  await settle();
  expect(await screen.findByText(tb("mine.noAnswerBody", { count: "5" }))).toBeTruthy();
});

test("zones of a request not there: « Revenir à Recherches » goes to the list, not back to the request (F06)", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  await screen.findByTestId("manage-commands");
  // Another request's zones, which this buyer can't read (T7): its top bar's back would go to the
  // request it came from.
  await act(() => {
    void testRouter.push("/recherches/int_9/zones");
  });
  await settle();
  expect(await screen.findByTestId("request-gone")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("request-gone-back"));
  await settle();
  expect(screen).toHavePathname("/recherches");
});

test("zones on a request that expired meanwhile: back on the detail, Rouvrir ma recherche", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  await fireEvent.press(await screen.findByTestId("manage-zones"));
  await fireEvent.press(await screen.findByTestId(`publish-zone-${ouaga2000.id}`));
  Object.assign(world.intents[0] ?? {}, { expires_at: "2026-12-09T07:00:00.000Z" });
  await fireEvent.press(screen.getByTestId("manage-zones-send"));
  await settle();
  expect(await screen.findByTestId("manage-expired")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(tb("manage.backAsk")));
  await settle();
  expect(await screen.findByTestId("manage-reopen")).toBeTruthy();
});
