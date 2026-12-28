# Sample buyers for a Plan d'offre on `dev` (`api/st6-dev-plans`)

Stage 6's slice 11 (`docs/plans/stage-6-api.md` sections 9 and 12; ADR-009, ADR-076; T13, T34, T37, T44), by the api thread. A plan's price only steps down as people join, and `dev` has a few test accounts. This slice gives the script `money` three acts that fill a plan with sample buyers, so the founder can watch it happen on their phone. No migration, no route, no change to the contract, and none to the workflow `ops`, whose `play` already takes any act.

## 1. The three acts

| Act | Takes | Does |
|---|---|---|
| `join` | `plan` (its id, in its page's address), `buyers` (1 to 60), `answer` (`paid` unless said, `refused` or `nothing`) | The next sample buyers without a place in it join, and answer the partner's page: they pay, refuse, or leave the page open, and their place runs out after five minutes |
| `leave` | `plan`, `buyers` | The last ones to have joined leave it: what they paid goes back |
| `plan` | `plan` | Says where it stands, in what everyone reads of it: how many have paid, whether it's full or takes nobody new, and the price |

For example `join; plan=…; buyers=12`, then `leave; plan=…; buyers=1`.

## 2. Who they are

Sixty accounts at most, `Exemple 01` to `Exemple 60`, made the first time each is needed. They have no number, so nobody can sign in as one. Everything they pay is made up (T44). Neither the shop nor Studio reads that name: both read a reference, as for any buyer (T9, T13). On a plan of the tries, every place is a sample's but those the founder takes.

## 3. How they join

- **As the app does.** The script serves the API to itself, without listening anywhere, and each sample buyer calls its routes: the quote, « Payer », « Annuler ma participation ». So whatever refuses a buyer refuses them: a plan that's full or stopped, « Paid joins » off, the last hour to leave.
- **Its keys are its own,** made for the run. The session each opens means nothing to `dev`'s server, and ends with the call.
- **`dev`'s worker does the rest:** it asks the partner for each payment. The script answers the partner's page as a buyer would, and waits for the partner's word, about five minutes at most. The place is given by that word alone, and only the payments it confirmed are said to be paid (T34).
- **Ten join, then pay, then the next ten,** well inside the five minutes a place is held.
- **The first that's refused stops the rest,** and so does a failure of the server. Those before it still pay and keep their place, and the script says how many.

It prints how many joined and paid, and what everyone reads of the plan: never who (T13), nor how many are paying, nor why it takes nobody (T9, A14). A run's page is public.

**Nobody else should join that plan during a run.** Each place is taken under the plan's lock, by a script that's far from the database: a real « Payer » at that moment may wait more than its three seconds, and be asked to try again.

## 4. On `dev`

Each run needs the founder's own yes, as any made-up money does, and « Plans d'offre » and « Paid joins » on. After the close, their purchases wait to be collected like any other. Nobody comes for them, so Mon Bro's own cases open once the last day has passed (FQ135, slice 9b): that's a try too, once that slice is there. A sample has no number, so such a case names no account.

## 5. Tests

`tests/src/pro/sample-buyers.test.ts`, beside a worker and the simulated partner: they join, pay and leave, and the price follows; ten, then the next; they refuse, or leave the page open; one the partner refuses all the same; a worker that does nothing; the first refused, or a failure of the server, stops the rest; a plan that takes nobody, or isn't there; each word it doesn't take; and that nothing printed names anyone and no session stays open.
