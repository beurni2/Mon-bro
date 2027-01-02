# Stage 4, api slice 5c: made-up money on `dev`

`api/st4-money-script`, after `api/st4-payment-reads`. No migration, no route, no change to the contract. Its sources: spec §15, §27, §40; T1, T13, T15, T24, T32 to T36, T41, T43, T44, T56, T57; ADR-009, ADR-076; `docs/plans/stage-4-api.md` sections 3 and 4.

Until here `dev` has no payment partner, so nobody can see a payment there. This slice gives it the simulated one, and a script that plays with it what Stage 6 will do: B28 and S09 then show real rows on `dev`, on made-up money.

## 1. What it gives

| Piece | File |
|---|---|
| The environment's payment partner, from its key | `services/api/src/money/dev-partner.ts` |
| The partner's own messages, sent over HTTP | `services/api/src/money/simulated-sender.ts` |
| The acts of the script `money` | `services/api/src/ops/money.ts` |
| The script itself, and the key among `keys`'s | `tools/ops/src/run.ts` |
| The address the messages go to | `infra/api/fly.toml`, `MONBRO_API_URL` |

The workflow `ops` offers the script in the next pull request, a CI one of its own (T58).

## 2. `dev`'s partner

- **It's there when its key is.** `ops keys` makes `SIMULATED_PARTNER_KEY` (32 random bytes, never printed) and stages it on `monbro-api-dev` with the keys it lacks; the next deployment brings it. Without it, `dev` stays as it is: no partner, and the messages' route answers NOT_FOUND.
- **Anywhere but on `dev`, the API and the worker refuse to start with that key** (T44), as they already refuse the partner's tables there.
- **The API** checks a message's signature with it, and answers « Vérifier le statut ». **The worker** sends our instructions and asks what became of them.
- **Its messages leave from the worker's process,** beside its jobs, and come in by the public route as a real partner's would: `POST https://monbro-api-dev.fly.dev/v1/provider-events/simulated`. One at a time; 10 seconds for an answer; only a 204 is a message taken. Any other answer, a redirect included, and the message goes again: 5 seconds later, then twice as long each time, ten minutes at most.
- **The sender waits for the partner's books,** and looks for them every 30 seconds: the script makes them at its first run, after the worker has started. After an error of the database it goes on 30 seconds later. The log says each message that wasn't taken and each error, by the answer's status or the error's kind alone (T57).
- **When the worker is asked to stop,** the message in hand is answered first. `fly.toml` gives it 30 seconds.

## 3. The script `money`

`node tools/ops/src/main.ts money --play "<act>; key=value; … | <act> …"`. At its first run it makes the partner's books (`db/dev/simulated_partner.sql`). At each run it checks that the schema is closed (T15), and does nothing if it isn't. Without `--play`, that's all.

| Act | Takes | Does |
|---|---|---|
| `open` | `buyer` (the place of a number in `DEV_TEST_CODES`), `branch` (the public id in its page's address), `product` (a published product's id), `maximum`; also `deposit`, `condition` (`new` or `used`) | Opens an order between them. It doesn't ask whether this shop may sell this to this buyer: that's Stage 6's, at « Je participe » (T65) |
| `pay` | `outcome` (one of the partner's 16 ways, `success` unless said); also `refund` (one of 15: a refund isn't debited twice) | Starts its payment, and decides what the partner will answer; with `refund`, what it will answer to the first refund that payment owes (slice 6) |
| `price` | `amount` | Gives its final price, as a campaign's close will |
| `end` | `because` | Ends it without a sale: `minimum_not_met`, `seller_cancelled`, `buyer_cancelled`, `no_place` or `not_supplied` |
| `hand-over` | | The goods are handed over |
| `take-back` | `payment` (our reference) | The partner takes a payment back |
| `misstate` | `payment` (our reference), `amount` | The partner's statement of that payment's day will have another sum for it (F13); refused once that day is over |
| `debit` | `branch`, `amount` | The partner debits money nobody asked for |
| `show` | | Says where the order, its payments and their refunds stand |
| `join`, `leave`, `plan` | | Sample buyers in a Plan d'offre: `docs/plans/stage-6-sample-buyers.md` |
| `interest`, `lose-interest`, `demand` | | Sample buyers in a Plan d'achat: `docs/plans/stage-7-sample-members.md` |

`pay`, `price`, `end`, `hand-over` and `show` take `order`, our reference, or mean the order just opened in the same run.

- **It writes no payment's outcome, no refund and no line of the journal itself.** Orders open, take their price and end by the functions Stage 6 will call. A payment is started by the server's own function, then `dev`'s worker sends it, and only the partner's messages and its record confirm it (T34).
- **What it's told and what it says are public:** the runs of a public repository are, with the command they ran. So nobody is named in either (T13): a buyer is the place of their number, a branch is its public id, and the script says only our references, the states and made-up sums. A refusal doesn't repeat what was typed. A database error is said by its code.
- **A wrong word refuses the whole text** before anything is done. After that each act is done on its own: the first that can't be done stops the rest, and those before it stay.
- **Only orders from here say `source: simulation`.** Every payment says `simulated: true` in its answers.

## 4. On `dev`, once `ops` offers it

1. `ops keys`, which stages the key; the next deployment brings it to the API and the worker.
2. `ops money` with no act: the partner's books.
3. The first made-up payment, with the founder's own yes: `open … | pay`, then `show`. The founder's test account sees it in B28, and Studio's finance in S09.

## 5. Tests

- `tests/src/money/script.test.ts`, on Postgres: each act and what it says; every one of the partner's ways; each refusal, with our books, the partner's and the jobs unchanged after it; nothing said names a person, a shop or a product. The script through the ops tool's own entry: the books made once, nothing done on a schema open to someone else, a database error said by its code. The API's and the worker's own processes, started as on `dev` with the real clock: a debit played by the script reaches our books through the public route. A payment is asked of the partner there too. The sender: signed messages, sent again after a refusal, a redirect and no answer; it waits for the books, goes on after an error, and stops once the message in hand is answered.
- `tools/ops/src/run.test.ts`: the key made and staged only when it's missing, and never printed; the script's refusals before it connects, and on a database without `dev`'s clock.
- `tools/ops/src/deploy-files.test.ts`: `MONBRO_API_URL` is the contract's `dev` server.
