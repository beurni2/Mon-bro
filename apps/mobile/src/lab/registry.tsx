// What each Lab state renders (states.json lists them for the `app` workflow; registry.test.ts
// keeps the two in step). Screens get the fixtures as props and inert callbacks: the Lab shows
// states, it doesn't run flows. A "-bas" state is its screen opened at the foot of its body, as the
// `app` workflow shoots only the first 844 points.
import type { ReactNode } from "react";
import { View } from "react-native";

import { buyerTabs, proTabs } from "../nav/tabs.ts";
import { Home } from "../screens/Home.tsx";
import { LostNumber } from "../screens/LostNumber.tsx";
import { Me } from "../screens/Me.tsx";
import {
  GuestZones,
  LeaveQuestion,
  Overview,
  Recovery,
  type OverviewProps,
  type ZonesEditor,
} from "../screens/MyPreferences.tsx";
import { Plans } from "../screens/Plans.tsx";
import {
  InactiveStep,
  InterestsStep,
  NameStep,
  RestoredStep,
  ZonesStep,
  type ZonesStepProps,
} from "../screens/Preferences.tsx";
import { ProEmpty, type ProTab } from "../screens/Pro.tsx";
import { Searches } from "../screens/Searches.tsx";
import { SignInCode, type SignInCodeProps } from "../screens/SignInCode.tsx";
import { SignInNumber, type SignInNumberProps } from "../screens/SignInNumber.tsx";
import { Welcome } from "../screens/Welcome.tsx";
import { OpensAtEnd } from "../ui/Screen.tsx";
import { TabBarView } from "../ui/TabBar.tsx";
import { ComponentsSheet } from "./ComponentsSheet.tsx";
import { fixtures, labServerTime } from "../../fixtures/lab.ts";
import { isLocal } from "../session/address.ts";
import { API_URL, DEV_API_URL } from "../session/api.ts";
import states from "./states.json";

const noop = () => undefined;
/** The fixtures' "now" (2 December at 08:40), as the time of a failed try ("Dernier essai"). */
const triedAt = Date.parse(labServerTime);

function WithTabs({ children, active, pro }: { children: ReactNode; active: string; pro?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      {children}
      <TabBarView items={pro ? proTabs() : buyerTabs()} active={active} onSelect={noop} />
    </View>
  );
}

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

const home = (stale?: boolean) => (
  <WithTabs active="accueil">
    <Home
      name={fixtures.name}
      zones={fixtures.zones}
      stale={stale ? { refreshedAt: labServerTime, onRetry: noop } : null}
      onPlans={noop}
    />
  </WithTabs>
);

const welcome = (variant: "new" | "returning" | "link") => (
  <Welcome variant={variant} choices={fixtures.guestChoices} link={fixtures.link} onSignIn={noop} onBrowse={noop} />
);

const atEnd = (state: ReactNode) => <OpensAtEnd.Provider value>{state}</OpensAtEnd.Provider>;

/** B03 for Ben in Ouagadougou, as handoff 1's F10 to F15 draw it: Gounghin, Pissy and Patte d'Oie
 * ticked (F11), Électronique among the interests (F12). */
const [ouagadougou, bobo] = fixtures.cities;
const benZones = ["zone_gounghin", "zone_pissy", "zone_patte_doie"];
const zonesStep = (props: Partial<ZonesStepProps>) => (
  <ZonesStep
    onBack={noop}
    city={ouagadougou.name}
    zones={fixtures.cityZones}
    shown={fixtures.cityZones}
    selected={benZones}
    onToggle={noop}
    search=""
    onSearch={noop}
    none={false}
    busy={false}
    onSave={noop}
    {...props}
  />
);

/** Mes préférences for Ben, as handoff 1's F16 and F17 draw it: Ouagadougou, Gounghin, Pissy and
 * Patte d'Oie, Ouaga 2000 the zone F17 adds. */
