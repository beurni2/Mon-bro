// The mock's answers S02 / Mots des acheteurs's smoke tests need beyond the contract's examples
// (e2e/vocabulary.spec.ts; ai §16.2, §17; T9, T68): a page of terms with the next one's cursor, an
// operator's id and fields Studio doesn't read planted in it; a term retired; a term with its
// history (F22's "ventilo", twice saved); a term retired, as its page reads it; a term whose phrase
// carries a mark that turns text around, which Studio refuses; and the answers for a cursor the API
// no longer takes. For the slice's part b: the categories a term's form offers (F20's "Ventilateur",
// and "Téléviseur" with its published schema), a term created ("brasseur") and as its page reads it,
// the API refusing a phrase another term holds or a category no longer active (F21), and "ventilo"
// saved, or changed by someone else, as its pages read it. Each is checked against the contract by
// e2e/geography.spec.ts.
import type { WebFixture } from "./fixtures.ts";

const SERVER_TIME = "2026-12-02T08:40:00Z";
const LIST = "/v1/studio/ai/vocabulary";

/** Planted in the answers: none may reach a page (T9). */
export const PLANTED_VOCABULARY = {
  user_id: "usr_PLANTED_vocabulary",
  note: "PLANTED vocabulary note",
} as const;

const ben = { user_id: PLANTED_VOCABULARY.user_id, display_name: "Ben" };
const electromenager = "cat_electromenager";
const ventilateurs = { id: "cat_ventilateurs", name: "Ventilateur", parent_id: electromenager };
const refrigerateurs = { id: "cat_refrigerateurs", name: "Réfrigérateur", parent_id: electromenager };

const term = (fields: object) => ({
  version: 1,
  status: "active",
  saved_at: "2026-12-01T11:00:00Z",
  saved_by: ben,
  ...fields,
});
const ventilo = term({
  kind: "category",
  id: "voc_ventilo",
  version: 2,
  phrase: "ventilo",
  category: ventilateurs,
  saved_at: "2026-11-15T08:40:00Z",
});
const frigo = term({ kind: "category", id: "voc_frigo", phrase: "frigo", category: refrigerateurs });
const portable = term({
  kind: "clarify",
  id: "voc_portable",
  phrase: "portable",
  categories: [
    { id: "cat_telephones", name: "Téléphone", parent_id: "cat_electronique" },
    { id: "cat_ordinateurs", name: "Ordinateur portable", parent_id: "cat_electronique" },
  ],
});
const glacier = term({
  kind: "category",
  id: "voc_glacier",
  version: 3,
  phrase: "glacière",
  status: "retired",
  category: refrigerateurs,
  saved_at: "2026-12-01T16:00:00Z",
});

// F22's "ventilo": approved, version 2, created then changed; then as its page reads it once
// retired by the form (the page's reread after the retirement).
const ventiloRead = {
  term: ventilo,
  changes: [
    {
      version: 2,
      action: "changed",
      reason: "Préciser le libellé du terme de catalogue.",
      by: ben,
      at: "2026-11-15T08:40:00Z",
    },
    {
      version: 1,
      action: "created",
      reason: "Ajouter le synonyme local ventilo.",
      by: { user_id: PLANTED_VOCABULARY.user_id },
      at: "2026-11-01T10:00:00Z",
    },
  ],
  note: PLANTED_VOCABULARY.note,
};
const ventiloRetiredRead = {
  term: { ...ventilo, version: 3, status: "retired", saved_at: SERVER_TIME },
  changes: [
    {
      version: 3,
      action: "retired",
      reason: "Retirer temporairement ce synonyme pour vérification.",
      by: ben,
      at: SERVER_TIME,
    },
    ...ventiloRead.changes,
  ],
};
// "ventilo" changed by someone else since the page read it: version 3, still in use.
const ventiloChangedRead = {
  term: { ...ventilo, version: 3, saved_at: "2026-12-02T08:30:00Z" },
  changes: [
    {
      version: 3,
      action: "changed",
      reason: "Rattacher aux ventilateurs sur pied.",
      by: ben,
      at: "2026-12-02T08:30:00Z",
    },
    ...ventiloRead.changes,
  ],
};
// "ventilo" renamed "ventilos" by someone else while the change form was open: version 3.
const ventiloRenamedRead = {
  term: { ...ventilo, version: 3, phrase: "ventilos", saved_at: "2026-12-02T08:30:00Z" },
  changes: [
    {
      version: 3,
      action: "changed",
      reason: "Le mot au pluriel, comme au marché.",
      by: ben,
      at: "2026-12-02T08:30:00Z",
    },
    ...ventiloRead.changes,
  ],
};
// "ventilo" saved by the change form: Réfrigérateur, version 3.
const ventiloSaved = {
  ...ventilo,
  version: 3,
  category: refrigerateurs,
  saved_at: SERVER_TIME,
};
const ventiloSavedRead = {
  term: ventiloSaved,
  changes: [
    { version: 3, action: "changed", reason: "Rattacher aux réfrigérateurs.", by: ben, at: SERVER_TIME },
    ...ventiloRead.changes,
  ],
};

