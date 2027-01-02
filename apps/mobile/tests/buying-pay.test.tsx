// Taking part in a shop's offer from the Plan d'achat it answers (Stage 7, slice 5; B34, B16, B17; ux §09; spec §8, §29;
// docs/plans/stage-7-app-take-part.md), over Expo Router's testing library and the fake API in tests/fake-api.ts:
// - the zones that count are the buyer's own for that plan; another is asked for first, by name, with the shop's address,
//   and adding it changes that plan alone (T18);
// - nothing is paid or quoted before they said yes, and keeping their zones sends nothing;
// - the server has the last word, as it quotes and at « Payer »; what was added elsewhere meanwhile is kept (T18, T54).
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { queryClient } from "../src/api/client.ts";
import { tb } from "../src/copy/index.ts";
import { destinationOf, planPage } from "../src/nav/destination.ts";
import {
  app,
  ben,
  gounghin,
  installFakeApi,
  offered,
  ouaga2000,
  pissy,
  refusal,
  removeFakeApi,
  reply,
  sent,
  session,
  wanted,
  world,
  type FakePlan,
  type FakeWanted,
} from "./fake-api.ts";

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

beforeEach(installFakeApi);
afterEach(() => {
  onlineManager.setOnline(true);
  removeFakeApi();
});
afterAll(() => {
  queryClient.clear();
});

const settle = (ms = 400) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
async function open(url: string, zones = [gounghin]) {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = { ...ben(), zones };
  await renderRouter(app, { initialUrl: url });
  await settle();
}
async function press(testID: string) {
  await fireEvent.press(screen.getByTestId(testID));
  await settle();
}
const plain = (text: unknown) => String(text).replace(/\s+/gu, " ").trim();
const buying = (plan: { id: string }) => `/plans-d-achat/${plan.id}`;
const offer = (plan: { id: string }, from: { id: string }) => `/plans-d-offre/${plan.id}?achat=${from.id}`;
const membership = (plan: { id: string }) => `/v1/buying-plans/${plan.id}/membership`;
const puts = (plan: FakeWanted) =>
  sent("PUT", membership(plan)).map(({ ifMatch, body }) => [ifMatch, (body as { zone_ids: string[] }).zone_ids]);
const quotes = (plan: FakePlan) => sent("POST", `/v1/campaigns/${plan.id}/quotes`).map(({ body }) => body);
const lost = () => Promise.reject<Response>(new TypeError("Network request failed"));
/** In the plan for Gounghin; Boutique Issa answered from Ouaga 2000. */
function far() {
  const issa = offered({ zone: ouaga2000 });
  const tv = wanted({
    zones: [gounghin, ouaga2000, pissy],
    role: "member",
    mine: [gounghin],
    version: 2,
    offers: [issa],
  });
  return { issa, tv };
}

