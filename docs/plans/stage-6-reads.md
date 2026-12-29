# The Plans d'offre as buyers and guests read them (`api/st6-plans-read`)

Stage 6's slice 5 (`docs/plans/stage-6-api.md` section 9), by the api thread, over the plans that shops publish (`docs/plans/stage-6-publish.md`) and end (`docs/plans/stage-6-end.md`). Reads alone: nobody can take a place yet (`api/st6-join`). No migration.

## 1. What's added

| What | Who | What it answers |
|---|---|---|
| `listCampaigns` (`GET /v1/campaigns`) | Anyone, a guest included | « Bons plans » (B15, and Home's part, B04): the plans of the zones named |
| `getCampaign` (`GET /v1/campaigns/{campaign_id}`) | Anyone | A plan's page (B16, W01), with every price, where and when to collect |
| `getMyCampaign` (`GET /v1/me/campaigns/{campaign_id}`) | Someone signed in to the app | The same page, and whether its shop is outside their zones |
| `listMyParticipations` (`GET /v1/me/participations`) | Someone signed in to the app | The running plans they have a place in: none yet |
| `getPublicStorefront`, its `campaigns` | Anyone | A shop's plans on its public page (B31, W03) |

`listMyParticipations` answers an empty page now, so the app's Home and « Bons plans » can read it before the first place exists. `api/st6-join` fills it.

The contract gains two optional fields on a saving, `refunded_xof` and `corrected_at` (A13), which the app reads for B27. No answer carries them before `api/st6-not-supplied`. A purchase whose money came back saved nothing. The app reads that since its own slice 10 (PR #482), so the contract's examples show it from `api/st6-not-supplied` on.

## 2. Which plans are listed

- **Those that take buyers now or will:** neither ended nor past their close, by the server's clock at the read (T1, T3). The soonest to close comes first, then the id (FQ134), and the order of two plans never changes, since a plan's close never moves (T36).
- **Of shops whose page is public** (`campaignPublic`, in the authorization module; T7, T16): one rule for a shop's page and its plans'. A plan of any other shop is a missing page, and its id is no cursor. Its own staff read it as theirs.
- **In the zones named:** the zone and the locality are open. A zone that's closed or isn't there has none, and says nothing else.
- **A plan that takes nobody new stays listed** (FQ143): with `suspended` when its shop, its product or « Plans d'offre » is stopped, and `full_for_now` when no place is free. Never why (A14): the reason is for its shop and for Studio. A shop's page lists its plans the same way, whatever the shop's standing, and where its zone is closed, there too, `suspended`.
- **What `suspended` can still let someone guess.** A cause of the shop or of its zone stops all its plans at once; a piece missing stops one. So a shop with two plans, one of them suspended, may be read as short of that product. The answer never says it, and once Studio can stop one plan alone (S06) the two look alike.
- **The cursor is the last plan's id.** The next page starts after it, even when it has ended in between. A cursor that names no plan is refused.

Each read is at one time (T1): a plan published or ended just after the clock was read makes the read start again at the clock's new time, so none opens or ends after its answer's own `server_time`. The shop's two reads of its plans do the same.

On `dev`, « Paid joins » stays off until a buyer's money and purchase can follow the close (7d). Until then every running plan there says `suspended`.

A plan that has ended leaves the lists and keeps its page: whoever has its link, from WhatsApp for example, reads how it ended (T16). An id is random and says nothing (T7), and one that names no plan is a missing page like any other.

## 3. What everyone reads, and what nobody else does

`services/api/src/campaign-view.ts` builds the page for everyone from the row that the shop's own page comes from, through its own list of fields (T9). It says the product as published, the shop's name, zone and public page, the prices, how many payments are confirmed, the minimum and the places, what to pay online and what's left at pickup, and where and when to collect.

It never says how many are paying now, how many units are left aside, the shop's own reasons, who published or cancelled it, the terms' hash, or anything about a buyer (T9, T10). « Combien paient » would tell a competitor how the plan is going from minute to minute, so `full_for_now` alone says that no place is free.

- **A price now, and a price at most** (T28, T37): `provisional_xof` is the price for those who have paid, and until the minimum of buyers have, the one at that minimum; `maximum_xof` is the price there too (both ADR-085; before it, the price of the first tier), and `lowest_xof` the last's. No current tier once it has ended without success.
- **What's left at pickup** is given at the price now and at most, so nobody meets a sum at the counter that the page didn't say.
- **`simulated`** is on each (T44): a plan paid with made-up money says so on every page.

## 4. Tests

- `tests/src/pro/campaign-reads.test.ts`, over the routes: the list's zones, order and pages, with a plan that ends between two of them; a closed zone, a closed locality; a plan of a shop whose page isn't public; a plan published as it's read; a plan scheduled, open, closed, cancelled, stopped; the page for a guest and for a buyer with other zones; the shop's page; what each never says.
- The privacy matrix: each read for every role. The plan of the one shop there whose page is public has prices, a deposit and a landmark of its own: everyone may read them in these reads alone, and the terms' hash nowhere. The plans of two shops whose pages aren't public are missing to everyone.