// The categories a term's form offers: F20's "Ventilateur", and "Téléviseur" with its published
// schema, one attribute of each type; Électroménager has none.
const category = (id: string, name: string, depth: number, parent?: string, schema?: object) => ({
  id,
  name,
  ...(parent === undefined ? {} : { parent_id: parent }),
  depth,
  ...(schema === undefined ? {} : { schema }),
  entries: 3,
  version: 1,
  updated_at: "2026-11-20T09:05:00Z",
});
const televiseurSchema = {
  number: 1,
  state: "published",
  attributes: [
    {
      type: "number",
      key: "ecran_pouces",
      label: "Écran",
      required: true,
      on_card: true,
      comparison: "at_least",
      unit: "pouces",
    },
    { type: "boolean", key: "smart_tv", label: "Smart TV", required: false, on_card: true, comparison: "equal" },
    {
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
    },
  ],
  saved_at: "2026-11-20T09:00:00Z",
  saved_by: ben,
  published_at: "2026-11-20T09:05:00Z",
  published_by: ben,
};
const formCategories = [
  category("cat_electromenager", "Électroménager", 1),
  category("cat_electronique", "Électronique", 1),
  category("cat_ordinateurs", "Ordinateur portable", 2, "cat_electronique"),
  category("cat_refrigerateurs", "Réfrigérateur", 2, electromenager),
  category("cat_telephones", "Téléphone", 2, "cat_electronique"),
  category("cat_televiseurs", "Téléviseur", 2, "cat_electronique", televiseurSchema),
  category("cat_ventilateurs", "Ventilateur", 2, electromenager),
];

// "brasseur", a new synonym of Ventilateur, created by the form.
const brasseur = term({
  kind: "category",
  id: "voc_brasseur",
  phrase: "brasseur",
  category: ventilateurs,
  saved_at: SERVER_TIME,
});

const vocabularyError = (status: number, code: string, message: string, request_id: string, param?: string) => ({
  status,
  body: { code, message, request_id, ...(param === undefined ? {} : { param }) },
});

const termRead = {
  operation: "getStudioVocabularyTerm",
  method: "GET",
  path: `${LIST}/{term_id}`,
  status: 200,
} as const;

