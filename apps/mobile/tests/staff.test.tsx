// M21 as a person uses it (docs/plans/stage-1-app-pro-staff.md), over Expo Router's testing library
// and the fake API in tests/fake-api.ts:
// - the team opens from Boutique only with `manage_staff` (the owner's); a link typed by anyone else
//   reads nothing;
// - the team shows the owner, then each grant at the active branch that is active or invited;
// - an invitation sends exactly the contract's body under one key for every retry (T54), and says
//   where it waits, never that a message went out;
// - a member's rights are the server's; revoking asks first, an answer lost after the server did it
//   is answered revoked on the retry, one expired meanwhile is never claimed revoked; F45 gives the
//   time in branch time (T48); an invitation never accepted has its own words;
// - an invitation received is accepted once and opens its branch, never said ended on the way; one
//   revoked meanwhile says so;
// - offline, nothing is sent (T52).
import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";
import { AccessibilityInfo } from "react-native";

import { formatDateTime } from "@monbro/domain/format";

import { queryClient } from "../src/api/client.ts";
import { isPersistedKey } from "../src/api/keys.ts";
import { staffKey } from "../src/api/staff.ts";
import { tp } from "../src/copy/index.ts";
import {
  addGrant,
  addMerchant,
  app,
  ben,
  gounghin,
  held,
  installFakeApi,
  pissy,
  pressBack,
  refusal,
  removeFakeApi,
  reply,
  sent,
  SERVER_TIME,
  session,
  world,
  type Merchant,
} from "./fake-api.ts";
import { proBranch, proMode } from "./header.ts";

const SecureStore = jest.requireMock<{ __items: Map<string, string> }>("expo-secure-store");

/** Every render of F20, to prove a screen leaving after its acceptance never says it ended. */
const mockInvitationRenders: { ended: boolean; refusal: string | undefined }[] = [];
jest.mock("../src/screens/Staff.tsx", () => {
  const actual = jest.requireActual<typeof import("../src/screens/Staff.tsx")>("../src/screens/Staff.tsx");
  return {
    ...actual,
    StaffInvitation: (props: Parameters<typeof actual.StaffInvitation>[0]) => {
      mockInvitationRenders.push({ ended: Boolean(props.ended), refusal: props.refusal });
      return actual.StaffInvitation(props);
    },
  };
});

let mockKeys = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => {
    mockKeys += 1;
    return `00000000-0000-4000-8000-${String(mockKeys).padStart(12, "0")}`;
  },
}));

beforeEach(async () => {
  mockInvitationRenders.length = 0;
  await installFakeApi();
});
afterEach(removeFakeApi);
afterAll(() => {
  queryClient.clear();
});

const MERCHANT = "mer_1";
const BRANCH = "brn_mer_1_1";
const GRANTS = `/v1/merchants/${MERCHANT}/staff-grants`;
const PICKUPS = ["capabilities.pickupCodes", "capabilities.pickupHandover", "capabilities.pickupPayments"] as const;
const offline = () => new TypeError("Network request failed");
/** What a screen reader is told. */
const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility");

function signIn() {
  SecureStore.__items.set("mb.session", JSON.stringify({ ...session, cache_tag: "tag-ben" }));
  world.profile = ben();
}

/** Ben owns Maison Awa, approved, with a branch in Gounghin and one in Pissy. */
function owner(): Merchant {
  signIn();
  return addMerchant("Maison Awa", [gounghin, pissy], "approved");
}

const open = (url: string) => renderRouter(app, { initialUrl: url });
const lists = () => sent("GET", GRANTS);

