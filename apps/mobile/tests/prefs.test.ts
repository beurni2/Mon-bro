// B03's and Mes préférences' pieces on their own: the guest's choices on the phone
// (src/prefs/guest.ts), the destination a link can name (src/nav/destination.ts), the zone search
// (src/prefs/search.ts) and the choices in words (src/prefs/words.ts), with what changed (F17).
import AsyncStorage from "@react-native-async-storage/async-storage";

import { holds } from "../src/api/profile.ts";
import type { MeBody } from "../src/api/shapes.ts";
import { destinationOf } from "../src/nav/destination.ts";
import {
  GUEST_KEY,
  clearGuestChoices,
  readGuestChoices,
  saveGuestChoices,
  takeGuestChoices,
} from "../src/prefs/guest.ts";
import { zonesText } from "../src/daily/dayWords.ts";
import { matches } from "../src/prefs/search.ts";
import { archivedLine, changeLines, choicesLine, selectedLine, summaryLine, zonesLine } from "../src/prefs/words.ts";
import { API_URL } from "../src/session/api.ts";

const ouaga = { id: "loc_ouagadougou", name: "Ouagadougou" };
const gounghin = { id: "zone_gounghin", name: "Gounghin" };
const pissy = { id: "zone_pissy", name: "Pissy" };

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("the guest's choices on the phone", () => {
  test("are kept, read back, and taken once", async () => {
    await saveGuestChoices({ locality: ouaga, zones: [gounghin, pissy] });
    expect(await readGuestChoices()).toEqual({ locality: ouaga, zones: [gounghin, pissy] });
    expect(await takeGuestChoices()).toEqual({ locality: ouaga, zones: [gounghin, pissy] });
    expect(await AsyncStorage.getItem(GUEST_KEY)).toBeNull();
    expect(await takeGuestChoices()).toBeNull();
  });

  test("keep only ids and names, whatever else was stored", async () => {
    await AsyncStorage.setItem(
      GUEST_KEY,
      JSON.stringify({ api: API_URL, locality: { ...ouaga, extra: 1 }, zones: [{ ...gounghin, note: "x" }] }),
    );
    expect(await readGuestChoices()).toEqual({ locality: ouaga, zones: [gounghin] });
  });

  test("keep each zone once, as the save sends them (the contract's zone_ids are unique)", async () => {
    await AsyncStorage.setItem(
      GUEST_KEY,
      JSON.stringify({ api: API_URL, locality: ouaga, zones: [gounghin, pissy, gounghin] }),
    );
    expect(await readGuestChoices()).toEqual({ locality: ouaga, zones: [gounghin, pissy] });
  });

  test.each([
    ["another API's", { api: "https://elsewhere.example", locality: ouaga, zones: [gounghin] }],
    ["without a city", { api: API_URL, zones: [gounghin] }],
    ["without a zone", { api: API_URL, locality: ouaga, zones: [] }],
    ["with a zone of another shape", { api: API_URL, locality: ouaga, zones: [{ id: "zone_gounghin" }] }],
    ["with an empty id", { api: API_URL, locality: { id: "", name: "Ouagadougou" }, zones: [gounghin] }],
  ])("%s are dropped, never offered", async (_name, stored) => {
    await AsyncStorage.setItem(GUEST_KEY, JSON.stringify(stored));
    expect(await readGuestChoices()).toBeNull();
  });

  test("anything that isn't JSON is dropped", async () => {
    await AsyncStorage.setItem(GUEST_KEY, "<html>");
    expect(await readGuestChoices()).toBeNull();
    await clearGuestChoices();
    expect(await AsyncStorage.getItem(GUEST_KEY)).toBeNull();
  });
});

