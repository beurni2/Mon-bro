// S02 / Schémas de catégorie (F23; cat §3.1; T9, T64): what reaches a page from a category, the tree,
// F23's words, a draft's changes, and the draft's body from the editor's form, with what the published
// version fixes (the api lane's services/api/src/category-schema.ts).
import { describe, expect, it } from "vitest";

import {
  stateWords,
  fitsLine,
  categoryRows,
  categoryOptions,
  answerWords,
  blankForm,
  categoryIdOf,
  choicesLine,
  draftBody,
  fixedOf,
  formsFrom,
  formsOf,
  invalidWords,
  keyFrom,
  nameOf,
  parentChoices,
  readyBelow,
  pickedAttribute,
  pickedCategory,
  sameAttributes,
  schemaChanges,
  stillInvalid,
  type AttributeForm,
  type PickedAttribute,
  type StudioCategory,
} from "./schemas.ts";

// An operator as call() keeps it (src/operators.ts): its name alone.
const founder = { display_name: "Ben" };
const ecran: PickedAttribute = {
  type: "number",
  key: "ecran_pouces",
  label: "Écran",
  required: true,
  on_card: true,
  comparison: "equal",
  unit: "pouces",
};
const wifi: PickedAttribute = {
  type: "boolean",
  key: "wifi",
  label: "Wi-Fi",
  required: false,
  on_card: true,
  comparison: "equal",
};
const resolution: PickedAttribute = {
  type: "choice",
  key: "resolution",
  label: "Résolution",
  required: false,
  on_card: false,
  comparison: "equal",
  choices: [
    { value: "hd", label: "HD" },
    { value: "full_hd", label: "Full HD" },
    { value: "uhd_4k", label: "4K" },
  ],
};
const hdr: PickedAttribute = {
  type: "boolean",
  key: "hdr",
  label: "HDR",
  required: false,
  on_card: false,
  comparison: "equal",
};

const poids: PickedAttribute = {
  type: "number",
  key: "poids",
  label: "Poids",
  required: false,
  on_card: false,
  comparison: "equal",
};

const televiseurs: StudioCategory = {
  id: "cat_televiseurs",
  name: "Téléviseurs",
  parent_id: "cat_electronique",
  depth: 2,
  schema: {
    number: 1,
    state: "published",
    attributes: [ecran, wifi, resolution],
    saved_at: "2026-12-01T09:00:00Z",
    saved_by: founder,
    published_at: "2026-12-01T09:05:00Z",
    published_by: founder,
  },
  draft_schema: {
    number: 2,
    state: "draft",
    attributes: [ecran, wifi, resolution, hdr],
    saved_at: "2026-12-02T08:30:00Z",
    saved_by: founder,
  },
  entries: 5,
  version: 4,
  updated_at: "2026-12-02T08:30:00Z",
};
const electronique: StudioCategory = {
  id: "cat_electronique",
  name: "Électronique",
  depth: 1,
  entries: 1,
  version: 1,
  updated_at: "2026-11-30T10:00:00Z",
};
const category = (id: string, name: string, depth: number, parent?: string): StudioCategory => ({
  id,
  name,
  depth,
  ...(parent === undefined ? {} : { parent_id: parent }),
  entries: 0,
  version: 1,
  updated_at: "2026-11-30T10:00:00Z",
});

const form = (fields: Partial<AttributeForm> = {}): AttributeForm => ({ ...blankForm(), ...fields });

describe("categoryIdOf", () => {
  it("takes an id the contract's pattern allows, nothing else", () => {
    expect(categoryIdOf("cat_televiseurs")).toBe("cat_televiseurs");
    expect(categoryIdOf("../etc")).toBeNull();
    expect(categoryIdOf("")).toBeNull();
    expect(categoryIdOf(12)).toBeNull();
    expect(categoryIdOf("a".repeat(65))).toBeNull();
  });
});