describe("the team (F19)", () => {
  test("opens from M02 for the owner: the owner alone, and the way to invite", async () => {
    owner();
    await open("/pro/boutique");
    await fireEvent.press(await screen.findByTestId("shop-way-team"));
    expect(await screen.findByTestId("staff-team")).toBeTruthy();
    // The owner's own card says « Vous » (F51): only they read the team.
    const mine = within(screen.getByTestId("staff-owner"));
    expect(mine.getByText(tp("staff.you"))).toBeTruthy();
    expect(screen.queryByText("Ben")).toBeNull();
    expect(proBranch()).toBe("Gounghin");
    expect(proMode()).toBe("Espace Pro · Propriétaire");
    expect(screen.getByTestId("staff-owner")).toHaveTextContent(tp("staff.alone"), { exact: false });
    expect(screen.getByTestId("staff-alone")).toHaveTextContent(tp("staff.aloneBody"));
    expect(lists()).toHaveLength(1);
  });

  test("each member at the active branch that is active or invited, in the server's order; nothing from another branch or gone", async () => {
    const merchant = owner();
    // The newer first, whatever its status (the api lane's order), and the app keeps it.
    addGrant(merchant, "sales_clerk", {
      status: "invited",
      member: { phone_suffix: "05" },
      invited_at: "2026-12-09T07:00:00.000Z",
    });
    addGrant(merchant, "cashier", { member: { display_name: "Awa", phone_suffix: "42" } });
    addGrant(merchant, "manager", { branchAt: 1, member: { display_name: "Issa", phone_suffix: "11" } });
    addGrant(merchant, "finance", { status: "revoked", member: { display_name: "Salif", phone_suffix: "33" } });
    addGrant(merchant, "finance", { status: "expired", member: { display_name: "Fati", phone_suffix: "44" } });
    await open("/pro/boutique/equipe");
    expect(await screen.findByTestId("staff-member-grt_3")).toBeTruthy();
    const cards = screen.getAllByTestId(/^staff-member-grt_\d+$/).map((card) => card.props.testID as string);
    expect(cards).toEqual(["staff-member-grt_2", "staff-member-grt_3"]);
    expect(screen.getByText("Awa")).toBeTruthy();
    expect(screen.getByTestId("staff-member-grt_3-role")).toHaveTextContent(tp("roles.cashier"), { exact: false });
    expect(screen.getByTestId("staff-member-grt_3-open")).toHaveTextContent(tp("staff.seeRights", { name: "Awa" }));
    expect(screen.getByText("+226 •• •• •• 05")).toBeTruthy();
    expect(screen.getByLabelText("Numéro finissant par 05")).toBeTruthy();
    expect(screen.getByTestId("staff-member-grt_2-open").props.accessibilityLabel).toBe(
      tp("staff.seeInvitationSpoken", { name: "Numéro finissant par 05" }),
    );
    // An invitation says so in place of the branch (F51), its role on a pill as any member's.
    expect(screen.getByTestId("staff-member-grt_2-role")).toHaveTextContent(tp("roles.sales_clerk"), { exact: false });
    expect(within(screen.getByTestId("staff-member-grt_2")).getByText(tp("staff.invited"))).toBeTruthy();
    for (const name of ["Issa", "Salif", "Fati"]) expect(screen.queryByText(name)).toBeNull();
    expect(screen.queryByTestId("staff-alone")).toBeNull();
  });

  /** Ben is a manager at Maison Awa's branch: every right there but the team's. */
  function manager() {
    signIn();
    addMerchant("Maison Awa", [gounghin], "approved");
    const access = world.pro.branches[0];
    if (access)
      Object.assign(access, {
        roles: ["manager"],
        capabilities: ["answer_requests", "confirm_prices", "publish_offers", "adjust_stock", "manage_branches"],
      });
  }

  test("only manage_staff shows the way to the team", async () => {
    manager();
    await open("/pro/boutique");
    expect(await screen.findByTestId("shop-menu")).toBeTruthy();
    expect(screen.getByTestId("shop-way-fiche")).toBeTruthy();
    expect(screen.queryByTestId("shop-way-team")).toBeNull();
  });

  test("a typed link reads nothing for anyone else", async () => {
    manager();
    await open("/pro/boutique/equipe");
    expect(await screen.findByTestId("denied-staff")).toBeTruthy();
    expect(screen.getByText(tp("branches.denied.staffTitle"))).toBeTruthy();
    expect(screen.getByTestId("pro-mode")).toHaveTextContent(`Espace Pro · ${tp("roles.manager")}`);
    // Only the owner manages the team: no role change would give it, so no "Pour obtenir ce droit".
    expect(screen.queryByText(tp("branches.denied.howTitle"))).toBeNull();
    expect(lists()).toHaveLength(0);
  });

  test("the team is kept in memory only, never on the phone", () => {
    expect(isPersistedKey(staffKey(MERCHANT))).toBe(false);
  });

  test("offline with nothing read: the offline panel, and the team once back online", async () => {
    owner();
    await open("/pro/boutique");
    const entry = await screen.findByTestId("shop-way-team");
    await act(() => {
      onlineManager.setOnline(false);
    });
    await fireEvent.press(entry);
    expect(await screen.findByTestId("pro-stopped")).toBeTruthy();
    expect(screen.getByText(tp("stopped.offlineTitle"))).toBeTruthy();
    expect(lists()).toHaveLength(0);
    await act(() => {
      onlineManager.setOnline(true);
    });
    expect(await screen.findByTestId("staff-team")).toBeTruthy();
    expect(lists()).toHaveLength(1);
  });

  test("the merchant's right gone meanwhile: Espace Pro is read again and the refusal shows", async () => {
    owner();
    reply(`GET ${GRANTS}`, () => {
      const access = world.pro.branches[0];
      if (access) Object.assign(access, { roles: ["cashier"], capabilities: ["confirm_pickups"] });
      return Promise.resolve(
        new Response(JSON.stringify({ code: "FORBIDDEN", message: "x", request_id: "r" }), {
          status: 403,
          headers: { "content-type": "application/json" },
        }),
      );
    });
    await open("/pro/boutique/equipe");
    expect(await screen.findByTestId("denied-staff")).toBeTruthy();
  });
});