test("a shop in another zone of the plan: asked first, added to that plan alone, then paid for (T18)", async () => {
  const { issa, tv } = far();
  await open(buying(tv));
  await press(`proposal-${issa.id}`);
  expect(screen).toHavePathname(`/plans-d-offre/${issa.id}`);
  expect(plain(screen.getByTestId("plan-outside").props.children)).toBe(
    "Retrait à Ouaga 2000, en dehors de tes zones pour ce plan.",
  );
  const heard = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
  await press("plan-join");
  // The question is in the page, in the place of the button; nothing is sent by asking it.
  expect(screen).toHavePathname(`/plans-d-offre/${issa.id}`);
  expect(screen.queryByTestId("plan-join")).toBeNull();
  expect(screen.getByTestId("plan-zone-ask")).toHaveTextContent(
    /Ajouter Ouaga 2000 à ce plan \?.*Retrait à cette adresse : Rue du marché · En face de la pharmacie\. Tu acceptes d’y retirer le produit\. Tes autres zones ne changent pas\./u,
  );
  expect(puts(tv)).toEqual([]);
  expect(quotes(issa)).toEqual([]);
  await press("plan-zone-confirm");
  expect(puts(tv)).toEqual([['"2"', [gounghin.id, ouaga2000.id]]]);
  // Back to the same page: paying is a choice of its own.
  expect(screen).toHavePathname(`/plans-d-offre/${issa.id}`);
  expect(screen.getByTestId("plan-zone-added")).toHaveTextContent(/Ouaga 2000 ajoutée à ce plan/u);
  expect(screen.queryByTestId("plan-outside")).toBeNull();
  expect(quotes(issa)).toEqual([]);
  expect(heard.mock.calls.map(([text]) => plain(text))).toEqual([
    expect.stringMatching(/^Ajouter Ouaga 2000 à ce plan \?/u),
    "Ouaga 2000 ajoutée à ce plan",
  ]);
  // Mes zones are as they were.
  expect(world.profile.zones).toEqual([gounghin]);
  await press("plan-join");
  expect(screen).toHavePathname(`/plans-d-offre/${issa.id}/payer`);
  expect(quotes(issa)).toEqual([{ quantity: 1, buying_plan_id: tv.id }]);
  // The zone is accepted already: one box, the maximum's.
  expect(screen.queryByTestId("join-collect")).toBeNull();
  await press("join-network-net_a");
  await press("join-accept");
  await press("join-pay");
  const [paid] = sent("POST", `/v1/campaigns/${issa.id}/participations`);
  expect(paid?.body).not.toHaveProperty("accepts_pickup_outside_my_zones");
  expect(screen).toHavePathname("/paiements/pay_1");
  // Nothing of it is left on the offer once they've a place to follow.
  await press("payment-plan");
  expect(screen).toHavePathname(`/plans-d-offre/${issa.id}`);
  expect(screen.queryByTestId("plan-zone-added")).toBeNull();
});

test("« Garder mes zones » changes nothing, and nothing is sent", async () => {
  const { issa, tv } = far();
  await open(offer(issa, tv));
  await press("plan-join");
  await press("plan-zone-keep");
  expect(screen.queryByTestId("plan-zone-ask")).toBeNull();
  expect(screen.getByTestId("plan-join")).toBeTruthy();
  expect(world.calls.filter(({ method }) => method !== "GET")).toEqual([]);
});

test("a shop in their zones for the plan is taken part in at once, wherever Mes zones are (T18)", async () => {
  const issa = offered({ zone: ouaga2000 });
  const tv = wanted({ zones: [gounghin, ouaga2000], role: "member", mine: [ouaga2000], version: 2, offers: [issa] });
  await open(offer(issa, tv), [gounghin]);
  expect(screen.queryByTestId("plan-outside")).toBeNull();
  await press("plan-join");
  expect(screen).toHavePathname(`/plans-d-offre/${issa.id}/payer`);
  expect(screen.queryByTestId("join-collect")).toBeNull();
});

test.each([
  ["someone who isn't in the plan", { role: undefined, mine: undefined }],
  ["a plan that the offer doesn't answer", { offers: [] }],
  ["a zone that the plan hasn't any more", { zones: [gounghin] }],
])("%s: the offer asks about Mes zones, as anywhere else (T7, T18)", async (_, change) => {
  const { issa, tv } = far();
  for (const [key, value] of Object.entries(change))
    if (value === undefined) Reflect.deleteProperty(tv, key);
    else Object.assign(tv, { [key]: value });
  await open(offer(issa, tv));
  expect(plain(screen.getByTestId("plan-outside").props.children)).toBe(
    "Retrait à Ouaga 2000, en dehors de tes zones.",
  );
  await press("plan-join");
  expect(screen).toHavePathname(`/plans-d-offre/${issa.id}/payer`);
  expect(screen.getByTestId("join-collect")).toBeTruthy();
  expect(puts(tv)).toEqual([]);
});

