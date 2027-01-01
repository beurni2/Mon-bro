# A shop that moves while its Plan d'offre runs

Shared, 1 January 2027. The founder's answer of that day on a rule proposed to them (FQ176): **no new buyer until the shop confirms where to collect; those who already joined see both addresses.**

Sources: that answer; spec §10.2, §11, §14; M13, M14, B16, B17, B20, B22, B23, W01; T1, T7, T9, T18, T20, T24, T31, T54, T59, T72; FQ133, FQ146.

## The rule

- A plan keeps the address it was published with, for good (T72). **Where its buyers are told to collect** is that one, or the last one its shop confirmed since.
- While the branch's address isn't the one buyers are told, the plan is stopped for `address_changed`, beside the other reasons (`campaignStops`, `services/api/src/authz/campaigns.ts`): no quote, no « Payer », and « N'accepte plus de nouvelles participations » for everyone else, who never read why (T9). It's read from the branch's own row at each read, so nothing has to run when a shop moves.
- **« Confirmer cette adresse »** (`confirmCampaignAddress`, `POST /v1/branches/{branch_id}/campaigns/{campaign_id}/address`), for whoever holds `publish_offers` there, sends back the address that was read. It changed again meanwhile: `PREVIEW_STALE`. Nothing to confirm, or a plan that takes no buyers any more: `STATE_CONFLICT`. Under its key (T54), with the plan's lock, then the branch's, shared (T24).
- A quote made at or before the confirmation is `QUOTE_STALE` at « Payer »: nobody pays on an address they didn't read.
- Back at the first address, buyers were told the other one: it's confirmed again.
- **Each buyer keeps the address they agreed to**: what the shop had said last before they took their place, or the published address. Their plan, their reservation and the counter give that one, whatever the shop says afterwards (T31, T72).
- A landmark that changes alone stops nothing, and the address published keeps the landmark it had. A new address saved without a landmark takes the old one away, since it pointed at the old address: neither the shop's page nor its plans give it any more.
- A plan already out when this arrives, whose shop has moved since it was published, stops at once, until its shop confirms.

## Who reads what

- `PickupPlace.moved_to`, the branch's address now and its landmark, beside the address agreed, whenever the two differ: on a plan, and on a reservation that's still to collect, whether a plan made it or not. Both are public already on the shop's page. Everyone reads a plan as it was published, and whoever has a place in it as they agreed to it.
- A quote gives the address the shop said last, alone, with `address_changed` once it has said one: « Payer » then shows it, even if it's the published one again.
- The app, for whoever joined and hasn't collected yet: « La boutique a changé d'adresse », the new address, its landmark, then « Ancienne adresse » (B20), and the same on the reservation (B22, B23). Whoever joins reads the new one (B17), even in their own zones. An address said after they joined stands beside theirs in the same way.
- The public page says both (W01).
- The shop: « Nouvelle adresse à confirmer » on the plan's line in Produits, and on its page the address with its button, or that a manager must confirm it. Typing a new address in the Fiche says that the plans that run will wait for it; they're read only then.
- Studio reads the stop by its name.

## Migration 0117

`app.campaign_address`, append-only: one row for each confirmation, its rank, the address and the landmark as the branch had them, who said so and when. A trigger refuses a row that isn't the branch's address at that instant, that repeats the one buyers are told, or that comes once the plan is over or past its close. `app.campaign_collects_at(plan, told_before)` reads the last one said before a moment: now for who joins, and for who has a place the moment they took it, which the reservation's own trigger holds too (`app.keep_reservation`, replaced). Expansion only (T59): the server before this one never reads the table, and with no row in it a reservation's address is the published one, as before.

It follows 0116 (`docs/plans/stage-6-places-in-time.md`), which merges first.

## Tests

- `tests/src/pro/campaign-address.test.ts`: the stop, both addresses for each reader, the quote that's over, each buyer's own address while the shop moves twice, what's confirmed and what isn't, another branch's plan. `campaign-purchases.test.ts`: the same, down to what each collects.
- `tests/src/db/plan-address.test.ts`: what the database refuses by itself.
- `tests/src/counter/reservations.test.ts`: an ordinary reservation whose shop moves.
- The privacy matrix: the new route by each role; a plan whose shop moved as its own buyers, whoever asks for a quote, its shop and Studio read it, and as everyone does.
- The app: `shop-plan-words`, `shop-plan`, `plan-words`, `joining`, `reservation-words`, `storefront`, `api-shapes`. The public page: `apps/site/src/plan.test.ts`, `e2e/plan.spec.ts`.

An app from before this doesn't know the word `address_changed`: it says that the plan takes nobody new, without why. Studio refuses a word it doesn't know, so one from before this can't show its plans while a shop waits to confirm: it's deployed with the server, by the same run, and the app's update is published as soon as both are there.
