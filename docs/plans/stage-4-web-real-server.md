# Stage 4, web: the money pages read against the real server (`web/st4-real-server`)

A small slice before `web/st4-gate-b`. Studio's money pages had only ever been tried on the contract's mock. The api lane's slices 5a to 5c being on `main`, they were read against its own server, worker and simulated partner, all on one machine, never `dev`: 17 made-up payments, nearly every one of the partner's ways, a price, a hand-over, a cancelled sale, a payment taken back and a debit nobody asked for, by an administrator, a finance member and a support member. This corrects what that found.

Sources: spec §15, §27; ux §20 (S09); studio §9.1, §9.2; ADR-073 (plain words, each thing said once). Invariants: T6, T13, T34, T35, T41, T47.

## 1. What was found

| Found | What's done |
|---|---|
| A reference typed as it's read out, « A8HV 2NZE », finds nothing | Ours goes as it's written whatever stands between its two halves: a space, or a hyphen a message changed. A text with nothing between them, or with a 0, a 1, an I or an O, which ours never have, goes as typed: it may be the partner's |
| A payment's history says each sum and each time over: once for the partner's word, once for what Mon Bro then held, at the same instant | What Mon Bro held, recorded with the word above it, doesn't repeat its sum or its time. Every word of the partner's keeps its own: one answer can name two movements, and a word without a sum has to look like one. « Selon le partenaire » is said only where that time doesn't read as ours |
| A debit nobody asked for, and the second of two debits, start with « Paiement créé », which Mon Bro never did | « Débit signalé par le partenaire » |
| « Vérifier le statut » is offered on a debit nobody asked for, and on a wrong sum already recorded, where it answers « Il n'y a rien à demander » | The server's: the api lane makes `can_check` false for both in `api/st4-refunds`, with the contract's words, and Studio already follows it. The test here that pressed it on such a debit presses it on a payment whose answers disagree, which the partner is still asked about |

Everything else said what it should: the sums, the states, the search with its limit of 60 in ten minutes, each answer to « Vérifier le statut », and who may read what. Every other page of Studio opened too.

The history is one component, so Remboursements, Versements and Différences follow the same rule.

## 2. Tests

- `src/payments.test.ts`: the references as someone types them, and the partner's left as typed.
- `e2e/payments.spec.ts`: a history as the server keeps it, line by line; a debit nobody asked for and the second of two; two words of the partner's at one instant; the search typed « a8hv 2nze » sends « A8HV-2NZE ».
- The refunds', payouts' and differences' tests, unchanged.

## 3. Not here

Remboursements, Versements, Relevés, Différences and the line on what waits stay unread against the real server until the api lane serves them. `web/st4-gate-b` reads them on `dev`.