describe("an invitation (F43)", () => {
  test("sends exactly the contract's body, then says where it waits; back on the team, the member is invited", async () => {
    owner();
    await open("/pro/boutique/equipe");
    await fireEvent.press(await screen.findByTestId("staff-invite"));
    expect(await screen.findByText(tp("staff.inviteTitle"))).toBeTruthy();
    // Each role with its line; F43's "Prénom" isn't asked (T21).
    for (const role of ["manager", "sales_clerk", "cashier", "finance"] as const)
      expect(screen.getByText(tp(`staff.roleLine.${role}`))).toBeTruthy();
    expect(screen.queryByText("Prénom")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("staff-phone"), "70 11 22 27");
    await fireEvent.press(screen.getByTestId("staff-role-cashier"));
    said.mockClear();
    await fireEvent.press(screen.getByTestId("staff-send"));
    expect(await screen.findByTestId("staff-sent")).toBeTruthy();
    // The form is gone: a screen reader is told what took its place, once (ux §22).
    expect(said.mock.calls).toEqual([[tp("staff.sentTitle")]]);
    const posts = sent("POST", GRANTS);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toEqual({ phone: "+22670112227", role: "cashier", branch_id: BRANCH });
    expect(posts[0]?.key).toMatch(/^00000000-0000-4000-8000-/);
    expect(screen.getByText(tp("staff.sentBody", { number: "+226 •• •• •• 27" }))).toBeTruthy();
    expect(screen.getByLabelText(tp("staff.sentBody", { number: "Numéro finissant par 27" }))).toBeTruthy();
    await fireEvent.press(screen.getByTestId("staff-back"));
    expect(await screen.findByTestId("staff-member-grt_2")).toBeTruthy();
    expect(screen.getByTestId("staff-member-grt_2-role")).toHaveTextContent(tp("roles.cashier"), { exact: false });
    expect(within(screen.getByTestId("staff-member-grt_2")).getByText(tp("staff.invited"))).toBeTruthy();
  });

  test("nothing chosen: refused on its fields and nothing sent; a number the server refuses is said on its field", async () => {
    owner();
    await open("/pro/boutique/inviter");
    await fireEvent.press(await screen.findByTestId("staff-send"));
    expect(screen.getByText(tp("staff.errors.phone"))).toBeTruthy();
    expect(screen.getByText(tp("staff.errors.role"))).toBeTruthy();
    expect(sent("POST", GRANTS)).toHaveLength(0);
    await fireEvent.changeText(screen.getByTestId("staff-phone"), "70112227");
    await fireEvent.press(screen.getByTestId("staff-role-finance"));
    reply(`POST ${GRANTS}`, () =>
      Promise.resolve(
        new Response(JSON.stringify({ code: "INVALID_REQUEST", message: "x", request_id: "r", param: "phone" }), {
          status: 422,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    await fireEvent.press(screen.getByTestId("staff-send"));
    expect(await screen.findByText(tp("staff.errors.phoneInvalid"))).toBeTruthy();
    expect(screen.getByTestId("staff-inviter")).toBeTruthy();
  });

  test("an answer lost: the retry goes under the same key and one invitation exists; another branch can be chosen", async () => {
    owner();
    await open("/pro/boutique/inviter");
    await fireEvent.changeText(await screen.findByTestId("staff-phone"), "70112227");
    await fireEvent.press(screen.getByTestId("staff-role-manager"));
    await fireEvent.press(screen.getByTestId("staff-branch-brn_mer_1_2"));
    reply(`POST ${GRANTS}`, (next) => {
      next();
      return Promise.reject(offline());
    });
    await fireEvent.press(screen.getByTestId("staff-send"));
    expect(await screen.findByTestId("staff-invite-stopped")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("staff-invite-retry"));
    expect(await screen.findByTestId("staff-sent")).toBeTruthy();
    const posts = sent("POST", GRANTS);
    expect(posts).toHaveLength(2);
    expect(posts[1]?.key).toBe(posts[0]?.key);
    expect(posts[1]?.body).toEqual({ phone: "+22670112227", role: "manager", branch_id: "brn_mer_1_2" });
    expect(world.grants.filter((grant) => grant.status === "invited")).toHaveLength(1);
    // The branch chosen, in the card: it may not be the header's.
    expect(screen.getAllByText(tp("branches.scope", { business: "Maison Awa", zone: "Pissy" }))).toHaveLength(1);
    // Opened by a link, "Revenir à l’équipe" still lands on the team.
    await fireEvent.press(screen.getByTestId("staff-back"));
    expect(await screen.findByTestId("staff-team")).toBeTruthy();
  });

  test("while the invitation is under way, the role and the branch stay as sent", async () => {
    owner();
    await open("/pro/boutique/inviter");
    await fireEvent.changeText(await screen.findByTestId("staff-phone"), "70112227");
    await fireEvent.press(screen.getByTestId("staff-role-cashier"));
    const wait = held();
    reply(`POST ${GRANTS}`, wait.reply);
    await fireEvent.press(screen.getByTestId("staff-send"));
    expect(screen.getByTestId("staff-role-finance").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByTestId("staff-branch-brn_mer_1_2").props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByTestId("staff-role-finance"));
    await fireEvent.press(screen.getByTestId("staff-branch-brn_mer_1_2"));
    await wait.release();
    expect(await screen.findByTestId("staff-sent")).toBeTruthy();
    expect(sent("POST", GRANTS)[0]?.body).toEqual({ phone: "+22670112227", role: "cashier", branch_id: BRANCH });
  });

  test("offline: the invitation is held, with the reason", async () => {
    owner();
    await open("/pro/boutique/inviter");
    await screen.findByTestId("staff-phone");
    await act(() => {
      onlineManager.setOnline(false);
    });
    expect(await screen.findByText(tp("stopped.offlineReason"))).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("staff-phone"), "70112227");
    await fireEvent.press(screen.getByTestId("staff-role-cashier"));
    expect(screen.getByTestId("staff-send").props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByTestId("staff-send"));
    expect(sent("POST", GRANTS)).toHaveLength(0);
  });
});

describe("a member's rights (F44) and revoking (F45)", () => {
  test("the grant's capabilities as the server gives them, the rest not granted", async () => {
    const merchant = owner();
    addGrant(merchant, "cashier", { member: { display_name: "Awa", phone_suffix: "42" } });
    await open("/pro/boutique/equipe");
    await fireEvent.press(await screen.findByTestId("staff-member-grt_2"));
    expect(await screen.findByText(tp("staff.rightsTitle", { name: "Awa" }))).toBeTruthy();
    for (const line of PICKUPS) expect(screen.getByText(tp(line))).toBeTruthy();
    expect(screen.getByTestId("staff-not-granted")).toHaveTextContent(tp("capabilities.adjust_stock"), {
      exact: false,
    });
    expect(screen.getByTestId("staff-not-granted")).not.toHaveTextContent(tp("capabilities.pickupCodes"), {
      exact: false,
    });
    expect(screen.getByText(tp("staff.checked"))).toBeTruthy();
    expect(screen.getByTestId("staff-revoke")).toBeTruthy();
  });

  test("the owner's own grant: no revoke, since the server never takes it", async () => {
    owner();
    await open(`/pro/boutique/membre?grant=grt_owner_${MERCHANT}`);
    expect(await screen.findByTestId("staff-member")).toBeTruthy();
    expect(screen.queryByTestId("staff-revoke")).toBeNull();
  });

  test("an invited member: the rights take effect once accepted", async () => {
    const merchant = owner();
    addGrant(merchant, "sales_clerk", { status: "invited", member: { phone_suffix: "05" } });
    await open("/pro/boutique/membre?grant=grt_2");
    expect(await screen.findByTestId("staff-invited")).toBeTruthy();
    expect(screen.getByText(tp("staff.invitedBody"))).toBeTruthy();
    expect(screen.getByText(tp("staff.rightsTitle", { name: "+226 •• •• •• 05" }))).toBeTruthy();
    expect(screen.getByText(tp("capabilities.answer_requests"))).toBeTruthy();
  });

  test("revoking asks first; Annuler sends nothing; then F45 with the time in branch time, and the team without them", async () => {
    const merchant = owner();
    addGrant(merchant, "cashier", { member: { display_name: "Awa", phone_suffix: "42" } });
    await open("/pro/boutique/equipe");
    await fireEvent.press(await screen.findByTestId("staff-member-grt_2"));
    await fireEvent.press(await screen.findByTestId("staff-revoke"));
    expect(await screen.findByTestId("staff-ask")).toBeTruthy();
    expect(screen.getByText(tp("staff.askTitle", { name: "Awa" }))).toBeTruthy();
    expect(
      screen.getByText(tp("staff.askBody", { name: "Awa", business: "Maison Awa", zone: "Gounghin" })),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId("staff-cancel"));
    expect(await screen.findByTestId("staff-member")).toBeTruthy();
    expect(sent("POST", "/v1/staff-grants/grt_2/revocation")).toHaveLength(0);
    await fireEvent.press(screen.getByTestId("staff-revoke"));
    said.mockClear();
    await fireEvent.press(await screen.findByTestId("staff-confirm"));
    expect(await screen.findByTestId("staff-revoked")).toBeTruthy();
    expect(said.mock.calls).toEqual([[tp("staff.revokedTitle")]]);
    expect(sent("POST", "/v1/staff-grants/grt_2/revocation")).toHaveLength(1);
    expect(screen.getByText(tp("staff.revokedHeading", { name: "Awa" }))).toBeTruthy();
    const when = formatDateTime(new Date(SERVER_TIME), { now: new Date(SERVER_TIME) });
    expect(when).toBe("9 décembre à 8 h");
    expect(screen.getByTestId("staff-revoked-at")).toHaveTextContent(tp("staff.revokedAt", { when }));
    await fireEvent.press(screen.getByTestId("staff-back"));
    expect(await screen.findByTestId("staff-alone")).toBeTruthy();
    expect(screen.queryByText("Awa")).toBeNull();
  });

  test("Android's Back closes the question as Annuler does, and waits while the revocation is on its way (F53)", async () => {
    const merchant = owner();
    addGrant(merchant, "cashier", { member: { display_name: "Awa", phone_suffix: "42" } });
    await open("/pro/boutique/membre?grant=grt_2");
    await fireEvent.press(await screen.findByTestId("staff-revoke"));
    expect(await screen.findByTestId("staff-ask")).toBeTruthy();
    expect(await pressBack()).toBe(true);
    expect(await screen.findByTestId("staff-member")).toBeTruthy();
    expect(sent("POST", "/v1/staff-grants/grt_2/revocation")).toHaveLength(0);
    // On its way, Back changes nothing: the answer decides.
    const { reply: hold, release } = held();
    reply("POST /v1/staff-grants/grt_2/revocation", hold);
    await fireEvent.press(screen.getByTestId("staff-revoke"));
    await fireEvent.press(await screen.findByTestId("staff-confirm"));
    expect(await pressBack()).toBe(true);
    expect(screen.getByTestId("staff-ask")).toBeTruthy();
    await release();
    expect(await screen.findByTestId("staff-revoked")).toBeTruthy();
    // Done: Back leaves the page, as on any other.
    await pressBack();
    expect(screen.queryByTestId("staff-revoked")).toBeNull();
    expect(screen.queryByTestId("staff-ask")).toBeNull();
  });

  test("cancelled after a try nobody knows the end of: the team is read again, and says the access ended", async () => {
    const merchant = owner();
    addGrant(merchant, "cashier", { member: { display_name: "Awa", phone_suffix: "42" } });
    await open("/pro/boutique/membre?grant=grt_2");
    await fireEvent.press(await screen.findByTestId("staff-revoke"));
    reply("POST /v1/staff-grants/grt_2/revocation", (next) => {
      next();
      return Promise.reject(offline());
    });
    await fireEvent.press(await screen.findByTestId("staff-confirm"));
    // Nothing is typed to end an access, so nothing is said to be kept.
    expect(within(await screen.findByTestId("staff-ask-stopped")).getByText(tp("stopped.offlineBody"))).toBeTruthy();
    const before = lists().length;
    await fireEvent.press(screen.getByTestId("staff-cancel"));
    expect(await screen.findByText(tp("staff.revokedTitle"))).toBeTruthy();
    expect(lists()).toHaveLength(before + 1);
    // An access ended leaves what the person did, and one way on (F54).
    expect(screen.getByTestId("staff-history")).toHaveTextContent(tp("staff.history"));
    expect(screen.queryByTestId("staff-revoke")).toBeNull();
    await fireEvent.press(screen.getByTestId("staff-back"));
    expect(await screen.findByTestId("staff-team")).toBeTruthy();
  });

  test("an answer lost after the server revoked: the retry is answered with the grant revoked, so F45 with its time", async () => {
    const merchant = owner();
    addGrant(merchant, "cashier", { member: { display_name: "Awa", phone_suffix: "42" } });
    await open("/pro/boutique/membre?grant=grt_2");
    await fireEvent.press(await screen.findByTestId("staff-revoke"));
    reply("POST /v1/staff-grants/grt_2/revocation", (next) => {
      next();
      return Promise.reject(offline());
    });
    await fireEvent.press(await screen.findByTestId("staff-confirm"));
    expect(await screen.findByTestId("staff-ask-stopped")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("staff-ask-retry"));
    expect(await screen.findByTestId("staff-revoked")).toBeTruthy();
    expect(sent("POST", "/v1/staff-grants/grt_2/revocation")).toHaveLength(2);
    expect(screen.getByText(tp("staff.revokedHeading", { name: "Awa" }))).toBeTruthy();
    expect(screen.getByTestId("staff-revoked-at")).toHaveTextContent(
      tp("staff.revokedAt", { when: formatDateTime(new Date(SERVER_TIME), { now: new Date(SERVER_TIME) }) }),
    );
  });

  test("expired meanwhile: the server answers it as it is, so no revocation is claimed; F44 says it expired", async () => {
    const merchant = owner();
    const grant = addGrant(merchant, "cashier", { member: { display_name: "Awa", phone_suffix: "42" } });
    await open("/pro/boutique/membre?grant=grt_2");
    await fireEvent.press(await screen.findByTestId("staff-revoke"));
    Object.assign(grant, { status: "expired", expires_at: "2026-12-09T06:00:00.000Z" });
    await fireEvent.press(await screen.findByTestId("staff-confirm"));
    expect(await screen.findByText(tp("staff.errors.ended"))).toBeTruthy();
    expect(sent("POST", "/v1/staff-grants/grt_2/revocation")).toHaveLength(1);
    expect(screen.queryByTestId("staff-revoked")).toBeNull();
    expect(screen.getByTestId("staff-member")).toBeTruthy();
    expect(await screen.findByTestId("staff-ended")).toHaveTextContent(tp("staff.expiredTitle"), { exact: false });
    expect(screen.getByTestId("staff-ended-at")).toHaveTextContent(tp("staff.expiredAt", { when: "9 décembre à 6 h" }));
    expect(screen.queryByTestId("staff-revoke")).toBeNull();
    expect(screen.queryByTestId("staff-granted")).toBeNull();
    expect(screen.queryByTestId("staff-not-granted")).toBeNull();
    expect(screen.queryByText(tp("branches.noCapability"))).toBeNull();
  });

  test("a revoked grant opened by a link: Accès retiré with its time, and no rights listed", async () => {
    const merchant = owner();
    addGrant(merchant, "cashier", {
      status: "revoked",
      member: { display_name: "Awa", phone_suffix: "42" },
      accepted_at: "2026-12-08T10:05:00.000Z",
      revoked_at: "2026-12-08T16:30:00.000Z",
    });
    await open("/pro/boutique/membre?grant=grt_2");
    expect(await screen.findByTestId("staff-ended")).toHaveTextContent(tp("staff.revokedTitle"), { exact: false });
    const when = formatDateTime(new Date("2026-12-08T16:30:00.000Z"), { now: new Date(SERVER_TIME) });
    expect(screen.getByTestId("staff-ended-at")).toHaveTextContent(tp("staff.revokedAt", { when }));
    expect(screen.queryByTestId("staff-granted")).toBeNull();
    expect(screen.queryByTestId("staff-revoke")).toBeNull();
  });

  test("an invitation never accepted is withdrawn in its own words: Invitation retirée, read by its number", async () => {
    const merchant = owner();
    addGrant(merchant, "sales_clerk", { status: "invited", member: { phone_suffix: "05" } });
    await open("/pro/boutique/membre?grant=grt_2");
    await fireEvent.press(await screen.findByText(tp("staff.revokeInvitation")));
    expect(await screen.findByText(tp("staff.askTitleInvited", { name: "+226 •• •• •• 05" }))).toBeTruthy();
    expect(screen.getByLabelText(tp("staff.askTitleInvited", { name: "Numéro finissant par 05" }))).toBeTruthy();
    expect(screen.queryByText(tp("staff.history"))).toBeNull();
    said.mockClear();
    await fireEvent.press(screen.getByTestId("staff-confirm"));
    expect(await screen.findByTestId("staff-revoked")).toBeTruthy();
    expect(said.mock.calls).toEqual([[tp("staff.revokedTitleInvited")]]);
    expect(screen.getByText(tp("staff.revokedTitleInvited"))).toBeTruthy();
    expect(screen.getByLabelText(tp("staff.revokedHeadingInvited", { name: "Numéro finissant par 05" }))).toBeTruthy();
    expect(screen.queryByText(tp("staff.revokedTitle"))).toBeNull();
    expect(screen.queryByText(tp("staff.history"))).toBeNull();
    // Back on the team even though F44 was opened by a link: the team, not Boutique.
    await fireEvent.press(screen.getByTestId("staff-back"));
    expect(await screen.findByTestId("staff-team")).toBeTruthy();
  });

  test("a rate limit on revoking is a pause with Réessayer, never a form to check", async () => {
    const merchant = owner();
    addGrant(merchant, "cashier", { member: { display_name: "Awa", phone_suffix: "42" } });
    await open("/pro/boutique/membre?grant=grt_2");
    await fireEvent.press(await screen.findByTestId("staff-revoke"));
    reply("POST /v1/staff-grants/grt_2/revocation", () => Promise.resolve(refusal(429, "RATE_LIMITED")));
    await fireEvent.press(await screen.findByTestId("staff-confirm"));
    expect(await screen.findByTestId("staff-ask-stopped")).toBeTruthy();
    expect(screen.queryByText(tp("register.errors.invalid"))).toBeNull();
    await fireEvent.press(screen.getByTestId("staff-ask-retry"));
    expect(await screen.findByTestId("staff-revoked")).toBeTruthy();
  });

  test("offline: revoking is held", async () => {
    const merchant = owner();
    addGrant(merchant, "cashier", { member: { display_name: "Awa", phone_suffix: "42" } });
    await open("/pro/boutique/membre?grant=grt_2");
    await screen.findByTestId("staff-revoke");
    await act(() => {
      onlineManager.setOnline(false);
    });
    expect(await screen.findByText(tp("stopped.offlineReason"))).toBeTruthy();
    expect(screen.getByTestId("staff-revoke").props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByTestId("staff-revoke"));
    expect(screen.queryByTestId("staff-ask")).toBeNull();
  });
});

describe("an invitation received (F20)", () => {
  const wend = { id: "mer_wend", business_name: "Wend Électronique" };
  const shop = { id: "brn_wend", merchant_id: "mer_wend", name: "Wend Électronique", zone: pissy };
  const invite = (more: object = {}) => {
    signIn();
    world.pro.invitations = [
      {
        grant_id: "grt_wend",
        merchant: wend,
        branch: shop,
        role: "cashier",
        invited_at: "2026-12-08T10:00:00.000Z",
        capabilities: ["confirm_pickups"],
        ...more,
      },
    ];
  };

  test("someone with no business sees it on Boutique; F20 shows it; accepting opens its branch, once", async () => {
    invite();
    await open("/pro/boutique");
    expect(await screen.findByTestId("pro-no-shop-none")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("invitation-grt_wend"));
    expect(await screen.findByTestId("staff-invitation")).toBeTruthy();
    expect(screen.getByText("Wend Électronique")).toBeTruthy();
    expect(screen.getByText(tp("staff.toAccept"))).toBeTruthy();
    expect(screen.getByText(tp("roles.cashier"))).toBeTruthy();
    expect(screen.getByText(tp("staff.noEnd"))).toBeTruthy();
    for (const line of PICKUPS) expect(screen.getByText(tp(line))).toBeTruthy();
    expect(await screen.findByText(tp("staff.verified", { number: "+226 •• •• •• 27" }))).toBeTruthy();
    await fireEvent.press(screen.getByTestId("staff-accept"));
    expect(await screen.findByTestId("shop-menu")).toBeTruthy();
    expect(proBranch()).toBe("Pissy");
    expect(sent("POST", "/v1/staff-grants/grt_wend/acceptance")).toHaveLength(1);
    expect(screen.queryByTestId("invitation-grt_wend")).toBeNull();
    // Leaving after its acceptance, F20 never said the invitation ended.
    expect(mockInvitationRenders.length).toBeGreaterThan(0);
    expect(mockInvitationRenders.filter((props) => props.ended || props.refusal)).toEqual([]);
  });

  test("an acceptance that fails names only the failure: nothing was typed", async () => {
    invite();
    await open("/pro/boutique/invitation?grant=grt_wend");
    reply("POST /v1/staff-grants/grt_wend/acceptance", refusal(503, "UNAVAILABLE"));
    await fireEvent.press(await screen.findByTestId("staff-accept"));
    const panel = within(await screen.findByTestId("staff-invitation-stopped"));
    expect(panel.getByText(tp("stopped.unavailableBody"))).toBeTruthy();
  });

  test("its end in branch time; with no capabilities resolved, only the role", async () => {
    invite({ capabilities: [], expires_at: "2026-12-31T18:00:00.000Z" });
    await open("/pro/boutique/invitation?grant=grt_wend");
    expect(await screen.findByTestId("staff-invitation-end")).toBeTruthy();
    expect(screen.getByText("31 décembre à 18 h")).toBeTruthy();
    expect(screen.queryByTestId("staff-invitation-capabilities")).toBeNull();
  });

  test("someone who already works at a branch sees it beside their role", async () => {
    signIn();
    addMerchant("Maison Awa", [gounghin], "approved");
    const access = world.pro.branches[0];
    if (access) Object.assign(access, { roles: ["sales_clerk"], capabilities: ["answer_requests", "confirm_prices"] });
    world.pro.invitations = [
      {
        grant_id: "grt_wend",
        merchant: wend,
        branch: shop,
        role: "finance",
        capabilities: ["view_settlements"],
        invited_at: "2026-12-08T10:00:00.000Z",
      },
    ];
    await open("/pro/boutique");
    await fireEvent.press(await screen.findByTestId("invitation-grt_wend"));
    expect(await screen.findByTestId("staff-invitation")).toBeTruthy();
    expect(screen.getByText(tp("roles.finance"))).toBeTruthy();
  });

  test("revoked meanwhile: no longer valid, nothing left to accept, Espace Pro read again", async () => {
    invite();
    world.grants.push({
      id: "grt_wend",
      merchant_id: "mer_wend",
      branch: shop,
      role: "cashier",
      capabilities: ["confirm_pickups"],
      status: "revoked",
      member: { phone_suffix: "27" },
      invited_at: "2026-12-08T10:00:00.000Z",
      revoked_at: SERVER_TIME,
    });
    await open("/pro/boutique/invitation?grant=grt_wend");
    const reads = sent("GET", "/v1/me/pro").length;
    await fireEvent.press(await screen.findByTestId("staff-accept"));
    expect(await screen.findByText(tp("staff.errors.invitationEnded"))).toBeTruthy();
    expect(sent("GET", "/v1/me/pro").length).toBeGreaterThan(reads);
    expect(screen.getByTestId("staff-accept").props.accessibilityState).toMatchObject({ disabled: true });
    expect(sent("POST", "/v1/staff-grants/grt_wend/acceptance")).toHaveLength(1);
    await fireEvent.press(screen.getByTestId("staff-accept"));
    expect(sent("POST", "/v1/staff-grants/grt_wend/acceptance")).toHaveLength(1);
  });

  test("Revenir à Moi leaves without accepting", async () => {
    invite();
    await open("/pro/boutique/invitation?grant=grt_wend");
    await fireEvent.press(await screen.findByTestId("staff-to-moi"));
    expect(await screen.findByTestId("me")).toBeTruthy();
    expect(sent("POST", "/v1/staff-grants/grt_wend/acceptance")).toHaveLength(0);
  });
});