describe("the destination", () => {
  test.each([
    "/accueil",
    "/recherches",
    "/bons-plans",
    "/moi",
    "/pro/accueil",
    // A pack of Le Prix du Jour, back from signing in to ask for its price (B11).
    "/prix-du-jour/var_01J-riz_25",
    "/prix-du-jour/var_01J-riz_25/reserver?prix=qte_1",
    "/prix-du-jour/var_01J-riz_25/alerte",
    // A shop's page, back from signing in to keep it (B31).
    "/boutique/sto_01J-awa",
    // A Plan d'offre, back from signing in to join it (B16).
    "/plans-d-offre/pl_01J-tcl_43",
    // A Plan d'achat, back from signing in to join it (B33).
    "/plans-d-achat/pa_7Qm4Tz2Wc8",
    // Trouve-moi ça's results, a product found at a shop and the review of its price there (ADR-097).
    "/trouve-moi-ca/resultats",
    "/trouve-moi-ca/article/var_01J-tcl_43?prix=qte_1&zone=zon_gounghin",
    "/trouve-moi-ca/article/var_01J-tcl_43/reserver?prix=qte_1&zone=zon_gounghin",
  ])("%s is one of the app's", (path) => {
    expect(destinationOf(path)).toBe(path);
    expect(destinationOf([path])).toBe(path);
  });

  test.each([
    undefined,
    "",
    "/",
    "/connexion",
    "/preferences",
    "https://example.com/moi",
    "//example.com",
    "/moi?x=1",
    "/prix-du-jour",
    "/prix-du-jour/",
    "/prix-du-jour/zones",
    "/prix-du-jour/demandes",
    "/prix-du-jour/demandes/inq_1",
    "/prix-du-jour/alertes",
    "/prix-du-jour/alertes/alr_1",
    "/boutique",
    "/boutique/",
    "/boutique/sto_1/avis",
    "/boutique/sto_1?de=sto_2",
    "/boutique/../moi",
    "//boutique/sto_1",
    "/plans-d-offre",
    "/plans-d-offre/",
    "/plans-d-offre/pl_1/payer",
    "/plans-d-offre/pl_1?de=pl_2",
    "/plans-d-offre/../moi",
    "/plans-d-achat",
    "/plans-d-achat/pa_1/rejoindre",
    "/plans-d-achat/pa_1?zone=zon_1",
    "/favoris",
    "/prix-du-jour/alertes/alerte",
    "/prix-du-jour/demandes/alerte",
    "/prix-du-jour/var_1/alerte?prix=13500",
    "/prix-du-jour/var_1/alertes",
    "/prix-du-jour/../moi",
    "/prix-du-jour/var_1?zone=x",
    "/prix-du-jour/var_1#x",
    "/prix-du-jour/var_1/reserver",
    "/prix-du-jour/var_1/reserver?prix=",
    "/prix-du-jour/var_1/reserver?prix=qte_1&montant=50000",
    "/prix-du-jour/var_1/reserver?prix=qte%201",
    "/prix-du-jour/demandes/reserver?prix=qte_1",
    "/prix-du-jour/var%2F1",
    `/prix-du-jour/${"a".repeat(81)}`,
    "/trouve-moi-ca",
    "/trouve-moi-ca/publiee",
    "/trouve-moi-ca/resultats?prix=150000",
    "/trouve-moi-ca/article/var_1",
    "/trouve-moi-ca/article/var_1?prix=qte_1",
    "/trouve-moi-ca/article/var_1?zone=zon_1&prix=qte_1",
    "/trouve-moi-ca/article/var_1/reserver?prix=qte_1&zone=zon_1&budget=150000",
    "/trouve-moi-ca/article/../moi?prix=qte_1&zone=zon_1",
    42,
  ])("%p lands on Accueil", (next) => {
    expect(destinationOf(next)).toBe("/accueil");
  });
});

describe("the zone search", () => {
  test.each([
    ["patte d'oie", "Patte d’Oie"],
    ["PATTE D’OIE", "Patte d’Oie"],
    ["  patte   d'oie ", "Patte d’Oie"],
    ["pelegre", "Pélégré"],
    ["ouaga", "Ouaga 2000"],
    ["", "Pissy"],
  ])("%p finds %p", (typed, name) => {
    expect(matches(name, typed)).toBe(true);
  });

  test("a zone without what was typed isn't found", () => {
    expect(matches("Pissy", "gounghin")).toBe(false);
    expect(matches("Patte d’Oie", "pate")).toBe(false);
  });
});