test("their zones changed from another phone meanwhile: the new one is added to those (T18)", async () => {
  const { issa, tv } = far();
  await open(offer(issa, tv));
  await press("plan-join");
  Object.assign(tv, { mine: [gounghin, pissy], version: 3 });
  await press("plan-zone-confirm");
  expect(puts(tv)).toEqual([
    ['"2"', [gounghin.id, ouaga2000.id]],
    ['"3"', [gounghin.id, pissy.id, ouaga2000.id]],
  ]);
  expect(tv.mine).toEqual([gounghin, pissy, ouaga2000]);
  expect(screen.getByTestId("plan-zone-added")).toBeTruthy();
});

test("they left the plan from another phone meanwhile: nothing puts them back in", async () => {
  const { issa, tv } = far();
  await open(offer(issa, tv));
  await press("plan-join");
  delete tv.role;
  delete tv.mine;
  tv.version = 3;
  await press("plan-zone-confirm");
  expect(puts(tv)).toHaveLength(1);
  expect(tv.role).toBeUndefined();
  expect(screen.queryByTestId("plan-zone-ask")).toBeNull();
  expect(screen.queryByTestId("plan-zone-added")).toBeNull();
  expect(screen.getByTestId("plan-zone-notice")).toHaveTextContent(/Tu n’es plus dans ce Plan d’achat/u);
});

test("they leave the plan while the review is open: nothing is paid on its zones, and Mes zones count again (T18)", async () => {
  const { issa, tv } = far();
  tv.mine = [gounghin, ouaga2000];
  await open(offer(issa, tv));
  await press("plan-join");
  await press("join-network-net_a");
  await press("join-accept");
  delete tv.role;
  delete tv.mine;
  await press("join-pay");
  expect(world.payments).toEqual([]);
  expect(screen.getByTestId("join-collect")).toBeTruthy();
});

test("the conditions, when they no longer hold, lead back to the offer with the plan it answers", async () => {
  const { issa, tv } = far();
  await open(offer(issa, tv));
  await press("plan-terms");
  expect(screen).toHaveSearchParams({ id: issa.id, achat: tv.id });
  world.plans = world.plans.filter(({ id }) => id !== issa.id);
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ["plan"] });
  });
  await settle();
  expect(screen).toHavePathname(`/plans-d-offre/${issa.id}`);
  expect(screen).toHaveSearchParams({ id: issa.id, achat: tv.id });
});

test("until the plan is read, nothing is said of zones, and nobody takes part on a guess (T18)", async () => {
  const { issa, tv } = far();
  let answer = () => {};
  reply(
    `GET /v1/me/buying-plans/${tv.id}`,
    (next) =>
      new Promise((done) => {
        answer = () => {
          done(next());
        };
      }),
  );
  await open(offer(issa, tv));
  expect(screen.getByTestId("plan")).toBeTruthy();
  expect(screen.queryByTestId("plan-outside")).toBeNull();
  expect(screen.queryByTestId("plan-join")).toBeNull();
  await act(async () => {
    answer();
    await jest.advanceTimersByTimeAsync(400);
  });
  expect(screen.getByTestId("plan-outside")).toHaveTextContent(/en dehors de tes zones pour ce plan/u);
  expect(screen.getByTestId("plan-join")).toBeTruthy();
});

test("an answer that was lost: added or not, the plan says which (T54)", async () => {
  const { issa, tv } = far();
  await open(offer(issa, tv));
  await press("plan-join");
  reply(`PUT ${membership(tv)}`, lost);
  await press("plan-zone-confirm");
  expect(screen.getByTestId("plan-zone-notice")).toHaveTextContent(/Pas encore confirmé/u);
  await press("plan-join");
  reply(`PUT ${membership(tv)}`, () => {
    Object.assign(tv, { mine: [gounghin, ouaga2000], version: 3 });
    return lost();
  });
  await press("plan-zone-confirm");
  expect(screen.queryByTestId("plan-zone-notice")).toBeNull();
  expect(screen.getByTestId("plan-zone-added")).toBeTruthy();
});

