// Every Lab state renders from its fixtures, every control has a role and a name (T51), no
// placeholder is left unfilled, and B02 shows the number only by its last two digits once it's
// sent (T13).
import { formatAmount, formatFullDateTime } from "@monbro/domain/format";
import { act, fireEvent, render, screen, within, type RenderResult } from "@testing-library/react-native";
import {
  AccessibilityInfo,
  Dimensions,
  StyleSheet,
  TextInput,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import type { TestInstance } from "test-renderer";

import {
  fixtures,
  labCatalog,
  labCounter,
  labProducts,
  labProposals,
  labPickup,
  labReceipt,
  labShopReservations,
  labSuggest,
} from "../fixtures/lab.ts";
import { tb, tp } from "../src/copy/index.ts";
import { REGISTRY, STATES } from "../src/lab/registry.tsx";
import { Me } from "../src/screens/Me.tsx";
import { GuestZones, LeaveQuestion, type ZonesEditor } from "../src/screens/MyPreferences.tsx";
import { ZoneBoxes } from "../src/screens/Places.tsx";
import { InactiveStep, NameStep, ZonesStep, type ZonesStepProps } from "../src/screens/Preferences.tsx";
import { ProEmpty, ProHeader, ProNoShop } from "../src/screens/Pro.tsx";
import { Home } from "../src/screens/Home.tsx";
import { Dashboard } from "../src/screens/ProHome.tsx";
import { StockGap } from "../src/screens/Stock.tsx";
import { SuggestionView } from "../src/screens/Suggest.tsx";
import { movementUnits, packWord, unitsWord } from "../src/pro/catalogWords.ts";
import { receiptViewOf } from "../src/requests/receiptWords.ts";
import { ReceiptPage, type ReceiptPageProps } from "../src/screens/Receipt.tsx";
import { SignInCode, type SignInCodeProps } from "../src/screens/SignInCode.tsx";
import { SignInNumber, type SignInNumberProps } from "../src/screens/SignInNumber.tsx";
import { pairs } from "../src/ui/fields.ts";
import { shownReference, spokenReference } from "../src/ui/reference.ts";
import { fitScale, roomOf, tabColumns, TabBarView, type TabItem } from "../src/ui/TabBar.tsx";
import { buyerTabs, proTabs } from "../src/nav/tabs.ts";
import { nested } from "../src/ui/Card.tsx";
import { ICONS } from "../src/ui/Icon.tsx";
import { color, font, touch, type } from "../src/ui/theme.ts";
import { LabMark, STILL_MS } from "../src/ui/Screen.tsx";
import { HANG, ROOM, ROOM_MARGIN } from "../src/ui/Txt.tsx";
import { BringToTop } from "../src/ui/a11y.ts";
import { proMode } from "./header.ts";
import { CheckRow } from "../src/ui/Choice.tsx";

const noop = () => undefined;
const code = (props: Partial<SignInCodeProps>) => (
  <SignInCode
    suffix={fixtures.phoneSuffix}
    code=""
    busy={false}
    error={null}
    waitLeft={0}
    resending={false}
    resendIn={0}
    resumed={false}
    onCode={noop}
    onSubmit={noop}
    onResend={noop}
    onChangeNumber={noop}
    onHelp={noop}
    autoFocus={false}
    {...props}
  />
);
const number = (props: Partial<SignInNumberProps>) => (
  <SignInNumber
    phone={fixtures.phone}
    busy={false}
    error={null}
    waitLeft={0}
    onPhone={noop}
    onSubmit={noop}
    onBack={noop}
    onLost={noop}
    onTerms={noop}
    onPrivacy={noop}
    {...props}
  />
);

function texts(node: TestInstance | null): string[] {
  if (!node) return [];
  const own = node.type === "Text" ? [node.children.filter((c) => typeof c === "string").join("")] : [];
  return [...own, ...node.children.flatMap((c) => (typeof c === "string" ? [] : texts(c)))];
}

/** What a screen reader says on a page: each thing's own words, or else those written in it. */
function heard(node: TestInstance | null): string[] {
  if (!node || node.props.importantForAccessibility === "no-hide-descendants") return [];
  const { accessibilityLabel: label, accessibilityHint: hint } = node.props as Record<string, string | undefined>;
  if (label !== undefined) return [label, hint ?? ""];
  const own = node.children.filter((c) => typeof c === "string").join("");
  return [...(own ? [own] : []), ...node.children.flatMap((c) => (typeof c === "string" ? [] : heard(c)))];
}

function controls(node: TestInstance | null): TestInstance[] {
  if (!node) return [];
  const role = node.props.accessibilityRole as string | undefined;
  const own =
    ["button", "link", "tab", "checkbox", "radio"].includes(role ?? "") || node.type === "TextInput" ? [node] : [];
  return [...own, ...node.children.flatMap((c) => (typeof c === "string" ? [] : controls(c)))];
}

/** The buttons that stand straight in a row with something else. A button's words grow to its width, so
 * React Native's layout gives it the row's whole width there and its neighbour none (M06's photo line,
 * undrawn on Android): each goes under its line, or in a view with its own share of the row. */
function squeezing(node: TestInstance | null): string[] {
  if (!node) return [];
  const row = StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {};
  const inside = node.children.filter((c) => typeof c !== "string");
  const own = inside.flatMap((c) => {
    const { flex, flexBasis, width } = StyleSheet.flatten(c.props.style as StyleProp<ViewStyle>) ?? {};
    const shared = flex !== undefined || flexBasis !== undefined || width !== undefined;
    const grows = c.children.some(
      (w) => typeof w !== "string" && (StyleSheet.flatten(w.props.style as StyleProp<ViewStyle>)?.flexGrow ?? 0) > 0,
    );
    const button = c.props.accessibilityRole === "button";
    return row.flexDirection === "row" && inside.length > 1 && button && grows && !shared
      ? [String(c.props.testID ?? c.props.accessibilityLabel)]
      : [];
  });
  return [...own, ...inside.flatMap(squeezing)];
}

/** The states drawn as a press leaves them (src/lab/AfterPress.tsx): looked at once it's answered. */
const AFTER_PRESS = new Set(["B22-non-confirmee", "B25-non-confirmee"]);

async function show(id: string): Promise<RenderResult> {
  const draw = REGISTRY[id];
  if (!draw) throw new Error(`no state ${id}`);
  if (!AFTER_PRESS.has(id)) return render(<>{draw()}</>);
  jest.useFakeTimers();
  try {
    const page = await render(<>{draw()}</>);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(STILL_MS);
    });
    return page;
  } finally {
    jest.useRealTimers();
  }
}

/** The pages whose button moves stock or hands goods over: the branch stands above it again (T20). */
const NAMED_AGAIN = new Set([
  "M11-comptage",
  "M11-comptage-premier",
  "M11-ecart",
  "M11-reference-fusionnee",
  "M13-conditions-et-apercu",
  "M13-conditions-et-apercu-a-corriger",
  "M13-conditions-et-apercu-bas",
  "M13-conditions-et-apercu-change",
  "M13-conditions-et-apercu-hors-connexion",
  "M13-conditions-et-apercu-total",
  "M13-envoi-incertain",
  "M17-ne-peut-pas-fournir",
  "M17-ne-peut-pas-fournir-sans-reponse",
  "M17-retrait-acompte",
  "M17-retrait-acquittement",
  "M17-retrait-code-invalide",
  "M17-retrait-dernier-jour-passe",
  "M17-retrait-mauvaise-boutique",
  "M17-retrait-montant-modifie",
  "M17-retrait-prepaye",
  "M17-retrait-remise-non-confirmee",
  "M17-retrait-trop-d-essais",
]);

describe.each(STATES.map((s) => s.id))("%s", (id) => {
  // Each page says a thing once (docs/plans/simple-labels.md, ADR-067).
  test("renders its copy, with every placeholder filled; what stands on every page is said once", async () => {
    const { root } = await show(id);
    const all = texts(root).map((one) => one.replace(/[\s\u200a]+/gu, " ").trim());
    expect(all.length).toBeGreaterThan(0);
    for (const text of all) expect(text).not.toMatch(/[{}]/);
    // The role in Espace Pro's header; elsewhere only on the page that chooses among several branches.
    if (screen.queryAllByTestId("pro-mode").length > 0 && !id.startsWith("M03-changer"))
      expect(all.filter((one) => /^Rôle (actif )?· /u.test(one))).toEqual([]);
    expect(screen.queryByTestId("dock-place") !== null).toBe(NAMED_AGAIN.has(id));
    // A request's reference in support alone; a reservation's on its own page, not in a list.
    if (!id.startsWith("B30")) expect(all.join("\n")).not.toMatch(/Recherche [A-Z0-9]{4}\W*-/u);
    if (/^(?:B04|B22-mes-reservations)/u.test(id)) expect(all.join("\n")).not.toMatch(/Réservation [A-Z0-9]{4}/u);
    expect(all).not.toContain("Visuel non disponible");
    // An amount is said in francs CFA, never « F » (T48; src/ui/aloud.ts).
    expect(heard(root).filter((one) => /F[\s]CFA|\d\u00A0F(?![\p{L}\p{N}])/u.test(one))).toEqual([]);
  });

  test("names every control for a screen reader: buttons, links, tabs, boxes, choices and fields", async () => {
    const { root } = await show(id);
    // And none takes its neighbour's place: a line beside a button that fills the row isn't drawn.
    expect(squeezing(root)).toEqual([]);
    for (const control of controls(root)) {
      const label = control.props.accessibilityLabel as string | undefined;
      const name = label ?? texts(control).join(" ").trim();
      expect(name).not.toBe("");
    }
  });
});

