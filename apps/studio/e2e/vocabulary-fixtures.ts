// The mock's answers S02 / Vocabulaire's smoke tests need beyond the contract's examples
// (e2e/vocabulary.spec.ts; ai §16.2, §17; T9, T68): a page of terms with the next one's cursor, an
// operator's id and fields Studio doesn't read planted in it; a term retired; a term with its
// history (F22's "ventilo", twice saved); a term retired, as its page reads it; a term whose phrase
// carries a mark that turns text around, which Studio refuses; and the answers for a cursor the API
// no longer takes. Each is checked against the contract by e2e/geography.spec.ts.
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
  // "ventilo" retired by this page's form, at version 3.
  "web-vocabulary-ventilo-retired": {
    operation: "retireStudioVocabularyTerm",
    method: "POST",
    path: `${LIST}/{term_id}/retirement`,
    status: 201,
    body: { ...ventilo, version: 3, status: "retired", saved_at: SERVER_TIME },
  },
};