const editor = (selected: readonly string[]): ZonesEditor => ({
  cities: fixtures.cities.filter((one) => one.active),
  city: ouagadougou,
  open: false,
  onOpen: noop,
  onCity: noop,
  zones: fixtures.cityZones,
  shown: fixtures.cityZones,
  selected,
  onToggle: noop,
  search: "",
  onSearch: noop,
  cityClosed: false,
  noCity: false,
  none: false,
});
const withOuaga2000 = [...fixtures.zones, "Ouaga 2000"];
const overview = (props: Partial<OverviewProps>) => (
  <WithTabs active="moi">
    <Overview
      onBack={noop}
      name={fixtures.name}
      phoneSuffix={fixtures.phoneSuffix}
      nameField={null}
      onEditName={noop}
      city={ouagadougou.name}
      zones={fixtures.zones}
      pending={false}
      archived={null}
      editor={null}
      onEditZones={noop}
      saved={false}
      loading={false}
      busy={false}
      onSave={noop}
      {...props}
    />
  </WithTabs>
);

/** An Espace Pro tab, for Maison Awa · Gounghin as handoff 2's F12 to F17 draw it; M20 / Aucune
 * boutique has no branch to name. */
const pro = (tab: ProTab, route: string) => (
  <WithTabs active={route} pro>
    <ProEmpty tab={tab} scope={tab === "shop" ? undefined : fixtures.pro} onBack={noop} onRequests={noop} />
  </WithTabs>
);