describe("B02", () => {
  test("the code screens show the number by its last two digits only", async () => {
    for (const id of ["B02-code", "B02-code-invalide", "B02-renvoi-en-attente", "B02-verification-interrompue"]) {
      const { root, unmount } = await show(id);
      const all = texts(root).join("\n");
      expect(all).toContain(fixtures.phoneSuffix);
      expect(all).not.toContain(pairs(fixtures.phone));
      expect(all).not.toContain(fixtures.phone);
      await unmount();
    }
  });

  test("the resend waits with the server's countdown, as a disabled button", async () => {
    await show("B02-renvoi-en-attente");
    const resend = screen.getByTestId("signin-resend");
    expect(resend.props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText(tb("signin.resendIn", { time: "00:42" }))).toBeTruthy();
  });

  test("a wrong code says so in one message, on the field", async () => {
    await show("B02-code-invalide");
    expect(screen.getByText(tb("signin.codeInvalid"))).toBeTruthy();
    expect(screen.queryByTestId("signin-failure")).toBeNull();
    expect(screen.getByTestId("signin-code").props.accessibilityHint).toBe(tb("signin.codeInvalid"));
  });

  test("a rate limit shows the server's wait apart from the field, and holds both buttons", async () => {
    await render(<>{code({ error: "rateLimited", waitLeft: 600 })}</>);
    expect(screen.getByTestId("signin-failure").props.accessibilityRole).toBe("alert");
    expect(screen.getByText(tb("signin.rateLimited", { time: "10:00" }))).toBeTruthy();
    expect(screen.getByText(tb("signin.rateLimitedBody"))).toBeTruthy();
    expect(screen.getByTestId("signin-code-submit").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByTestId("signin-resend").props.accessibilityState).toMatchObject({ disabled: true });
  });

  test("a rate limit without a wait says later, and holds nothing", async () => {
    await render(<>{number({ error: "rateLimited", waitLeft: 0 })}</>);
    expect(screen.getByText(tb("signin.rateLimitedLater"))).toBeTruthy();
    expect(screen.queryByText(tb("signin.rateLimitedBody"))).toBeNull();
    expect(screen.getByTestId("signin-number-submit").props.accessibilityState).toMatchObject({ disabled: false });
  });

  test("offline is said once, to the screen reader too, apart from the field", async () => {
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    said.mockClear();
    const view = await render(<>{number({ error: null })}</>);
    expect(said).not.toHaveBeenCalled();
    await view.rerender(<>{number({ error: "offline" })}</>);
    await view.rerender(<>{number({ error: "offline", phone: "0000002" })}</>);
    expect(said.mock.calls).toEqual([[`${tb("signin.offlineTitle")} ${tb("signin.offlineNumber")}`]]);
    expect(screen.getByTestId("signin-failure")).toBeTruthy();
    said.mockRestore();
  });

  test("offline on the number (F02): the panel with the number kept, the last try and Réessayer, which sends again, in the dock's place", async () => {
    const onSubmit = jest.fn();
    await render(<>{number({ error: "offline", failedAt: Date.parse("2026-12-02T08:40:00Z"), onSubmit })}</>);
    expect(screen.getByText(tb("signin.offlineTitle"))).toBeTruthy();
    expect(screen.getByText(tb("signin.offlineNumber"))).toBeTruthy();
    expect(screen.getByText("Dernier essai · 2\u00A0décembre à 08:40")).toBeTruthy();
    expect(screen.getByTestId("signin-lost")).toBeTruthy();
    // The dock, the lead and the terms step aside, as F02 draws.
    expect(screen.queryByTestId("signin-number-submit")).toBeNull();
    expect(screen.queryByText(tb("signin.numberLead"))).toBeNull();
    expect(screen.queryByTestId("signin-terms")).toBeNull();
    await fireEvent.press(screen.getByTestId("signin-retry"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  test("the service down on the number reads as F04 does, with the number kept", async () => {
    await render(<>{number({ error: "unavailable", failedAt: 0 })}</>);
    expect(screen.getByText(tb("signin.unavailableTitle"))).toBeTruthy();
    expect(screen.getByText(tb("signin.unavailableNumber"))).toBeTruthy();
    expect(screen.getByTestId("signin-retry")).toBeTruthy();
  });

  test("a rate limit on the number (F03): Recevoir mon code held under the panel, and Modifier mon numéro back to the field", async () => {
    await render(<>{number({ error: "rateLimited", waitLeft: 42 })}</>);
    expect(screen.getByText(tb("signin.rateLimited", { time: "00:42" }))).toBeTruthy();
    expect(screen.getByText(tb("signin.rateLimitedBody"))).toBeTruthy();
    expect(screen.getByTestId("signin-number-submit").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.queryByTestId("signin-lost")).toBeNull();
    expect(screen.queryByTestId("signin-terms")).toBeNull();
    expect(screen.queryByTestId("signin-retry")).toBeNull();
    // "Modifier mon numéro" asks the number's input for focus (React Native's TextInput mock keeps
    // its instance methods, focus among them, as mocks on its prototype).
    const focus = (TextInput.prototype as unknown as { focus: jest.Mock }).focus;
    focus.mockClear();
    await fireEvent.press(screen.getByTestId("signin-change"));
    expect(focus).toHaveBeenCalledTimes(1);
  });

  test("the service down on the code (F04): the code kept, masked, and Réessayer verifies again; no resend, no dock", async () => {
    const onSubmit = jest.fn();
    const onResend = jest.fn();
    await render(
      <>
        {code({ code: fixtures.code, error: "unavailable", failedAt: 0, failedAction: "verify", onSubmit, onResend })}
      </>,
    );
    expect(screen.getByText(tb("signin.unavailableTitle"))).toBeTruthy();
    expect(screen.getByText(tb("signin.unavailableCode"))).toBeTruthy();
    expect(screen.getByText("Dernier essai · 1er\u00A0janvier à 0\u00A0h")).toBeTruthy();
    expect(screen.queryByTestId("signin-code-submit")).toBeNull();
    expect(screen.queryByTestId("signin-resend")).toBeNull();
    expect(screen.getByTestId("signin-change")).toBeTruthy();
    expect(screen.getByTestId("signin-help")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("signin-retry"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onResend).not.toHaveBeenCalled();
  });

  test("a new code that couldn't be asked for offline says the number is kept, and Réessayer asks again; the code typed can still be checked", async () => {
    const onSubmit = jest.fn();
    const onResend = jest.fn();
    await render(
      <>{code({ code: fixtures.code, error: "offline", failedAt: 0, failedAction: "resend", onSubmit, onResend })}</>,
    );
    expect(screen.getByText(tb("signin.offlineTitle"))).toBeTruthy();
    expect(screen.getByText(tb("signin.offlineNumber"))).toBeTruthy();
    await fireEvent.press(screen.getByTestId("signin-retry"));
    expect(onResend).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
    // "Vérifier mon code" stays in the dock: the six digits typed may still be a good code.
    await fireEvent.press(screen.getByTestId("signin-code-submit"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  test("Réessayer acts rather than goes somewhere: read as a button", async () => {
    await render(<>{number({ error: "offline", failedAt: 0 })}</>);
    expect(screen.getByTestId("signin-retry").props.accessibilityRole).toBe("button");
  });

  test("the number's Modifier mon numéro only moves the focus: read as a button", async () => {
    await render(<>{number({ error: "rateLimited", waitLeft: 42 })}</>);
    expect(screen.getByTestId("signin-change").props.accessibilityRole).toBe("button");
  });

  test("the code's cells mask what's typed: a dot for each digit, a dash for each empty cell, no digit shown", async () => {
    const { root } = await render(<>{code({ code: fixtures.code.slice(0, 4) })}</>);
    const all = texts(root);
    expect(all.filter((text) => text === "\u2022")).toHaveLength(4);
    expect(all.filter((text) => text === "\u2013")).toHaveLength(2);
    for (const digit of fixtures.code) expect(all).not.toContain(digit);
    expect(screen.getByTestId("signin-code").props.accessibilityValue).toEqual({
      text: tb("signin.codeDigits", { count: 4 }),
    });
  });

  test("an interrupted verification says the link is kept only when one is", async () => {
    await render(<>{code({ resumed: true })}</>);
    expect(screen.getByText(tb("signin.interruptedBodyNumber"))).toBeTruthy();
    expect(screen.queryByText(tb("signin.interruptedBody"))).toBeNull();
  });
});

describe("B03", () => {
  const style = (node: TestInstance) =>
    Object.assign({}, ...[node.props.style as object | object[]].flat(3).filter(Boolean)) as {
      minHeight?: number;
    };
  const zones = (props: Partial<ZonesStepProps>) => (
    <ZonesStep
      onBack={noop}
      city="Ouagadougou"
      zones={fixtures.cityZones}
      shown={fixtures.cityZones}
      selected={[]}
      onToggle={noop}
      search=""
      onSearch={noop}
      none={false}
      busy={false}
      onSave={noop}
      {...props}
    />
  );

  test("each step under the top bar, with its step and its words (F10 to F12)", async () => {
    await show("B03-nom-et-ville");
    expect(screen.getByText(tb("prefs.header"))).toBeTruthy();
    expect(screen.getByText(tb("prefs.step", { step: 1 }))).toBeTruthy();
    expect(screen.getByText("Faisons connaissance")).toBeTruthy();
    expect(screen.getByText("Ta ville sert à te montrer les boutiques et les zones disponibles.")).toBeTruthy();
    expect(screen.getByLabelText(tb("prefs.back"))).toBeTruthy();
    await show("B03-zones");
    expect(screen.getByText("Étape 2 sur 3")).toBeTruthy();
    expect(screen.getByText("Ville · Ouagadougou")).toBeTruthy();
    expect(screen.getByText("3 zones sélectionnées")).toBeTruthy();
    expect(screen.getByText(tb("prefs.zonesInfo"))).toBeTruthy();
    await show("B03-interets");
    expect(screen.getByText("Étape 3 sur 3")).toBeTruthy();
    expect(screen.getByText("Facultatif · tu pourras changer tes choix.")).toBeTruthy();
    expect(screen.getByTestId("prefs-skip")).toBeTruthy();
  });

  test("zones and interests read as boxes with their state; each is at least 48 points high (T51)", async () => {
    await show("B03-zones");
    const gounghin = screen.getByLabelText("Gounghin");
    expect(gounghin.props.accessibilityRole).toBe("checkbox");
    expect(gounghin.props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByLabelText("Ouaga 2000").props.accessibilityState).toEqual({ checked: false });
    expect(style(gounghin).minHeight).toBeGreaterThanOrEqual(48);
    await show("B03-interets");
    const chip = screen.getByLabelText("Électronique");
    expect(chip.props.accessibilityRole).toBe("checkbox");
    expect(chip.props.accessibilityState).toEqual({ checked: true });
    expect(style(chip).minHeight).toBeGreaterThanOrEqual(48);
  });

  test("the cities open as one choice each in a group, an inactive one said so, each at least 48 points high", async () => {
    const [ouagadougou] = fixtures.cities;
    const onCity = jest.fn();
    await render(
      <NameStep
        onBack={noop}
        name="Ben"
        onName={noop}
        cities={fixtures.cities}
        city={ouagadougou}
        citiesOpen
        onCities={noop}
        onCity={onCity}
        busy={false}
        onContinue={noop}
      />,
    );
    expect(screen.getByTestId("prefs-city").props.accessibilityState).toEqual({ expanded: true, disabled: false });
    const bobo = screen.getByLabelText(`Bobo-Dioulasso, ${tb("prefs.cityInactive")}`);
    expect(bobo.props.accessibilityRole).toBe("radio");
    expect(bobo.props.accessibilityState).toEqual({ checked: false });
    expect(screen.getByLabelText("Ouagadougou").props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByTestId("prefs-cities").props.accessibilityRole).toBe("radiogroup");
    // Each a 48-point target (T51): the field and every city.
    expect(style(screen.getByTestId("prefs-city")).minHeight).toBeGreaterThanOrEqual(48);
    expect(style(bobo).minHeight).toBeGreaterThanOrEqual(48);
    await fireEvent.press(bobo);
    expect(onCity).toHaveBeenCalledWith(fixtures.cities[1]);
  });

  test("no zone (F15): the line under the boxes and the panel, in place of the count and the notice", async () => {
    await show("B03-aucune-zone");
    expect(screen.getByText("Choisis au moins une zone pour continuer.")).toBeTruthy();
    expect(screen.getByText("Aucune zone sélectionnée")).toBeTruthy();
    expect(screen.getByText("Sélectionne au moins une zone pour enregistrer tes préférences.")).toBeTruthy();
    expect(screen.queryByText(tb("prefs.zonesInfo"))).toBeNull();
  });

  test("a search with no match says so, and clearing it shows every zone again", async () => {
    const onSearch = jest.fn();
    await render(zones({ search: "centre", shown: [], onSearch }));
    expect(screen.getByText("Aucune zone trouvée")).toBeTruthy();
    expect(screen.getByText("Modifie ta recherche pour voir les zones disponibles.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("prefs-zones-clear"));
    expect(onSearch).toHaveBeenCalledWith("");
  });

  test("offline, saving is disabled with the reason beside it (T52)", async () => {
    await render(zones({ offline: true, selected: ["zone_gounghin"] }));
    expect(screen.getByText(tb("prefs.offlineReason"))).toBeTruthy();
    expect(screen.getByTestId("prefs-zones-save").props.accessibilityState).toEqual({ disabled: true, busy: false });
  });

  test("the zones not read: the failure panel with Réessayer, and no notice", async () => {
    await show("B03-hors-ligne");
    expect(screen.getByText(tb("prefs.offlineTitle"))).toBeTruthy();
    expect(screen.getByText(tb("prefs.offlineBody"))).toBeTruthy();
    expect(screen.getByTestId("prefs-retry")).toBeTruthy();
    expect(screen.queryByText(tb("prefs.zonesInfo"))).toBeNull();
  });

  test("the inactive city (F14) names it, and offers the open city only when there is one", async () => {
    await show("B03-localite-inactive");
    expect(screen.getByText("Bobo-Dioulasso")).toBeTruthy();
    expect(screen.getByText("Mon Bro n’est pas encore disponible ici.")).toBeTruthy();
    expect(screen.getByText("Choisir Ouagadougou")).toBeTruthy();
    expect(screen.getByTestId("prefs-browse")).toBeTruthy();
  });

  test("with no city open, F14 offers none, only the way back to browsing", async () => {
    await render(<InactiveStep onBack={noop} city="Bobo-Dioulasso" onBrowse={noop} />);
    expect(screen.queryByTestId("prefs-inactive-pick")).toBeNull();
    expect(screen.getByTestId("prefs-browse")).toBeTruthy();
  });
});

describe("Moi and Mes préférences", () => {
  const style = (node: TestInstance) =>
    Object.assign({}, ...[node.props.style as object | object[]].flat(3).filter(Boolean)) as {
      minHeight?: number;
    };

  test("signed in (F09): the first name, the number by its last two digits, Mes préférences, Espace Pro in handoff 2's words", async () => {
    await show("B29-moi");
    expect(screen.getByText(fixtures.name)).toBeTruthy();
    expect(screen.getByText(tb("me.numberValue", { suffix: fixtures.phoneSuffix }))).toBeTruthy();
    expect(screen.getByText("Mes préférences")).toBeTruthy();
    expect(screen.getByText("Crée ou gère ton activité.")).toBeTruthy();
    expect(screen.getByText("Accéder à Espace Pro")).toBeTruthy();
    expect(screen.getByText("Me déconnecter")).toBeTruthy();
    // F09's line names notifications and privacy, which aren't built (T53).
    expect(screen.queryByText(/notifications/)).toBeNull();
    expect(style(screen.getByTestId("me-preferences")).minHeight).toBeGreaterThanOrEqual(48);
  });

  test("a guest (F10): the invitation, Continuer avec mon numéro, the zones on this phone; no Espace Pro", async () => {
    await show("B29-moi-invite");
    expect(screen.getByText("Découvre Mon Bro à ton rythme")).toBeTruthy();
    expect(screen.getByText("Continuer avec mon numéro")).toBeTruthy();
    expect(screen.getByText("Tes zones sur ce téléphone")).toBeTruthy();
    expect(screen.getByText("Gounghin · Pissy · Patte d’Oie")).toBeTruthy();
    expect(screen.getByText("Choix temporaires de ta visite.")).toBeTruthy();
    expect(screen.getByText("Modifier mes zones")).toBeTruthy();
    expect(screen.queryByTestId("me-pro")).toBeNull();
  });

  test("a guest with no zone yet is offered to choose them", async () => {
    await render(<Me signedIn={false} zones={null} onSignIn={noop} onZones={noop} />);
    expect(screen.getByText("Aucune zone choisie sur ce téléphone.")).toBeTruthy();
    expect(screen.getByText("Choisir mes zones")).toBeTruthy();
  });

  test("Mes préférences (F16): Profil and Mes zones with their links, the notice, the save; no notifications or privacy yet", async () => {
    await show("B29-mes-zones");
    expect(screen.getAllByText("Mes préférences")).toHaveLength(1);
    expect(screen.getByText("Prénom")).toBeTruthy();
    expect(screen.getByText("Modifier mon profil")).toBeTruthy();
    expect(screen.getByText("Ouagadougou")).toBeTruthy();
    expect(screen.getByText("Gounghin · Pissy · Patte d’Oie")).toBeTruthy();
    expect(screen.getByText("Les changements de zones s’appliquent à tes prochaines recherches.")).toBeTruthy();
    expect(screen.getByText("Enregistrer mes préférences")).toBeTruthy();
    expect(screen.queryByText("Notifications")).toBeNull();
    expect(screen.queryByText("Confidentialité")).toBeNull();
    for (const id of ["settings-edit-name", "settings-edit-zones"]) {
      const link = screen.getByTestId(id);
      expect(link.props.accessibilityRole).toBe("button");
      expect(style(link).minHeight).toBeGreaterThanOrEqual(48);
    }
  });

  test("the zones open in their card: the city, the boxes with their state, the count, the change in progress", async () => {
    await show("B29-modifier-mes-zones");
    expect(screen.getByLabelText(tb("prefs.cityField", { city: "Ouagadougou" }))).toBeTruthy();
    const added = screen.getByLabelText("Ouaga 2000");
    expect(added.props.accessibilityRole).toBe("checkbox");
    expect(added.props.accessibilityState).toEqual({ checked: true });
    expect(style(added).minHeight).toBeGreaterThanOrEqual(48);
    expect(screen.getByText("4 zones sélectionnées")).toBeTruthy();
    expect(screen.getByText("Modification en cours")).toBeTruthy();
  });

  test("an archived zone is named, with the others kept", async () => {
    await show("B29-zone-archivee");
    expect(screen.getByText("Pissy n’est plus proposée.")).toBeTruthy();
    expect(screen.getByText("Gounghin · Patte d’Oie")).toBeTruthy();
    expect(screen.getByText("Tes autres zones restent enregistrées. Tu peux en choisir une autre.")).toBeTruthy();
  });

  test("leaving with changes (F17): the changed card, the question, its three answers", async () => {
    await show("B29-modifications-non-enregistrees");
    const hidden = { includeHiddenElements: true };
    expect(screen.getByText("Gounghin · Pissy · Patte d’Oie · Ouaga 2000", hidden)).toBeTruthy();
    expect(screen.getByText("Modification en cours", hidden)).toBeTruthy();
    expect(screen.getByText("Garder tes modifications\u00a0?")).toBeTruthy();
    expect(screen.getByText("Tu as ajouté Ouaga 2000 à tes zones habituelles.")).toBeTruthy();
    expect(screen.getByText("Enregistrer et quitter")).toBeTruthy();
    expect(screen.getByText("Quitter sans enregistrer")).toBeTruthy();
    expect(screen.getByText("Continuer à modifier")).toBeTruthy();
  });

  test("offline, Enregistrer et quitter is disabled with the reason; the other two still answer", async () => {
    await render(
      <LeaveQuestion
        changed={{ zones: ["Gounghin"] }}
        lines={["Tu as retiré Pissy de tes zones habituelles."]}
        offline
        busy={false}
        onSave={noop}
        onDrop={noop}
        onStay={noop}
      />,
    );
    expect(screen.getByText(tb("prefs.offlineReason"))).toBeTruthy();
    expect(screen.getByTestId("settings-leave-save").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByTestId("settings-leave-drop").props.accessibilityState).not.toMatchObject({ disabled: true });
  });

  test("recovery needed (F18): its words, and Récupérer mon compte disabled with its reason beside it", async () => {
    await show("B29-recuperation-necessaire");
    expect(screen.getByText("Vérifie ton accès")).toBeTruthy();
    expect(screen.getByText("Récupération nécessaire")).toBeTruthy();
    expect(screen.getByText("Assistance Mon Bro")).toBeTruthy();
    expect(screen.getByText(tb("signin.lostUnavailable"))).toBeTruthy();
    expect(screen.getByTestId("settings-recovery-submit").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText("Contacter l’assistance")).toBeTruthy();
    expect(screen.getByText("Revenir à Moi")).toBeTruthy();
  });

  test("a guest's zones: the city and the boxes, the notice that they stay on this phone", async () => {
    await show("B29-zones-invite");
    expect(screen.getByText("Tes zones sur ce téléphone")).toBeTruthy();
    expect(screen.getByText("Ces choix restent sur ce téléphone et servent à ta découverte.")).toBeTruthy();
    expect(screen.getByLabelText("Gounghin").props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByText("Enregistrer mes zones")).toBeTruthy();
  });
});

describe("Accueil offline (F20)", () => {
  test("Hors connexion, the last refresh in branch time, read in full to a screen reader, and Réessayer", async () => {
    await show("B04-donnees-anciennes");
    expect(screen.getByText("Hors connexion")).toBeTruthy();
    expect(screen.getByText("Ces informations sont celles de ta dernière actualisation.")).toBeTruthy();
    expect(screen.getByText("Dernière actualisation · 2 décembre à 08:40")).toBeTruthy();
    expect(screen.getByLabelText("Dernière actualisation · mercredi 2 décembre 2026 à 08:40")).toBeTruthy();
    expect(screen.getByTestId("home-retry").props.accessibilityRole).toBe("button");
  });

  test("online, no banner", async () => {
    await show("B04-peu-d-offres");
    expect(screen.queryByText("Hors connexion")).toBeNull();
  });
});

describe("tab bar", () => {
  test("the scale shrinks in proportion while the widest label overflows, never below 0.6, and stays when all fit", () => {
    expect(fitScale(1, 80, [60, 70])).toBe(1);
    expect(fitScale(1, 80, [60, 100])).toBe(0.8);
    expect(fitScale(0.8, 80, [60, 82])).toBe(0.78);
    expect(fitScale(1, 80, [400])).toBe(0.6);
    expect(fitScale(1, 0, [100])).toBe(1);
  });

  test("the bar stays one row while the widest label fits one item, else wraps: two columns for four, three for five", () => {
    // 390 points less the bar's 4-point sides: 382. One row of four leaves 95 − 6 = 89 per label.
    expect(roomOf(382, 4, 4)).toBe(89);
    expect(roomOf(382, 2, 4)).toBe(183);
    expect(roomOf(382, 3, 5)).toBe(119);
    expect(tabColumns(4, 382, [40, 60, 52, 24])).toBe(4);
    expect(tabColumns(4, 382, [80, 120, 104, 48])).toBe(2);
    expect(tabColumns(5, 382, [48, 104, 70, 64, 96])).toBe(3);
    expect(tabColumns(5, 382, [24, 52, 35, 32, 48])).toBe(5);
    // Slightly too wide for one row (85 % or more of its size still fits): the row stays.
    expect(tabColumns(5, 352, [52, 68, 46, 47, 63])).toBe(5);
    expect(tabColumns(5, 352, [52, 76, 46, 47, 63])).toBe(3);
  });

  test("at 130 % on a 360-point phone, Espace Pro's bar keeps one row and its labels shrink a little, together", async () => {
    const items = proTabs();
    // 352 points inside: 70 − 6 = 64 per label; "Demandes" reports 68 at 130 %.
    await laidOut(items, 360, (label) => Math.ceil(((big[label] ?? 0) * 13) / 20));
    expect(rows()).toEqual([]);
    for (const item of items) {
      const style = flat(screen.getByTestId(`tab-${item.name}`));
      expect(style.flex).toBe(1);
      expect(style.minHeight).toBe(58);
    }
    expect(new Set(sizes(items)).size).toBe(1);
    expect(sizes(items)[0]).toBeCloseTo(12 * 0.94);
  });

  const layout = (width: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width, height: 20 } } });
  /** Renders a bar, then reports its width and each unseen label's width, as the platform would. */
  async function laidOut(items: readonly TabItem[], bar: number, widths: (label: string) => number) {
    await render(<TabBarView items={items} active={items[0]?.name ?? ""} onSelect={noop} />);
    await fireEvent(screen.getByTestId("tab-bar"), "layout", layout(bar));
    await report(items, widths);
  }
  async function report(items: readonly TabItem[], widths: (label: string) => number) {
    for (const item of items) {
      const [copy] = screen.getAllByText(item.label, { includeHiddenElements: true });
      await fireEvent(copy as TestInstance, "layout", layout(widths(item.label)));
    }
  }
  const flat = (node: TestInstance) =>
    Object.assign({}, ...(([] as unknown[]).concat(node.props.style).flat(3).filter(Boolean) as object[])) as {
      flex?: number;
      minHeight?: number;
      minWidth?: number;
      fontSize?: number;
    };
  /** The labels of each row's tabs, when the bar wraps into rows of its own; none in one row. */
  const rows = () =>
    screen.queryAllByTestId(/^tab-row-/).map((row) =>
      within(row)
        .getAllByRole("tab")
        .map((tab) => tab.props.accessibilityLabel as string),
    );
  const sizes = (items: readonly TabItem[]) =>
    items.map((item) => flat(screen.getAllByText(item.label).at(-1) as TestInstance).fontSize);
  // Bold labels at 200 % (24 points), roughly as Source Sans 3 sets them; at 100 %, half.
  const big: Record<string, number> = {
    Accueil: 80,
    Recherches: 120,
    "Bons plans": 116,
    Moi: 40,
    Demandes: 104,
    Offres: 70,
    Ventes: 72,
    Boutique: 96,
  };

  test("at 200 % on 390 points, the buyer's bar wraps into two rows of two, each item 80 points high", async () => {
    const items = buyerTabs();
    await laidOut(items, 390, (label) => big[label] ?? 0);
    expect(rows()).toEqual([
      ["Accueil", "Recherches"],
      ["Bons plans", "Moi"],
    ]);
    for (const item of items) {
      const style = flat(screen.getByTestId(`tab-${item.name}`));
      expect(style.flex).toBe(1);
      expect(style.minHeight).toBe(80);
      expect(style.minWidth).toBeGreaterThanOrEqual(48);
    }
    // Every label at the phone's size: nothing shrank.
    expect(sizes(items).every((fontSize) => fontSize === undefined || fontSize === 12)).toBe(true);
    expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel as string)).toEqual([
      "Accueil",
      "Recherches",
      "Bons plans",
      "Moi",
    ]);
  });

  test("at 200 % on 390 points, Espace Pro's bar wraps into three then two, in its order", async () => {
    const items = proTabs();
    await laidOut(items, 390, (label) => big[label] ?? 0);
    expect(rows()).toEqual([
      ["Accueil", "Demandes", "Offres"],
      ["Ventes", "Boutique"],
    ]);
    for (const item of items) {
      const style = flat(screen.getByTestId(`tab-${item.name}`));
      expect(style.flex).toBe(1);
      expect(style.minHeight).toBe(80);
    }
    expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel as string)).toEqual([
      "Accueil",
      "Demandes",
      "Offres",
      "Ventes",
      "Boutique",
    ]);
  });

  test.each([
    ["the buyer's", buyerTabs()],
    ["Espace Pro's", proTabs()],
  ])(
    "at 100 % on 320 points, %s bar stays one row, each item 58 points high and at least 48 wide",
    async (_, items) => {
      await laidOut(items, 320, (label) => Math.ceil((big[label] ?? 0) / 2));
      expect(rows()).toEqual([]);
      for (const item of items) {
        const style = flat(screen.getByTestId(`tab-${item.name}`));
        expect(style.flex).toBe(1);
        expect(style.minHeight).toBe(58);
        expect(style.minWidth).toBeGreaterThanOrEqual(48);
      }
    },
  );

  test("wrapped at 320 points, a label wider than its column shrinks every label alike, and the bar stays wrapped", async () => {
    const items = proTabs();
    // Three columns of 312 points: 104 − 8 = 96 per label; "Demandes" needs 104.
    await laidOut(items, 320, (label) => big[label] ?? 0);
    expect(new Set(sizes(items)).size).toBe(1);
    expect(sizes(items)[0]).toBeCloseTo(12 * 0.92);
    // Laid out at that size, every label fits: the scale stays, and the columns too.
    await report(items, (label) => Math.floor((big[label] ?? 0) * 0.92));
    expect(sizes(items)[0]).toBeCloseTo(12 * 0.92);
    expect(rows()).toHaveLength(2);
  });

  test("a single row whose widest label overflows its item still shrinks every label by the same amount", async () => {
    // Three items never wrap: the Stage 0 rule holds for them.
    const items = buyerTabs().slice(0, 3);
    const widest = items[1]?.label ?? "";
    // 274 points: 266 / 3 = 88, less 6: 82 per label; "Recherches" reports 120.
    await laidOut(items, 274, (label) => (label === widest ? 120 : 70));
    expect(screen.getAllByText(widest, { includeHiddenElements: true })).toHaveLength(2);
    expect(new Set(sizes(items)).size).toBe(1);
    expect(sizes(items)[0]).toBeCloseTo(12 * 0.68);
    // Laid out at that size, the platform's text comes out wider than in proportion: shrink again.
    await report(items, (label) => (label === widest ? 84 : 50));
    expect(sizes(items)[0]).toBeCloseTo(12 * 0.66);
    // Once every label fits, the scale stays.
    await report(items, (label) => (label === widest ? 80 : 50));
    expect(sizes(items)[0]).toBeCloseTo(12 * 0.66);
  });

  test("a wider bar measures again from the phone's size, so a shrunk bar can grow back", async () => {
    const items = proTabs();
    await laidOut(items, 320, (label) => big[label] ?? 0);
    expect(sizes(items)[0]).toBeCloseTo(12 * 0.92);
    await fireEvent(screen.getByTestId("tab-bar"), "layout", layout(390));
    await report(items, (label) => big[label] ?? 0);
    expect(sizes(items).every((fontSize) => fontSize === undefined || fontSize === 12)).toBe(true);
    expect(rows()).toHaveLength(2);
  });
});

describe("Accueil says each way to shop once (ADR-067)", () => {
  test("the zones, Trouve-moi ça and Le Prix du Jour open their page; the way to come is a name alone", async () => {
    const pressed = { zones: jest.fn(), find: jest.fn(), compare: jest.fn() };
    const { root } = await render(
      <Home
        name="Ben"
        zones={["Gounghin", "Pissy", "Patte d’Oie"]}
        onZones={pressed.zones}
        onFind={pressed.find}
        prices={{
          said: { kind: "none" },
          onRetry: null,
          onCompare: pressed.compare,
          onOpen: jest.fn(),
          onZones: jest.fn(),
        }}
      />,
    );
    for (const [id, words] of [
      ["home-zones", tb("home.zones", { zone: "Gounghin", count: 2 })],
      ["home-find", tb("home.find")],
      ["home-prices-compare", tb("daily.compare")],
    ] as const) {
      const way = screen.getByTestId(id);
      expect(texts(way).join(" ")).toContain(words);
      await fireEvent.press(way);
    }
    for (const way of Object.values(pressed)) expect(way).toHaveBeenCalledTimes(1);
    const ways = [...screen.getAllByRole("link"), ...screen.getAllByRole("button")];
    expect(ways.map((one) => String(one.props.testID)).sort()).toEqual([
      "home-find",
      "home-prices-compare",
      "home-zones",
    ]);

    // Nothing is announced: Les bons plans have their tab.
    const all = texts(root).map((words) => words.trim());
    for (const once of [tb("home.find"), tb("daily.title"), tb("daily.noneHere")])
      expect(all.filter((words) => words === once)).toHaveLength(1);
    expect(all).not.toContain("Bientôt");
  });
});

describe("failures", () => {
  test("a refusal no field caused shows on its own panel, read as an alert", async () => {
    await show("B02-numero-hors-ligne");
    const panel = screen.getByTestId("signin-failure");
    expect(panel.props.accessibilityRole).toBe("alert");
    expect(screen.getByText(tb("signin.offlineTitle"))).toBeTruthy();
    await show("B02-numero-trop-d-essais");
    expect(screen.getByText(tb("signin.rateLimited", { time: "00:42" }))).toBeTruthy();
    await show("B02-code-incomplet");
    expect(screen.queryByTestId("signin-failure")).toBeNull();
    expect(screen.getByText(tb("signin.codeIncomplete"))).toBeTruthy();
  });

  test("the Lab's failures show the fixtures' last try, 2 December at 08:40, as F02 and F04 do, and give a screen reader the full date (T4)", async () => {
    for (const id of ["B02-numero-hors-ligne", "B02-code-indisponible"]) {
      const { unmount } = await show(id);
      const line = screen.getByText("Dernier essai · 2\u00A0décembre à 08:40");
      expect(line.props.accessibilityLabel).toBe("Dernier essai · mercredi 2\u00A0décembre\u00A02026 à 08:40");
      await unmount();
    }
  });
});

/** A line's words, its no-break spaces read as spaces. */
const plainText = (id: string) => texts(screen.getByTestId(id)).join("").replace(/\s+/gu, " ").trim();

describe("empty states", () => {
  test("B08 and B15 name the buyer's zones with their panel; Espace Pro's tabs leave the branch to the header", async () => {
    for (const id of ["B08-aucune-recherche", "B15-aucun-plan-dans-tes-zones", "B15-aucun-plan-d-achat"]) {
      const { unmount } = await show(id);
      expect(screen.getByText(fixtures.zones.join(" · "))).toBeTruthy();
      await unmount();
    }
    for (const id of ["M05-aucune-demande", "M06-aucune-offre", "M16-aucune-vente"]) {
      const { unmount } = await show(id);
      expect(screen.getByTestId("pro-branch")).toHaveTextContent(fixtures.pro.branch);
      expect(screen.getAllByText(fixtures.pro.branch, { exact: false })).toHaveLength(1);
      await unmount();
    }
  });

  test("M04 with nothing waiting says so once, and what will appear there", async () => {
    await render(<Dashboard header={null} todos={[]} all onOpen={jest.fn()} onBack={jest.fn()} />);
    for (const key of ["home.title", "empty.homeTitle", "empty.homeBody"] as const) {
      expect(screen.getByText(tp(key))).toBeTruthy();
    }
    expect(screen.queryAllByRole("link")).toEqual([]);
    expect(screen.getAllByRole("button").map((one) => String(one.props.testID))).toEqual(["pro-back"]);
  });

  test("M06's Voir les demandes opens Demandes", async () => {
    const onRequests = jest.fn();
    await render(<ProEmpty tab="offers" header={null} onRequests={onRequests} />);
    await fireEvent.press(screen.getByTestId("pro-see-requests"));
    expect(onRequests).toHaveBeenCalledTimes(1);
  });

  test("with no branch, the header names none and says none is active", async () => {
    await render(<ProEmpty tab="sales" header={<ProHeader />} />);
    expect(screen.getByText(tp("header.noBranch"))).toBeTruthy();
    expect(screen.queryByText(/ · /)).toBeNull();
  });

  test("the actions for features not built yet are left out (B15, M04)", async () => {
    for (const id of ["B15-aucun-plan-dans-tes-zones", "B15-aucun-plan-d-achat", "M04-rien-a-traiter"]) {
      const { root, unmount } = await show(id);
      const all = texts(root).join("\n");
      for (const words of [
        "Créer un Plan d’achat",
        "Élargir la recherche",
        "Mes plans",
        "Créer un Plan d’offre",
        "Confirmer mes Prix du Jour",
      ]) {
        expect(all).not.toContain(words);
      }
      await unmount();
    }
  });
});

describe("Espace Pro setup (M01, M02, M03, M20)", () => {
  const style = (node: TestInstance) =>
    Object.assign({}, ...[node.props.style as object | object[]].flat(3).filter(Boolean)) as {
      minHeight?: number;
      borderWidth?: number;
      borderLeftColor?: string;
    };

  test("M20 with no business: Aucune entreprise in the header, and Commencer l’inscription", async () => {
    await show("M20-aucune-entreprise");
    expect(screen.getByText("Aucune entreprise")).toBeTruthy();
    expect(screen.getByText("Aucune entreprise créée")).toBeTruthy();
    expect(screen.getByText("Commencer l’inscription")).toBeTruthy();
    expect(style(screen.getByTestId("pro-no-shop-start")).minHeight).toBeGreaterThanOrEqual(48);
  });

  test("M20 with step 1 kept on this phone: the business named, and Reprendre l’inscription", async () => {
    await show("M20-entreprise-sur-ce-telephone");
    expect(screen.getByText(tp("noShop.keptBody"))).toBeTruthy();
    expect(screen.getByText("Entreprise · Maison Awa")).toBeTruthy();
    expect(screen.getByText("Reprendre l’inscription")).toBeTruthy();
  });

  test("M20 for a business without a branch (D3): the owner adds one; anyone else is told none is theirs, with no action", async () => {
    await show("M20-aucune-boutique");
    expect(screen.getByText("Ajouter ma première boutique")).toBeTruthy();
    // The header's branch ends in a hair space that hangs past the line, so a box a pixel short never
    // breaks before its last word; a screen reader hears the words alone.
    expect(screen.getByText("Aucune boutique").props.children).toBe("Aucune boutique\u200A");
    await render(
      <ProNoShop
        state={{ kind: "branch", business: "Maison Awa", owner: false }}
        header={<ProHeader business="Maison Awa" branch={tp("header.none")} />}
        onStart={noop}
      />,
    );
    expect(screen.getByText(tp("noShop.staffBody"))).toBeTruthy();
    expect(screen.queryByTestId("pro-no-shop-start")).toBeNull();
  });

  test("M01 step 1 (F21): its step, the fields named, the categories as boxes with their state, each 48 points high", async () => {
    await show("M01-entreprise");
    expect(screen.getByText("Étape 1 sur 2")).toBeTruthy();
    expect(screen.getByText("Votre entreprise")).toBeTruthy();
    expect(screen.getByLabelText("Nom commercial")).toBeTruthy();
    expect(screen.getByLabelText("Téléphone professionnel")).toBeTruthy();
    const chosen = screen.getByTestId("register-category-cat_electronique");
    expect(chosen.props.accessibilityRole).toBe("checkbox");
    expect(chosen.props.accessibilityState).toEqual({ checked: true });
    expect(style(chosen).minHeight).toBeGreaterThanOrEqual(48);
    expect(screen.getByText("Continuer vers la boutique")).toBeTruthy();
    expect(screen.getByText("Enregistrer le dossier")).toBeTruthy();
  });

  test("M01 step 2 (F22): the place, the address, the hours as one line; the photo chosen; both actions", async () => {
    await show("M01-premiere-boutique");
    expect(screen.getByText("Étape 2 sur 2")).toBeTruthy();
    expect(screen.getByText("Adresse physique")).toBeTruthy();
    expect(screen.getByText("Photo de la façade")).toBeTruthy();
    expect(screen.getByText("Photo choisie, envoyée avec le dossier.")).toBeTruthy();
    // An action, not a way somewhere: a button in words, named with its card for a screen reader.
    expect(screen.getByTestId("register-photo-replace").props.accessibilityRole).toBe("button");
    expect(screen.getByTestId("register-photo-replace").props.accessibilityLabel).toBe("Remplacer, Photo de la façade");
    expect(screen.getByTestId("register-photo-remove").props.accessibilityLabel).toBe("Retirer, Photo de la façade");
    expect(style(screen.getByTestId("register-photo-replace")).minHeight).toBeGreaterThanOrEqual(48);
    expect(screen.getByText("Retirer")).toBeTruthy();
    expect(screen.getByText("Soumettre le dossier")).toBeTruthy();
    expect(screen.getByText("Enregistrer et continuer plus tard")).toBeTruthy();
    const hours = screen.getByTestId("register-hours");
    expect(style(hours).minHeight).toBeGreaterThanOrEqual(48);
    // F22's field, not a button's look: the hours in words, what a screen reader says, and that it opens.
    expect(screen.getByText(/^Lundi–samedi · 8\s?h–18\s?h$/)).toBeTruthy();
    expect(hours.props.accessibilityLabel).toMatch(/^Horaires, Lundi–samedi · 8\s?h–18\s?h$/);
    expect(hours.props.accessibilityState).toMatchObject({ expanded: false });
    expect(style(hours).borderWidth).toBe(1);
  });

  test("M01 / Dossier incomplet (F23): each row read as its label and value; what's left to fill offered", async () => {
    await show("M01-dossier-incomplet");
    expect(screen.getByText("Dossier incomplet · enregistré")).toBeTruthy();
    expect(screen.getByLabelText("Entreprise, Maison Awa")).toBeTruthy();
    expect(screen.getByLabelText("Adresse, Enregistrée")).toBeTruthy();
    expect(screen.getByLabelText("Photo de la façade, À ajouter")).toBeTruthy();
    expect(screen.getByLabelText("Horaires, À renseigner")).toBeTruthy();
    expect(screen.getByText("Compléter mon dossier")).toBeTruthy();
    // Step 2 adds the photo and the documents now: nothing is said to come later.
    expect(screen.queryByText(tp("file.later"))).toBeNull();
  });

  test("M01 / Dossier incomplet with the documents asked: a row each, only by its kind", async () => {
    await show("M01-dossier-incomplet-pieces");
    expect(screen.getByLabelText("Photo de la façade, Ajoutée")).toBeTruthy();
    expect(screen.getByLabelText("Pièce d’identité, À ajouter")).toBeTruthy();
    expect(screen.getByLabelText("Justificatif de la boutique, À ajouter")).toBeTruthy();
    expect(screen.getByText("Compléter mon dossier")).toBeTruthy();
  });

  test("M01 step 2, the photo refused by the check: said under its card, announced, and both ways to add another", async () => {
    await show("M01-photo-refusee");
    expect(screen.getByTestId("register-place-kept")).toBeTruthy();
    const error = screen.getByTestId("register-photo-error");
    expect(error.props.accessibilityRole).toBe("alert");
    expect(screen.getByText("Ce fichier n’a pas pu être lu\u00A0: choisissez-en un autre.")).toBeTruthy();
    for (const id of ["register-photo-gallery", "register-photo-camera"]) {
      expect(screen.getByTestId(id).props.accessibilityRole).toBe("button");
      expect(style(screen.getByTestId(id)).minHeight).toBeGreaterThanOrEqual(48);
    }
    expect(screen.getByText("Ajouter une photo")).toBeTruthy();
    expect(screen.getByText("Prendre une photo")).toBeTruthy();
  });

  test("M01 step 2 with the documents asked: a card each, by its kind only; one chosen, one still needed", async () => {
    await show("M01-pieces-demandees");
    // F02 draws the photo chosen; one already saved is tests/pro.test.tsx's.
    expect(screen.getByText("Photo choisie, envoyée avec le dossier.")).toBeTruthy();
    expect(screen.getByText("Pièce d’identité")).toBeTruthy();
    expect(screen.getByText("Document choisi, envoyé avec le dossier.")).toBeTruthy();
    expect(screen.getByText("Justificatif de la boutique")).toBeTruthy();
    expect(screen.getByText("Ajouter un document")).toBeTruthy();
    expect(screen.getByText("Ajoutez ce document pour soumettre le dossier.")).toBeTruthy();
    expect(screen.getByTestId("register-document-branch_document-error").props.accessibilityRole).toBe("alert");
    // Two cards, the same words on their actions: a screen reader hears which card each acts on.
    expect(screen.getByTestId("register-document-identity_document-replace").props.accessibilityLabel).toBe(
      "Remplacer, Pièce d’identité",
    );
    expect(screen.getByTestId("register-document-branch_document-add").props.accessibilityLabel).toBe(
      "Ajouter un document, Justificatif de la boutique",
    );
  });

  test.each([
    ["M02-en-examen", "En examen", "Non évalués"],
    ["M02-informations-demandees", "Informations demandées", "Non évalués"],
    ["M02-approuvee", "Approuvée", "Éligibles"],
    ["M02-restreinte", "Restreinte", "Suspendus"],
    ["M02-refusee", "Refusée", "Non éligibles"],
    ["M02-plans-d-offre-en-attente", "Approuvée", "En attente"],
  ])(
    "%s: the verification and the Plans d’offre each with its own status (spec §18, FQ34)",
    async (id, status, plans) => {
      await show(id);
      expect(screen.getByText(`Vérification de la boutique · ${status}`)).toBeTruthy();
      expect(screen.getByText(`Plans d’offre · ${plans}`)).toBeTruthy();
    },
  );

  test.each([
    ["M02-approuvee", color.forest],
    ["M02-restreinte", color.critical],
    ["M02-refusee", color.critical],
    ["M02-en-examen", color.control],
  ])("%s: the verification card's edge as handoff 1 draws it, its words saying the state too", async (id, edge) => {
    await show(id);
    expect(style(screen.getByTestId("verification-status")).borderLeftColor).toBe(edge);
  });

  test("M02 / Informations demandées (F25): the team's reason, the address as a field, the piece asked, the photo card and Renvoyer", async () => {
    await show("M02-informations-demandees");
    expect(screen.getByText(/^Remplacez la photo de la façade illisible/)).toBeTruthy();
    expect(screen.getByTestId("verification-address")).toBeTruthy();
    expect(screen.getByText("Adresse de retrait")).toBeTruthy();
    expect(screen.getByText("Pièce demandée")).toBeTruthy();
    expect(screen.getByText("Photo de la façade à remplacer")).toBeTruthy();
    expect(screen.getByText("Ajoutez une photo lisible de la façade.")).toBeTruthy();
    expect(screen.getByText("La photo précédente est conservée dans l’historique.")).toBeTruthy();
    expect(screen.getByText("Ajouter une photo lisible")).toBeTruthy();
    expect(screen.getByText(tp("verification.plansBody.waiting"))).toBeTruthy();
    const dock = screen.getByTestId("verification-resend");
    expect(screen.getByText("Renvoyer les éléments demandés")).toBeTruthy();
    expect(style(dock).minHeight).toBeGreaterThanOrEqual(48);
  });

  test("M02 / Informations demandées about the business: its name, its number typed again, its categories and its hours, nothing said to come later", async () => {
    await show("M02-informations-entreprise");
    expect(screen.getByLabelText("Nom commercial")).toBeTruthy();
    expect(screen.getByText("Téléphone professionnel")).toBeTruthy();
    expect(screen.getByText("Indiquez-le en entier. Celui que nous avons se termine par 27.")).toBeTruthy();
    expect(screen.getByText("Catégories vendues")).toBeTruthy();
    expect(screen.getByText("Horaires")).toBeTruthy();
    expect(screen.getByText(/^Lundi–samedi/)).toBeTruthy();
    expect(screen.getByText("Modifier les horaires")).toBeTruthy();
    expect(screen.queryByText("Pièce demandée")).toBeNull();
    expect(screen.queryByText(/prochainement/)).toBeNull();
    expect(screen.getByText("Renvoyer les éléments demandés")).toBeTruthy();
  });

  test("M02 / Informations demandées while it's sent: the button says so, the photo's actions held", async () => {
    await show("M02-informations-demandees-envoi");
    expect(screen.getByText("Envoi…")).toBeTruthy();
    expect(screen.getByText("Photo choisie, envoyée avec les éléments demandés.")).toBeTruthy();
    // Held, and heard as unavailable rather than as plain text.
    const replace = screen.getByTestId("verification-photo-replace");
    expect(replace.props.accessibilityRole).toBe("button");
    expect(replace.props.accessibilityState).toMatchObject({ disabled: true });
  });

  test("M02 / En examen: the date it was sent, read in full; the file transmitted; no dock", async () => {
    await show("M02-en-examen");
    expect(screen.getByText(/^Envoi · /)).toBeTruthy();
    expect(screen.getByLabelText(/^Envoi · .*2026/)).toBeTruthy();
    expect(screen.getByText("Dossier transmis")).toBeTruthy();
    expect(screen.queryByTestId("verification-open-pro")).toBeNull();
  });

  test("M02 / Approuvée: the activities allowed, the paid note, and the way to Espace Pro", async () => {
    await show("M02-approuvee");
    expect(screen.getByText("Répondre aux recherches")).toBeTruthy();
    expect(screen.getByText("Confirmer les Prix du Jour")).toBeTruthy();
    expect(screen.getByText(tp("verification.paidNote"))).toBeTruthy();
    expect(screen.getByTestId("verification-open-pro")).toBeTruthy();
    expect(screen.queryByTestId("verification-file")).toBeNull();
  });

  test("M02 / Plans d’offre en attente: each check with its own word, and Créer un Plan d’offre disabled", async () => {
    await show("M02-plans-d-offre-en-attente");
    expect(screen.getByText("Boutique approuvée. Plans d’offre en attente.")).toBeTruthy();
    expect(screen.getByLabelText("Identité de règlement, En attente")).toBeTruthy();
    expect(screen.getByLabelText("Activation du service, En attente")).toBeTruthy();
    const create = screen.getByTestId("verification-create-plan");
    expect(create.props.accessibilityState).toMatchObject({ disabled: true });
  });

  test("M02 / Refusée: the reason, and the Plans d’offre not eligible whatever the eligibility says", async () => {
    await show("M02-refusee");
    expect(screen.getByText(/^L’adresse de retrait et la façade/)).toBeTruthy();
    expect(screen.getByText(tp("verification.plansBody.ineligible"))).toBeTruthy();
    expect(screen.getByTestId("verification-support")).toBeTruthy();
  });

  test("M03 / Changer de boutique (F30): one choice per branch with its role, the active one said to a screen reader too", async () => {
    await show("M03-changer-de-boutique");
    const radios = screen.getAllByRole("radio");
    expect(radios.length).toBeGreaterThan(1);
    for (const radio of radios) expect(style(radio).minHeight).toBeGreaterThanOrEqual(48);
    expect(radios.filter((radio) => /Boutique active$/.test(radio.props.accessibilityLabel as string))).toHaveLength(1);
    expect(screen.getAllByText(/^Rôle · /).length).toBe(radios.length);
    expect(screen.getByText(tp("branches.notice"))).toBeTruthy();
  });

  test("M03 / Garder le brouillon (F31): the question in the list's place, its three answers", async () => {
    await show("M03-garder-le-brouillon");
    expect(screen.getByText("Garder le brouillon pour Pissy ?")).toBeTruthy();
    expect(screen.getByText("Votre réponse en cours concerne Wend Électronique à Pissy.")).toBeTruthy();
    expect(screen.getByText("Garder et changer de boutique")).toBeTruthy();
    expect(screen.getByText("Supprimer et changer")).toBeTruthy();
    expect(screen.getByText("Rester à Pissy")).toBeTruthy();
    expect(screen.queryByTestId("switch-open")).toBeNull();
  });

  test("M03 / Rôle actif (F32): the role's word (FQ36), what it allows (FQ35), settlements refused apart", async () => {
    await show("M03-role-actif");
    expect(screen.getByText("Responsable")).toBeTruthy();
    expect(screen.getByText(tp("branches.branchOnly"))).toBeTruthy();
    for (const word of [
      "capabilities.answer_requests",
      "capabilities.confirm_prices",
      "capabilities.adjust_stock",
      "capabilities.publish_offers",
      "capabilities.manage_branches",
    ] as const)
      expect(screen.getByText(tp(word))).toBeTruthy();
    expect(screen.getByText(tp("branches.settlementsDenied"))).toBeTruthy();
  });

  test("M03 / Accès refusé (F11): what's refused, who can change it, and the way back, the role in the header", async () => {
    await show("M03-acces-refuse");
    expect(screen.getByText("Accès au stock refusé")).toBeTruthy();
    expect(proMode()).toBe("Espace Pro · Caisse");
    expect(screen.getByText(tp("branches.denied.howBody"))).toBeTruthy();
    await show("M03-acces-refuse-demandes");
    expect(screen.getByText("Accès aux demandes refusé")).toBeTruthy();
    expect(proMode()).toBe("Espace Pro · Finance");
  });
});

describe("Espace Pro's header (docs/plans/simple-labels.md)", () => {
  const window = Dimensions.get("window");
  afterEach(async () => {
    await act(() => {
      Dimensions.set({ window });
    });
  });

  test("the branch stands beside the names, and under them with large text, so the role's word isn't broken (T51)", async () => {
    const row = () =>
      (StyleSheet.flatten(screen.getByTestId("pro-mode").parent?.parent?.props.style as StyleProp<ViewStyle>) ?? {})
        .flexDirection;
    await show("M04-tableau-de-bord");
    expect(row()).toBe("row");
    await act(() => {
      Dimensions.set({ window: { ...window, width: 320, fontScale: 2 } });
    });
    expect(row()).toBe("column");
  });
});

describe("Espace Pro's setup and refusals as handoff 4's part 6 draws them (F01 to F08)", () => {
  const window = Dimensions.get("window");
  // A 390-point phone at its own text size, as the frames are drawn.
  beforeEach(() => {
    Dimensions.set({ window: { ...window, width: 390, fontScale: 1 } });
  });
  afterEach(async () => {
    await act(() => {
      Dimensions.set({ window });
    });
  });

  const flat = (node: TestInstance | undefined): ViewStyle & TextStyle =>
    StyleSheet.flatten(node?.props.style as StyleProp<ViewStyle & TextStyle>) ?? {};
  const style = (id: string) => flat(screen.getByTestId(id));
  // A text within a text (`Room`) belongs to its line.
  const lines = (node: TestInstance): TestInstance[] =>
    node.type === "Text" ? [node] : node.children.flatMap((child) => (typeof child === "string" ? [] : lines(child)));
  const holdsIcon = (node: TestInstance): boolean =>
    node.type === "RNSVGSvgView" || node.children.some((child) => typeof child !== "string" && holdsIcon(child));
  const heldBack = (id: string) =>
    (screen.getByTestId(id).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;
  /** The panel a line sits in: the nearest view with an edge. */
  function card(line: string): TestInstance {
    for (let up = screen.getByText(line).parent; up; up = up.parent) if (flat(up).borderWidth) return up;
    throw new Error(`no panel around ${line}`);
  }
  /** Every line on the screen, in order, without the spaces that hang past a line's end (`HANG`). */
  const read = (root: TestInstance | null) => texts(root).map((line) => line.trimEnd());

  test("F01: a file the check refused puts its card on the critical edge, the words kept where they were; its actions across the card, the gallery's led by the photo's sign", async () => {
    await show("M01-photo-refusee");
    const card = style("register-photo");
    expect(card).toMatchObject({ borderWidth: 2, borderColor: color.critical, padding: 15 });
    expect(holdsIcon(screen.getByTestId("register-photo-gallery"))).toBe(true);
    expect(holdsIcon(screen.getByTestId("register-photo-camera"))).toBe(false);
  });

  test("F01, F02: once the branch exists its city and zone are read in the fields' place, not as fields", async () => {
    await show("M01-photo-refusee");
    const kept = within(screen.getByTestId("register-place-kept"));
    for (const name of ["Ville, Ouagadougou", "Zone, Gounghin"]) {
      const place = kept.getByLabelText(name);
      expect(place.props.accessible).toBe(true);
      expect(place.props.accessibilityRole).toBeUndefined();
      expect(place.props.onPress ?? place.props.onClick).toBeUndefined();
      expect(holdsIcon(place)).toBe(true);
    }
    expect(kept.getByText(tp("register.placeKept"))).toBeTruthy();
    expect(screen.queryByTestId("register-zone")).toBeNull();
  });

  test("F02: « Documents demandés » over the documents; one still to add says so without the critical edge", async () => {
    const { root } = await show("M01-pieces-demandees");
    const all = read(root);
    expect(all.indexOf("Documents demandés")).toBeGreaterThan(all.indexOf("Photo choisie, envoyée avec le dossier."));
    expect(all.indexOf("Documents demandés")).toBeLessThan(all.indexOf("Pièce d’identité"));
    expect(screen.getByText("Documents demandés").props.accessibilityRole).toBe("header");
    expect(style("register-document-branch_document").borderColor).not.toBe(color.critical);
    expect(style("register-document-identity_document").borderColor).not.toBe(color.critical);
    // No documents asked, no heading over none.
    await show("M01-photo-refusee");
    expect(screen.queryByText("Documents demandés")).toBeNull();
  });

  test("F03: a document's name and the hours take the wider side of their row; stacked, none is shared", async () => {
    await show("M01-dossier-incomplet-pieces");
    const [name, state] = lines(screen.getByLabelText("Justificatif de la boutique, À ajouter"));
    expect([flat(name).flex, flat(state).flex]).toEqual([5, 2]);
    const [label, hours] = lines(screen.getByTestId("file-hours"));
    expect([flat(label).flex, flat(hours).flex]).toEqual([2, 5]);
    const [business, value] = lines(screen.getByLabelText("Entreprise, Maison Awa"));
    expect([flat(business).flex, flat(value).flex]).toEqual([1, 1]);
    await act(() => {
      Dimensions.set({ window: { ...window, width: 390, fontScale: 2 } });
    });
    for (const line of lines(screen.getByLabelText("Justificatif de la boutique, À ajouter")))
      expect(flat(line).flex).toBeUndefined();
  });

  test("F04: while the elements are sent, a piece chosen is no longer asked for, « Voir mon dossier » is held and support isn't offered", async () => {
    await show("M02-informations-demandees-envoi");
    expect(heldBack("verification-file")).toBe(true);
    expect(screen.queryByTestId("verification-support")).toBeNull();
    expect(screen.queryByText(tp("resend.photoAdd"))).toBeNull();
    expect(screen.queryByText(tp("resend.photoReplace"))).toBeNull();
    expect(screen.queryByText(tp("resend.photoLine"))).toBeNull();
    // Before it's sent, both ways out are offered and the photo is still asked for.
    await show("M02-informations-demandees");
    expect(heldBack("verification-file")).toBe(false);
    expect(screen.getByTestId("verification-support")).toBeTruthy();
    expect(screen.getByText(tp("resend.photoReplace"))).toBeTruthy();
  });

  test("F05: several drafts are counted by kind under the question", async () => {
    await show("M03-garder-les-brouillons");
    expect(screen.getByText("Garder les brouillons pour Pissy ?")).toBeTruthy();
    expect(screen.getByLabelText("Réponse à une demande, 1 brouillon")).toBeTruthy();
    expect(screen.getByLabelText("Proposition de produit, 1 brouillon")).toBeTruthy();
    // The question's sheet: the control's edge, its foot square on the page.
    expect(style("switch-question")).toMatchObject({
      borderColor: color.control,
      borderTopLeftRadius: 16,
      borderBottomLeftRadius: 0,
      borderBottomRightRadius: 0,
    });
    // One draft is named in the sentence, not counted.
    await show("M03-garder-le-brouillon");
    expect(screen.queryByTestId("switch-drafts")).toBeNull();
  });

  test.each([
    ["M03-acces-refuse", "stock", "Caisse"],
    ["M03-acces-refuse-demandes", "requests", "Finance"],
    ["M03-acces-refuse-equipe", "staff", "Responsable"],
    ["M03-acces-refuse-ventes", "sales", "Vente"],
  ])(
    "%s (F06 to F08): the role in the header, what's refused, who can give the right beside its sign, then the way back",
    async (id, what, role) => {
      const { root } = await show(id);
      const all = read(root);
      expect(proMode()).toBe(`Espace Pro · ${role}`);
      expect(screen.getByTestId(`denied-${what}`)).toBeTruthy();
      // Only the owner manages the team, which its card says already: nobody else to ask (F07).
      const how = tp("branches.denied.howTitle");
      expect(all.includes(how)).toBe(what !== "staff");
      if (what !== "staff") expect(holdsIcon(card(how))).toBe(true);
      const order = [tp("branches.denied.heading"), ...(what === "staff" ? [] : [how]), "Revenir à Boutique"];
      const at = order.map((line) => all.lastIndexOf(line));
      expect(at).not.toContain(-1);
      expect(at).toEqual([...at].sort((a, b) => a - b));
    },
  );
});

// « Aucun prix à confirmer » lost « confirmer » at 200 % text on Android 15 (docs/LIMITATIONS.md, 2026-12-21): the
// shots of `app/st3-shop-prices` at `9a29065`.
test("a card's title keeps room after its words, in a status and in a failure, so the last one is always drawn", async () => {
  await show("M08-aucun-produit");
  expect(texts(screen.getByTestId("prices-empty")).slice(0, 2)).toEqual([tp("prices.emptyTitle"), ROOM]);
  await show("M08-pas-ouvert");
  expect(texts(screen.getByTestId("prices-hidden")).slice(0, 2)).toEqual([tp("prices.hidden.prices_off"), ROOM]);
});

describe("M07 and M11 (slice 6)", () => {
  const NBSP = "\u00A0";
  const NNBSP = "\u202F";
  const awaPlace = tp("scope", { business: fixtures.pro.business, branch: fixtures.pro.branch });
  const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style as StyleProp<ViewStyle>);

  test("F12 names the category after its parent, says what Mon Bro does with it, and who sees the photo", async () => {
    await show("M07-produit-propose");
    expect(screen.getByText("Vêtements · Polos")).toBeTruthy();
    expect(screen.getByText(tp("proposals.then"))).toBeTruthy();
    expect(screen.getByText(tp("attach.evidenceNone"))).toBeTruthy();
    expect(screen.getByTestId("propose-condition-new").props.accessibilityState).toMatchObject({ checked: true });
  });

  test("F13 dates the proposal in branch time, read in full to a screen reader; Mes produits says where each one stands", async () => {
    await show("M07-en-revue");
    expect(screen.getByText(tp("proposals.sent.at", { when: "2 décembre à 09:05" }))).toBeTruthy();
    expect(screen.getByLabelText(tp("proposals.sent.at", { when: "mercredi 2 décembre 2026 à 09:05" }))).toBeTruthy();
    expect(screen.getByText(tp("proposals.consentGiven"))).toBeTruthy();
    await show("M07-mes-produits");
    expect(screen.getByTestId(`products-pending-status-${labProposals.submitted.id}`)).toHaveTextContent(
      tp("proposals.status.submitted"),
    );
    // One refused is seen, not followed: its answer came.
    const refused = labProposals.refused.id;
    expect(screen.getByTestId(`products-pending-status-${refused}`)).toHaveTextContent(tp("proposals.status.rejected"));
    const see = screen.getByTestId(`products-pending-follow-${refused}`);
    expect(within(see).getByText(tp("proposals.pending.see"))).toBeTruthy();
    expect(see.props.accessibilityLabel).toBe(
      tp("proposals.pending.seeOn", { product: "Savon de Marseille, Le Chat" }),
    );
  });

  test("a proposal's times stand under its state's card, each beside its clock and read in full; one waiting says « En revue », one withdrawn says nothing more (F24, F26, F27)", async () => {
    await show("M07-ma-proposition");
    expect(within(screen.getByTestId("proposal-status")).queryByText(/Proposition envoyée/u)).toBeNull();
    expect(screen.getByTestId("proposal-sent-at").props.accessibilityLabel).toBe(
      tp("proposals.sent.at", { when: formatFullDateTime("2026-12-02T09:05:00.000Z") }),
    );
    expect(screen.getByText(tp("proposals.sent.status"))).toBeTruthy();
    expect(screen.queryByTestId("proposal-decided-at")).toBeNull();
    await show("M07-proposition-rejetee");
    expect(screen.getByTestId("proposal-decided-at").props.accessibilityLabel).toBe(
      tp("proposals.view.decidedAt", { when: formatFullDateTime("2026-12-02T11:00:00.000Z") }),
    );
    // Refused, its title and Studio's reason say it all.
    expect(screen.queryByTestId("proposal-status")).toBeNull();
    expect(screen.queryByTestId("proposal-foot")).toBeNull();
    await show("M07-proposition-retiree");
    expect(screen.queryByTestId("proposal-status")).toBeNull();
    expect(screen.queryByTestId("proposal-decided-at")).toBeNull();
    expect(screen.queryByTestId("proposal-foot")).toBeNull();
  });

  test("the withdrawal's question: the product, what it stops under the warning, « Garder ma proposition » beside « Retirer » (F28)", async () => {
    await show("M07-retirer-proposition");
    expect(screen.getByText("Polo en coton · L · Coton")).toBeTruthy();
    expect(screen.getAllByText(tp("proposals.withdraw.confirm"))).toHaveLength(2);
    expect(screen.getByText(tp("proposals.withdraw.body"))).toBeTruthy();
    expect(screen.getByTestId("proposal-withdraw-keep").props.accessibilityState).toMatchObject({ disabled: false });
    // A try nobody knows the end of: said right under the title, the withdrawal's button held.
    await show("M07-retirer-proposition-sans-reponse");
    const words = texts(screen.getByTestId("proposal-withdrawing")).map((one) => one.trim());
    expect(words.indexOf(tp("stopped.retry"))).toBeGreaterThan(words.indexOf(tp("proposals.withdraw.title")));
    expect(words.indexOf(tp("stopped.retry"))).toBeLessThan(words.indexOf(tp("proposals.withdraw.confirm")));
    expect(screen.getByTestId("proposal-withdraw-confirm").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByTestId("proposal-withdraw-keep").props.accessibilityState).toMatchObject({ disabled: false });
  });

  test("F14 says when the catalog team asked, with its clock, in full to a screen reader; F14 draws the private photo's box with its button, F12 the camera first and no empty box", async () => {
    await show("M07-informations-demandees");
    const at = within(screen.getByTestId("proposal-request")).getByText("2 décembre à 10 h");
    expect(at.props.testID).toBe("proposal-request-at");
    expect(at.props.accessibilityLabel).toBe(formatFullDateTime("2026-12-02T10:00:00.000Z"));
    expect(
      within(screen.getByTestId("proposal-photo")).getByLabelText(tp("proposals.pending.photoSpoken")),
    ).toBeTruthy();
    expect(screen.getByTestId("proposal-photo-gallery").props.accessibilityLabel).toBe(tp("attach.evidenceJoin"));
    await show("M07-produit-propose");
    const photo = within(screen.getByTestId("propose-photo"));
    expect(photo.queryByLabelText(tp("proposals.pending.photoSpoken"))).toBeNull();
    expect(photo.getAllByRole("button")[0]?.props.testID).toBe("propose-photo-camera");
    expect(photo.getByRole("button", { name: tp("attach.evidenceAdd") }).props.testID).toBe("propose-photo-gallery");
  });

  test("a proposal's product stands beside its catalog photo's place, with « Pas de photo » in it and nothing more (F15, F24 to F27)", async () => {
    for (const id of [
      "M07-proposition-refusee",
      "M07-ma-proposition",
      "M07-proposition-non-enregistree",
      "M07-proposition-rejetee",
      "M07-proposition-retiree",
    ]) {
      await show(id);
      const card = within(screen.getByTestId("proposal-summary"));
      expect(card.getByText("Polo en coton")).toBeTruthy();
      expect(card.getByText(tp("products.photoNone"))).toBeTruthy();
      expect(card.queryByText(tp("products.photoKind.exact"))).toBeNull();
    }
  });

  test("three numbers, each read as one, the free stock last and in units: 'Libres, 15 unités' (ADR-067)", async () => {
    await show("M11-historique");
    expect(screen.getByTestId("stock-counts-on-hand").props.accessibilityLabel).toBe(
      `${tp("stock.onHand")}, 50${NBSP}unités`,
    );
    // What buyers reserved and the Plan d'offre's units together, the second said under it.
    expect(screen.getByTestId("stock-counts-reserved").props.accessibilityLabel).toBe(
      `${tp("stock.reserved")}, 35${NBSP}unités`,
    );
    expect(screen.getByTestId("stock-counts-pooled")).toHaveTextContent(tp("stock.pooled", { n: "30" }));
    expect(screen.getByTestId("stock-counts-free").props.accessibilityLabel).toBe(
      `${tp("stock.free")}, 15${NBSP}unités`,
    );
  });

  test("a movement reads as one: its reason and units, who recorded it and when in full, and what happened", async () => {
    await show("M11-historique");
    expect(screen.getByTestId("stock-movement-mvt_2").props.accessibilityLabel).toBe(
      [
        `${tp("stock.reason.discrepancy")}, −2${NBSP}unités`,
        tp("stock.by", { who: "Awa", when: formatFullDateTime("2026-12-02T09:05:00.000Z") }),
        "Casse au déchargement",
      ].join(". "),
    );
    // A later count shows the change it made (R02).
    expect(screen.getByText(tp("stock.reason.count"))).toBeTruthy();
    expect(screen.getByText(`+2${NBSP}unités`)).toBeTruthy();
  });

  test("a reservation's hold and release say what became of their units, unsigned, by Mon Bro (R02, FQ48)", async () => {
    await show("M11-historique");
    expect(screen.getByTestId("stock-movement-mvt_release").props.accessibilityLabel).toBe(
      [
        `${tp("stock.reason.release")}, 2${NBSP}unités libérées`,
        tp("stock.by", { who: tp("stock.byReservation"), when: formatFullDateTime("2026-12-02T07:50:00.000Z") }),
      ].join(". "),
    );
    expect(screen.getByTestId("stock-movement-mvt_reserve").props.accessibilityLabel).toBe(
      [
        `${tp("stock.reason.reserve")}, 2${NBSP}unités réservées`,
        tp("stock.by", { who: tp("stock.byReservation"), when: formatFullDateTime("2026-12-01T18:20:00.000Z") }),
      ].join(". "),
    );
  });

  test("a reservation handed over at the counter says its units were, by the person who confirmed it (R02)", async () => {
    await show("M11-historique");
    expect(screen.getByTestId("stock-movement-mvt_handover").props.accessibilityLabel).toBe(
      [
        `${tp("stock.reason.handover")}, 2${NBSP}unités remises`,
        tp("stock.by", { who: "Awa", when: formatFullDateTime("2026-12-01T16:45:00.000Z") }),
      ].join(". "),
    );
  });

  test("a movement's units: what became of a reservation's, what a first or unchanged count found, else the change, signed (R02)", () => {
    const units = (
      reason: Parameters<typeof movementUnits>[0]["reason"],
      on_hand_delta: number,
      reserved_delta: number,
      version_after = 4,
      pooled_delta = 0,
    ) =>
      movementUnits({
        reason,
        on_hand_delta,
        reserved_delta,
        pooled_delta,
        counts_after: { on_hand: 50, free: 50, reserved: 0, pooled: 0 },
        version_after,
      });
    expect(units("reserve", 0, 1)).toBe(`1${NBSP}unité réservée`);
    expect(units("reserve", 0, 1200)).toBe(`1${NNBSP}200${NBSP}unités réservées`);
    expect(units("release", 0, -1)).toBe(`1${NBSP}unité libérée`);
    expect(units("release", 0, -3)).toBe(`3${NBSP}unités libérées`);
    expect(units("handover", -1, -1)).toBe(`1${NBSP}unité remise`);
    expect(units("handover", -2, -2)).toBe(`2${NBSP}unités remises`);
    // A plan's: what it set aside is the pool's own number, never the reservations' beside it.
    expect(units("pool", 0, 0, 4, 1)).toBe(`1${NBSP}unité mise de côté`);
    expect(units("pool", 0, 0, 4, 30)).toBe(`30${NBSP}unités mises de côté`);
    expect(units("allot", 0, 2, 4, -1)).toBe(`1${NBSP}unité réservée`);
    expect(units("allot", 0, 1, 4, -2)).toBe(`2${NBSP}unités réservées`);
    expect(units("unpool", 0, 0, 4, -1)).toBe(`1${NBSP}unité libérée`);
    expect(units("unpool", 0, 0, 4, -29)).toBe(`29${NBSP}unités libérées`);
    expect(units("count", 50, 0, 1)).toBe(`50${NBSP}unités`);
    expect(units("count", 0, 0)).toBe(`50${NBSP}unités`);
    expect(units("count", 2, 0)).toBe(`+2${NBSP}unités`);
    expect(units("count", -1, 0)).toBe(`−1${NBSP}unité`);
    expect(units("discrepancy", -4, 0)).toBe(`−4${NBSP}unités`);
    expect(units("received", 12, 0)).toBe(`+12${NBSP}unités`);
  });

  test("removing more than the free stock says how many promised units will be missing, and only then (F38)", async () => {
    const committed = await show("M11-ecart");
    expect(screen.getByTestId("stock-gap-check")).toBeTruthy();
    expect(screen.getByText(tp("stock.willTitle", { units: `2${NBSP}unités` }))).toBeTruthy();
    await committed.unmount();
    await render(
      <StockGap
        header={null}
        label={labCatalog.tv.label}
        condition="Neuf"
        place={tp("scope", { business: fixtures.pro.business, branch: fixtures.pro.branch })}
        counts={{ on_hand: 10, free: 10, reserved: 0, pooled: 0 }}
        present="7"
        onPresent={noop}
        motive=""
        onMotive={noop}
        missing={3}
        onSave={noop}
      />,
    );
    expect(screen.queryByTestId("stock-gap-check")).toBeNull();
    expect(screen.getByText(tp("stock.gapPreview", { units: `3${NBSP}unités` }))).toBeTruthy();
  });

  test("a count on a merged reference names the one it became, under the article, its way on the page's one action (F31)", async () => {
    await show("M11-reference-fusionnee");
    expect(screen.getByTestId("stock-count-refusal")).toBeTruthy();
    expect(screen.getByText(tp("stock.errors.mergedTitle"))).toBeTruthy();
    expect(screen.getByText(tp("stock.errors.merged", { label: "Smart TV 43 pouces · écran plat" }))).toBeTruthy();
    expect(screen.getByRole("button", { name: tp("stock.openNext") })).toBeTruthy();
    // The dock names the branch over it (T20); the save, the counts and the count's line are gone.
    const words = texts(screen.getByTestId("stock-count-form")).map((one) => one.trim());
    expect(words.slice(words.lastIndexOf(awaPlace))).toEqual([awaPlace, tp("stock.openNext")]);
    expect(screen.queryByTestId("stock-count-save")).toBeNull();
    expect(screen.queryByTestId("stock-count-counts")).toBeNull();
    // The panel before the fields, which keep what was typed, held.
    expect(words.indexOf(tp("stock.errors.mergedTitle"))).toBeLessThan(words.indexOf(tp("stock.counted")));
    expect(screen.getByTestId("stock-counted").props.value).toBe("50");
    expect(screen.getByTestId("stock-counted").props.editable).toBe(false);
    expect(screen.getByTestId("stock-count-note").props.editable).toBe(false);
  });

  test("the stock's list: « Ajouter des produits » outlined; a line lacking units on the critical edge (F29, F33)", async () => {
    await show("M11-stock-manquant");
    const words = texts(screen.getByTestId("stock-list")).map((one) => one.trim());
    expect(words.at(-1)).toBe(tp("products.add"));
    expect(style("stock-add")?.backgroundColor).not.toBe(color.forest);
    const line = screen.getByTestId(`stock-line-${labCatalog.tv.id}-new`);
    expect(line.props.accessibilityRole).toBe("link");
    // What's to settle comes first, on the page and in what's heard.
    expect(words.indexOf(labCatalog.tv.label)).toBeLessThan(words.indexOf(labCatalog.riz.label));
    expect(line.props.accessibilityLabel).toContain(
      `${labCatalog.tv.label}. ${tp("stock.short", { units: `2${NBSP}unités` })}`,
    );
    const edges = (id: string) =>
      StyleSheet.flatten((screen.getByTestId(id).children[0] as TestInstance).props.style as StyleProp<ViewStyle>);
    expect(edges(`stock-line-${labCatalog.tv.id}-new`)).toMatchObject({
      borderLeftWidth: 3,
      borderLeftColor: color.critical,
    });
    expect(edges("stock-line-var_riz_parfume_marque_du_marche_25kg-new")?.borderLeftColor).not.toBe(color.critical);
    // With none, adding some is the one thing to do.
    await show("M11-aucun-article");
    expect(style("stock-add")?.backgroundColor).toBe(color.forest);
  });

  test("a product not counted yet stands under those counted, saying so in place of its numbers; its first count says it too, and nothing else is asked", async () => {
    await show("M11-stock");
    const [product] = labProducts.registered;
    const id = `stock-line-${product?.variant.id ?? ""}-new`;
    const line = screen.getByTestId(id);
    expect(line.props.accessibilityLabel).toBe(
      `${product?.variant.title ?? ""}. Neuf${NBSP}· ${tp("stock.notCounted")}`,
    );
    const names = texts(screen.getByTestId("stock-list")).map((one) => one.trim());
    const at = (label: string) => names.indexOf(label);
    expect(at("Smart TV 43 pouces")).toBeLessThan(at("Ventilateur sur pied 16 pouces"));
    expect(at("Ventilateur sur pied 16 pouces")).toBeLessThan(at(product?.variant.title ?? ""));
    await show("M11-comptage-premier");
    expect(screen.getByTestId("stock-count-new")).toHaveTextContent(tp("stock.newLine"));
    expect(screen.queryByTestId("stock-count-counts")).toBeNull();
    expect(screen.queryAllByRole("radio")).toEqual([]);
  });

  test("the history leads with the count, the discrepancy at the page's end (R02)", async () => {
    await show("M11-historique");
    expect(style("stock-count")?.backgroundColor).toBe(color.forest);
    const words = texts(screen.getByTestId("stock-history")).map((one) => one.trim());
    expect(words.slice(-2)).toEqual([tp("stock.gap"), tp("stock.count")]);
    expect(style("stock-gap")?.borderColor).toBe("transparent");
  });

  test("units missing: how many, in a panel over the numbers, and the two actions outlined at the page's end (F34)", async () => {
    await show("M11-historique-manquant");
    const words = texts(screen.getByTestId("stock-history")).map((one) => one.trim());
    const missing = words.indexOf(tp("stock.checkTitle", { units: `2${NBSP}unités` }));
    expect(missing).toBeGreaterThan(-1);
    expect(missing).toBeLessThan(words.indexOf(tp("stock.onHand")));
    expect(words.slice(-2)).toEqual([tp("stock.count"), tp("stock.gap")]);
    for (const id of ["stock-count", "stock-gap"]) expect(style(id)?.borderColor).toBe(color.forest);
    // A first count says what it found.
    expect(screen.getByTestId("stock-movement-mvt_first").props.accessibilityLabel).toContain(
      `${tp("stock.reason.countFirst")}, 7${NBSP}unités.`,
    );
  });

  test("a reservation held by a case says « Remise suspendue » in a panel of its own; a stock exception in the critical colour; the way to it a button (F35)", async () => {
    await show("M12-dossier-et-ecart");
    const held = `shop-reservation-${labShopReservations.held.id}`;
    expect(texts(screen.getByTestId(`${held}-held`))).toEqual([
      tp("counter.suspended.title"),
      ROOM,
      tp("reservations.held"),
    ]);
    expect(screen.getByTestId(`${held}-words`).props.accessibilityLabel).toContain(
      `${tp("counter.suspended.title")}. ${tp("reservations.held")}`,
    );
    const short = `shop-reservation-${labShopReservations.short.id}`;
    expect(StyleSheet.flatten(screen.getByTestId(`${short}-stock`).props.style as StyleProp<TextStyle>)).toMatchObject({
      color: color.critical,
      fontSize: type.secondary.fontSize,
    });
    expect(screen.getByTestId(`${held}-open`).props.accessibilityRole).toBe("button");
    expect(screen.getByTestId(`${held}-open`).props.accessibilityLabel).toBe(
      tp("reservations.openLabel", { reference: spokenReference(labShopReservations.held.reference) }),
    );
  });

  test("no request yet: Mes produits is a button under the panel (R03)", async () => {
    await show("M05-aucune-demande");
    const products = screen.getByTestId("leads-to-products");
    expect(products.props.accessibilityRole).toBe("button");
    expect(
      texts(screen.getByTestId("pro-requests"))
        .slice(-2)
        .map((one) => one.trim()),
    ).toEqual([tp("leads.toProducts"), tp("back")]);
    // As over the list: the title (R03); the panel names no place, the header does.
    expect(screen.getByRole("header", { name: tp("leads.title") })).toBeTruthy();
    expect(screen.queryByText(awaPlace)).toBeNull();
  });

  test("offline, the count and the discrepancy are disabled with the reason beside them (T52)", async () => {
    await show("M11-hors-connexion");
    expect(screen.getByTestId("stock-history-stale")).toBeTruthy();
    expect(screen.getByTestId("stock-count").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByTestId("stock-gap").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText(tp("stopped.offlineReason"))).toBeTruthy();
    // F30: the two at the page's end, over their one reason.
    const words = texts(screen.getByTestId("stock-history")).map((one) => one.trim());
    expect(words.slice(-3)).toEqual([tp("stock.count"), tp("stock.gap"), tp("stopped.offlineReason")]);
  });

  test("units keep their figure and word together, the groups split by a narrow no-break space (T48)", () => {
    expect(unitsWord(1)).toBe(`1${NBSP}unité`);
    expect(unitsWord(0)).toBe(`0${NBSP}unité`);
    expect(unitsWord(-2)).toBe(`2${NBSP}unités`);
    expect(unitsWord(1_000_000)).toBe(`1${NNBSP}000${NNBSP}000${NBSP}unités`);
    expect(packWord({ count: 1 })).toBe(tp("catalog.pack1"));
    expect(packWord({ count: 6, container: "bouteille", size: { value: 1.5, unit: "l" } })).toBe(
      `6 × bouteille de 1,5${NBSP}l`,
    );
    expect(packWord({ count: 12 })).toBe("Lot de 12");
    expect(packWord({ count: 1, size: { value: 500, unit: "g" } })).toBe(`500${NBSP}g`);
  });

  describe("a row's value under its label when the text is large for the screen", () => {
    const window = Dimensions.get("window");
    afterEach(async () => {
      await act(() => {
        Dimensions.set({ window });
      });
    });

    // Stage 1's M07 / Proposition refusée: "Catégorie · Alimentation" broke mid-word at 200 % on the
    // emulator; the proposal's card keeps the rule (slice 3b).
    test.each([
      [390, 2, "stacks", false],
      [320, 1.3, "stacks", false],
      [390, 1.3, "keeps the row", true],
      [320, 1, "keeps the row", true],
    ])("%i points at text ×%d %s, the row still read as one", async (width, fontScale, _what, row) => {
      Dimensions.set({ window: { ...window, width, fontScale } });
      await show("M07-ma-proposition");
      const line = screen.getByLabelText(`${tp("proposals.category")}, Vêtements · Polos`);
      const style = StyleSheet.flatten(line.props.style as StyleProp<ViewStyle>);
      expect(style?.flexDirection ?? "column").toBe(row ? "row" : "column");
    });

    // M11's movements (R02): beside a large reason, « 2 unités réservées » had no room of its own.
    test.each([
      [390, 2, "stacks", false],
      [320, 1.3, "stacks", false],
      [390, 1.3, "keeps the row", true],
      [320, 1, "keeps the row", true],
    ])("%i points at text ×%d, a movement's units %s with its reason", async (width, fontScale, _what, row) => {
      Dimensions.set({ window: { ...window, width, fontScale } });
      await show("M11-historique");
      const head = screen.getByTestId("stock-movement-mvt_reserve").children[0] as TestInstance;
      const style = StyleSheet.flatten(head.props.style as StyleProp<ViewStyle>);
      expect(texts(head)).toEqual([tp("stock.reason.reserve"), `2${NBSP}unités réservées`, ROOM]);
      expect(style?.flexDirection ?? "column").toBe(row ? "row" : "column");
    });

    // A product's card head (M13's first page): beside the photo, "Photo du catalogue" broke mid-word at 200 %; F38
    // puts the photo under the title.
    test.each([
      [390, 2, "stacks", false],
      [320, 1.3, "stacks", false],
      [390, 1.3, "keeps the photo beside the title", true],
      [320, 1, "keeps the photo beside the title", true],
    ])("%i points at text ×%d, a product card's head %s", async (width, fontScale, _what, row) => {
      Dimensions.set({ window: { ...window, width, fontScale } });
      await show("M13-produit-et-stock");
      const head = screen.getByTestId(/^products-head-/u);
      const style = StyleSheet.flatten(head.props.style as StyleProp<ViewStyle>);
      expect(style?.flexDirection ?? "column").toBe(row ? "row" : "column");
    });

    // Mes produits and the search: the name, the price and what's left, before a photo they have no room beside.
    test.each([
      ["M07-mes-produits", 390, 2, 0],
      ["M07-recherche", 390, 2, 0],
      ["M07-mes-produits", 320, 1, 4],
      ["M07-recherche", 390, 1.3, 4],
    ])("%s, %i points at text ×%d: %i photos beside the products' names", async (id, width, fontScale, photos) => {
      Dimensions.set({ window: { ...window, width, fontScale } });
      await show(id);
      expect(screen.queryAllByText(tp("products.photoNone"), { includeHiddenElements: true })).toHaveLength(photos);
      expect(screen.getAllByTestId(/^products-item-/u)).toHaveLength(4);
    });

    // B05 / Corriger l'extraction: beside the photo, « Famille du catalogue » broke letter by letter at
    // 200 %; part 1's F31 puts the photo under the product's words (app/st2a-frames).
    test.each([
      [390, 2, "stacks", false],
      [320, 1.3, "stacks", false],
      [390, 1.3, "keeps the photo beside the words", true],
      [320, 1, "keeps the photo beside the words", true],
    ])("%i points at text ×%d, the guidance's product row %s", async (width, fontScale, _what, row) => {
      Dimensions.set({ window: { ...window, width, fontScale } });
      await show("B05-corriger-l-extraction");
      const head = screen.getByTestId("guide-head-product");
      const style = StyleSheet.flatten(head.props.style as StyleProp<ViewStyle>);
      expect(style?.flexDirection ?? "column").toBe(row ? "row" : "column");
    });

    // B08's new product (part 4's F36), as part 3's F05: beside « Fixée par le produit » at 200 %, a
    // catalog's one-word label had a third of the card's width; the tag goes under it.
    test.each([
      [390, 2, "stacks", false],
      [320, 1.3, "stacks", false],
      [390, 1.3, "keeps the tag beside the label", true],
      [320, 1, "keeps the tag beside the label", true],
    ])("%i points at text ×%d, a fixed value's head %s", async (width, fontScale, _what, row) => {
      Dimensions.set({ window: { ...window, width, fontScale } });
      await show("B08-verifier-nouveau-produit");
      const head = screen.getByTestId("edit-product-brand-head");
      const style = StyleSheet.flatten(head.props.style as StyleProp<ViewStyle>);
      expect(style?.flexDirection ?? "column").toBe(row ? "row" : "column");
    });

    // B09 / Offre modifiée (F33): at 200 % « Nouveau total » broke onto two lines beside the earlier
    // total; the two totals stack instead.
    test.each([
      [390, 2, "stacks", false],
      [320, 1.3, "stacks", false],
      [390, 1.3, "keeps them side by side", true],
      [320, 1, "keeps them side by side", true],
    ])("%i points at text ×%d, F33's two totals %s", async (width, fontScale, _what, row) => {
      Dimensions.set({ window: { ...window, width, fontScale } });
      await show("B09-offre-modifiee");
      const totals = screen.getByTestId("offer-before-after");
      const style = StyleSheet.flatten(totals.props.style as StyleProp<ViewStyle>);
      expect(style?.flexDirection ?? "column").toBe(row ? "row" : "column");
    });

    // B22 / Prix modifié (F40): at 320 points the old total broke before « CFA » beside the new one in
    // the amount's size; below 360 points at the text's size the two stack.
    test.each([
      [390, 2, "stacks", false],
      [390, 1.3, "stacks", false],
      [320, 1, "stacks", false],
      [390, 1, "keeps them side by side", true],
    ])("%i points at text ×%d, F40's two totals %s", async (width, fontScale, _what, row) => {
      Dimensions.set({ window: { ...window, width, fontScale } });
      await show("B22-prix-modifie");
      const totals = screen.getByTestId("reserve-totals");
      const style = StyleSheet.flatten(totals.props.style as StyleProp<ViewStyle>);
      expect(style?.flexDirection ?? "column").toBe(row ? "row" : "column");
    });
  });
});

describe("B22's status cards (F39, F41, F43)", () => {
  const edgeOf = (node: TestInstance) =>
    (
      Object.assign({}, ...[node.props.style as object | object[]].flat(3).filter(Boolean)) as {
        borderLeftColor?: string;
      }
    ).borderLeftColor;

  // The frames draw these cards on the neutral panel's control edge, not forest or critical: the
  // shots of `6c6c5de` had the expired and cancelled cards in forest and the suspended one in red.
  test.each([
    ["B22-reservation-expiree", "reservation-status"],
    ["B22-annulee", "reservation-status"],
    ["B22-boutique-suspendue", "reservation-suspended"],
  ])("%s: %s on the control edge, its words saying the state", async (id, testID) => {
    await show(id);
    expect(edgeOf(screen.getByTestId(testID))).toBe(color.control);
  });

  // Handed over, on the forest edge (F46).
  test("B23-deja-remis: its status on the forest edge", async () => {
    await show("B23-deja-remis");
    expect(edgeOf(screen.getByTestId("reservation-status"))).toBe(color.forest);
  });

  // One page: the code's card is on it while the reservation can be collected, and nowhere else.
  test.each([
    ["B22-ma-reservation", true],
    ["B22-boutique-suspendue", true],
    ["B23-conteste", false],
    ["B22-reservation-expiree", false],
    ["B22-annulee", false],
    ["B23-deja-remis", false],
  ])("%s: the code's card on the page: %s", async (id, there) => {
    await show(id);
    expect(screen.queryByTestId("pickup-code-card") !== null).toBe(there);
    // « À retirer » says it can be collected; otherwise the status says what happened, once.
    expect(screen.queryByTestId("reservation-state") !== null).toBe(there);
    expect(screen.queryByTestId("reservation-status") !== null).toBe(!there);
  });
});

describe("B08's list, detail and managing rebuilt from handoff 4's part 4 (slice 8.4a)", () => {
  const held = (id: string) =>
    (screen.getByTestId(id).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;
  const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style as StyleProp<ViewStyle>);
  const COMMANDS = ["manage-edit", "manage-zones", "manage-extend", "manage-close"];
  /** An outlined button (handoff 0's secondary), not a text button or a link. */
  const outlined = { borderColor: color.forest, backgroundColor: color.surface };
  /** Where a testID first shows in the screen as drawn, top to bottom. */
  const at = (id: string) => JSON.stringify(screen.toJSON()).indexOf(`"testID":"${id}"`);

  test("the list: the television in progress; the history's four, each with its status in words (F01, F02)", async () => {
    await show("B08-liste");
    expect(screen.getAllByTestId(/^mine-int_[a-z0-9_]+$/u).map((one) => one.props.testID as string)).toEqual([
      "mine-int_tv43_a",
    ]);
    await show("B08-historique");
    const history = screen.getAllByTestId(/^mine-int_[a-z0-9_]+$/u).map((one) => one.props.testID as string);
    expect(history).toEqual(["mine-int_ventilo", "mine-int_tv43_old", "mine-int_hisense", "mine-int_tcl"]);
    expect(screen.getByTestId("mine-int_tcl-state")).toHaveTextContent(tb("mine.states.removed"));
    expect(screen.getByTestId("mine-int_tv43_old-offers").props.children).toBe(tb("mine.offersNone"));
  });

  test("the list offline: part 3's notice, its neutral edge, the list's own words (F04)", async () => {
    await show("B08-hors-connexion");
    expect(style("searches-stale")).toMatchObject({ borderLeftColor: color.control });
    expect(within(screen.getByTestId("searches-stale")).getByText(tb("mine.offlineBody"))).toBeTruthy();
  });

  test("the detail offline: the notice, the offers' way open, every command held (F05)", async () => {
    await show("B08-detail-hors-connexion");
    expect(style("request-stale")).toMatchObject({ borderLeftColor: color.control });
    expect(held("request-compare")).toBe(false);
    for (const id of COMMANDS) expect([id, held(id)]).toEqual([id, true]);
  });

  test("a request not there: « Revenir à Recherches » in the dock (F06)", async () => {
    await show("B08-introuvable");
    expect(screen.getByTestId("request-gone-back").props.accessibilityLabel).toBe(tb("mine.backList"));
  });

  test("offers received: a plain card with the publishing date and « Comparer les offres » outlined (F07)", async () => {
    await show("B08-offres-recues");
    expect(within(screen.getByTestId("request-offers")).getByTestId("request-published")).toBeTruthy();
    expect(within(screen.getByTestId("request-offers")).getByTestId("request-compare")).toBeTruthy();
    expect(style("request-compare")).toMatchObject(outlined);
    for (const id of COMMANDS) expect([id, held(id)]).toEqual([id, false]);
  });

  test("conversations: the newest message first, none after; a closed one tagged (F08)", async () => {
    await show("B08-conversations");
    expect(screen.getAllByTestId(/^request-conversation-[^-]+$/u).map((one) => one.props.testID as string)).toEqual([
      "request-conversation-thr_tv43_awa",
      "request-conversation-thr_tv43_wend",
      "request-conversation-thr_tv43_boutique_a",
    ]);
    expect(screen.getByTestId("request-conversation-thr_tv43_wend-tag")).toHaveTextContent(tb("thread.readOnlyTitle"));
    expect(screen.queryByTestId("request-conversation-thr_tv43_awa-tag")).toBeNull();
  });

  test("fulfilled and removed: the offers and the help as outlined buttons (F09, F10)", async () => {
    await show("B08-terminee");
    expect(style("request-compare")).toMatchObject(outlined);
    await show("B08-retiree");
    expect(at("request-removed")).toBeLessThan(at("request-help"));
    expect(within(screen.getByTestId("request-removed")).queryByTestId("request-help")).toBeNull();
    expect(style("request-help")).toMatchObject(outlined);
  });

  test("the questions: the product's card, the note beside its icon, the way out a button (F12, F13)", async () => {
    await show("B08-fermer");
    expect(within(screen.getByTestId("manage-ask-product")).getByText("Téléviseur 43 pouces")).toBeTruthy();
    expect(screen.getByTestId("manage-ask-body")).toBeTruthy();
    expect(style("manage-keep")).toMatchObject(outlined);
    await show("B08-rouvrir-terminee");
    expect(screen.getByTestId("manage-ask-product")).toBeTruthy();
  });

  test("zones to add: the search under its label, the city's zones in a card, nothing ticked, nothing to send (F16)", async () => {
    await show("B08-ajouter-des-zones");
    expect(screen.getByTestId("publish-zones-list")).toBeTruthy();
    expect(screen.getByTestId("publish-zone-zone_ouaga_2000").props.accessibilityState).toMatchObject({
      checked: false,
    });
    expect(held("manage-zones-send")).toBe(true);
  });

  test("results above the request; « Aucune boutique » under the status (F15, F18, F19)", async () => {
    await show("B08-prolongee");
    expect(at("manage-extended")).toBeLessThan(at("request-state"));
    await show("B08-recherche-changee");
    expect(at("manage-changed")).toBeLessThan(at("request-state"));
    await show("B08-aucune-boutique-maintenant");
    expect(at("request-state")).toBeLessThan(at("manage-noneNow"));
    expect(at("manage-noneNow")).toBeLessThan(at("request-expired"));
    expect(screen.getByTestId("request-history")).toBeTruthy();
  });

  test("an action not confirmed: the notice, the time of the last read, every command held but « Réessayer » (F20)", async () => {
    await show("B08-action-non-confirmee");
    expect(style("manage-lost")).toMatchObject({ borderLeftColor: color.control });
    expect(at("manage-lost")).toBeLessThan(at("request-read-at"));
    expect(at("request-read-at")).toBeLessThan(at("request-state"));
    expect(held("manage-retry")).toBe(false);
    for (const id of COMMANDS) expect([id, held(id)]).toEqual([id, true]);
  });
});

describe("B08's edit rebuilt from handoff 4's part 4 (slice 8.4b)", () => {
  const held = (id: string) =>
    (screen.getByTestId(id).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;
  const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style as StyleProp<ViewStyle>);
  /** An outlined button (handoff 0's secondary), not a text button or a link. */
  const outlined = { borderColor: color.forest, backgroundColor: color.surface };
  const neutral = { borderLeftColor: color.control };
  /** Where a testID first shows in the screen as drawn, top to bottom. */
  const at = (id: string) => JSON.stringify(screen.toJSON()).indexOf(`"testID":"${id}"`);
  /** Whether a button draws the refresh arrow, which only a try again takes. */
  const refreshes = (id: string) => {
    const draws = (node: TestInstance | string): boolean =>
      typeof node !== "string" && ((node.props as { d?: unknown }).d === ICONS.refresh || node.children.some(draws));
    return draws(screen.getByTestId(id));
  };

  test("the form: « Vérifier » held while nothing changed (F21)", async () => {
    await show("B08-modifier");
    expect(at("edit-nothing")).toBeLessThan(at("edit-next"));
    expect(held("edit-next")).toBe(true);
  });

  test("the same short form as B06: the product, what a shop needs, then the precisions' line", async () => {
    await show("B08-modifier");
    const order = ["compose-product", "compose-quantity", "compose-condition-new", "compose-budget", "compose-precise"];
    expect(order.map(at)).toEqual([...order.map(at)].sort((a, b) => a - b));
    expect(at("compose-product")).toBeGreaterThan(-1);
    expect(screen.queryByTestId("compose-precisions")).toBeNull();
  });

  test("leaving: « Continuer à modifier » over « Abandonner mes modifications », outlined (F22)", async () => {
    await show("B08-abandonner-modifications");
    expect(at("edit-leave-stay")).toBeLessThan(at("edit-leave-drop"));
    expect(style("edit-leave-stay")).toMatchObject({ backgroundColor: color.forest });
    expect(style("edit-leave-drop")).toMatchObject(outlined);
  });

  test("a description with contact details: offers kept, a neutral note, the description before and after, the budget apart (F23)", async () => {
    await show("B08-modification-coordonnees");
    expect(style("edit-minor")).toMatchObject({ borderLeftColor: color.forest });
    expect(style("edit-contact")).toMatchObject(neutral);
    expect(screen.getByTestId("edit-change-description-before").props.children).toBe(
      "Je cherche un téléviseur neuf de 43 pouces, Smart TV avec Wi-Fi.",
    );
    expect(screen.queryByTestId("edit-description")).toBeNull();
    expect(at("edit-change-description")).toBeLessThan(at("edit-zones"));
    expect(at("edit-changes")).toBeLessThan(at("private-budget"));
    expect(held("edit-save")).toBe(false);
    expect(held("edit-keep-editing")).toBe(false);
  });

  test("a material edit: a neutral notice, the quantity before and after under the product, then every condition (F24)", async () => {
    await show("B08-verifier-modifications");
    expect(style("edit-material")).toMatchObject(neutral);
    expect(at("edit-product")).toBeLessThan(at("edit-change-quantity"));
    expect(at("edit-change-quantity")).toBeLessThan(at("edit-terms-quantity"));
    expect(screen.getByTestId("edit-change-quantity-before").props.children).toBe("1");
    expect(screen.getByTestId("edit-change-quantity-after").props.children).toBe("2");
    expect(StyleSheet.flatten(screen.getByTestId("edit-change-quantity-before").props.style)).toMatchObject({
      textDecorationLine: "line-through",
    });
    expect(screen.getByTestId("edit-description")).toBeTruthy();
    // The budget on one line, for the articles asked together.
    expect(plainText("private-budget-amount")).toBe("Ton budget pour 2 articles : 150 000 F CFA");
  });

  test("a lower budget: the budget before struck, then the new one, and the lock note (F25)", async () => {
    await show("B08-verifier-budget");
    expect(screen.getByTestId("private-budget-before").props.children).toBe(formatAmount(150_000));
    expect(at("private-budget-before")).toBeLessThan(at("private-budget-amount"));
    expect(screen.getByText(tb("edit.lowerBudget"))).toBeTruthy();
    // Nothing shops read changes: no « Ce qui change ».
    expect(screen.queryByTestId("edit-changes")).toBeNull();
  });

  test("saved: what the offers become, once (F26)", async () => {
    await show("B08-recherche-modifiee");
    expect(screen.getByTestId("edit-done-line-0").props.children).toBe(tb("edit.doneReconfirm", { count: "2" }));
    expect(screen.queryByTestId("edit-done-line-1")).toBeNull();
  });

  test("an answer lost: the notice's « Réessayer » the one way; the save and the form held (F27)", async () => {
    await show("B08-modification-non-confirmee");
    expect(style("edit-stop-lost")).toMatchObject(neutral);
    expect(at("edit-stop-lost")).toBeLessThan(at("edit-material"));
    expect(style("edit-retry")).toMatchObject(outlined);
    expect(refreshes("edit-retry")).toBe(true);
    expect(held("edit-retry")).toBe(false);
    expect(held("edit-save")).toBe(true);
    expect(held("edit-keep-editing")).toBe(true);
  });

  test.each(["B08-modification-recherche-changee", "B08-modification-recherche-expiree"])(
    "%s: « Voir ma recherche » in the notice, no way back into the form (F28, F29)",
    async (id) => {
      await show(id);
      expect(style("edit-stop-see")).toMatchObject(outlined);
      expect(refreshes("edit-stop-see")).toBe(false);
      expect(held("edit-save")).toBe(true);
      expect(screen.queryByTestId("edit-keep-editing")).toBeNull();
    },
  );

  test("no shop for the terms: the 4K requirement before and after, after the conditions; « Modifier mes critères » (F31)", async () => {
    await show("B08-modification-sans-boutique");
    expect(held("edit-stop-form")).toBe(false);
    expect(refreshes("edit-stop-form")).toBe(false);
    expect(at("edit-terms-alternatives")).toBeLessThan(at("edit-change-answer-resolution"));
    expect(at("edit-change-answer-resolution")).toBeLessThan(at("edit-description"));
    expect(screen.getByTestId("edit-change-answer-resolution-after").props.children).toBe(
      tb("compose.required", { label: "4K" }),
    );
    expect(held("edit-save")).toBe(true);
    expect(held("edit-keep-editing")).toBe(true);
  });

  test("the new photo gone: offers kept, the photo added and its private box; the notice's way back (F32)", async () => {
    await show("B08-modification-photo-indisponible");
    expect(screen.getByTestId("edit-minor")).toBeTruthy();
    expect(screen.getByTestId("edit-change-photo")).toBeTruthy();
    expect(screen.getByText(tb("edit.photo"))).toBeTruthy();
    expect(screen.getByText(tb("publish.photoNote"))).toBeTruthy();
    expect(at("edit-change-photo")).toBeLessThan(at("edit-zones"));
    expect(held("edit-stop-form")).toBe(false);
    expect(held("edit-save")).toBe(true);
    expect(held("edit-keep-editing")).toBe(true);
  });

  test("the request's product gone: its card under the notice; « Choisir un autre produit » over « Voir ma recherche » (F33)", async () => {
    await show("B08-modification-produit-retire");
    expect(at("compose-gone")).toBeLessThan(at("edit-gone-product"));
    expect(at("edit-choose-product")).toBeLessThan(at("edit-see"));
    expect(screen.getByTestId("edit-see").props.accessibilityRole).toBe("button");
  });

  test("a new product: new and current, its card, its brand fixed, « Toutes marques » dropped, then the conditions (F36)", async () => {
    await show("B08-verifier-nouveau-produit");
    expect(at("edit-change-product")).toBeLessThan(at("edit-product"));
    expect(at("edit-product")).toBeLessThan(at("edit-product-brand"));
    expect(at("edit-product-brand")).toBeLessThan(at("edit-dropped-brands"));
    expect(at("edit-dropped-brands")).toBeLessThan(at("edit-terms-condition"));
    // The brand once fixed, not again among the conditions.
    expect(screen.queryByTestId("edit-terms-brand")).toBeNull();
  });

  test("the new product gone: « Choisir un autre produit » in the notice; the save and the form held (F37)", async () => {
    await show("B08-modification-nouveau-produit-retire");
    expect(style("edit-stop-product")).toMatchObject(outlined);
    expect(held("edit-stop-product")).toBe(false);
    expect(held("edit-save")).toBe(true);
    expect(held("edit-keep-editing")).toBe(true);
  });
});

describe("B09's conversations rebuilt from handoff 4's part 3 (slice 8.3c)", () => {
  const held = (id: string) =>
    (screen.getByTestId(id).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;
  const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style as StyleProp<ViewStyle>);

  test("the messages' corner is cut small on the author's side, a hidden one's edge dashed; the offer's way a button (F31, F32)", async () => {
    await show("B09-conversation-message-masque");
    const [mine, theirs] = screen.getAllByTestId(/^thread-bubble-msg_[^-]+_\d+$/u);
    if (!mine || !theirs) throw new Error("two messages");
    expect(StyleSheet.flatten(mine.props.style as StyleProp<ViewStyle>)).toMatchObject({
      borderRadius: 16,
      borderBottomRightRadius: 4,
    });
    expect(StyleSheet.flatten(theirs.props.style as StyleProp<ViewStyle>)).toMatchObject({
      borderBottomLeftRadius: 4,
      borderStyle: "dashed",
    });
    expect(screen.getByTestId("thread-offer").props.accessibilityRole).toBe("button");
    expect(held("thread-send")).toBe(true);
  });

  test("words that look like contact details: a neutral note, « Envoyer » free (F33)", async () => {
    await show("B09-conversation-coordonnees");
    expect(style("thread-contact")).not.toMatchObject({ borderLeftColor: color.critical });
    expect(held("thread-send")).toBe(false);
  });

  test("a send in doubt holds its words and « Envoyer »; « Réessayer » is the way (F34)", async () => {
    await show("B09-conversation-non-confirmee");
    expect(screen.getByTestId("thread-field").props.editable).toBe(false);
    expect(held("thread-send")).toBe(true);
    expect(held("thread-retry")).toBe(false);
  });

  test("a conversation not there leads back to the request from the dock (F35)", async () => {
    await show("B09-conversation-introuvable");
    expect(screen.getByTestId("thread-gone-back").props.accessibilityLabel).toBe(tb("thread.backRequest"));
  });

  test("the report's panel opens under its button, still there, with no reason chosen (F36)", async () => {
    await show("B09-conversation-signaler");
    expect(screen.getByTestId("thread-report-msg_tv43_2")).toBeTruthy();
    expect(style("thread-report-panel")).toMatchObject({ borderWidth: 2, borderColor: color.forest });
    for (const one of screen.getAllByTestId(/^thread-report-reason-/u))
      expect(one.props.accessibilityState).toMatchObject({ checked: false });
    expect(held("thread-report-send")).toBe(true);
  });

  test("reported: « Message signalé » in the button's place and the thanks under it (F37)", async () => {
    await show("B09-conversation-signale");
    expect(screen.getByTestId("thread-reported-msg_tv43_2").props.children).toBe(tb("thread.report.done"));
    expect(screen.getByTestId("thread-report-thanks-msg_tv43_2")).toBeTruthy();
  });

  test("a report in doubt: its reason, comment, send, « Annuler » and button held; « Réessayer » the way (F38)", async () => {
    await show("B09-conversation-signalement-non-confirme");
    expect(screen.getByTestId("thread-report-reason-contact_details").props.accessibilityState).toMatchObject({
      checked: true,
      disabled: true,
    });
    expect(screen.getByTestId("thread-report-note").props.editable).toBe(false);
    expect(held("thread-report-send")).toBe(true);
    expect(held("thread-report-cancel")).toBe(true);
    expect(held("thread-report-msg_tv43_2")).toBe(true);
    expect(held("thread-report-retry")).toBe(false);
  });

  test("a conversation with no offer: Maison Awa · Gounghin, « Revenir à ma recherche » under « Envoyer » (F39)", async () => {
    await show("B09-conversation-sans-offre");
    expect(screen.getByTestId("thread-branch").props.children).toBe("Maison Awa");
    expect(screen.queryByTestId("thread-offer")).toBeNull();
    expect(screen.getByTestId("thread-back-request").props.accessibilityLabel).toBe(tb("thread.backRequest"));
  });
});

describe("B07 and B09 rebuilt from handoff 4's part 3 (slice 8.3b)", () => {
  const held = (id: string) =>
    (screen.getByTestId(id).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;

  test("the zones to add are searched in a field under its own label, with no magnifier (F18)", async () => {
    await show("B07-ajouter-des-zones");
    const label = screen.getByText(tb("prefs.zonesSearch"));
    expect(label.type).toBe("Text");
    expect(screen.getByTestId("publish-zones-search").props.placeholder).toBe(tb("prefs.zonesSearch"));
    expect(screen.getByTestId("zones-done").props.accessibilityRole).toBe("button");
  });

  test("the count being read is a line of its own, not a card (F19)", async () => {
    await show("B07-comptage");
    expect(screen.getByTestId("publish-counting").type).toBe("Text");
    expect(held("preview-publish")).toBe(true);
  });

  test.each([
    // [state, the notice's « Réessayer », « Modifier ma recherche » held]
    ["B07-publication-impossible", true, false],
    ["B07-publication-non-confirmee", true, true],
    ["B07-trop-d-essais", false, false],
  ] as const)(
    "%s: the dock waits; « Réessayer » in the notice: %s; « Modifier » held: %s (F22 to F24)",
    async (id, retry, edit) => {
      await show(id);
      expect(held("preview-publish")).toBe(true);
      expect(screen.queryByTestId("preview-retry") !== null).toBe(retry);
      expect(screen.getByTestId("preview-edit").props.accessibilityRole).toBe("button");
      expect(held("preview-edit")).toBe(edit);
    },
  );

  test("the comparison offline says when it was last read, beside its clock, as F26 does, and holds each offer", async () => {
    await show("B09-comparer-hors-ligne");
    const line = screen.getByLabelText(/^Dernière actualisation · mercredi/);
    expect(line.props.accessible).toBe(true);
    for (const one of screen.getAllByTestId(/^compare-open-/))
      expect(one.props.accessibilityState).toMatchObject({ disabled: true });
  });

  test("a sheet in the Lab carries the state's ready mark, as the window on top (F25, F27)", async () => {
    for (const id of ["B09-trier", "B09-decliner"]) {
      const draw = REGISTRY[id];
      if (!draw) throw new Error(`no state ${id}`);
      const { unmount } = await render(<LabMark.Provider value={`lab-ready-${id}`}>{draw()}</LabMark.Provider>);
      expect(screen.getByTestId(`lab-ready-${id}`)).toBeTruthy();
      await unmount();
    }
  });
});

// Every handoff 4 frame draws a catalog product's head the same way (`.mediahead`): a badge or label
// above it, then the title and its lines beside the photo's 126-point column, tops aligned, the
// photo's words in 12 points (app/st2a-frames-photo-head).
describe("the catalog product's head as handoff 4 draws it", () => {
  const window = Dimensions.get("window");
  afterEach(async () => {
    await act(() => {
      Dimensions.set({ window });
    });
  });

  // A 390-point phone at its own text size, as the frames are drawn.
  beforeEach(() => {
    Dimensions.set({ window: { ...window, width: 390, fontScale: 1 } });
  });

  const flat = (node: TestInstance): ViewStyle & TextStyle =>
    StyleSheet.flatten(node.props.style as StyleProp<ViewStyle & TextStyle>) ?? {};
  const nodes = (node: TestInstance) =>
    node.children.filter((child): child is TestInstance => typeof child !== "string");

  /** The head's row: the photo's nearest ancestor laid out as a row. */
  function rowOf(photo: TestInstance): TestInstance {
    for (let node = photo.parent; node; node = node.parent) if (flat(node).flexDirection === "row") return node;
    throw new Error("the photo has no row");
  }

  /** Where `text` sits among `node`'s parent's children, against `node` itself: before it or not. */
  function before(text: string, node: TestInstance): boolean {
    const parent = node.parent;
    if (!parent) throw new Error("no parent");
    const siblings = nodes(parent);
    const at = siblings.findIndex((one) => texts(one).some((words) => words.trim() === text));
    expect(at).toBeGreaterThanOrEqual(0);
    return at < siblings.indexOf(node);
  }

  const photos = () => screen.getAllByTestId(/^find-photo-/, { includeHiddenElements: true });
  /** The heads' photos: a model's card has its photo across it (`wide`). */
  const headPhotos = () => photos().filter((photo) => flat(photo).alignSelf !== "stretch");

  // [state, what sits above the head, or null]
  test.each([
    ["B08-fermer", tb("find.family")],
    ["B08-verifier-modifications", tb("find.family")],
    ["B22-mes-reservations", null],
  ] as const)("%s: the words, then the photo's place in a small column, tops aligned", async (id, above) => {
    await show(id);
    expect(headPhotos().length).toBeGreaterThan(0);
    for (const photo of headPhotos()) {
      const row = rowOf(photo);
      expect(flat(row).alignItems).toBe("flex-start");
      expect(flat(photo)).toMatchObject({ width: 92, minHeight: 72 });
      const [words, last] = [nodes(row)[0], nodes(row).at(-1)];
      if (!words || !last) throw new Error("an empty row");
      expect(flat(words).flex).toBe(1);
      // The photo is the row's last child, or in it (B22's card hides it from a screen reader).
      const inLast =
        last === photo ||
        within(last)
          .queryAllByTestId(/^find-photo-/, { includeHiddenElements: true })
          .includes(photo);
      expect(inLast).toBe(true);
      if (above) {
        expect(within(row).queryByText(above, { includeHiddenElements: true })).toBeNull();
        expect(before(above, row)).toBe(true);
      }
    }
  });

  // Publishing a request, a reservation and its receipt say each thing once (docs/plans/simple-publish.md,
  // simple-reservation.md; T71): no photo in the catalog, no empty frame; a photo keeps its label.
  test.each([
    "B05-resultats",
    "B05-modele-a-preciser",
    "B06-etape-1",
    "B06-modele",
    "B07-apercu-boutique",
    "B07-recherche-publiee",
    "B08-modifier",
    "B22-a-retirer",
    "B22-ma-reservation",
    "B23-conteste",
    "B24-paye-avec-frais",
  ])("%s draws no photo frame where the catalog has none", async (id) => {
    await show(id);
    expect(screen.queryAllByTestId(/^find-photo-/, { includeHiddenElements: true })).toHaveLength(0);
  });

  test("the guidance's product row has its label above the head (part 1's F03)", async () => {
    await show("B05-corriger-l-extraction");
    const head = screen.getByTestId("guide-head-product");
    expect(flat(head).flexDirection).toBe("row");
    expect(texts(head)).not.toContain(tb("find.family"));
    expect(before(tb("find.family"), head)).toBe(true);
  });

  test("with no photo: « Pas de photo », small, and nothing of a kind", async () => {
    await show("B08-fermer");
    const [photo] = headPhotos();
    if (!photo) throw new Error("no photo");
    expect(flat(photo)).toMatchObject({
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: color.control,
      backgroundColor: color.cream,
    });
    const words = within(photo).getAllByText(/./, { includeHiddenElements: true });
    expect(words.map((one) => texts(one).join("").trim())).toEqual([tb("find.photoNone")]);
    expect(words.map(flat)[0]).toMatchObject({ fontSize: 12, lineHeight: 16, color: color.secondary });
  });

  test("at 130 % the column grows with the text, the head still a row", async () => {
    Dimensions.set({ window: { ...window, width: 390, fontScale: 1.3 } });
    await show("B08-fermer");
    const [photo] = headPhotos();
    if (!photo) throw new Error("no photo");
    expect(flat(rowOf(photo)).flexDirection).toBe("row");
    expect(flat(photo).width).toBe(120);
  });

  test("at 200 % the photo's place goes under the words, across the card", async () => {
    Dimensions.set({ window: { ...window, width: 390, fontScale: 2 } });
    await show("B08-fermer");
    const [photo] = photos();
    if (!photo) throw new Error("no photo");
    expect(flat(photo).width).toBeUndefined();
    expect(() => rowOf(photo)).toThrow("the photo has no row");
  });
});

describe("B08's suggestion as handoff 4's part 4 draws it (F38 to F45)", () => {
  const window = Dimensions.get("window");
  afterEach(async () => {
    await act(() => {
      Dimensions.set({ window });
    });
  });

  // A 390-point phone at its own text size, as the frames are drawn.
  beforeEach(() => {
    Dimensions.set({ window: { ...window, width: 390, fontScale: 1 } });
  });

  const flat = (node: TestInstance): ViewStyle & TextStyle =>
    StyleSheet.flatten(node.props.style as StyleProp<ViewStyle & TextStyle>) ?? {};
  /** Whether a node or one under it is an icon (an SVG). */
  const holdsIcon = (node: TestInstance): boolean =>
    node.type === "RNSVGSvgView" || node.children.some((child) => typeof child !== "string" && holdsIcon(child));
  /** The nearest ancestor laid out as a row. */
  function rowOf(node: TestInstance): TestInstance {
    for (let up = node.parent; up; up = up.parent) if (flat(up).flexDirection === "row") return up;
    throw new Error("no row");
  }
  /** Words with their spaces plain: dates hold no-break spaces. */
  const plain = (list: readonly string[]) => list.map((one) => one.replace(/\s/gu, " "));
  /** The testIDs in the screen's order, each once. */
  function orderOf(root: TestInstance): string[] {
    const seen: string[] = [];
    const walk = (node: TestInstance) => {
      const id = node.props.testID as unknown;
      if (typeof id === "string" && !seen.includes(id)) seen.push(id);
      for (const child of node.children) if (typeof child !== "string") walk(child);
    };
    walk(root);
    return seen;
  }

  test("F38: when it was sent beside its clock; the brand as a row and the details under a rule; the exchanges in one card", async () => {
    await show("B08-ma-suggestion");
    const sent = screen.getByTestId("suggestion-sent-at");
    expect(plain(texts(sent))).toEqual([tb("suggest.card.sentOn", { date: "2 décembre à 10:10" })]);
    expect(holdsIcon(rowOf(sent))).toBe(true);

    const brand = screen.getByTestId("suggestion-brand");
    expect(brand.props.accessibilityLabel).toBe(`${tb("suggest.view.brand")}, ${labSuggest.brand}`);
    expect(flat(brand).flexDirection).toBe("row");
    const details = screen.getByTestId("suggestion-details");
    expect(flat(details).borderTopWidth).toBe(1);
    expect(texts(details)).toEqual([tb("suggest.view.details"), labSuggest.details]);
    // The details read as text under their bold title, not as a value in bold.
    expect(flat(within(details).getByText(labSuggest.details)).fontFamily).not.toBe(
      flat(within(details).getByText(tb("suggest.view.details"))).fontFamily,
    );

    const exchanges = screen.getByTestId("suggestion-exchanges");
    expect(plain(texts(exchanges))).toEqual(
      plain([
        tb("suggest.view.exchanges"),
        tb("suggest.view.request"),
        labSuggest.question,
        "2 décembre à 11 h",
        tb("suggest.view.answer"),
        labSuggest.answer,
        "2 décembre à 12 h",
      ]),
    );
    for (const at of ["suggestion-exchange-0-at", "suggestion-exchange-1-at"])
      expect(holdsIcon(rowOf(within(exchanges).getByTestId(at)))).toBe(true);
    // The cards' titles are headings for a screen reader, as the frames' h2 and h3; the card's own at a
    // section's size.
    for (const title of [tb("suggest.view.exchanges"), tb("suggest.view.request"), tb("suggest.view.answer")])
      expect(within(exchanges).getByText(title).props.accessibilityRole).toBe("header");
    expect(flat(within(exchanges).getByText(tb("suggest.view.exchanges"))).fontSize).toBe(type.section.fontSize);
    expect(within(details).getByText(tb("suggest.view.details")).props.accessibilityRole).toBe("header");
    // A screen reader hears each date in full (T4).
    expect(within(exchanges).getByTestId("suggestion-exchange-0-at").props.accessibilityLabel).toBe(
      formatFullDateTime(new Date(labSuggest.askedAt)),
    );
  });

  test("F38: a brand the buyer didn't give reads « Non précisée »", async () => {
    await render(
      <SuggestionView
        onBack={noop}
        draft={null}
        suggestion={{
          id: labSuggest.id,
          status: "submitted",
          name: "Ventilateur sur pied",
          details: "Ventilateur sur pied. Référence à identifier.",
          sentAt: { text: "1er décembre à 10:10", spoken: "1er décembre à 10:10" },
          exchanges: [],
        }}
      />,
    );
    expect(screen.getByTestId("suggestion-brand").props.accessibilityLabel).toBe(
      `${tb("suggest.view.brand")}, ${tb("suggest.view.brandNone")}`,
    );
    expect(screen.queryByTestId("suggestion-exchanges")).toBeNull();
  });

  test("F39: the team's reason under its card's title, at a section's size", async () => {
    await show("B08-suggestion-refusee");
    const reason = screen.getByTestId("suggestion-reason");
    expect(texts(reason)).toEqual([tb("suggest.view.reason"), labSuggest.reason]);
    expect(flat(within(reason).getByText(tb("suggest.view.reason"))).fontSize).toBe(type.section.fontSize);
    expect(within(reason).getByText(tb("suggest.view.reason")).props.accessibilityRole).toBe("header");
    // Sent without its brand, as F39 draws it.
    expect(screen.getByTestId("suggestion-brand").props.accessibilityLabel).toBe(
      `${tb("suggest.view.brand")}, ${tb("suggest.view.brandNone")}`,
    );
  });

  test("F40: an answer with no answer back held as it went, its send held, « Réessayer » the way on", async () => {
    await show("B08-reponse-non-confirmee");
    expect(screen.getByTestId("suggestion-answer-lost")).toBeTruthy();
    expect(screen.getByTestId("suggestion-answer").props.editable).toBe(false);
    expect(flat(screen.getByTestId("suggestion-answer")).borderStyle).toBe("dashed");
    expect(screen.getByTestId("suggestion-answer-send").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByTestId("suggestion-answer-retry").props.accessibilityState).not.toMatchObject({
      disabled: true,
    });
  });

  test("F41: a first try's wait says nothing went; the answer free, its send held while the wait runs", async () => {
    await show("B08-reponse-trop-d-essais");
    const notice = screen.getByTestId("suggestion-answer-rateLimited");
    expect(within(notice).getByText(tb("suggest.rateLimitedBody"))).toBeTruthy();
    expect(within(notice).queryByText(tb("suggest.view.answerLostBody"))).toBeNull();
    expect(screen.getByTestId("suggestion-answer").props.editable).not.toBe(false);
    expect(screen.getByTestId("suggestion-answer-send").props.accessibilityState).toMatchObject({ disabled: true });
  });

  test("F44: the offline panel heads the screen, above the title, with « Réessayer » as a button", async () => {
    const { root } = await show("B08-suggestion-hors-ligne");
    if (!root) throw new Error("nothing drawn");
    const order = orderOf(root);
    expect(order.indexOf("suggestion-stale")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("suggestion-stale")).toBeLessThan(order.indexOf("suggestion-sent-at"));
    const all = texts(root);
    expect(all.indexOf(tb("home.offlineTitle"))).toBeLessThan(all.indexOf(tb("suggest.view.reviewTitle")));
    expect(screen.getByTestId("suggestion-retry").props.accessibilityRole).toBe("button");
    expect(screen.getByTestId("suggestion-exchanges")).toBeTruthy();
  });

  test("F45: the chips head the published requests, then the drafts and the line that says the suggestions weren't read", async () => {
    const { root } = await show("B08-suggestions-non-lues");
    if (!root) throw new Error("nothing drawn");
    const order = orderOf(root);
    const at = (id: string) => {
      const index = order.indexOf(id);
      expect([id, index >= 0]).toEqual([id, true]);
      return index;
    };
    expect(at("searches-current")).toBeLessThan(at("searches-published"));
    expect(at("searches-history")).toBeLessThan(at("searches-published"));
    expect(at("searches-published")).toBeLessThan(at("searches-drafts"));
    expect(at("searches-drafts")).toBeLessThan(at("searches-draft"));
    expect(at("searches-draft")).toBeLessThan(at("searches-suggestions-failed"));
    expect(screen.getByTestId("searches-create")).toBeTruthy();
  });
});

describe("« Ma réservation » with handoff 4's part 5's parts (F01 to F10), on one page", () => {
  const window = Dimensions.get("window");
  afterEach(async () => {
    await act(() => {
      Dimensions.set({ window });
    });
  });

  // A 390-point phone at its own text size, as the frames are drawn.
  beforeEach(() => {
    Dimensions.set({ window: { ...window, width: 390, fontScale: 1 } });
  });

  const flat = (node: TestInstance): ViewStyle & TextStyle =>
    StyleSheet.flatten(node.props.style as StyleProp<ViewStyle & TextStyle>) ?? {};
  const style = (id: string) => flat(screen.getByTestId(id));
  /** Whether a node or one under it is an icon (an SVG). */
  const holdsIcon = (node: TestInstance): boolean =>
    node.type === "RNSVGSvgView" || node.children.some((child) => typeof child !== "string" && holdsIcon(child));
  /** The nearest ancestor laid out as a row, or null. */
  function rowOf(node: TestInstance): TestInstance | null {
    for (let up = node.parent; up; up = up.parent) if (flat(up).flexDirection === "row") return up;
    return null;
  }
  /** The Text nodes under a node, in order. */
  function textNodes(node: TestInstance): TestInstance[] {
    const own = node.type === "Text" ? [node] : [];
    return [...own, ...node.children.flatMap((child) => (typeof child === "string" ? [] : textNodes(child)))];
  }
  /** An outlined button (handoff 0's secondary), a text button (no border), a filled one. */
  const outlined = { borderColor: color.forest, backgroundColor: color.surface };
  const bare = { borderColor: "transparent", backgroundColor: "transparent" };

  test("F01: the week's second line in the small type, the conversation and the report plain links, the cancellation a text button", async () => {
    await show("B22-ma-reservation");
    // The shop is in its card: beside the product, its condition and quantity alone.
    expect(texts(screen.getByTestId("reservation-head")).join(" ")).not.toContain("Wend");

    // The week's two lines, then « Voir la boutique » (B31, slice 9), which closes the branch's card.
    const pickup = textNodes(screen.getByTestId("reserve-pickup"));
    const link = textNodes(screen.getByTestId("reserve-shop")).length;
    const hours = pickup.slice(-2 - link, -link);
    expect(hours).toHaveLength(2);
    const [opening, closed] = hours;
    // The first beside its clock; the second under it, alone, in the small type.
    expect(opening && holdsIcon(rowOf(opening) ?? opening)).toBe(true);
    expect(closed && rowOf(closed)).toBeNull();
    expect(closed && flat(closed).fontSize).toBe(type.secondary.fontSize);

    for (const id of ["reservation-conversation", "reservation-report"])
      expect(screen.getByTestId(id).props.accessibilityRole).toBe("link");
    expect(style("reservation-cancel")).toMatchObject(bare);
  });

  test("F02: the question on the neutral edge, « Garder ma réservation » outlined, no conversation while it stands", async () => {
    await show("B22-annuler");
    expect(style("reservation-cancel-ask").borderLeftColor).toBe(color.control);
    expect(style("reservation-cancel-keep")).toMatchObject(outlined);
    expect(screen.queryByTestId("reservation-conversation")).toBeNull();
    expect(screen.queryByTestId("reservation-cancel")).toBeNull();
  });

  test("F03: part 3's notice with the clock, « Réessayer » outlined, the hold's length not said", async () => {
    await show("B22-a-retirer");
    const said = texts(screen.getByTestId("reserve-deadline"));
    expect(style("reserve-confirm")).not.toMatchObject(outlined);
    await show("B22-non-confirmee");
    const notice = screen.getByTestId("reserve-notice");
    expect(flat(notice).borderLeftColor).toBe(color.control);
    expect(holdsIcon(notice)).toBe(true);
    expect(texts(notice)).toEqual([tb("reserve.unconfirmedTitle"), ROOM, tb("reserve.unconfirmedBody")]);
    expect(style("reserve-confirm")).toMatchObject(outlined);
    expect(texts(screen.getByTestId("reserve-deadline"))).toEqual(said.slice(0, -1));
  });

  test("F04, F10: a reservation that can't be found says it in plain words beside the sign, on the neutral edge", async () => {
    await show("B22-introuvable");
    const gone = screen.getByTestId("reservation-gone");
    expect(flat(gone).borderLeftColor).toBe(color.control);
    expect(holdsIcon(gone)).toBe(true);
    const [words] = textNodes(gone);
    expect(words && texts(words)).toEqual([tb("reserve.gone")]);
    expect(words?.props.accessibilityRole).toBeUndefined();
    expect(words && flat(words).fontFamily).not.toBe(font.semibold);
  });

  test("F05: each card's « Voir ma réservation » a text button", async () => {
    await show("B22-mes-reservations-historique");
    const opens = screen.getAllByTestId(/^reservation-card-[^-]+-open$/u);
    expect(opens.length).toBeGreaterThan(1);
    for (const open of opens) {
      expect(flat(open)).toMatchObject(bare);
      expect(texts(open).map((one) => one.trim())).toEqual([tb("reserve.open")]);
    }
  });

  test("F06: the notice with the last visit's words, the deadline beside its clock, « Voir ma réservation » outlined", async () => {
    await show("B22-mes-reservations-hors-ligne");
    const stale = screen.getByTestId("my-reservations-stale");
    expect(flat(stale).borderLeftColor).toBe(color.control);
    expect(within(stale).getByText(tb("pickup.offlineBody"))).toBeTruthy();
    expect(within(stale).getByTestId("my-reservations-retry")).toBeTruthy();
    const [deadline] = screen.getAllByTestId(/^reservation-card-[^-]+-deadline$/u);
    expect(deadline && holdsIcon(rowOf(deadline) ?? deadline)).toBe(true);
    const [open] = screen.getAllByTestId(/^reservation-card-[^-]+-open$/u);
    expect(open && flat(open)).toMatchObject(outlined);
    expect(open && texts(open).map((one) => one.trim())).toEqual([tb("reserve.open")]);
  });

  test("F07: nothing said of « maintenant », the check behind, the code in its own area with the deadline above it, the question a plain card", async () => {
    await show("B23-nouveau-code");
    expect(texts(screen.getByTestId("reserve-pay"))).not.toContain(tb("reserve.payNothing"));
    expect(String(screen.getByTestId("reserve-pay").props.accessibilityLabel)).not.toContain(tb("reserve.payNothing"));
    expect(screen.queryByTestId("pickup-check")).toBeNull();
    expect(screen.queryByTestId("pickup-show")).toBeNull();
    const area = screen.getByTestId("pickup-code");
    expect(flat(area)).toMatchObject({ backgroundColor: color.cream, borderWidth: 1 });
    expect(within(area).getByTestId("pickup-digits")).toBeTruthy();
    expect(texts(area)).toEqual([labPickup.code]);
    expect(screen.getAllByTestId("reserve-deadline")).toHaveLength(1);
    const ask = screen.getByTestId("pickup-reissue-ask");
    expect(flat(ask).borderLeftWidth).toBeUndefined();
    expect(style("pickup-reissue-keep")).toMatchObject(outlined);
    expect(screen.queryByTestId("pickup-reissue")).toBeNull();
    // Asked from a text button under the code.
    await show("B23-pret-a-retirer");
    expect(style("pickup-reissue")).toMatchObject(bare);
    expect(screen.queryByTestId("pickup-reissue-ask")).toBeNull();
  });

  test("F08: the code masked in a dashed area, the notice with the clock, « Réessayer » outlined", async () => {
    await show("B23-nouveau-code-non-confirme");
    expect(screen.queryByTestId("pickup-digits")).toBeNull();
    const masked = screen.getByTestId("pickup-code-masked");
    expect(flat(masked).borderStyle).toBe("dashed");
    expect(texts(masked)).toEqual([tb("pickup.maskedTitle"), tb("pickup.maskedRetryBody")]);
    const notice = screen.getByTestId("pickup-reissue-unconfirmed");
    expect(flat(notice).borderLeftColor).toBe(color.control);
    expect(holdsIcon(notice)).toBe(true);
    expect(texts(notice)).toEqual([tb("pickup.reissueUnconfirmed")]);
    expect(style("pickup-reissue-retry")).toMatchObject(outlined);
    expect(screen.queryByTestId("pickup-reissue")).toBeNull();
    expect(screen.queryByTestId("pickup-reissue-ask")).toBeNull();
  });
});

describe("B24 as handoff 4's part 5 draws it (F11 to F22)", () => {
  const window = Dimensions.get("window");
  afterEach(async () => {
    await act(() => {
      Dimensions.set({ window });
    });
  });

  // A 390-point phone at its own text size, as the frames are drawn.
  beforeEach(() => {
    Dimensions.set({ window: { ...window, width: 390, fontScale: 1 } });
  });

  const flat = (node: TestInstance): ViewStyle & TextStyle =>
    StyleSheet.flatten(node.props.style as StyleProp<ViewStyle & TextStyle>) ?? {};
  const style = (id: string) => flat(screen.getByTestId(id));
  /** Whether a node or one under it is an icon (an SVG). */
  const holdsIcon = (node: TestInstance): boolean =>
    node.type === "RNSVGSvgView" || node.children.some((child) => typeof child !== "string" && holdsIcon(child));
  /** The texts under a node, each whole: the room at a text's end is inside it, not one of its own. */
  function textNodes(node: TestInstance): TestInstance[] {
    if (node.type === "Text") return [node];
    return node.children.flatMap((child) => (typeof child === "string" ? [] : textNodes(child)));
  }
  /** The testIDs under a node, in the order they're drawn. */
  function ids(node: TestInstance): string[] {
    const own = typeof node.props.testID === "string" ? [node.props.testID] : [];
    return [...own, ...node.children.flatMap((child) => (typeof child === "string" ? [] : ids(child)))];
  }
  const inside = (outer: string, inner: string) => ids(screen.getByTestId(outer)).includes(inner);
  const held = (id: string) =>
    (screen.getByTestId(id).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;
  const outlined = { borderColor: color.forest, backgroundColor: color.surface };
  /** Whether a node or one under it draws this icon's path. */
  const draws = (node: TestInstance, path: string): boolean =>
    (node.props as { d?: unknown }).d === path ||
    node.children.some((child) => typeof child !== "string" && draws(child, path));
  /** Part 3's notice: the neutral edge, the words in the body's regular type beside the sign. */
  function plainNotice(id: string, words: string) {
    const notice = screen.getByTestId(id);
    expect(flat(notice).borderLeftColor).toBe(color.control);
    expect(holdsIcon(notice)).toBe(true);
    const [line, ...more] = textNodes(notice);
    expect(more).toEqual([]);
    expect(line && texts(line)).toEqual([words]);
    expect(line && flat(line).fontFamily).toBe(font.regular);
  }

  test("F11: « Payé au comptoir » small, « Frais déjà inclus dans ce montant. » under the amount, the rows' labels small, the fee beside its amount, nothing at zero but what remains", async () => {
    await show("B24-paye-avec-frais");
    const paid = screen.getByTestId("receipt-paid");
    const [label, amount, included] = textNodes(paid);
    expect(label && texts(label)).toEqual([tb("receipt.paidAtCounter")]);
    expect(label && flat(label)).toMatchObject({ fontFamily: font.semibold, fontSize: type.secondary.fontSize });
    expect(amount && texts(amount)).toEqual(["130\u202F000\u00A0F\u00A0CFA"]);
    expect(included && texts(included)).toEqual(["Frais déjà inclus dans ce montant."]);
    expect(included && flat(included)).toMatchObject({ color: color.cream, fontSize: type.secondary.fontSize });
    expect(ids(paid)).not.toContain("receipt-paid-online");
    expect(ids(paid)).toContain("receipt-outstanding");
    const [feeLabel, feeAmount] = textNodes(screen.getByTestId("receipt-fee-0"));
    expect(feeLabel && texts(feeLabel)).toEqual(["Frais · Installation", ROOM]);
    expect(feeLabel && flat(feeLabel)).toMatchObject({ fontSize: type.secondary.fontSize, flex: 1 });
    // The amount never breaks: the label takes more lines (part 5's V02).
    expect(feeAmount && flat(feeAmount)).toMatchObject({ fontFamily: font.bold, flexShrink: 0 });
    expect(style("receipt-fee-0").alignItems).toBe("baseline");
    // The receipt's rows: the label as wide as its word, the value the rest of the row.
    const [warrantyLabel, warranty] = textNodes(screen.getByTestId("receipt-warranty"));
    expect(warrantyLabel && flat(warrantyLabel).flexShrink).toBe(0);
    expect(warranty && flat(warranty)).toMatchObject({ flex: 1, textAlign: "right" });
    // Each value with its room (`Room`), given back at the right edge: within a pixel of its box a
    // value lost its last word on Android. The row's gap keeps both on one line at 390.
    expect(texts(screen.getByTestId("receipt-warranty"))).toEqual([`${tb("receipt.warranty")}\u200A`, "12 mois", ROOM]);
    expect(style("receipt-warranty").gap).toBe(8);
    // The narrow no-break space is 0.12 em in Source Sans 3: at its 6 points, wider than the 0.48 a
    // bold « f » leans past its own at the body's 16, and no wider than the row gives back.
    const small = warranty?.children.find((child) => typeof child !== "string");
    expect(small && typeof small !== "string" && flat(small).fontSize).toBe(6);
    expect(warranty && flat(warranty).marginRight).toBe(ROOM_MARGIN);
    expect(ROOM_MARGIN).toBeCloseTo(-0.12 * 6);
    expect(ROOM).toBe("\u202F");
  });

  test("V02: a fee's long label whole, its amount never broken", async () => {
    await show("B24-frais-libelle-long");
    const [label, amount] = textNodes(screen.getByTestId("receipt-fee-0"));
    expect(label && texts(label)).toEqual(["Frais · Installation et réglage du téléviseur", ROOM]);
    expect(label?.props.numberOfLines).toBeUndefined();
    expect(label && flat(label).flex).toBe(1);
    expect(amount && flat(amount).flexShrink).toBe(0);
  });

  test("F12: each score chosen in forest with an ink edge, said beside its name, « Ton avis sera public » in the form, « Publier mon avis » docked", async () => {
    await show("B24-avis-a-publier");
    expect(style("receipt-rate-priceCompliance-5")).toMatchObject({
      backgroundColor: color.forest,
      borderColor: color.ink,
      borderWidth: 3,
      minHeight: touch,
    });
    expect(style("receipt-rate-priceCompliance-4")).toMatchObject({ backgroundColor: color.surface, minHeight: touch });
    expect(texts(screen.getByTestId("receipt-chosen-priceCompliance"))).toEqual([
      tb("receipt.review.score", { score: "5" }) + HANG,
    ]);
    const digit = (score: number) => textNodes(screen.getByTestId(`receipt-rate-priceCompliance-${String(score)}`))[0];
    expect([digit(5), digit(4)].map((one) => one && flat(one).fontFamily)).toEqual([font.bold, font.semibold]);
    expect(style("receipt-review-text").minHeight).toBe(112);
    const form = ids(screen.getByTestId("receipt-review-form"));
    expect(form.indexOf("receipt-review-text")).toBeLessThan(form.indexOf("receipt-review-public"));
    expect(form).not.toContain("receipt-review-publish");
    expect(texts(screen.getByTestId("receipt-review-public"))).toEqual([
      tb("receipt.review.publicTitle"),
      ROOM,
      tb("receipt.review.publicBody"),
    ]);
    expect(held("receipt-review-publish")).toBe(false);
  });

  test("F13: the refused words under their field, « Publier mon avis » held until they change, what is public still said", async () => {
    await show("B24-avis-refuse");
    expect(screen.getByText(tb("receipt.review.phoneRefused"))).toBeTruthy();
    expect(held("receipt-review-publish")).toBe(true);
    expect(screen.getByTestId("receipt-review-public")).toBeTruthy();
  });

  test("F14: the review held as sent, the notice with the clock on the neutral edge, « Publier mon avis » free", async () => {
    await show("B24-avis-non-confirme");
    plainNotice("receipt-review-notice", tb("receipt.review.unconfirmed"));
    expect(draws(screen.getByTestId("receipt-review-notice"), ICONS.clock)).toBe(true);
    const words = screen.getByTestId("receipt-review-text");
    expect(words.props.editable).toBe(false);
    expect(flat(words)).toMatchObject({ borderStyle: "dashed", backgroundColor: color.cream });
    expect(held("receipt-rate-service-5")).toBe(true);
    expect(held("receipt-review-publish")).toBe(false);
    const form = ids(screen.getByTestId("receipt-review-form"));
    expect(form.indexOf("receipt-review-public")).toBeLessThan(form.indexOf("receipt-review-notice"));
  });

  test("F15: the author's date outside what is public; the month in it; hidden, said under it in plain words", async () => {
    await show("B24-avis-masque");
    expect(inside("receipt-review-stored", "receipt-review-meta")).toBe(false);
    expect(inside("review-given", "receipt-review-meta")).toBe(true);
    expect(texts(screen.getByTestId("receipt-review-month"))).toEqual(["Décembre 2026"]);
    expect(inside("receipt-review-stored", "receipt-review-month")).toBe(true);
    // A rule under the last score, before the words.
    expect(style("receipt-review-collection").borderBottomWidth).toBe(1);
    expect(style("receipt-review-service").borderBottomWidth).toBeUndefined();
    expect(inside("receipt-review-stored", "receipt-review-hidden")).toBe(false);
    plainNotice("receipt-review-hidden", tb("receipt.review.hidden"));
  });

  test("F16: the branch's response in a card of its own inside what is public, its title in bold", async () => {
    await show("B24-avis-reponse");
    expect(inside("receipt-review-stored", "receipt-review-response")).toBe(true);
    // A card inside the review's: the smaller corners and padding of the frames' `.card .card`.
    expect(style("receipt-review-response")).toMatchObject(nested);
    const [title] = textNodes(screen.getByTestId("receipt-review-response"));
    expect(title && flat(title).fontFamily).toBe(font.bold);
  });

  test("F17: a purchase that can't be reviewed has the receipt alone, with no way to a review", async () => {
    await show("B24-sans-avis");
    expect(screen.getByTestId("receipt")).toBeTruthy();
    expect(screen.queryByTestId("receipt-review-open")).toBeNull();
    // One not reviewed yet docks « Donner mon avis »; one reviewed has the quiet way to it.
    await show("B24-paye-en-boutique");
    expect(screen.getByTestId("receipt-review-open").props.accessibilityRole).toBe("button");
    await show("B24-recu-avec-avis");
    expect(screen.getByTestId("receipt-review-open").props.accessibilityRole).toBe("link");
  });

  test("F22: a receipt that can't be found says it in plain words beside the sign, on the neutral edge", async () => {
    await show("B24-introuvable");
    plainNotice("receipt-gone", tb("receipt.gone"));
  });

  test("F18: the read under way is said to a screen reader", async () => {
    await show("B24-chargement");
    expect(texts(screen.getByTestId("receipt-loading"))).toEqual([tb("receipt.loading")]);
    expect(screen.getByTestId("receipt-loading").props.accessibilityLiveRegion).toBe("polite");
  });

  test("F19: nothing read and offline, the stop on the neutral edge with « Réessayer » outlined", async () => {
    await show("B24-hors-connexion");
    expect(style("receipt-offline").borderLeftColor).toBe(color.control);
    expect(texts(screen.getByTestId("receipt-offline")).map((one) => one.trim())).toEqual(
      expect.arrayContaining([tb("receipt.failed"), tb("receipt.failedBody"), tb("receipt.retry")]),
    );
    expect(style("receipt-offline-retry")).toMatchObject(outlined);
  });

  test("F20: read, then offline: « Hors connexion » with « Réessayer », the receipt kept", async () => {
    await show("B24-hors-connexion-lu");
    expect(style("receipt-stale").borderLeftColor).toBe(color.control);
    expect(texts(screen.getByTestId("receipt-stale")).map((one) => one.trim())).toEqual(
      expect.arrayContaining([tb("home.offlineTitle"), tb("receipt.retry")]),
    );
    expect(style("receipt-stale-retry")).toMatchObject(outlined);
    expect(screen.getByTestId("receipt-paid")).toBeTruthy();
  });

  test("F19 to F21: « Réessayer » asks for the read again at once, once a press, on each stop", async () => {
    const onRetry = jest.fn();
    const page = (props: Pick<ReceiptPageProps, "view" | "stopped" | "stale">) => (
      <ReceiptPage onBack={noop} onReview={noop} onHelp={noop} onPayment={null} simulated={false} {...props} />
    );
    const read = await render(page({ view: null, stopped: { kind: "offline", onRetry }, stale: null }));
    await fireEvent.press(screen.getByTestId("receipt-offline-retry"));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await read.rerender(page({ view: null, stopped: { kind: "failed", onRetry }, stale: null }));
    await fireEvent.press(screen.getByTestId("receipt-failed-retry"));
    expect(onRetry).toHaveBeenCalledTimes(2);
    const view = receiptViewOf(labReceipt.purchase, Date.parse(labReceipt.readAt));
    await read.rerender(page({ view, stopped: null, stale: { reason: "offline", refreshedAt: null, onRetry } }));
    await fireEvent.press(screen.getByTestId("receipt-stale-retry"));
    expect(onRetry).toHaveBeenCalledTimes(3);
  });

  test("F21: online, a failed read says only that, with « Réessayer » outlined, on the neutral edge", async () => {
    await show("B24-erreur");
    expect(style("receipt-failed").borderLeftColor).toBe(color.control);
    expect(texts(screen.getByTestId("receipt-failed"))).not.toContain(tb("receipt.failedBody"));
    expect(style("receipt-failed-retry")).toMatchObject(outlined);
  });
});

describe("B03 offline and B29's zones as handoff 4's part 5 draws them (F23 to F27)", () => {
  const window = Dimensions.get("window");
  afterEach(async () => {
    await act(() => {
      Dimensions.set({ window });
    });
  });

  // A 390-point phone at its own text size, as the frames are drawn.
  beforeEach(() => {
    Dimensions.set({ window: { ...window, width: 390, fontScale: 1 } });
  });

  const flat = (node: TestInstance): ViewStyle & TextStyle =>
    StyleSheet.flatten(node.props.style as StyleProp<ViewStyle & TextStyle>) ?? {};
  const style = (id: string) => flat(screen.getByTestId(id));
  /** How many icons (SVGs) a node holds. */
  const icons = (node: TestInstance): number =>
    (node.type === "RNSVGSvgView" ? 1 : 0) +
    node.children.reduce((sum, child) => sum + (typeof child === "string" ? 0 : icons(child)), 0);
  /** Every text on the screen, its no-break spaces read as spaces. */
  const all = () => texts(screen.root).map((text) => text.replace(/[\u00a0\u202f]/g, " ").trim());
  /** Whether a node holds an icon, by its path. */
  const draws = (node: TestInstance, path: string): boolean =>
    node.props.d === path || node.children.some((child) => typeof child !== "string" && draws(child, path));
  /** The words given, in the order the screen shows them. */
  const inOrder = (words: string[]) => {
    const shown = all();
    const at = words.map((word) => shown.indexOf(word));
    expect([words, at.every((index) => index >= 0)]).toEqual([words, true]);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  };
  const outlined = { borderColor: color.forest, backgroundColor: color.surface };
  const bare = { borderColor: "transparent", backgroundColor: "transparent" };
  const secondary = { ...type.secondary, fontFamily: font.regular, color: color.secondary };
  const small = { ...type.secondary, fontFamily: font.semibold, color: color.secondary };

  test("F23: the step's lead and city in the secondary line, the search held under its label, the count, then the notice and « Réessayer » outlined", async () => {
    await show("B03-hors-ligne");
    inOrder([
      "Étape 2 sur 3",
      "Où fais-tu tes achats ?",
      "Choisis les zones où tu peux te rendre.",
      "Ville · Ouagadougou",
      "Rechercher une zone",
      "3 zones sélectionnées",
      "Connexion impossible",
      "Réessayer",
      tb("prefs.offlineReason"),
      "Enregistrer mes zones",
    ]);
    expect(flat(screen.getByText("Choisis les zones où tu peux te rendre."))).toMatchObject(secondary);
    expect(flat(screen.getByText("Ville · Ouagadougou"))).toMatchObject(secondary);
    expect(flat(screen.getByText("3 zones sélectionnées"))).toMatchObject(small);
    const search = screen.getByTestId("prefs-zones-search");
    expect(search.props.editable).toBe(false);
    expect(search.props.placeholder).toBe("Rechercher une zone");
    expect(flat(search).borderStyle).toBe("dashed");
    expect(style("prefs-stopped").borderLeftColor).toBe(color.control);
    expect(draws(screen.getByTestId("prefs-stopped"), ICONS.offline)).toBe(true);
    expect(screen.getByTestId("prefs-stopped").props.accessibilityRole).toBe("alert");
    expect(style("prefs-retry")).toMatchObject(outlined);
    expect(screen.getByTestId("prefs-zones-save").props.accessibilityState).toMatchObject({ disabled: true });
    // No open zone is made up when the list couldn't be read (part 5's note on F23).
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  test("V04: the service unavailable isn't said to be the phone's connection; the held save says when to try again", async () => {
    await show("B03-service-indisponible");
    inOrder([
      "3 zones sélectionnées",
      "Service indisponible",
      "Réessayer",
      "Réessaie plus tard.",
      "Enregistrer mes zones",
    ]);
    expect(screen.queryByText(tb("prefs.offlineReason"))).toBeNull();
    expect(screen.queryByText(tb("prefs.offlineTitle"))).toBeNull();
    // V04 heads it with the information sign.
    expect(draws(screen.getByTestId("prefs-stopped"), ICONS.info)).toBe(true);
    expect(style("prefs-stopped").borderLeftColor).toBe(color.control);
    expect(screen.getByTestId("prefs-zones-save").props.accessibilityState).toMatchObject({ disabled: true });
  });

  test("B03 / Zones, the same step with its zones read: the search answers under its label, no magnifier, and nothing's held", async () => {
    await show("B03-zones");
    const search = screen.getByTestId("prefs-zones-search");
    expect(search.props.editable).toBe(true);
    expect(flat(search).borderStyle).not.toBe("dashed");
    expect(draws(screen.getByTestId("prefs-zones"), ICONS.search)).toBe(false);
    // A keyboard that corrects « Gounghin » would find no zone.
    expect(search.props.autoCorrect).toBe(false);
    expect(flat(screen.getByText("Ville · Ouagadougou"))).toMatchObject(secondary);
    const count = screen.getByText("3 zones sélectionnées");
    expect(flat(count)).toMatchObject(small);
    expect(count.props.accessibilityLiveRegion).toBe("polite");
    expect(screen.queryByText("Réessaie plus tard.")).toBeNull();
  });

  test("F24: the city an outlined button with its pin, the search under its label, the count said again, the change on a pill", async () => {
    await show("B29-modifier-mes-zones");
    inOrder([
      "Mes zones",
      "Ville",
      "Ouagadougou",
      "Rechercher une zone",
      "Gounghin",
      "Ouaga 2000",
      "4 zones sélectionnées",
      "Modification en cours",
      tb("settings.zonesInfo"),
      "Enregistrer mes préférences",
    ]);
    const city = screen.getByTestId("settings-city");
    expect(flat(city)).toMatchObject({ ...outlined, justifyContent: "center" });
    expect(flat(city).minHeight).toBeGreaterThanOrEqual(48);
    expect(city.props.accessibilityLabel).toBe("Ville, Ouagadougou");
    expect(city.props.accessibilityState).toEqual({ expanded: false, disabled: false, busy: false });
    expect(icons(city)).toBe(1);
    expect(draws(city, ICONS.pin)).toBe(true);
    expect(flat(screen.getByText("Ouagadougou")).color).toBe(color.forest);
    expect(screen.getByTestId("settings-zones-search").props.editable).toBe(true);
    const count = screen.getByText("4 zones sélectionnées");
    expect(flat(count)).toMatchObject(small);
    expect(count.props.accessibilityLiveRegion).toBe("polite");
    expect(style("settings-pending")).toMatchObject({ borderRadius: 999, backgroundColor: color.cream });
    // « Modifier mon profil » still there, centred, and « Modifier mes zones » gone once they're open.
    expect(style("settings-edit-name")).toMatchObject({ ...bare, justifyContent: "center" });
    expect(icons(screen.getByTestId("settings-edit-name"))).toBe(0);
    expect(screen.queryByTestId("settings-edit-zones")).toBeNull();
  });

  test("Mes préférences' card: a name from data keeps its last word on Android, its end on the rule", async () => {
    await show("B29-mes-zones");
    const value = screen.getByText("Ben");
    // The box is only as wide as its words: the hair space too (`HANG`).
    expect(texts(value)).toEqual(["Ben\u200A", ROOM]);
    expect(flat(value)).toMatchObject({ textAlign: "right", marginRight: ROOM_MARGIN });
  });

  test("F25: the zone no longer offered is a heading under the ones kept, then « Modifier mes zones » as a text button", async () => {
    await show("B29-zone-archivee");
    inOrder([
      "Ouagadougou",
      "Gounghin · Patte d’Oie",
      "Pissy n’est plus proposée.",
      tb("settings.archivedBody"),
      "Modifier mes zones",
    ]);
    expect(screen.getByText("Pissy n’est plus proposée.").props.accessibilityRole).toBe("header");
    expect(style("settings-edit-zones")).toMatchObject({ ...bare, justifyContent: "center" });
    expect(icons(screen.getByTestId("settings-edit-zones"))).toBe(0);
    expect(screen.queryByTestId("settings-pending")).toBeNull();
  });

  test("F26: a guest's lead in the secondary line, the city an outlined button, nothing said to be sent", async () => {
    await show("B29-zones-invite");
    inOrder([
      "Tes zones sur ce téléphone",
      tb("settings.guestLead"),
      "Ville",
      "Ouagadougou",
      "Rechercher une zone",
      "3 zones sélectionnées",
      tb("settings.guestInfo"),
      "Enregistrer mes zones",
    ]);
    expect(flat(screen.getByText(tb("settings.guestLead")))).toMatchObject(secondary);
    expect(style("guest-city")).toMatchObject(outlined);
    expect(flat(screen.getByText("3 zones sélectionnées"))).toMatchObject(small);
  });

  test("F27: offline, the notice says these are the last refresh's, with its time and « Réessayer » outlined; the save is held with its reason", async () => {
    await show("B29-hors-connexion");
    inOrder([
      "Hors connexion",
      "Ces informations sont celles de ta dernière actualisation.",
      "Dernière actualisation · 2 décembre à 08:40",
      "Réessayer",
      "Profil",
      "Mes zones",
      tb("prefs.offlineReason"),
      "Enregistrer mes préférences",
    ]);
    expect(screen.queryByText(tb("home.offlineBody"))).toBeNull();
    expect(screen.getByLabelText("Dernière actualisation · mercredi 2 décembre 2026 à 08:40")).toBeTruthy();
    expect(style("settings-stale").borderLeftColor).toBe(color.control);
    expect(style("settings-retry")).toMatchObject(outlined);
    expect(screen.getByTestId("settings-save").props.accessibilityState).toMatchObject({ disabled: true });
    // The zones can still be opened offline: what was read is there to change.
    expect(screen.getByTestId("settings-edit-zones").props.accessibilityState).toMatchObject({ disabled: false });
  });

  const guestEditor = (change: Partial<ZonesEditor>): ZonesEditor => ({
    cities: [fixtures.cities[0]],
    city: fixtures.cities[0],
    open: false,
    onOpen: noop,
    onCity: noop,
    zones: fixtures.cityZones,
    shown: fixtures.cityZones,
    selected: [],
    onToggle: noop,
    search: "",
    onSearch: noop,
    cityClosed: false,
    noCity: false,
    none: false,
    ...change,
  });

  test("the cities not read: the city's button is held, dashed, and doesn't open", async () => {
    const onOpen = jest.fn();
    await render(
      <GuestZones
        onBack={noop}
        editor={guestEditor({ cities: null, city: null, onOpen })}
        listStopped={{ kind: "offline", retry: noop }}
        busy={false}
        onSave={noop}
      />,
    );
    const city = screen.getByTestId("guest-city");
    expect(flat(city)).toMatchObject({ borderStyle: "dashed", borderColor: color.control });
    expect(city.props.accessibilityState).toEqual({ expanded: false, disabled: true, busy: false });
    await fireEvent.press(city);
    expect(onOpen).not.toHaveBeenCalled();
    // Nothing loads, and nothing can be kept yet: the save is held too, with what to do.
    expect(screen.queryByText(tb("prefs.loading"))).toBeNull();
    expect(screen.getByTestId("guest-zones-save").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText("Vérifie ta connexion puis réessaie.")).toBeTruthy();
  });

  test("a guest whose zones the service couldn't give: the save held, with when to try again", async () => {
    await render(
      <GuestZones
        onBack={noop}
        editor={guestEditor({ zones: null, shown: [] })}
        listStopped={{ kind: "unavailable", retry: noop }}
        busy={false}
        onSave={noop}
      />,
    );
    inOrder(["Service indisponible", "Réessayer", "Réessaie plus tard.", "Enregistrer mes zones"]);
    expect(screen.getByTestId("guest-zones-save").props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByTestId("guest-zones-search").props.editable).toBe(false);
  });

  test("the zones' search is held only once their read stopped, not while they load (B07's and B08's zones to add too)", async () => {
    const boxes = (stopped: boolean) => (
      <ZoneBoxes
        zones={null}
        shown={[]}
        selected={[]}
        onToggle={noop}
        search=""
        onSearch={noop}
        stopped={stopped}
        id="publish"
      />
    );
    const { rerender } = await render(boxes(false));
    expect(screen.getByTestId("publish-zones-search").props.editable).toBe(true);
    expect(screen.getByText(tb("prefs.loading"))).toBeTruthy();
    await rerender(boxes(true));
    expect(screen.getByTestId("publish-zones-search").props.editable).toBe(false);
    expect(screen.queryByText(tb("prefs.loading"))).toBeNull();
  });

  test("a city to choose (an error under it): the button's critical edge, its words under it", async () => {
    await render(
      <GuestZones
        onBack={noop}
        editor={guestEditor({ city: null, error: tb("prefs.cityMissing") })}
        busy={false}
        onSave={noop}
      />,
    );
    expect(style("guest-city")).toMatchObject({ borderWidth: 2, borderColor: color.critical });
    expect(screen.getByText("Choisis ta ville pour continuer.")).toBeTruthy();
    expect(screen.getByTestId("guest-city").props.accessibilityLabel).toBe("Ville, Choisis ta ville");
  });
});

describe("M05 and M06 as handoff 4's part 6 draws them (F09 to F22, R01)", () => {
  const window = Dimensions.get("window");
  const phone = (more: { height?: number; fontScale?: number } = {}) => {
    Dimensions.set({ window: { ...window, width: 390, height: 844, fontScale: 1, ...more } });
  };
  // A 390 by 844 point phone at its own text size, as the frames are drawn.
  beforeEach(() => {
    phone();
  });
  afterEach(async () => {
    await act(() => {
      Dimensions.set({ window });
    });
  });

  const flat = (node: TestInstance): ViewStyle & TextStyle =>
    StyleSheet.flatten(node.props.style as StyleProp<ViewStyle & TextStyle>) ?? {};
  const style = (id: string) => flat(screen.getByTestId(id));
  const held = (id: string) =>
    (screen.getByTestId(id).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;
  /** A node's words with plain spaces. */
  const plain = (node: TestInstance) => texts(node).map((one) => one.replace(/\s+/gu, " ").trim());
  /** Whether `node` is inside the block named `id`. */
  function inside(node: TestInstance, id: string): boolean {
    for (let up = node.parent; up; up = up.parent) if (up.props.testID === id) return true;
    return false;
  }
  /** The screen's ids in the order they're drawn, those asked for only. */
  function order(root: TestInstance | null, wanted: readonly string[]): string[] {
    if (!root) return [];
    const id = root.props.testID as string | undefined;
    const own = id !== undefined && wanted.includes(id) ? [id] : [];
    return [...own, ...root.children.flatMap((child) => (typeof child === "string" ? [] : order(child, wanted)))];
  }
  const outlined = { borderColor: color.forest, backgroundColor: color.surface };
  const primary = { backgroundColor: color.forest };
  const bare = { borderColor: "transparent", backgroundColor: "transparent" };

  test("F09, simplified (ADR-067): each lead's badge under its product, its terms and its expiry, the whole card its way in", async () => {
    await show("M05-liste-etats");
    const cards = screen.getAllByTestId(/^leads-item-/u);
    expect(cards.map((card) => plain(within(card).getByTestId(/^leads-badge-/u)))).toEqual([
      ["Offre envoyée"],
      ["À reconfirmer"],
      ["En pause"],
      ["Demande indisponible"],
    ]);
    const [first, second] = cards;
    if (!first || !second) throw new Error("two leads");
    expect(plain(first)).toEqual([
      "Téléviseur 43 pouces",
      "Offre envoyée",
      "Smart TV · Wi-Fi",
      "1 article · Neuf",
      "Expire le 9 décembre à 10 h",
    ]);
    expect(plain(second)).toContain("2 articles · Neuf");
    for (const card of cards) expect(card.props.accessibilityRole).toBe("button");
  });

  test("F10: the list kept on the phone, on the panel's own edge with the last refresh in plain words", async () => {
    await show("M05-liste-hors-ligne");
    expect(style("leads-stale").borderLeftColor).toBe(color.control);
    expect(style("leads-retry")).toMatchObject(outlined);
    expect(screen.getByTestId("leads-stale").props.accessibilityRole).toBe("alert");
    expect(screen.getAllByTestId(/^leads-item-/u)).toHaveLength(1);
  });

  test("F11: a paused lead says what the buyer wants and why no offer is taken, with no form", async () => {
    const { root } = await show("M05-en-pause");
    expect(order(root, ["lead-ask", "lead-paused-panel", "offer-preview"])).toEqual(["lead-ask", "lead-paused-panel"]);
    expect(plain(screen.getByTestId("lead-paused-panel"))).toEqual([tp("leads.pausedBody")]);
  });

  test("F12: the way back to Demandes in the dock", async () => {
    await show("M05-demande-introuvable");
    expect(style("lead-back-list")).toMatchObject(primary);
  });

  test("the answer page (ADR-067): what the buyer wants, then the price, the warranty, how long and the availability; the rest closed, the conversation at the foot", async () => {
    const { root } = await show("M05-detail");
    const parts = [
      "lead-ask",
      "offer-matches",
      "offer-guide-open",
      "offer-unit-price",
      "offer-warranty",
      "offer-validity",
      "offer-confirm",
      "offer-options-open",
      "lead-thread",
      "lead-report",
      "offer-preview",
    ];
    expect(order(root, parts)).toEqual(parts);
    expect(style("offer-preview")).toMatchObject(primary);
    // The shop's name is in the header, not above the button: nothing here moves stock (T20).
    expect(screen.queryByText("Maison Awa · Gounghin")).toBeNull();
    // Open, the photos and the fees; a photo picked says so on its line, never in an empty frame.
    await show("M06-photo-ou-frais");
    expect(screen.getByTestId("offer-options")).toBeTruthy();
    expect(screen.getByText(tp("offers.compose.photoPicked", { n: 1 }))).toBeTruthy();
    expect(screen.getByTestId("offer-total").props.accessibilityLabel).toContain("Total pour 1 article");
    // A revision: the same page without the conversation or the report, which its offer's page has.
    await show("M06-reviser");
    expect(screen.getByText(tp("offers.compose.reviseTitle"))).toBeTruthy();
    for (const id of ["lead-thread", "lead-report", "offer-guide-open"]) expect(screen.queryByTestId(id)).toBeNull();
  });

  test("F13: each refused field on the critical edge with its reason, the check's inside its group, and « Vérifier mon offre » held", async () => {
    await show("M06-redaction-erreurs");
    const reason = screen.getByTestId("offer-confirm-error");
    expect(texts(reason)).toEqual(["Confirmez la disponibilité de ce produit."]);
    expect(reason.parent && flat(reason.parent).borderColor).toBe(color.critical);
    expect(screen.getByTestId("offer-confirm").props.accessibilityHint).toBe(
      "Confirmez la disponibilité de ce produit.",
    );
    expect(texts(screen.getByTestId("offer-warranty-error"))).toEqual(["Choisissez une garantie."]);
    expect(style("offer-warranty").borderColor).toBe(color.critical);
    expect(style("offer-validity").borderColor).not.toBe(color.critical);
    expect(held("offer-preview")).toBe(true);
    // Nothing refused yet: the same fields, no edge, the preview free.
    await show("M06-redaction");
    expect(screen.queryByTestId("offer-confirm-error")).toBeNull();
    expect(style("offer-warranty").borderColor).not.toBe(color.critical);
    expect(held("offer-preview")).toBe(false);
  });

  test("a submit that refuses a box to tick brings its group into view and moves the reader to it; a later field waits its turn", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    focus.mockClear();
    const bring = jest.fn((block: unknown) => block);
    const form = (attempt: number, more: { error?: string; first?: boolean } = {}) => (
      <BringToTop.Provider value={bring}>
        <CheckRow
          label={tp("offers.compose.confirm")}
          checked={false}
          onPress={noop}
          error={more.error}
          attempt={attempt}
          focusOnError={more.first ?? true}
          testID="box"
        />
      </BringToTop.Provider>
    );
    const refused = "Confirmez la disponibilité de ce produit.";
    const { rerender } = await render(form(0));
    await rerender(form(0, { error: refused }));
    // An error with no submit (the server's, or a field undone) moves nothing.
    expect(bring).not.toHaveBeenCalled();
    await rerender(form(1, { error: refused, first: false }));
    expect(bring).not.toHaveBeenCalled();
    expect(focus).not.toHaveBeenCalled();
    await rerender(form(2, { error: refused }));
    expect(bring).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.calls[0]?.[1]).toBe("focus");
    // The box takes the focus; what's brought is the group around it, its edge and its reason with it.
    // (Never compare the instances whole: printing one walks the whole tree.)
    type Drawn = { props: { testID?: string; children?: { props?: { testID?: string } }[] } };
    expect((focus.mock.calls[0]?.[0] as unknown as Drawn).props.testID).toBe("box");
    const parts = (bring.mock.calls[0]?.[0] as Drawn).props.children?.map((one) => one.props?.testID);
    expect(parts).toEqual(["box", "box-error"]);
    await rerender(form(3));
    expect(focus).toHaveBeenCalledTimes(1);
  });

  test("F14: the conversation an outlined button under the offer; the withdrawal a text button under « Réviser mon offre »", async () => {
    const { root } = await show("M06-offre-envoyee");
    expect(order(root, ["offer-card", "offer-thread", "offer-revise", "offer-withdraw"])).toEqual([
      "offer-card",
      "offer-thread",
      "offer-revise",
      "offer-withdraw",
    ]);
    expect(style("offer-thread")).toMatchObject(outlined);
    expect(style("offer-revise")).toMatchObject(primary);
    expect(style("offer-withdraw")).toMatchObject(bare);
    expect(screen.queryByTestId("offer-withdraw-ask")).toBeNull();
  });

  test("F15: the withdrawal asked in a sheet, « Garder mon offre » outlined under it", async () => {
    await show("M06-retrait-a-confirmer");
    const sheet = within(screen.getByTestId("offer-withdraw-ask"));
    expect(sheet.getByText(tp("offers.page.withdrawTitle"))).toBeTruthy();
    expect(sheet.getByText(tp("offers.page.withdrawBody"))).toBeTruthy();
    expect(style("offer-withdraw-confirm")).toMatchObject(primary);
    expect(style("offer-withdraw-cancel")).toMatchObject(outlined);
  });

  test("F16, F17: a withdrawn offer's way back is docked; an expired one says its time, and is only revised", async () => {
    await show("M06-offre-retiree");
    expect(style("offer-leads")).toMatchObject(primary);
    expect(screen.queryByTestId("offer-revise")).toBeNull();
    expect(screen.queryByTestId("offer-withdraw")).toBeNull();
    await show("M06-offre-expiree");
    expect(plain(screen.getByTestId("offer-status"))[0]).toBe("Votre offre a expiré le 4 décembre à 18 h.");
    expect(style("offer-revise")).toMatchObject(primary);
    expect(screen.queryByTestId("offer-withdraw")).toBeNull();
    // A declined offer keeps its link under the offer (F25 of handoff 3's part 2).
    await show("M06-refusee");
    expect(screen.getByTestId("offer-leads").props.accessibilityRole).toBe("link");
  });

  test("F18: each offer's card holds when it was sent and its own way in", async () => {
    await show("M06-offres");
    const opens = screen.getAllByTestId(/^offers-open-/u);
    expect(opens).toHaveLength(5);
    for (const open of opens) {
      const id = String(open.props.testID).replace("offers-open-", "");
      expect(inside(open, `offers-item-${id}`)).toBe(true);
      expect(inside(screen.getByTestId(`offers-sent-${id}`), `offers-item-${id}`)).toBe(true);
      expect(flat(open)).toMatchObject(outlined);
    }
    expect(screen.getByTestId("offers-sent-off_tv43").props.accessibilityLabel).toBe(
      tp("offers.page.sentAt", { date: formatFullDateTime("2026-12-02T09:20:00.000Z") }),
    );
  });

  test("F19: a closed conversation keeps its messages and says why it takes no more, with nothing docked", async () => {
    await show("M06-conversation-fermee");
    expect(screen.getAllByTestId(/^thread-bubble-/u)).toHaveLength(2);
    expect(screen.getByTestId("thread-closed")).toBeTruthy();
    expect(screen.queryByTestId("thread-field")).toBeNull();
    expect(screen.queryByTestId("thread-send")).toBeNull();
  });

  test("F20: the report's button in the buyer's message, its panel over a filled send, the reply away meanwhile", async () => {
    await show("M06-conversation-signaler");
    const [report] = screen.getAllByTestId(/^thread-report-msg/u);
    if (!report) throw new Error("no report button");
    const id = String(report.props.testID).replace("thread-report-", "");
    expect(inside(report, `thread-bubble-${id}`)).toBe(true);
    // Heard apart from the message, which is read in one.
    expect(inside(report, `thread-message-${id}`)).toBe(false);
    expect(screen.getAllByTestId(/^thread-report-msg/u)).toHaveLength(1);
    const panel = within(screen.getByTestId("thread-report-panel"));
    expect(panel.queryByText("Maison Awa · Gounghin")).toBeNull();
    expect(style("thread-report-send")).toMatchObject(primary);
    expect(style("thread-report-cancel")).toMatchObject(bare);
    expect(screen.queryByTestId("thread-field")).toBeNull();
    expect(screen.queryByTestId("thread-send")).toBeNull();
  });

  test("F21: a report nobody knows the end of: the panel says so on its own edge, and only « Réessayer » goes on", async () => {
    await show("M06-conversation-signalement-non-confirme");
    expect(style("thread-report-stopped").borderLeftColor).toBe(color.critical);
    expect(style("thread-report-retry")).toMatchObject(outlined);
    expect(held("thread-report-retry")).toBe(false);
    expect(held("thread-report-send")).toBe(true);
    expect(held("thread-report-cancel")).toBe(true);
    expect(held("thread-report-reason-other")).toBe(true);
    // The buyer's own panel stays as part 3 drew it: no filled send, no branch named.
    await show("B09-conversation-signaler");
    expect(style("thread-report-send")).not.toMatchObject(primary);
    expect(within(screen.getByTestId("thread-report-panel")).queryByText("Maison Awa · Gounghin")).toBeNull();
  });

  test("F22: the reply in the dock with its send, the branch named above; in the body on a short window or at large text", async () => {
    const { root } = await show("M06-conversation-sans-offre");
    const place = () => order(root, ["thread-field", "thread-send"]);
    expect(place()).toEqual(["thread-field", "thread-send"]);
    const docked = () => {
      const send = screen.getByTestId("thread-send");
      const field = screen.getByTestId("thread-field");
      const above: TestInstance[] = [];
      for (let up = send.parent; up; up = up.parent) above.push(up);
      // The nearest block that holds both: the dock, or the whole screen.
      for (let up = field.parent; up; up = up.parent)
        if (above.includes(up)) return up.props.testID !== "thread" && !holds(up, "thread-card");
      return false;
    };
    const holds = (node: TestInstance, id: string): boolean =>
      node.props.testID === id || node.children.some((child) => typeof child !== "string" && holds(child, id));
    expect(docked()).toBe(true);
    expect(screen.queryByTestId("thread-rows")).toBeNull();
    await act(() => {
      phone({ height: 667 });
    });
    expect(docked()).toBe(false);
    await act(() => {
      phone({ fontScale: 2 });
    });
    expect(docked()).toBe(false);
    await act(() => {
      phone();
    });
    expect(docked()).toBe(true);
  });
});

describe("the counter, the storefront and the team as handoff 4's part 6 draws them (F39 to F55, R07)", () => {
  const awaPlace = tp("scope", { business: fixtures.pro.business, branch: fixtures.pro.branch });
  const style = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style as StyleProp<ViewStyle>);
  /** A screen's texts in the order drawn, a badge's or a button's hair space gone. */
  const words = (id: string) => texts(screen.getByTestId(id)).map((one) => one.trim());
  const role = (id: "owner" | "manager") => {
    expect(proMode()).toBe(`Espace Pro · ${tp(`roles.${id}`)}`);
  };

  test("the counter's search: the order found names its product, condition and quantity, its way in a button (F39)", async () => {
    await show("M17-comptoir");
    const line = "Taille M · coton · Neuf · quantité 1";
    expect(screen.getByText(line)).toBeTruthy();
    const open = screen.getByTestId(`counter-card-${labCounter.found.id}-open`);
    expect(open.props.accessibilityRole).toBe("button");
    expect(open.props.accessibilityLabel).toContain(spokenReference(labCounter.found.reference));
    expect(screen.queryByTestId("counter-search-none")).toBeNull();
  });

  test("no order with that reference: said in a notice, with nothing to open (R07)", async () => {
    await show("M17-comptoir-aucun-resultat");
    expect(screen.getByTestId("counter-search-none")).toHaveTextContent(tp("counter.search.none"));
    expect(style("counter-search-none")).toMatchObject({ borderLeftWidth: 3 });
    expect(screen.queryByTestId(/^counter-card-/u)).toBeNull();
  });

  test("the order is one paragraph under the title, the amount due labelled small on the forest, the money online ending with a rule (F41, F43)", async () => {
    for (const id of ["M17-retrait-montant-modifie", "M17-retrait-trop-d-essais"]) {
      const { unmount } = await show(id);
      const head = screen.getByTestId("handover-head");
      expect(head.props.children).toBe(
        tp("counter.handover.head", {
          reference: shownReference(labCounter.ready.reference),
          title: labCounter.ready.title,
          line: "Taille M · coton · Neuf · quantité 1",
        }),
      );
      expect(screen.queryByTestId("handover-line")).toBeNull();
      expect(
        StyleSheet.flatten(screen.getByText(tp("counter.handover.due")).props.style as StyleProp<TextStyle>),
      ).toMatchObject({ fontSize: type.secondary.fontSize });
      expect(screen.getByTestId("handover-confirm").props.accessibilityState).toMatchObject({ disabled: true });
      await unmount();
    }
  });

  test("too many tries: no code can be typed while the server's wait runs, the receipt number and the tick kept (F43)", async () => {
    await show("M17-retrait-trop-d-essais");
    expect(screen.getByTestId("handover-code").props.editable).toBe(false);
    expect(screen.getByTestId("handover-ack").props.accessibilityState).toMatchObject({ checked: true });
  });

  test("handed over: the reservation's reference is the receipt's first row, heard letter by letter (F40)", async () => {
    await show("M17-retrait-remise-confirmee");
    // Without the room each word keeps after it (`Room`).
    const shown = words("handover-receipt").filter((one) => one !== "");
    const at = shown.indexOf(tp("counter.receipt.reservation"));
    expect(at).toBeGreaterThan(-1);
    expect(shown[at + 1]).toBe(shownReference(labCounter.collected.reference));
    expect(screen.getByTestId("handover-receipt-reservation").props.accessibilityLabel).toBe(
      `${tp("counter.receipt.reservation")}, ${spokenReference(labCounter.collected.reference)}`,
    );
    expect(at).toBeLessThan(shown.indexOf(tp("counter.receipt.paidAtCounter")));
  });

  test("another branch's or none: one way back (F44)", async () => {
    await show("M17-retrait-introuvable");
    expect(words("handover-missing").at(-1)).toBe(tp("counter.back"));
    expect(words("handover-missing")).not.toContain(awaPlace);
  });

  test("the fiche offline: why the save waits right above it, the ways as buttons (F47)", async () => {
    await show("M20-fiche-hors-connexion");
    role("manager");
    const shown = words("fiche");
    expect(shown.slice(-2)).toEqual([tp("stopped.offlineReason"), tp("storefront.saveFiche")]);
    expect(screen.getAllByText(tp("stopped.offlineReason"))).toHaveLength(1);
    for (const id of ["fiche-hours", "fiche-preview"])
      expect(screen.getByTestId(id).props.accessibilityRole).toBe("button");
    // What's typed stays free: only the save waits (T52).
    expect(screen.getByTestId("fiche-name").props.editable).not.toBe(false);
  });

  test("a restricted shop's preview says so in a panel with the shop's sign, the way back a button (F48)", async () => {
    await show("M20-apercu-restreint");
    role("manager");
    expect(screen.getByTestId("preview-standing")).toHaveTextContent(tp("storefront.standing.restricted.title"), {
      exact: false,
    });
    expect(style("preview-standing")).toMatchObject({ borderLeftWidth: 3 });
    expect(screen.getByTestId("preview-back").props.accessibilityRole).toBe("button");
  });

  test("a further branch isn't one yet: « Aucune boutique » in the header, with the owner's role (F49)", async () => {
    await show("M20-ajouter-une-boutique");
    expect(screen.getByText(tp("header.none"))).toBeTruthy();
    role("owner");
  });

  test("an invitation is a card whose whole answers a touch, heard by its words then its one way (F50)", async () => {
    await show("M20-invitation-en-attente");
    const open = screen.getByTestId("invitation-grt_lab-open");
    expect(words("invitation-grt_lab").at(-1)).toBe(tp("staff.openInvitation"));
    expect(open.props.accessibilityLabel).toBe(
      tp("staff.openInvitationSpoken", { business: fixtures.pro.business, zone: fixtures.pro.branch }),
    );
    // Neither VoiceOver nor TalkBack stops on the card itself.
    expect(screen.getByTestId("invitation-grt_lab").props).toMatchObject({
      accessible: false,
      importantForAccessibility: "no",
    });
  });

  test("the team: « Vous », then each member with the role on a pill and one way in words; an invitation says it waits (F51)", async () => {
    await show("M21-equipe");
    role("owner");
    expect(words("staff-owner").slice(0, 2)).toEqual([tp("staff.you"), tp("roles.owner")]);
    expect(words("staff-member-grt_salif")).toEqual([
      "Salif",
      tp("roles.cashier"),
      tp("staff.seeRights", { name: "Salif" }),
    ]);
    expect(words("staff-member-grt_05").slice(1)).toEqual([
      tp("roles.sales_clerk"),
      tp("staff.invited"),
      tp("staff.seeInvitation"),
    ]);
    expect(screen.getByTestId("staff-member-grt_05-open").props.accessibilityLabel).toBe(
      tp("staff.seeInvitationSpoken", { name: "Numéro finissant par 05" }),
    );
    expect(words("staff-team").at(-1)).toBe(tp("staff.invite"));
    expect(words("staff-team")).not.toContain(awaPlace);
  });

  test("an invitation kept, a revocation asked, an access or an invitation ended: the page's last word is its action (F52 to F55)", async () => {
    const last: [string, string, string[]][] = [
      ["M21-invitation-enregistree", "staff-sent", [tp("staff.backToTeam")]],
      ["M21-retirer-l-acces", "staff-ask", [tp("staff.confirmRevoke"), tp("staff.cancel")]],
      ["M21-droits-acces-retire", "staff-member", [tp("staff.backToTeam")]],
      ["M21-invitation-retiree", "staff-revoked", [tp("staff.backToTeam")]],
    ];
    for (const [id, page, end] of last) {
      const { unmount } = await show(id);
      role("owner");
      expect([id, words(page).slice(-end.length)]).toEqual([id, end]);
      await unmount();
    }
  });

  test("what the person did stays: said when an access ends, never for an invitation nobody accepted (F53 to F55)", async () => {
    for (const [id, said] of [
      ["M21-retirer-l-acces", true],
      ["M21-droits-acces-retire", true],
      ["M21-invitation-retiree", false],
    ] as const) {
      const { unmount } = await show(id);
      expect([id, screen.queryByTestId("staff-history") !== null]).toEqual([id, said]);
      await unmount();
    }
    await show("M21-retirer-l-acces");
    expect(style("staff-cancel")?.borderColor).toBe(color.forest);
  });
});

describe("B31 as handoff 3's part 1 draws it (F56 to F59)", () => {
  const flat = (node: TestInstance): ViewStyle & TextStyle =>
    StyleSheet.flatten(node.props.style as StyleProp<ViewStyle & TextStyle>) ?? {};
  const style = (id: string) => flat(screen.getByTestId(id));
  /** The testIDs under a node, in the order they're drawn. */
  function ids(node: TestInstance): string[] {
    const own = typeof node.props.testID === "string" ? [node.props.testID] : [];
    return [...own, ...node.children.flatMap((child) => (typeof child === "string" ? [] : ids(child)))];
  }
  const drawn = () => (screen.root ? ids(screen.root) : []);
  /** Every text under a node, its no-break spaces read as spaces. */
  const words = (id: string) =>
    texts(screen.getByTestId(id))
      .map((text) => text.replace(/[\u00a0\u202f\u2060]/g, " ").trim())
      .filter((text) => text !== "");

  test("F56: the name, what Mon Bro checked on the forest edge, the details, then the reviews with their five ratings", async () => {
    await show("B31-fiche");
    const order = drawn().filter((id) => id.startsWith("shop-"));
    const at = ["shop-name", "shop-change", "shop-standing", "shop-details", "shop-categories"].map((id) =>
      order.indexOf(id),
    );
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(style("shop-standing").borderLeftColor).toBe(color.forest);
    expect(screen.queryByTestId("shop-closed-today")).toBeNull();

    const review = order.find((id) => id.startsWith("shop-review-"));
    expect(review && words(review)[0]).toBe("Achat vérifié");
    for (const aspect of ["Respect du prix", "Conformité du produit", "Disponibilité", "Service", "Retrait"])
      expect(review && words(review)).toContain(aspect);
  });

  test("F57: the branch changed to says the pickup is confirmed with it, and names the reviews as its own", async () => {
    await show("B31-autre-succursale");
    expect(words("shop-confirm-pickup")).toEqual(["Un retrait doit être confirmé auprès de cette succursale."]);
    screen.getByText("Avis de cette succursale");
    expect(screen.queryByText("Avis issus d’achats terminés")).toBeNull();
  });

  test("F58: closed today is said inside the hours' card, with smaller corners, after the week", async () => {
    await show("B31-fermee-aujourd-hui");
    const inside = ids(screen.getByTestId("shop-details"));
    expect(inside.indexOf("shop-closed-today")).toBeGreaterThan(inside.indexOf("shop-hours-0"));
    expect(style("shop-closed-today")).toMatchObject(nested);
  });

  test("F59: an inactive branch has no forest edge and nothing to reserve, and keeps its details; no button is held", async () => {
    await show("B31-inactive-ou-restreinte");
    expect(style("shop-standing").borderLeftColor).not.toBe(color.forest);
    screen.getByTestId("shop-no-reservations");
    screen.getByTestId("shop-details");
    screen.getByText("Avis issus d’achats terminés");
    for (const control of controls(screen.root))
      expect((control.props.accessibilityState as { disabled?: boolean } | undefined)?.disabled).not.toBe(true);
  });

  test("a restricted branch stays « Boutique vérifiée », with why its page offers less (FQ42)", async () => {
    await show("B31-restreinte");
    expect(words("shop-standing")).toEqual([
      "Boutique vérifiée",
      "Certaines activités de la boutique sont restreintes par l’équipe Mon Bro.",
    ]);
  });

  test("the branches open under the button, which says so; one that welcomes no buyer for now is marked", async () => {
    await show("B31-fiche");
    const expanded = () =>
      (screen.getByTestId("shop-change").props.accessibilityState as { expanded?: boolean } | undefined)?.expanded;
    expect(expanded()).toBe(false);
    await show("B31-choix-de-succursale");
    expect(expanded()).toBe(true);
    const branches = drawn().filter((id) => /^shop-branch-[^-]/.test(id));
    expect(branches.length).toBeGreaterThan(1);
    expect(branches.some((id) => words(id).includes("Boutique indisponible"))).toBe(true);
  });
});

// Comparing offers says each thing once (docs/plans/simple-compare.md).
describe("B09's comparison and one offer, each thing said once", () => {
  const count = (words: string) => texts(screen.root).filter((one) => one.replace(HANG, "").trim() === words).length;
  const ids = () => screen.getAllByTestId(/./).map((one) => String(one.props.testID));

  test.each([
    ["B09-comparer", 2, true],
    ["B09-comparer-trois", 3, false],
    ["B09-comparer-etats", 3, true],
    ["B09-comparer-hors-ligne", 2, true],
    ["B09-a-reconfirmer", 2, true],
  ] as const)(
    "%s: %i cards, each its shop, its product (%s), its total and three facts, in that order",
    async (id, cards, named) => {
      const drawn = named ? ["place", "product", "total", "facts"] : ["place", "total", "facts"];
      await show(id);
      const totals = screen.getAllByTestId(/^compare-total-/);
      expect(totals).toHaveLength(cards);
      for (const total of totals) {
        const offer = String(total.props.testID).replace("compare-total-", "");
        const card = within(screen.getByTestId(`compare-card-${offer}`));
        const fields = card
          .getAllByTestId(/^compare-(total|place|product|facts)-/)
          .map((one) => String(one.props.testID));
        expect(fields).toEqual(drawn.map((field) => `compare-${field}-${offer}`));
        expect(card.queryByTestId(/^find-photo-/)).toBeNull();
        const whole = screen.getByTestId(`compare-open-${offer}`);
        expect(whole.props.accessibilityRole).toBe("link");
        // The total is heard in full, « francs CFA ».
        for (const field of drawn.filter((one) => one !== "total"))
          expect(String(whole.props.accessibilityLabel)).toContain(
            texts(screen.getByTestId(`compare-${field}-${offer}`))
              .filter((one) => one !== ROOM)
              .join(""),
          );
      }
      expect(count(tb("compare.title"))).toBe(1);
      // The order is worth choosing once the offers don't fit on one screen.
      expect(screen.queryByTestId("compare-sort") !== null).toBe(cards > 2);
    },
  );

  test.each(["B09-offre", "B09-alternative", "B09-offre-expiree", "B09-offre-retiree", "B09-offre-declinee"])(
    "%s: the product, the shop and the total once; what happened to the offer first",
    async (id) => {
      await show(id);
      const amount = texts(screen.getByTestId("offer-total-amount"))
        .filter((one) => one !== ROOM)
        .join("");
      expect(count(amount)).toBe(1);
      const [title, place] = texts(screen.getByTestId("offer-head")).filter((one) => one !== ROOM);
      for (const words of [title, place]) expect(count(String(words).trim())).toBe(1);
      const order = ids();
      // Its fees, and until when it holds or held, are nowhere else: under the total.
      const card = texts(screen.getByTestId("offer-total")).map((one) => one.replace(/\s/g, " ").trim());
      expect(card.slice(card.indexOf("Frais obligatoires")).filter((one) => one !== "")).toEqual([
        "Frais obligatoires",
        "0 F CFA",
        ...(id === "B09-offre-expiree"
          ? []
          : [
              id === "B09-offre-retiree" || id === "B09-offre-declinee"
                ? "Ancienne offre valable jusqu’au 4 décembre à 18 h"
                : "Offre valable jusqu’au 4 décembre à 18 h",
            ]),
      ]);
      const status = order.indexOf("offer-status");
      if (status >= 0) expect(status).toBeLessThan(order.indexOf("offer-head"));
      expect(status >= 0).toBe(id !== "B09-offre" && id !== "B09-alternative");
    },
  );

  test("« Alternative » and « Offre expirée » show on their own cards, the first with the product it offers", async () => {
    await show("B09-comparer-etats");
    const badges = screen
      .getAllByTestId(/^compare-card-.+-(state|alternative)$/)
      .map((one) => String(one.props.testID));
    expect(badges).toEqual(["compare-card-off_tv43_awa-alternative", "compare-card-off_tv43_boutique-state"]);
    expect(texts(screen.getByTestId("compare-product-off_tv43_awa")).join("")).toMatch(/^TCL/);
    expect(texts(screen.getByTestId("compare-facts-off_tv43_boutique")).join("")).toMatch(/indisponible$/);
  });

  test("« Voir la boutique » leads to the shop's page, under the question", async () => {
    await show("B09-offre");
    const order = ids();
    expect(order.indexOf("offer-shop")).toBeGreaterThan(order.indexOf("offer-ask"));
    expect(screen.getByTestId("offer-shop").props.accessibilityRole).toBe("link");
    expect(texts(screen.getByTestId("offer-shop"))).toEqual([`Voir la boutique${HANG}`, ROOM]);
  });
});

describe("« Voir la boutique » closes the branch's card where its page is known", () => {
  function ids(node: TestInstance): string[] {
    const own = typeof node.props.testID === "string" ? [node.props.testID] : [];
    return [...own, ...node.children.flatMap((child) => (typeof child === "string" ? [] : ids(child)))];
  }
  test.each([
    ["B22-a-retirer", "reserve-pickup", "reserve-shop"],
    ["B22-prix-modifie", "reserve-pickup", "reserve-shop"],
    ["B22-ma-reservation", "reserve-pickup", "reserve-shop"],
    ["B22-boutique-suspendue", "reserve-pickup", "reserve-shop"],
    ["B23-pret-a-retirer", "reserve-pickup", "reserve-shop"],
  ])("%s", async (id, card, link) => {
    await show(id);
    expect(ids(screen.getByTestId(card)).at(-1)).toBe(link);
    const control = screen.getByTestId(link);
    expect(control.props.accessibilityRole).toBe("link");
    // A link's box is as wide as its words: they end in the room their ink needs, then in a hair space
    // that hangs past the line, so it never breaks before the last word on Android (B30's « Voir mon
    // dossier » took two lines on the emulator; src/ui/Txt.tsx ROOM, HANG).
    expect(texts(control)).toEqual([`Voir la boutique${HANG}`, ROOM]);
  });
});
