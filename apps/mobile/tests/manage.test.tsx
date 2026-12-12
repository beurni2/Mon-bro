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
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import {
  app,
  ben,
  installFakeApi,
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
  expect(screen.getByTestId("request-version").props.children).toBe(tb("mine.version", { revision: "2" }));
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

test("offline nothing goes; after a try with no answer, offline it stays Action non confirmée", async () => {
  signIn();
  published();
  await open("/recherches/int_1");
  await screen.findByTestId("manage-commands");
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.press(screen.getByTestId("manage-extend"));
  expect(await screen.findByTestId("manage-offline")).toBeTruthy();
  expect(renewals()).toHaveLength(0);

  await act(() => {
    onlineManager.setOnline(true);
  });
  await settle();
  reply("POST /v1/intents/int_1/renewal", () => Promise.reject(new TypeError("Network request failed")));
  await fireEvent.press(screen.getByTestId("manage-extend"));
  await settle();
  expect(await screen.findByTestId("manage-lost")).toBeTruthy();
  await act(() => {
    onlineManager.setOnline(false);
  });
  await fireEvent.press(screen.getByTestId("manage-retry"));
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