describe("pickedCategory", () => {
  it("keeps only what the schema's pages show: never an operator (T9)", () => {
    const picked = pickedCategory(televiseurs);
    expect(picked).toEqual({
      id: "cat_televiseurs",
      name: "Téléviseurs",
      parentId: "cat_electronique",
      depth: 2,
      entries: 5,
      version: 4,
      published: { number: 1, attributes: [ecran, wifi, resolution], at: "2026-12-01T09:05:00Z" },
      draft: { number: 2, attributes: [ecran, wifi, resolution, hdr], at: "2026-12-02T08:30:00Z" },
    });
    expect(JSON.stringify(picked)).not.toContain("usr_founder");
    expect(JSON.stringify(picked)).not.toContain("Ben");
  });

  it("drops an attribute's fields the pages don't read, should the contract add some", () => {
    const widened = {
      ...televiseurs,
      schema: { ...televiseurs.schema, attributes: [{ ...ecran, sentinel: "SENTINEL-SCHEMA" }] },
    } as unknown as StudioCategory;
    expect(JSON.stringify(pickedCategory(widened))).not.toContain("SENTINEL-SCHEMA");
  });

  it("reads a category with neither version", () => {
    const picked = pickedCategory(electronique);
    expect(picked?.published).toBeNull();
    expect(picked?.draft).toBeNull();
    expect(picked?.parentId).toBeNull();
  });

  it("reads nothing of a category holding a type Studio doesn't know, rather than rewrite it", () => {
    const unknown = { ...hdr, type: "text" };
    const widened = {
      ...televiseurs,
      draft_schema: { ...televiseurs.draft_schema, attributes: [ecran, unknown] },
    } as unknown as StudioCategory;
    expect(pickedCategory(widened)).toBeNull();
    expect(pickedAttribute(unknown as unknown as PickedAttribute)).toBeNull();
  });
});

describe("categoryRows", () => {
  it("puts each category under its parent, in the API's order at every level, with what it holds", () => {
    const rows = categoryRows([
      electronique,
      category("cat_vetements", "Vêtements", 1),
      category("cat_polos", "Polos", 2, "cat_vetements"),
      televiseurs,
      category("cat_oled", "OLED", 3, "cat_televiseurs"),
    ]);
    expect(rows.map((row) => [row.name, row.depth, row.parent, row.products, stateWords(row)])).toEqual([
      ["Électronique", 1, null, 1, ["Sans caractéristiques"]],
      ["Téléviseurs", 2, "Électronique", 5, ["Publiée", "Nouvelle version pas encore publiée"]],
      ["OLED", 3, "Téléviseurs", 0, ["Sans caractéristiques"]],
      ["Vêtements", 1, null, 0, ["Sans caractéristiques"]],
      ["Polos", 2, "Vêtements", 0, ["Sans caractéristiques"]],
    ]);
  });

  it("keeps a category whose parent isn't listed, at the top", () => {
    expect(categoryRows([category("cat_orphan", "Orpheline", 2, "cat_missing")])).toMatchObject([
      { id: "cat_orphan", depth: 1, parent: null },
    ]);
  });
});

describe("categoryOptions", () => {
  it("sets each name in under its parent's, whatever the API's order", () => {
    expect(
      categoryOptions([
        electronique,
        category("cat_vetements", "Vêtements", 1),
        category("cat_polos", "Polos", 2, "cat_vetements"),
        televiseurs,
      ]).map((option) => option.label),
    ).toEqual(["Électronique", "\u2003Téléviseurs", "Vêtements", "\u2003Polos"]);
  });
});

describe("readyBelow", () => {
  it("names the first category under one whose characteristics are published, at any depth", () => {
    const polos = category("cat_polos", "Polos", 2, "cat_vetements");
    const all = [
      electronique,
      televiseurs,
      category("cat_vetements", "Vêtements", 1),
      polos,
      { ...category("cat_polos_enfant", "Polos enfant", 3, "cat_polos"), schema: televiseurs.schema },
    ];
    expect(readyBelow(all as StudioCategory[], "cat_electronique")).toBe("Téléviseurs");
    expect(readyBelow(all as StudioCategory[], "cat_vetements")).toBe("Polos enfant");
    expect(readyBelow(all as StudioCategory[], "cat_televiseurs")).toBeNull();
  });
});

