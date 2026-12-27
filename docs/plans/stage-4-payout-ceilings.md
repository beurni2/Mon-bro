# Stage 4: no payout above what the partner pays at once (`claude/payout-ceilings-179839103232569`)

A partner pays so much at once on a wallet, and no more. A shop's payout was cut by its number of sales alone, two hundred (`stage-4-settlements.md`, section 3), so one that came to more than that would be refused whole. Its sales would join the next morning's, with the new ones, for a larger sum: that shop's money would stay at the partner (spec §16), and nothing in Studio would say that the same money had been refused before. No partner is chosen yet (FQ21), so this comes before one is.

Its sources: spec §15, §16, §27, §40; ux S11; T1, T9, T38, T40 to T43, T54, T55; FQ21, FQ124; ADR-077. No migration.

## 1. A payout keeps under the partner's ceiling

- **The ceiling is the partner's.** Its adapter names it for each network it pays on, in whole francs (`PayoutNetwork.mostXof`, `services/api/src/money/partner.ts`), or says that its contract names none. No route answers it: a shop reads a network's id and name, as before.
- **Each morning's preparation shares a branch's sales out** (`services/api/src/money/payout-parts.ts`, asked by `prepare` in `payout-jobs.ts`). The first collected first: a sale stays in the payout where it waits while it fits there; the others go in the first payout with room for them, or in a new one. Of two that wait, the one with the first sale is filled first; one that has none left, last, and it's dropped if nothing joins it. None comes to more than the ceiling, nor has more than two hundred sales.
- **A share is never split** (T38): what's cut is the list of sales. One sale above the ceiling goes alone, so that it keeps no other from being paid. The partner refuses that one, and section 2 says so.
- **The ceiling is the one of the network where the shop's account is now.** Another partner's, or a network the contract no longer names, is no ceiling at all: the payout is what it was before.
- **So a branch may have several payouts to send the same morning,** each with its own reference and its own sales, all sent after one look (FQ124). The last look says « pour 1 boutique » for two payouts of one shop; under the list of those to send, and under that total, one line says why it has two: « Un versement a un montant maximum : une boutique peut en avoir plusieurs. » That's the rule, true too once sales have left them and one would do. One that can't leave any more is named by its reference, since the shop's other one may leave. A payout cut since it was read doesn't leave as it was read: PREVIEW_STALE, as for any other change.

## 2. Money the partner refused before

- **`refused_before`,** on a payout while it's prepared, in the list, on its page and in the last look: how many payouts that held one of its sales the partner has refused for a reason it alone knows, for the sale that met the most of them. Two kinds aren't counted. One it couldn't pay on that account: Studio says so at once, and nothing leaves before the shop has given an account again (FQ129). One closed because the partner has no trace of it, since it refused nothing (`stage-4-never-had.md`). Once the payout is sent, its own state is what counts.
- **From two on, Studio says it:** « Argent déjà refusé 2 fois par le partenaire », under the shop in the list and in the last look. At the top of the payout's page comes what to do: « Il peut encore refuser. Demandez-lui pourquoi, avec la référence du dernier versement refusé. », and the way to that one (**`last_refused`,** on that page alone), where the partner's own reference is when it gave one.
- **Once is said nowhere:** a refusal's sales go in the next payout, which is usually enough, and « Terminés » shows the one refused.
- **It keeps nothing from leaving,** alone or with the day's others (FQ124). The partner may have settled it since; and refused again, it costs nothing: its sales are in the next morning's. So nobody is told to wait, and the last look still has no way to leave one out (`stage-4-web-payouts.md`, section 4).

## 3. What only the partner can say (FQ21)

- **What its ceilings are,** network by network, and whether a shop's account has the same ones as a client's. The press reports that the region's central bank raised, from 2 November 2026, what one client may hold with one issuer from 2 to 4 million F CFA and what they may add in a month from 10 to 15 million, and that distributors and merchants who take payments, acting in their trade, aren't held to them ([Financial Afrik, 9 October 2026](https://www.financialafrik.com/2026/10/09/umoa-la-bceao-double-le-plafond-des-avoirs-en-monnaie-electronique-a-4-millions-de-fcfa/), [Dakaractu](https://www.dakaractu.com/UMOA-Monnaie-electronique-La-BCEAO-fixe-a-4-millions-de-FCFA-le-plafond-des-avoirs-par-client-et-par-emetteur_a276896.html)). That's not a contract: what one payout may pay has to be had in writing.
- **How it pays a sale above its ceiling,** if it can. Until it says so, that sale is refused each day, alone, and Studio says how often.
- **Whether its ceilings may be read by anyone.** This repository is public: if the contract keeps them to itself, the adapter takes them from the server's settings, as it does its keys.
- **The simulated partner** pays 4 000 000 F CFA at once at most, a made-up ceiling: it turns down more, with a code of its own and no movement made, never because of the account. So `dev` and the tests meet one. Any partner's adapter must pass the same test: its own ceiling goes, one franc more moves nothing.

## 4. Not in it

- **A ceiling for a day or a month, or what an account may hold.** Each is counted in the partner's own way, so it comes with its contract. Until then a payout refused for one of them has its sales in the next morning's, and from the second refusal Studio says it.
- **A ceiling lowered between the morning and the sending.** The payout is refused once, then cut the next morning.
- **Two payouts that wait aren't put together** when the ceiling is raised or sales leave them. New sales fill the room in them, and they leave after the same look.

## 5. Tests first

- `services/api/src/money/payout-parts.test.ts`: the sharing out alone. To the last franc; a sale above the ceiling; one that waits, filled, cut or emptied; two that wait, whichever is named first; two hundred sales; then every list of up to four sales, wherever each waits, under seven ceilings: each sale once, none above the ceiling but a sale alone, none moved that could stay, a new payout only when no other had room, and shared out again nothing moves.
- `tests/src/money/payout-ceilings.test.ts`, on Postgres with a fake clock: as many payouts as it takes, all paid; one that waits cut the next morning, and nothing left of what was read before; each network's own ceiling, and the account changed for another's; another partner's, or none; money refused day after day, said from the first refusal in the answer with the last payout refused, then cut and paid; a sale above the ceiling refused alone while the others are paid; the last one refused with the sale refused the most, though another's was refused since, or though it was prepared first; and a refusal because of the account, which isn't counted.
- `tests/src/money/payout-races.test.ts`: a payout cut against its sending, in both orders. `payout-random.test.ts`: every play under a ceiling of its own, none above it.
- `tests/src/money/partner-suite.ts` and `simulated-partner.test.ts`: the ceiling every adapter names, and what's above it.
- The contract's examples and the privacy scanner's list have the new field. Studio: `src/payouts.test.ts`, and in `e2e/payouts.spec.ts` « déjà refusé » (the list, the page and the last look) and a shop's two payouts (the list and the last look), at 320, 390 and 1280 points and at 200 %.