test("refused, or asked to wait: said, and nothing is paid", async () => {
  const { issa, tv } = far();
  await open(offer(issa, tv));
  await press("plan-join");
  reply(`PUT ${membership(tv)}`, () => Promise.resolve(refusal(422, "ZONE_NOT_ACTIVE", { param: "zone_ids" })));
  await press("plan-zone-confirm");
  expect(screen.getByTestId("plan-zone-notice")).toHaveTextContent(/Ouaga 2000 n’a pas été ajoutée/u);
  await press("plan-join");
  expect(screen.queryByTestId("plan-zone-notice")).toBeNull();
  reply(`PUT ${membership(tv)}`, () => Promise.resolve(refusal(429, "RATE_LIMITED", { retry_after_seconds: 60 })));
  await press("plan-zone-confirm");
  expect(screen.getByTestId("plan-zone-notice")).toBeTruthy();
  // The wait holds the same press until it's over.
  await press("plan-join");
  await press("plan-zone-confirm");
  expect(puts(tv)).toHaveLength(2);
  expect(quotes(issa)).toEqual([]);
});

test("without a connection, nothing waits to be sent (T52)", async () => {
  const { issa, tv } = far();
  await open(offer(issa, tv));
  await press("plan-join");
  await act(async () => {
    onlineManager.setOnline(false);
    await jest.advanceTimersByTimeAsync(100);
  });
  expect(screen.getByTestId("plan-zone-waits")).toHaveTextContent(/quand la connexion reviendra/u);
  await press("plan-zone-confirm");
  expect(puts(tv)).toEqual([]);
});

test("a zone taken out meanwhile: the review says so, and the plan's page asks for it (T18, T33)", async () => {
  const { issa, tv } = far();
  tv.mine = [gounghin, ouaga2000];
  await open(offer(issa, tv));
  await press("plan-join");
  await press("join-network-net_a");
  await press("join-accept");
  Object.assign(tv, { mine: [gounghin], version: 3 });
  await press("join-pay");
  expect(screen.getByText(/Cette boutique n’est pas dans tes zones pour ce Plan d’achat/u)).toBeTruthy();
  expect(world.payments).toEqual([]);
  await press("join-back");
  expect(screen).toHavePathname(`/plans-d-offre/${issa.id}`);
  await press("plan-join");
  expect(screen.getByTestId("plan-zone-ask")).toBeTruthy();
});

test("back from the payment, the offer and the Plan d'achat say where it stands (T34)", async () => {
  const { issa, tv } = far();
  tv.mine = [gounghin, ouaga2000];
  await open(buying(tv));
  await press(`proposal-${issa.id}`);
  await press("plan-join");
  await press("join-network-net_a");
  await press("join-accept");
  await press("join-pay");
  await press("payment-plan");
  expect(screen).toHavePathname(`/plans-d-offre/${issa.id}`);
  expect(screen).toHaveSearchParams({ id: issa.id, achat: tv.id });
  await fireEvent.press(screen.getByLabelText(tb("daily.back")));
  await settle();
  expect(screen).toHavePathname(buying(tv));
  expect(screen.getByTestId(`proposal-${issa.id}`)).toHaveTextContent(/Paiement en vérification/u);
  expect(screen.queryByText(/Tu participes/u)).toBeNull();
});

test("a guest is sent to sign in with the way back to the same offer, and the plan it answers (T19)", async () => {
  const { issa, tv } = far();
  await renderRouter(app, { initialUrl: offer(issa, tv) });
  await settle();
  await press("plan-join");
  expect(screen).toHavePathname("/connexion");
  expect(screen).toHaveSearchParams({ next: planPage(issa.id, tv.id) });
  expect(destinationOf(planPage(issa.id, tv.id))).toBe(offer(issa, tv));
  for (const wrong of [`${offer(issa, tv)}&x=1`, `/plans-d-offre/${issa.id}?vue=1`, `/plans-d-offre/a?achat=../moi`])
    expect(destinationOf(wrong)).toBe("/accueil");
});