describe("parentChoices", () => {
  it("offers categories at most two deep, by their path", () => {
    const choices = parentChoices([
      electronique,
      category("cat_vetements", "Vêtements", 1),
      televiseurs,
      category("cat_oled", "OLED", 3, "cat_televiseurs"),
    ]);
    expect(choices).toEqual([
      { id: "cat_electronique", path: "Électronique" },
      { id: "cat_televiseurs", path: "Électronique · Téléviseurs" },
      { id: "cat_vetements", path: "Vêtements" },
    ]);
  });
});

describe("an attribute's words", () => {
  it("says what answers it, with a number's unit", () => {
    expect(answerWords(ecran)).toBe("Nombre, en pouces");
    expect(answerWords(poids)).toBe("Nombre");
    expect(answerWords(wifi)).toBe("Oui ou non");
    expect(answerWords(resolution)).toBe("Liste de choix");
  });

  it("says what suits the buyer when it isn't the number asked for alone", () => {
    expect(fitsLine(ecran)).toBeNull();
    expect(fitsLine({ ...ecran, comparison: "at_least" })).toBe("Convient\u00a0: la valeur demandée ou plus");
    expect(fitsLine({ ...ecran, comparison: "at_most" })).toBe("Convient\u00a0: la valeur demandée ou moins");
    expect(fitsLine(resolution)).toBeNull();
  });

  it("lists a choice's names", () => {
    expect(choicesLine(resolution)).toBe("HD, Full HD, 4K");
    expect(choicesLine(wifi)).toBeNull();
  });
});

describe("schemaChanges", () => {
  const changes = (before: readonly PickedAttribute[], after: readonly PickedAttribute[]) =>
    schemaChanges(before, after).map(({ label, lines }) => [label, ...lines]);
  const list = (...choices: readonly (readonly [string, string])[]): PickedAttribute => ({
    type: "choice",
    key: "resolution",
    label: "Résolution",
    required: false,
    on_card: false,
    comparison: "equal",
    choices: choices.map(([value, label]) => ({ value, label })),
  });

  it("says each attribute's changes, from what to what, then what was left out and the order", () => {
    const wifiNow: PickedAttribute = { ...wifi, label: "Wi-Fi intégré", required: true, on_card: false };
    const poidsNow: PickedAttribute = { ...poids, type: "number", comparison: "at_most" };
    expect(changes([poids, wifi, resolution], [wifiNow, poidsNow, hdr])).toEqual([
      [
        "Wi-Fi intégré",
        "Nom\u00a0: Wi-Fi → Wi-Fi intégré",
        "Obligatoire\u00a0: Non → Oui",
        "Affichée sur les cartes\u00a0: Oui → Non",
      ],
      ["Poids", "Ce qui convient à l’acheteur\u00a0: Exactement la valeur demandée → La valeur demandée ou moins"],
      ["HDR", "Ajoutée\u00a0: Oui ou non"],
      ["Résolution", "Retirée"],
      ["Ordre des caractéristiques", "Modifié"],
    ]);
  });

  it("says a unit with its type, so one taken away reads as the type alone", () => {
    const kilos: PickedAttribute = { ...poids, type: "number", comparison: "equal", unit: "kg" };
    expect(changes([poids], [kilos])).toEqual([["Poids", "Type de réponse\u00a0: Nombre → Nombre, en kg"]]);
    expect(changes([kilos], [poids])).toEqual([["Poids", "Type de réponse\u00a0: Nombre, en kg → Nombre"]]);
    const yesNo: PickedAttribute = { ...hdr, key: "poids", label: "Poids" };
    expect(changes([kilos], [yesNo])).toEqual([["Poids", "Type de réponse\u00a0: Nombre, en kg → Oui ou non"]]);
  });

  it("says a list's choices, or that they changed when both read the same", () => {
    expect(changes([list(["hd", "HD"], ["k", "4K"])], [list(["hd", "HD"], ["k", "4K"], ["h", "8K"])])).toEqual([
      ["Résolution", "Choix de la liste\u00a0: HD, 4K → HD, 4K, 8K"],
    ]);
    expect(changes([list(["hd", "HD"], ["k", "4K"])], [list(["hd_720", "HD"], ["k", "4K"])])).toEqual([
      ["Résolution", "Choix de la liste\u00a0: modifié"],
    ]);
  });

  it("says the choices with the type, when it became a list, no longer is one, or is new", () => {
    const poidsList: PickedAttribute = {
      ...list(["leger", "Léger"], ["lourd", "Lourd"]),
      key: "poids",
      label: "Poids",
    };
    expect(changes([poids], [poidsList])).toEqual([
      ["Poids", "Type de réponse\u00a0: Nombre → Liste de choix (Léger, Lourd)"],
    ]);
    expect(changes([poidsList], [poids])).toEqual([
      ["Poids", "Type de réponse\u00a0: Liste de choix (Léger, Lourd) → Nombre"],
    ]);
    expect(changes([], [poidsList])).toEqual([["Poids", "Ajoutée\u00a0: Liste de choix (Léger, Lourd)"]]);
  });

  it("says the identifiers of two attributes under one name, one added and one left out", () => {
    expect(changes([wifi], [{ ...wifi, key: "wifi_2" }])).toEqual([
      ["Wi-Fi (wifi_2)", "Ajoutée\u00a0: Oui ou non"],
      ["Wi-Fi (wifi)", "Retirée"],
    ]);
  });

  it("says when only the order changed, and nothing when nothing did", () => {
    expect(changes([ecran, wifi], [wifi, ecran])).toEqual([["Ordre des caractéristiques", "Modifié"]]);
    expect(changes([ecran, wifi], [{ ...ecran }, { ...wifi }])).toEqual([]);
  });
});

