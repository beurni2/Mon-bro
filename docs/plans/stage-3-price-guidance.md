# Stage 3, api slice 11: words and voice in Le Prix du Jour

Three pull requests, under `docs/plans/stage-3-api.md` section 13 (approved with PR #326): `api/st3-contract-guidance`, the contract alone, so the app lane builds B10 on the mock; `api/st3-price-guidance`, the server, with migration 0057; then `api/st3-price-evaluation`, the evaluation's 75 cases for this mode. Its sources: ai §3, §4, §5.2, §8.1, §11 to §14, §16.2, §17, §18.1; cat §9.1; ux B10; T1, T2, T6, T7, T9, T19, T54, T62, T65 to T70; FQ22, FQ59, FQ60, FQ93, FQ98, FQ100; ADR-047 to ADR-049, ADR-060 to ADR-064.

## 1. What the buyer gets

A buyer who has opened Le Prix du Jour writes or says « le prix du riz en sac de vingt-cinq kilos ». The server finds the packs Mon Bro follows, asks at most one thing at a time while too many match, and shows them with the shops' prices. The buyer opens one and compares, as today.

- **The model only reads the words.** It proposes filters: the product's name, its brand, grade and size, a category and its values. The server checks each against the catalog. Prices are read from the shops after that, never given to the model and never taken from it (T67, T68).
- **Without the model, nothing is lost.** With the switch off or the budget spent, B10 searches the same words by `listDailyProducts`' `q`, as it does today (T69). An answer that fails twice keeps what stands of it, as in the two other searches (T67), and asks what the rest meant; with nothing that stands, B10 searches by words.
- **It never leaves Le Prix du Jour:** no request, no plan, no question to shops is proposed from here (T66). A pack nobody follows ends at « no_match ».

## 2. The contract (`api/st3-contract-guidance`)

Seven operations under `/v1/daily-price-guidance`, each for its signed-in buyer alone:

| Operation | Path |
|---|---|
| `createDailyPriceGuidance` | `POST /v1/daily-price-guidance` |
| `getDailyPriceGuidance` | `GET /v1/daily-price-guidance/{guidance_id}` |
| `sendDailyPriceGuidanceMessage` | `POST …/messages` |
| `answerDailyPriceGuidance` | `POST …/answers` |
| `discardDailyPriceGuidance` | `POST …/discard` |
| `createDailyPriceGuidanceRecording` | `POST …/recordings` |
| `transcribeDailyPriceGuidanceRecording` | `POST …/recordings/{recording_id}/transcription` |

- **The shape is Mes produits' search's** (`docs/plans/stage-2a-merchant.md`), so the app draws both with one set of parts: a step, filters each with its source, candidates.
- **The zones come at the start,** since they decide which prices show. Choosing others starts another session. There's no category at the start: B10 doesn't open in one.
- **The filters:** `name`, `category`, `brand`, `grade`, `size`, `attributes`, `unknown_keys`. No condition (every pack here is new), quantity or amount.
- **`name` is what a sack of rice needs.** Mes produits filters by category, brand and values; « riz » is none of those, and a grade or a size isn't an attribute in the catalog. The name finds what `listDailyProducts`' `q` finds, so words typed, guided or searched by hand answer alike.
- **`size` compares in base units** (0.75 l and 750 ml are one), whatever the container or the count.
- **Three questions more,** `choose_brand`, `choose_grade` and `choose_size`, with the step's own `names` or `sizes` (ai §8.1: « brand, grade, weight or volume »). Each can be skipped: clearing that field is « Je ne sais pas », and it isn't asked again.
- **One tap confirms everything understood** (`confirm`; the app lane's ask, for the founder's « very simple »): « riz · 25 kg » said aloud is one button, not two; a wrong value is removed first.
- **While a value waits, it filters nothing:** `candidates` holds what the other values find, and nothing when all of them wait, so the page never shows a list cut by something the buyer hasn't confirmed.
- **Its step is its own,** `DailyPriceStep`, so the `names` and `sizes` it offers are fields of no other mode's answer (T9).
- **A session starts with the first sentence or the microphone,** not when the page opens: typing alone keeps the list's own search.
- **The page knows before it asks:** `listDailyProducts` says `words_served` and `voice_served`, the same for everyone (the app lane's ask), so it draws no microphone that would fail on its first press. Both are false until the server's pull request.
- **`candidates` are `DailyProduct`s,** as `listDailyProducts` answers them: at most 20, those with a price first, each price as it is when the session is read (T2).
- **A guest has no session** (ai §16.2: « Authenticate every session »); a guest's words go to `listDailyProducts`, which is public.
- **Not here:** the mode in `AiMode` and the switch `ai_price_guidance` in `FeatureKey`. Studio types its pages on both, so the web lane adds their words first, and the server's PR widens them.

**Also here, a web lane's ask:** two sentences that said « absent until the API serves them » go, since it does (PR #340). `PublicStorefrontView`'s `prices` and `price_count` stay optional: made required, they'd fail the check of a line in the app lane's own file, so that waits for the app's own change.

The operations are listed in `services/api/src/routes.ts` `PLANNED` until the server's PR: each answers as a path the API doesn't serve.

## 3. The server (`api/st3-price-guidance`)

- **Who:** the session's buyer, by the authorization module's own question for the mode; anyone else, and any other mode's session, reads as missing (T6, T7, T66).
- **Migration 0057:** `app.ai_session` takes the mode, with its zones (1 to 50, kept as they were at the start), its filters and at most 20 candidates by id; the switch's key; the recordings' mode. Expansion only (T59).
- **What the model is given:** the offered categories, the names, brands and grades of the packs followed, those the words name first, the schema of the category in play, Studio's vocabulary the words hold, the filters, the words. Never a price, a shop, a zone, a count, an alert or the buyer's other pages (T68).
- **What the server takes from it:** a name whose words the buyer said is explicit, any other waits for a tap; a brand or a grade only as a followed pack spells it; a size only with its number and unit in the words, never one of a range or a list (« 5 à 10 kg »), one said as the least, the most or about (« plus de 25 kg »), nor a part of one (« 1 litre et demi », « 1 kg 500 »); one beside a number that may be its own (« 25 kg 2 sacs ») waits for a tap; a category's values by its published schema. Spoken words wait for a tap, all but the category (T70). A category guessed beside a name that finds packs is dropped: it would cost a tap and tell nothing more.
- **A pack is found by its family's words too.** Studio names a rice's family « Riz parfumé » and its packs by brand and size, so « riz » alone found nothing by `q`, which read a pack's title, brand and model. It now reads the family's name beside them, for the page's own search and for this one.
- **The name kept is the buyer's own words, or the catalog's,** never the model's spelling of them. Words that nothing holds (« olive » of « huile d'olive », when the model keeps « huile ») make the longer name when a pack or a category is called so, and otherwise make everything wait for a tap (section 7 of `stage-3-price-evaluation.md`).
- **Values said without a name or a category** (« Hisense 43 pouces ») give the one category in play that takes them all. It's sure when they wrote a brand whose followed packs are all in it, and waits for a tap otherwise.
- **A name no followed pack has gives way to the category the words name** (« une boisson »), rather than ending the search. When the words say more than the category does (« huile d'olive »), less (« une huile », for « Huiles moteur »), or don't name it, the category waits for a tap.
- **Two products in one sentence** (« du riz et de l'huile Dinor de 5 litres ») search the first alone: nothing said of the second narrows it. With nothing between the two (« riz huile 5 litres »), what's said beside them waits for a tap.
- **Another name of the same kind** (« riz brisé » after « riz parfumé ») keeps what the search holds, and waits for a tap when the first was tapped.
- **Another product starts the search again,** whether it's named by its name or its category. When the buyer had tapped anything the first held, everything the new words say waits for a tap, so nothing chosen is dropped unseen (T67).
- **Nothing of the buyer's words outlives the search** (T68). The name is the only value a session keeps in their words, so it's dropped with the model's answers that say it as the session ends: discarded, failed, or expired, when no answer carries it and the hourly purge deletes it. A recording's transcript goes as in the other modes (FQ60). The receipts of this mode's commands keep the session's id alone, and a retry reads the search again: no old price comes back as today's (T2; T54's second exception). A name that looks like contact details is refused when it's tapped, as it's taken out of words sent.
- **Nothing is searched by meaning:** the packs followed are few and Studio names them, so the words go to no embedding model.
- **The next step,** the first that applies: values to confirm; the words box; none matching; while more than five match, the brand, the grade, the size, then a value of the category, each only when the packs differ on it; the packs to choose among. Five is Mes produits' number.
- **The limits are Stage 2A's,** counted with the account's other sessions: 20 started in ten minutes, 30 messages a session, one call at a time (FQ98, FQ100), the month's budget (T69).
- **It never completes.** Opening a comparison ends nothing; the session expires after 24 hours, as the others.
- **Real words wait for the founder's yes** (FQ22, FQ93): until then the test adapter answers, and only the evaluation's synthetic sentences reach the live model, on `dev`.
- **Searches that found nothing** aren't kept for Studio in this mode yet (Stage 2A's « recherches sans résultat » reads the buyer's requests and Mes produits): Studio already counts the prices asked for, pack by pack. It can follow if the founder wants it.

## 4. Tests

- **The contract:** each session's answer on its own paths alone, no field for an amount, a condition or a quantity in the filters, no tap that reserves, asks or watches; every example's step offers only what its packs hold.
- **The pure functions** (`services/api/src/ai/daily.ts`): each tap, each merge of words, each step, by tables; the size across every unit and thousands of amounts.
- **The routes on Postgres, on a fake clock:** the flow from words to packs; a price that ends between two reads; the switch and the budget; the limits shared with the other modes; the same key twice; two taps at once; each of the sentences the reviews read wrong.
- **Privacy:** the matrix plays the seven operations for every role, this mode's session on the other modes' routes, and theirs on this one's; the scanner reads the model's context for planted prices, shops, phones and another feature's words.
- **The evaluation** gains ai §18.1's 75 cases of standardized packs, synthetic, for `dev`, in the third pull request: its runner reads the packs followed, and `dev` follows few, so it needs a set-up of its own.