describe("the choices in words", () => {
  test("zones listed in French", () => {
    expect(zonesText([])).toBe("");
    // Many zones on a page: the first three and how many others (ADR-113).
    expect(zonesLine(["A", "B", "C", "D"])).toBe("A · B · C · D");
    expect(zonesLine(["A", "B", "C", "D", "E"])).toBe("A, B, C et 2 autres zones");
    expect(zonesText(["Gounghin"])).toBe("Gounghin");
    expect(zonesText(["Gounghin", "Pissy"])).toBe("Gounghin et Pissy");
    expect(zonesText(["Gounghin", "Pissy", "Patte d’Oie"])).toBe("Gounghin, Pissy et Patte d’Oie");
  });

  test("B01 / Invité de retour's line, as handoff 2's F01 writes it", () => {
    expect(choicesLine({ locality: ouaga, zones: [gounghin, pissy, { id: "z", name: "Patte d’Oie" }] })).toBe(
      "Ouagadougou · Gounghin, Pissy et Patte d’Oie",
    );
  });

  test("the counts, singular and plural", () => {
    expect(selectedLine(0)).toBeNull();
    expect(selectedLine(1)).toBe("1 zone sélectionnée");
    expect(selectedLine(3)).toBe("3 zones sélectionnées");
    expect(summaryLine("Ouagadougou", 1)).toBe("Ouagadougou · 1 zone");
    expect(summaryLine("Ouagadougou", 3)).toBe("Ouagadougou · 3 zones");
  });
});

describe("what changed, as F17 says it before leaving", () => {
  const patteDoie = { id: "zone_patte_doie", name: "Patte d’Oie" };
  const ouaga2000 = { id: "zone_ouaga_2000", name: "Ouaga 2000" };
  const ben = { name: "Ben", city: ouaga, zones: [gounghin, pissy, patteDoie] };

  test("nothing changed: nothing to say", () => {
    expect(changeLines(ben, { ...ben, zones: [patteDoie, gounghin, pissy] })).toEqual([]);
    expect(changeLines(ben, { ...ben, name: " Ben " })).toEqual([]);
  });

  test("a zone added, in F17's words", () => {
    expect(changeLines(ben, { ...ben, zones: [...ben.zones, ouaga2000] })).toEqual([
      "Tu as ajouté Ouaga 2000 à tes zones habituelles.",
    ]);
  });

  test("zones added and removed, each listed in French", () => {
    expect(changeLines(ben, { ...ben, zones: [patteDoie, ouaga2000] })).toEqual([
      "Tu as ajouté Ouaga 2000 à tes zones habituelles.",
      "Tu as retiré Gounghin et Pissy de tes zones habituelles.",
    ]);
  });

  test("another city: the city, its zones added, the old ones removed", () => {
    const bobo = { id: "loc_bobo_dioulasso", name: "Bobo-Dioulasso" };
    expect(changeLines(ben, { ...ben, city: bobo, zones: [{ id: "zone_dafra", name: "Dafra" }] })).toEqual([
      "Tu as choisi Bobo-Dioulasso comme ville.",
      "Tu as ajouté Dafra à tes zones habituelles.",
      "Tu as retiré Gounghin, Pissy et Patte d’Oie de tes zones habituelles.",
    ]);
  });

  test("the first name first", () => {
    expect(changeLines(ben, { ...ben, name: "Benjamin", zones: [gounghin, pissy] })).toEqual([
      "Tu as modifié ton prénom.",
      "Tu as retiré Patte d’Oie de tes zones habituelles.",
    ]);
  });

  test("an archived zone named, singular and plural", () => {
    expect(archivedLine([patteDoie])).toBe("Patte d’Oie n’est plus proposée.");
    expect(archivedLine([patteDoie, pissy])).toBe("Patte d’Oie et Pissy ne sont plus proposées.");
  });
});

describe("whether a profile already holds a save", () => {
  const me = {
    id: "usr_ben",
    phone_suffix: "27",
    display_name: "Ben",
    locality: ouaga,
    zones: [gounghin, pissy],
    archived_zones: [],
    interest_category_ids: ["cat_alimentation"],
    profile_complete: true,
    version: 4,
    created_at: "2026-11-20T10:00:00.000Z",
  } satisfies MeBody;

  test("the same city and zones, in any order", () => {
    expect(holds(me, { locality_id: ouaga.id, zone_ids: ["zone_pissy", "zone_gounghin"] })).toBe(true);
    expect(holds(me, { locality_id: ouaga.id, zone_ids: ["zone_pissy"] })).toBe(false);
    expect(holds(me, { locality_id: "loc_bobo_dioulasso", zone_ids: ["zone_pissy", "zone_gounghin"] })).toBe(false);
  });

  test("the same name or interests", () => {
    expect(holds(me, { display_name: "Ben" })).toBe(true);
    expect(holds(me, { display_name: "Awa" })).toBe(false);
    expect(holds(me, { interest_category_ids: ["cat_alimentation"] })).toBe(true);
    expect(holds(me, { interest_category_ids: [] })).toBe(false);
  });
});