describe("sameAttributes", () => {
  it("compares what versions say, in order", () => {
    expect(sameAttributes([ecran, wifi], [{ ...ecran }, { ...wifi }])).toBe(true);
    expect(sameAttributes([ecran, wifi], [wifi, ecran])).toBe(false);
    expect(sameAttributes([ecran], [{ ...ecran, label: "Taille" }])).toBe(false);
  });
});

describe("formsFrom", () => {
  it("reads the editor's attributes back", () => {
    const forms = formsOf([ecran, resolution]);
    expect(formsFrom(JSON.stringify(forms))).toEqual(forms);
  });

  it("refuses anything the editor wouldn't send", () => {
    expect(formsFrom("not json")).toBeNull();
    expect(formsFrom("{}")).toBeNull();
    expect(formsFrom(JSON.stringify([{ ...form(), type: "text" }]))).toBeNull();
    expect(formsFrom(JSON.stringify([{ ...form(), comparison: "near" }]))).toBeNull();
    expect(formsFrom(JSON.stringify([{ ...form(), required: "yes" }]))).toBeNull();
    expect(formsFrom(JSON.stringify([{ ...form(), label: "x".repeat(201) }]))).toBeNull();
    expect(formsFrom(JSON.stringify(Array.from({ length: 41 }, () => form())))).toBeNull();
    expect(formsFrom(JSON.stringify([{ ...form(), choices: [{ value: 1, label: "Un" }] }]))).toBeNull();
  });
});

describe("keyFrom", () => {
  it("suggests a key from a label", () => {
    expect(keyFrom("Taille d’écran")).toBe("taille_d_ecran");
    expect(keyFrom("Wi-Fi")).toBe("wi_fi");
    expect(keyFrom(" Wi-Fi ")).toBe("wi_fi");
    expect(keyFrom("HD Ready")).toBe("hd_ready");
    // A key starts with a letter: a label starting with a figure suggests nothing, never "k" for both.
    expect(keyFrom("4K")).toBe("");
    expect(keyFrom("8K")).toBe("");
    expect(keyFrom("  ")).toBe("");
    expect(keyFrom("Référence fabricant très longue pour une clé de quarante lettres")).toBe(
      "reference_fabricant_tres_longue_pour_une",
    );
    expect(keyFrom("Référence fabricant très longue pour un x")).toBe("reference_fabricant_tres_longue_pour_un");
  });
});