export const REGISTRY: Record<string, () => ReactNode> = {
  "B01-nouvel-invite": () => welcome("new"),
  "B01-nouvel-invite-bas": () => atEnd(welcome("new")),
  "B01-invite-de-retour": () => welcome("returning"),
  "B01-invite-de-retour-bas": () => atEnd(welcome("returning")),
  "B01-lien-conserve": () => welcome("link"),
  "B01-lien-conserve-bas": () => atEnd(welcome("link")),
  "B02-numero": () => number({}),
  "B02-numero-bas": () => atEnd(number({})),
  "B02-numero-hors-ligne": () => number({ error: "offline", failedAt: triedAt }),
  "B02-numero-trop-d-essais": () => number({ error: "rateLimited", waitLeft: 42 }),
  // Handoff 1's F05 and F07 draw six dots: a code typed, masked (the frames' script).
  "B02-code": () => code({ code: fixtures.code }),
  "B02-code-incomplet": () => code({ code: fixtures.code.slice(0, 3), error: "incomplete" }),
  "B02-code-invalide": () => code({ error: "invalid" }),
  "B02-code-indisponible": () =>
    code({ code: fixtures.code, error: "unavailable", failedAt: triedAt, failedAction: "verify" }),
  "B02-renvoi-en-attente": () => code({ code: fixtures.code, resendIn: 42 }),
  "B02-numero-perdu": () => <LostNumber onBack={noop} onSupport={noop} initialPhone={fixtures.phone} />,
  "B02-verification-interrompue": () => code({ resendIn: 42, resumed: true, linkKept: true }),
  "B02-verification-interrompue-sans-lien": () => code({ resendIn: 42, resumed: true }),
  "B03-nom-et-ville": () => (
    <NameStep
      onBack={noop}
      name={fixtures.name}
      onName={noop}
      cities={fixtures.cities}
      city={ouagadougou}
      citiesOpen={false}
      onCities={noop}
      onCity={noop}
      busy={false}
      onContinue={noop}
    />
  ),
  "B03-zones": () => zonesStep({}),
  "B03-interets": () => (
    <InterestsStep
      onBack={noop}
      categories={fixtures.categories}
      selected={["cat_electronique"]}
      onToggle={noop}
      busy={false}
      onFinish={noop}
      onSkip={noop}
    />
  ),
  "B03-choix-d-invite-restaures": () => (
    <RestoredStep
      onBack={noop}
      city={ouagadougou.name}
      zones={fixtures.zones}
      onEdit={noop}
      busy={false}
      onContinue={noop}
    />
  ),
  "B03-localite-inactive": () => (
    <InactiveStep onBack={noop} city={bobo.name} openCity={ouagadougou.name} onPick={noop} onBrowse={noop} />
  ),
  "B03-aucune-zone": () => zonesStep({ selected: [], none: true }),
  "B03-hors-ligne": () => zonesStep({ zones: null, shown: [], stopped: { kind: "offline", retry: noop } }),
  "B04-peu-d-offres": () => home(),
  "B04-peu-d-offres-bas": () => atEnd(home()),
  "B04-donnees-anciennes": () => home(true),
  "B08-aucune-recherche": () => (
    <WithTabs active="recherches">
      <Searches zones={fixtures.zones} />
    </WithTabs>
  ),
  "B15-aucun-plan-dans-tes-zones": () => (
    <WithTabs active="bons-plans">
      <Plans kind="offers" zones={fixtures.zones} onKind={noop} />
    </WithTabs>
  ),
  "B15-aucun-plan-d-achat": () => (
    <WithTabs active="bons-plans">
      <Plans kind="buying" zones={fixtures.zones} onKind={noop} />
    </WithTabs>
  ),
  "B29-moi": () => (
    <WithTabs active="moi">
      <Me
        signedIn
        name={fixtures.name}
        phoneSuffix={fixtures.phoneSuffix}
        onPreferences={noop}
        onPro={noop}
        onSignOut={noop}
      />
    </WithTabs>
  ),
  "B29-moi-invite": () => (
    <WithTabs active="moi">
      <Me signedIn={false} zones={{ city: ouagadougou.name, zones: fixtures.zones }} onSignIn={noop} onZones={noop} />
    </WithTabs>
  ),
  "B29-mes-zones": () => overview({}),
  "B29-modifier-mes-zones": () =>
    overview({ editor: editor([...benZones, "zone_ouaga_2000"]), zones: withOuaga2000, pending: true }),
  "B29-zone-archivee": () => overview({ archived: "Ouaga 2000 n’est plus proposée." }),
  "B29-modifications-non-enregistrees": () => (
    <WithTabs active="moi">
      <LeaveQuestion
        changed={{ zones: withOuaga2000 }}
        lines={["Tu as ajouté Ouaga 2000 à tes zones habituelles."]}
        offline={false}
        busy={false}
        onSave={noop}
        onDrop={noop}
        onStay={noop}
      />
    </WithTabs>
  ),
  "B29-hors-connexion": () => overview({ offline: true, stale: { refreshedAt: labServerTime, onRetry: noop } }),
  "B29-recuperation-necessaire": () => <Recovery onBack={noop} onSupport={noop} />,
  "B29-zones-invite": () => (
    <WithTabs active="moi">
      <GuestZones onBack={noop} editor={editor(benZones)} busy={false} onSave={noop} />
    </WithTabs>
  ),
  "M04-rien-a-traiter": () => pro("home", "accueil"),
  "M05-aucune-demande": () => pro("requests", "demandes"),
  "M06-aucune-offre": () => pro("offers", "offres"),
  "M16-aucune-vente": () => pro("sales", "ventes"),
  "M20-aucune-boutique": () => pro("shop", "boutique"),
  "components-boutons": () => <ComponentsSheet part="buttons" />,
  "components-champs": () => <ComponentsSheet part="fields" />,
  "components-navigation": () => <ComponentsSheet part="navigation" />,
  "components-retours": () => <ComponentsSheet part="feedback" />,
};

export type LabState = { id: string; reference?: string };
export const STATES: readonly LabState[] = states;

/** The Lab exists only in builds that point at `dev` or the mock (docs/TECH-DESIGN.md section 2):
 * a build pointed at any other API, or marked `prod`, has none. Slice 10 also leaves its route and
 * fixtures out of production bundles, and `app-release` checks it. */
export const LAB_ENABLED =
  process.env.EXPO_PUBLIC_MONBRO_ENV !== "prod" && (API_URL === DEV_API_URL || isLocal(API_URL));

/** The state an id names, never one of an object's inherited names (`constructor`…). */
export const stateOf = (id: string): (() => ReactNode) | undefined =>
  Object.hasOwn(REGISTRY, id) ? REGISTRY[id] : undefined;
