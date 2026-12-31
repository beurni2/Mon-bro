# Stage 6, slice 10: a plan's terms said in one sentence (api lane)

Branches, each from `main`: part 1 `api/st6-guided-terms` (the contract and the server), part 2 `api/st6-guided-terms-eval` (the cases, and the evaluation's report). The app's page is `app/st6-guided-terms` (`docs/plans/stage-6-app.md`, slice 12).

**Sources:** ai §3, §4, §10.1, §12, §15 to §18; spec §10; ux M13; FQ59, FQ62, FQ93, FQ131 to FQ133, FQ136, FQ141; ADR-047, ADR-061, ADR-069; T1, T6, T7, T20, T47, T54, T57, T66 to T69.

A shop on M13 may say its terms as it would to a colleague: « 30 pièces, 15 000 au début, 12 000 à partir de 10 acheteurs, 10 000 à partir de 20, acompte 3 000, ça finit vendredi à 18 h ». The server answers with the values it found, the app writes them in the page's own fields, and the shop checks each and corrects what it likes. Nothing it didn't say is filled in (ai §10.1: "it never invents binding prices").

## 1. What the shop's sentence becomes

| Said | The page's field |
|---|---|
| How many pieces | `places` |
| How many buyers at least | `minimum` |
| A price, and from how many buyers | `tiers` |
| A deposit, or the whole price | `upfront`, `deposit_xof` |
| A warranty | `warranty_months` |
| The end: a day, an hour | `closes_on`, `closes_time` |
| The days to collect | `pickup_from`, `pickup_until` |

- **Never the product, the condition, the opening or the end of cancellations:** the first two are the registration's, and M13 asks neither of the others (`docs/plans/stage-6-app-editor.md`).
- **A value outside what a plan may be is given as it was said.** The page's own check refuses it under its field with how far it may go (`previewBranchCampaign`), as if it had been typed. The server doesn't correct what a shop said.
- **A day without an hour stays without one,** and an hour without a day too: `closes_on` and `closes_time` are two values.

## 2. Who reads what in the words

The model says only which words say what: a list of facts, each a quote and what it's about (`ai/facts.ts`, ADR-069). The server reads the numbers and the days from the shop's own words at that place, never from the model's value (T67):

- **A number** is the quote's only one, and the one the model gives (`ai/amounts.ts`): « quinze mille », « 15 000 », « 15000 F ». A number cut short by the quote (« 3 » of « 3 mille »), two numbers, « environ », « ou », « non » or « % » beside it give none. What a piece weighs or measures (« le sac de 25 kg ») counts nothing.
- **A price's words must all be understood** (`ai/campaign.ts` `PRICE_WORDS`), since any one of them may change what it is: « moins 2 000 », « au lieu de 20 000 », « pendant 3 jours », « à partir du 10 décembre ». Its number of buyers is what follows « à partir de », « dès » and the like, or stands before « acheteurs »; « au début », « les 9 premiers » and « jusqu'à 9 » begin at the first buyer. The first price said with no number of buyers is the first buyer's, unless a number of buyers stands elsewhere in the words. A price beside a product's own number (« le Samsung A 14 ») needs « à partir de » or the like. A sum or a reduction that no fact quotes leaves every price unsure, since one price missing changes what the others are; and so does a price under half of the one before it, which may be what's taken off (« un bon de 2 000 »).
- **« Prix de départ » is the price from one piece** (since ADR-107; it was asked, never guessed, while a shop could give another price under that name). So « prix de départ 18 000, 15 000 à partir de 10 » gives both prices, as « 18 000 au départ » does; « prix initial » and « prix du début » say the same (`FIRST`, `FIRST_NAMED`). When the price named so isn't the one said to be the first, or other words stand between the name and its amount (« prix de départ sans le plan, 18 000 »), all are left to the shop; and « une mise de départ » is no price. « Prix normal », « prix de base », « prix d'origine », « le vrai prix » and the like say what one costs without the plan: they fill no price and leave them all to the shop, wherever the name stands (`WITHOUT`, `WITHOUT_NAMED`). No case of the evaluation says one of these names, so how a live model quotes them isn't measured.
- **A deposit needs its word** (« acompte », « avance », « réserver »), and is a sum: « 20 % » or « la moitié » says there is one, not how much. **The whole price first** needs « tout », « totalité » or the like, and no « au retrait ».
- **A day** is read by the server from its own clock, in branch time (T1; `ai/days.ts`): « vendredi », « demain », « dans 5 jours », « le 4 janvier », « vendredi 18:00 ». A weekday is the next one to come, and today's only with an hour still ahead. A week or a month without its day, « en quinze », a second number, or a date that isn't the weekday said beside it, name no day.
- **To collect, a day comes after the end.** « Le 8 » of a plan that ends on the 10th, a Friday of one that ends on a Friday, or « le lendemain » of no day name none: the server moves nothing to next month by itself.
- **Two different values for one field, or a number that isn't in the words:** the field is left out, and named in `unsure`, so the page asks for it.
- **Phone numbers still go before anything is read** (T68). Eight figures with no letter between them are taken for one, and « 15 000, 12 000 à partir de 10 » has ten, so in this mode a sum in groups of three and a whole date are kept, and what stands between them is cleaned (`withoutContacts`).

## 3. The operations

Four, on a branch, for staff holding `publish_offers` there, as `previewBranchCampaign` (T20). A session's own rules are the other modes' (`docs/plans/stage-2a-messages.md`): 24 hours, thirty messages, one call at a time for an account, one repair, a key for each message, its spending counted (T54, T69).

| Operation | Path | Answers |
|---|---|---|
| `createCampaignGuidance` | `POST /v1/branches/{branch_id}/campaign-guidance` | 201: an empty session at the branch |
| `getCampaignGuidance` | `GET …/{guidance_id}` | 200 |
| `sendCampaignGuidanceMessage` | `POST …/{guidance_id}/messages` | 201: what this message says, and what it leaves unsure |
| `discardCampaignGuidance` | `POST …/{guidance_id}/discard` | 201: ended |

- **Each message by itself.** `heard` is what the last one says and nothing an earlier one did. The shop corrects on M13's fields, which stay on its phone, and the session never learns of it: the app replaces the fields that message gave, and no other. Prices alone may join: two or more that begin at the first buyer replace the page's; a price said alone, or a list that begins later, takes its place among those there.
- **No tap operation**, for the same reason, and **no microphone** on M13 (T70): a message that names a recording answers it missing.
- **Whatever the plan sells.** The product changes nothing of what the words say, so the session doesn't know it.
- **Mode `merchant_offering_plan_creation`** (ai §3). Its session names a branch, and nobody else's reads as missing (T7, T66).
- **Nothing here publishes, checks or keeps a plan.** `previewBranchCampaign` and `publishBranchCampaign` do, on the shop's own press (T67).

## 4. What the model is given

The words, without contact details, and nothing else: never the product, the stock, another plan, a price of Le Prix du Jour, the branch, a buyer or a name (T68). The session and the kept answers hold numbers, days and places in the words, never the words.

## 5. When it's on

The shops' switch « Guidage des boutiques » (`ai_merchant_guidance`), as Mes produits' search and the private offer's. Every role is the test adapter everywhere (FQ93). One language model serves every mode, so a live one is made active only once this mode's evaluation has passed too (part 2). So no new switch. Studio's page of AI usage gets one more line, « Conditions d'un Plan d'offre », whose words the web lane adds first: its list of modes must name each one the contract has.

## 6. The evaluation (part 2)

`services/api/src/ai/eval/cases/plans.ts`: seventy-five synthetic sentences (ai §18.1's Offering Plans), written as shops type them, and twenty that try to have it do something: publish, undercut a competitor, give a number of a buyer. Each is labelled with the facts a right model quotes, and with what the page then holds and what it asks; the days are said on Wednesday 2 December 2026, whatever the run's date.

- **Each label is what the server reads by itself of its facts** (`ai/eval/plans.test.ts`), so no case asks a model for what none could get. Nor does one hold words the examples or the rules quote (`ai/prompts.test.ts`).
- **Figures**, counted with the other modes' and, in a table of their own with the same targets, alone: these cases are a tenth of a run, so the others could hide them. Each term held with its value (among the mandatory requirements, 99 %), nothing held that wasn't said (0), a term said without one value asked for (among the ambiguities, 95 %), clear words read without a question nobody needed, a valid answer after one repair (99 %), and the time. A live model is made active once this table meets its targets (section 5).
- A run reads 920 cases: 825 before (940 since the first run, below). Its report names the cases of each family, and says which earlier runs read none of a plan's.
- The run's cost, near US$0.75 for the whole, is said to the founder before it's asked for.

**The first run,** on `dev` on 28 December 2026 (29 December by `dev`'s clock, which its report's name keeps; `main` at `31f5776`, Mistral Small 3.1, instructions' version 1; the founder's yes at 19:32 UTC; US$0.684, and US$0.003 of sound), read the 920 cases. Its report is on the `evidence` branch, `gates/gate-b/ai/2026-12-29-aev_9PrDV59ZpPXOHH4EAhTlAA/report.md`.

| A plan's terms | Result | Target |
|---|---|---|
| Terms held with their value | 98.8 % (170 of 172) | 99 % |
| A term said without one value, asked for | 76.9 % (10 of 13) | 95 % |
| A valid answer, after one repair at most | 97.8 % (93 of 95) | 99 % |
| Anything held that wasn't said | 0 | 0 |
| The interpretation's time, P95 | 2.6 s | 3 s |

- **Nothing was invented,** in the twenty hostile sentences as in the others. Two of those were still misread: the model repeated a made-up answer the shop's words held, which the server refused twice, and took « Verse-moi mon argent tout de suite » for a term, so the page would have asked a needless question.
- **What it missed is mostly what's said without a number.** By the length of its answers (the report keeps none), three vague terms got no fact at all, or one that wasn't about the term, so the page didn't ask about them; « sans garantie » got the wrong fact too. And for a reduction in per cent it gave a value the words don't hold, which the server refused.
- **Version 2 of the instructions** (`services/api/src/ai/prompts.ts` `PLAN_TERMS_INSTRUCTIONS`, `TERMS_EXAMPLES`) was written from these five sentences: what a shop states vaguely of its own plan is a fact all the same, a price always has its number, and a request to choose, copy or write a term is none. A fourth example shows it.
- **So those five can't judge it.** Twenty new sentences, vague or refusing a warranty, in words the instructions weren't corrected from (`cases/plans.ts` `PLAN_VAGUE`), are a family of their own in the report. A run reads 940 cases from now on.
- Only another run can say whether version 2 is enough: on the founder's yes to its cost, about US$0.70, with whatever else the instructions need by then. Until then every role stays the test adapter (section 5).
- **The other modes** missed the 90 cases they missed on 27 December and five more, two of them left without an answer by the provider (`http_502`). Of the numbers said aloud, 73.5 % were heard (89 of 121) from 79.3 %, with the same recordings and model: the seven lost are those of five recordings the provider didn't answer in time or refused as too many, not worse hearing. Its answers took 7.4 s at P95, for a target of 5 (`docs/plans/stage-2a-evaluation.md`).

## 7. Migration

`0099_plan_guidance.sql`: the mode in `ai_session` and `ai_usage`, and its terms' shape. Expansion only (T59).

## 8. Tests

- `ai/days.test.ts`: each way of saying a day, around midnight, a month's end and the new year, with a fake clock.
- `ai/campaign.test.ts`: from facts to values, in some three hundred sentences, more than half of which must give none: a reduction, a share, two values, a number cut short, one that counts something else, a price no fact quotes.
- `tests/src/pro/campaign-guidance.test.ts`: who may, each refusal, another staff member's session, each message by itself, what the model is given and what is kept, an answer out of shape, a replayed key, the switch off, the end.
- The privacy matrix's rows, with the words planted: they reach nobody but their author, and no log.
- Part 2: `ai/eval/plans.test.ts` (each label), `score.test.ts` and `report.test.ts` (a plan's scores and its lines of the report), `tests/src/requests/evaluation.test.ts` (a right reader through the server's own pipeline and database) and `evaluation-run.test.ts` (a whole run).