describe("draftBody", () => {
  const fixed = fixedOf([ecran, wifi, resolution]);

  it("sends the version's attributes, in order, as the contract writes them", () => {
    const built = draftBody(formsOf([ecran, wifi, resolution, hdr]), fixed);
    expect(built).toEqual({ body: { attributes: [ecran, wifi, resolution, hdr] } });
  });

  it("trims what was typed and joins its spaces; an empty unit is left out", () => {
    const built = draftBody(
      [form({ key: " poids ", label: "  Poids   net ", unit: "  ", comparison: "at_most", required: true })],
      {},
    );
    expect(built).toEqual({
      body: {
        attributes: [
          { type: "number", key: "poids", label: "Poids net", required: true, on_card: false, comparison: "at_most" },
        ],
      },
    });
  });

  it("sends a choice's choices only for a choice, and equality for any type but a number", () => {
    const built = draftBody(
      [form({ key: "hdr", label: "HDR", type: "boolean", comparison: "at_least", unit: "x" })],
      {},
    );
    expect(built).toEqual({
      body: {
        attributes: [
          { type: "boolean", key: "hdr", label: "HDR", required: false, on_card: false, comparison: "equal" },
        ],
      },
    });
  });

  it("marks a missing label, a key out of format and a key twice", () => {
    expect(
      draftBody(
        [form({ key: "Ecran" }), form({ key: "poids", label: "Poids" }), form({ key: "poids", label: "P" })],
        {},
      ),
    ).toEqual({ invalid: { "0.label": "missing", "0.key": "format", "2.key": "duplicate" } });
    expect(draftBody([form({ label: "Poids" })], {})).toEqual({ invalid: { "0.key": "missing" } });
    // Too long is said as such, not as a format the operator can't see is wrong.
    expect(draftBody([form({ key: "k".repeat(41), label: "Poids" })], {})).toEqual({ invalid: { "0.key": "tooLong" } });
  });

  it("marks a label or unit too long, and text with a control character", () => {
    expect(draftBody([form({ key: "a", label: "x".repeat(61), unit: "u".repeat(17) })], {})).toEqual({
      invalid: { "0.label": "tooLong", "0.unit": "tooLong" },
    });
    expect(draftBody([form({ key: "a", label: "Écran\u202e" })], {})).toEqual({ invalid: { "0.label": "format" } });
    expect(draftBody([form({ key: "a", label: "\u200bÉcran" })], {})).toEqual({ invalid: { "0.label": "format" } });
  });

  it("needs two to fifty choices, each value once and in format, each with a label", () => {
    const one = form({ key: "taille", label: "Taille", type: "choice", choices: [{ value: "s", label: "S" }] });
    expect(draftBody([one], {})).toEqual({ invalid: { "0.choices": "fewChoices" } });
    const bad = form({
      key: "taille",
      label: "Taille",
      type: "choice",
      choices: [
        { value: "s", label: "S" },
        { value: "s", label: "Petit" },
        { value: "XL", label: "" },
      ],
    });
    expect(draftBody([bad], {})).toEqual({
      invalid: { "0.choices.1.value": "duplicate", "0.choices.2.value": "format", "0.choices.2.label": "missing" },
    });
  });

  it("keeps what the published version fixes: a key's type, its unit, its choices' values", () => {
    expect(draftBody([form({ ...formsOf([ecran])[0], type: "boolean" })], fixed)).toEqual({
      invalid: { "0.type": "fixed" },
    });
    expect(draftBody([form({ ...formsOf([ecran])[0], unit: "cm" })], fixed)).toEqual({
      invalid: { "0.unit": "fixed" },
    });
    const dropped = formsOf([{ ...resolution, choices: resolution.choices.slice(0, 2) }]);
    expect(draftBody(dropped, fixed)).toEqual({ invalid: { "0.choices": "fixed" } });
  });

  it("lets a published key change its label, requirement, comparison and cards, and gain choices", () => {
    const changed: readonly PickedAttribute[] = [
      { ...ecran, label: "Taille d’écran", required: false, on_card: false, comparison: "at_least" },
      { ...resolution, choices: [...resolution.choices, { value: "uhd_8k", label: "8K" }] },
    ];
    expect(draftBody(formsOf(changed), fixed)).toEqual({ body: { attributes: changed } });
  });

  it("lets a published key be left out, and a new key take any meaning", () => {
    expect(draftBody(formsOf([hdr]), fixed)).toEqual({ body: { attributes: [hdr] } });
  });

  it("refuses more than forty attributes", () => {
    const many = Array.from({ length: 41 }, (_, index) => form({ key: `a${String(index)}`, label: "A" }));
    expect(draftBody(many, {})).toEqual({ invalid: { form: "tooMany" } });
  });

  it("takes an empty schema", () => {
    expect(draftBody([], fixed)).toEqual({ body: { attributes: [] } });
  });
});