export const VOCABULARY_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // F18's three terms, with the next page's cursor, and planted what Studio must not show.
  "web-vocabulary-first-page": {
    operation: "listStudioVocabulary",
    method: "GET",
    path: LIST,
    status: 200,
    body: {
      items: [{ ...ventilo, note: PLANTED_VOCABULARY.note }, frigo, portable],
      next_cursor: "page-2/after+portable",
    },
  },
  // The synonyms of a category only, as the API answers `kind=category`, with the next page's
  // cursor, and planted what Studio must not show.
  "web-vocabulary-synonyms": {
    operation: "listStudioVocabulary",
    method: "GET",
    path: LIST,
    status: 200,
    body: {
      items: [{ ...ventilo, note: PLANTED_VOCABULARY.note }, frigo],
      next_cursor: "page-2/after+frigo",
    },
  },
  // A page with a term retired beside one approved.
  "web-vocabulary-retired": {
    operation: "listStudioVocabulary",
    method: "GET",
    path: LIST,
    status: 200,
    body: { items: [glacier, frigo] },
  },
  // A phrase with a mark that turns text around: Studio refuses the answer rather than show it.
  "web-vocabulary-bad-phrase": {
    operation: "listStudioVocabulary",
    method: "GET",
    path: LIST,
    status: 200,
    body: { items: [{ ...frigo, phrase: "fri\u202Ego" }] },
  },
  // A page's cursor the API no longer takes (an old link): INVALID_REQUEST naming `cursor`.
  "web-vocabulary-bad-cursor": {
    operation: "listStudioVocabulary",
    method: "GET",
    path: LIST,
    status: 422,
    body: {
      code: "INVALID_REQUEST",
      message: "La demande est incomplète ou mal formée.",
      request_id: "req_web_vocabulary_cursor",
      param: "cursor",
    },
  },
  "web-vocabulary-term-ventilo": { ...termRead, body: ventiloRead },
  // "ventilo" read, then read again after a retirement refused for a version changed meanwhile.
  "web-vocabulary-term-ventilo-then-changed": {
    ...termRead,
    body: ventiloRead,
    inTurn: [ventiloRead, ventiloChangedRead],
  },
  // "ventilo" read, then read again after the form retired it.
  "web-vocabulary-term-ventilo-then-retired": {
    ...termRead,
    body: ventiloRead,
    inTurn: [ventiloRead, ventiloRetiredRead],
  },
  // A term retired, as its page reads it: no retirement offered.
  "web-vocabulary-term-retired": {
    operation: "getStudioVocabularyTerm",
    method: "GET",
    path: `${LIST}/{term_id}`,
    status: 200,
    body: {
      term: glacier,
      changes: [
        {
          version: 3,
          action: "retired",
          reason: "Mot trop large :\nles acheteurs parlent aussi des glacières de camping.",
          by: ben,
          at: "2026-12-01T16:00:00Z",
        },
        { version: 2, action: "changed", reason: "Orthographe.", by: ben, at: "2026-11-20T09:00:00Z" },
        { version: 1, action: "created", reason: "Mot courant au marché.", by: ben, at: "2026-11-02T09:00:00Z" },
      ],
    },
  },
  // "portable" as its page reads it: a buyer chooses between its categories.
  "web-vocabulary-term-portable": {
    ...termRead,
    body: {
      term: portable,
      changes: [{ version: 1, action: "created", reason: "Deux sens en ville.", by: ben, at: "2026-11-02T09:00:00Z" }],
    },
  },
  // The categories a term's form offers.
  "web-vocabulary-categories": {
    operation: "listStudioCategories",
    method: "GET",
    path: "/v1/studio/categories",
    status: 200,
    body: { items: formCategories },
  },
  // "brasseur" created, and as its page reads it once created.
  "web-vocabulary-brasseur-created": {
    operation: "createStudioVocabularyTerm",
    method: "POST",
    path: LIST,
    status: 201,
    body: brasseur,
  },
  "web-vocabulary-term-brasseur": {
    ...termRead,
    body: {
      term: brasseur,
      changes: [{ version: 1, action: "created", reason: "Mot courant au marché.", by: ben, at: SERVER_TIME }],
    },
  },
  // F21: a phrase another active term holds, and a category that isn't active.
  "web-vocabulary-phrase-taken": {
    operation: "createStudioVocabularyTerm",
    method: "POST",
    path: LIST,
    ...vocabularyError(422, "INVALID_REQUEST", "La demande est incomplète ou mal formée.", "req_web_phrase", "phrase"),
  },
  "web-vocabulary-category-inactive": {
    operation: "createStudioVocabularyTerm",
    method: "POST",
    path: LIST,
    ...vocabularyError(404, "NOT_FOUND", "Cet élément est introuvable.", "req_web_category", "category_id"),
  },
  // "ventilo" saved by the change form, and its pages' reads: the form's, the step's, then the term's
  // page once saved.
  "web-vocabulary-ventilo-saved": {
    operation: "updateStudioVocabularyTerm",
    method: "PUT",
    path: `${LIST}/{term_id}`,
    status: 200,
    body: ventiloSaved,
  },
  "web-vocabulary-term-ventilo-then-saved": {
    ...termRead,
    body: ventiloRead,
    inTurn: [ventiloRead, ventiloRead, ventiloSavedRead],
  },
  // "ventilo" as the change form read it, then renamed by someone else when its step reads it.
  "web-vocabulary-term-ventilo-changed-meanwhile": {
    ...termRead,
    body: ventiloRead,
    inTurn: [ventiloRead, ventiloRenamedRead],
  },
  // "ventilo" retired by this page's form, at version 3.
  "web-vocabulary-ventilo-retired": {
    operation: "retireStudioVocabularyTerm",
    method: "POST",
    path: `${LIST}/{term_id}/retirement`,
    status: 201,
    body: { ...ventilo, version: 3, status: "retired", saved_at: SERVER_TIME },
  },
  // The retirement's reason refused by the API (INVALID_REQUEST naming it).
  "web-vocabulary-retire-reason-refused": {
    operation: "retireStudioVocabularyTerm",
    method: "POST",
    path: `${LIST}/{term_id}/retirement`,
    status: 422,
    body: {
      code: "INVALID_REQUEST",
      message: "La demande est incomplète ou mal formée.",
      request_id: "req_web_vocabulary_reason",
      param: "reason",
    },
  },
};
