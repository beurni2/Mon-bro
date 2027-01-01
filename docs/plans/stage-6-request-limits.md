# How many requests one person sends, and shops' lists that stay quick

Shared, 1 January 2027. The founder, the same day, on the rules proposed to them: a person sends at most **ten requests a day**, and keeps at most **ten open at once** (FQ173).

Sources: that answer; spec §4; B06, B08, M04, M05; T1, T24, T26, T46, T54, T65; `docs/TECH-DESIGN.md` section 6 (limits per account); ADR-042, ADR-045, ADR-094.

## The rule

- **A day is twenty-four hours** by the server's clock, whatever the hour: the eleventh request waits until twenty-four hours after the tenth before it. Every request counts from its publication, closed since or not. A try that published nothing counts for nothing.
- **Open** is a request that shops may answer, or one reserved, which opens again when its reservation ends. Closed, expired, fulfilled and removed ones aren't.
- **Extending** an open request stays free: it tells no shop twice. Extending an expired one, or opening a fulfilled one again, makes it open, so it needs room among the ten; neither counts as sending.
- **An edit isn't a new request.** It keeps the request's routing, so a shop already told isn't told again, whatever the edit, and the request stays one line in its list. One account so reaches a shop ten times a day at most, edits included. Edits that ask the predicate keep previewIntent's own limit.
- **Nothing is closed for anyone.** An account that holds more than ten today keeps them, and can send again once it's under.

| The eleventh | The server answers | The buyer reads |
|---|---|---|
| in twenty-four hours | 409 `INTENT_LIMIT`, `retry_after_seconds` | « Tu as envoyé 10 demandes en 24 heures », and in how long another can go, with fewer than ten open |
| open | 409 `INTENT_LIMIT` | « Tu as déjà 10 recherches ouvertes », and « Voir mes recherches » to close one |

With both, the wait is said first: closing a request can't be undone, and wouldn't help yet.

## The server

- `createIntent` and `renewIntent` (`services/api/src/intents.ts`) lock the account after the shared locks and before any other row, in T24's order (**account**, its sessions, guidance, request), then read the clock, then count the account's own requests (`roomFor`). Two at once are judged one after the other. Nothing is written by a refusal, and a key already answered replays, since the receipt is looked up before.
- No table and no migration: the requests themselves are what's counted, by `app.intent (user_id)`.

## Shops' lists

`listLeads` (M05) and `getBranchDashboard` (M04) ask the one predicate about every open request of the branch's zone. Everything it reads of a request is its terms (the product or the category, the requirements, the condition) and whether the branch's own zone is accepted, which it is for each of them. So `admittedIntents` asks it **once for each different set of terms**, as `admittedInquiries` already does for prices, and not once for each request. The predicate itself doesn't change (T65): the same function, the same answer.

## The app

`failureOf` reads `INTENT_LIMIT` as its own kind. « Envoyer ma demande » (B05) says which of the two it is, where that page says every other stop; the draft stays on the phone, and « Voir mes recherches » opens Recherches, where a request is closed. A request opened again (B08, « Rouvrir ma recherche ») says the second under its status, as it says that no shop can answer now. The wait is said in hours, since nothing counts it down there: pressing « Envoyer ma demande » again asks the server. Three states for the Lab, made of the components in place, so there's no new drawing: `B05-envoi-dix-par-jour`, `B05-envoi-dix-ouvertes`, `B08-dix-ouvertes`.

## Tests

- `tests/src/requests/requests.test.ts`: the tenth and the eleventh in a day, one millisecond before the day ends and at its end; closed ones count; a try refused counts nothing; a retry of the tenth replays; ten open over several days, one closed, one reserved, one expired; extending and closing each kind; an edit; two at once for the last place, both sent, or one sent and one opened again; another buyer's requests don't count.
- `tests/src/requests/leads.test.ts`: over requests of every kind of terms (a family, a variant, its requirements, each condition, a category, the buyer's own words), each asked twice, the list's requests are those the predicate admits one by one.
- The app: the failure's reading, the pages' words for each, and the way to Recherches.

Measured on the session's own PostgreSQL, not kept as a test, for a shop with forty products and requests of 120 different terms in its zone:

| Open requests in the zone | M05 | M04 |
|---|---|---|
| 120 | 0.25 s | 0.18 s |
| 6,000 | 0.4 s | 0.3 s |
| 16,500 | 0.8 s | 0.5 s |