describe("invalidWords", () => {
  it("says what each refusal needs", () => {
    expect(invalidWords("format", "0.key")).toContain("Lettres minuscules");
    expect(invalidWords("format", "0.choices.1.value")).toContain("Lettres minuscules");
    expect(invalidWords("format", "0.label")).toContain("Texte non valable");
    expect(invalidWords("tooLong", "0.unit")).toBe("16 caractères au plus.");
    expect(invalidWords("tooLong", "0.label")).toBe("60 caractères au plus.");
    expect(invalidWords("tooLong", "0.key")).toBe("40 caractères au plus.");
    expect(invalidWords("tooLong", "0.choices.1.value")).toBe("40 caractères au plus.");
    expect(invalidWords("duplicate", "0.choices.1.value")).toBe("Un autre choix porte déjà cet identifiant.");
    expect(invalidWords("fewChoices", "0.choices")).toBe("Une liste de choix compte de 2 à 50 choix.");
  });
});

describe("nameOf", () => {
  it("checks a new category's name as the contract takes it", () => {
    expect(nameOf("  Réfrigérateurs ")).toEqual({ name: "Réfrigérateurs" });
    expect(nameOf("")).toEqual({ invalid: "missing" });
    expect(nameOf("x".repeat(61))).toEqual({ invalid: "tooLong" });
  });
});

describe("stillInvalid", () => {
  const sent = [form({ key: "poids", label: "" }), form({ key: "poids", label: "Poids" })];

  it("keeps a refusal while its field is as sent", () => {
    const invalid = { "0.label": "missing", "1.key": "duplicate" } as const;
    expect(stillInvalid(invalid, sent, sent)).toEqual(invalid);
  });

  it("drops a refusal once its field changed, or a key once any key did", () => {
    const invalid = { "0.label": "missing", "1.key": "duplicate" } as const;
    const typed = [form({ key: "poids", label: "Poids net" }), sent[1] ?? form()];
    expect(stillInvalid(invalid, sent, typed)).toEqual({ "1.key": "duplicate" });
    const renamed = [form({ key: "masse", label: "" }), sent[1] ?? form()];
    expect(stillInvalid(invalid, sent, renamed)).toEqual({ "0.label": "missing" });
  });

  it("drops what a removed or moved row said", () => {
    const invalid = { "1.key": "duplicate" } as const;
    expect(stillInvalid(invalid, sent, [sent[0] ?? form()])).toEqual({});
    expect(stillInvalid({ "0.label": "missing" }, sent, [sent[1] ?? form(), sent[0] ?? form()])).toEqual({});
  });

  it("follows a choice and the list it's in", () => {
    const choices = [form({ key: "t", label: "T", type: "choice", choices: [{ value: "s", label: "S" }] })];
    const invalid = { "0.choices": "fewChoices", "0.choices.0.label": "missing" } as const;
    expect(stillInvalid(invalid, choices, choices)).toEqual(invalid);
    const more = [
      {
        ...(choices[0] ?? form()),
        choices: [
          { value: "s", label: "S" },
          { value: "m", label: "M" },
        ],
      },
    ];
    expect(stillInvalid(invalid, choices, more)).toEqual({ "0.choices.0.label": "missing" });
  });

  it("holds too many attributes while there are, and nothing before a send", () => {
    const many = Array.from({ length: 41 }, () => form());
    expect(stillInvalid({ form: "tooMany" }, many, many)).toEqual({ form: "tooMany" });
    expect(stillInvalid({ form: "tooMany" }, many, many.slice(1))).toEqual({});
    expect(stillInvalid({ "0.label": "missing" }, null, sent)).toEqual({});
    expect(stillInvalid(undefined, sent, sent)).toEqual({});
  });
});
