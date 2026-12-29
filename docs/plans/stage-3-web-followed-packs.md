# Stage 3: the packs Le Prix du Jour follows, in Studio (`web/st3-followed-packs`)

Slice 2 of `docs/plans/stage-3-web.md`. An administrator chooses which exact products Le Prix du Jour compares (cat §9.1, §9.3), on the contract's part 1 (PR #328), and stops when one should no longer be. Until a product is followed, no shop can confirm its price and no buyer finds it there. Since 29 December 2026 a shop's first price follows a product too (ADR-090): section 5.

## 1. Where it is

- **On a published variant's page,** one more fact under « Versions et utilisation »: « Le Prix du Jour », « Non suivi » or « Suivi depuis le 24 novembre à 09:15 », and one more line among its actions: « Suivre dans Le Prix du Jour » or « Arrêter le suivi du Prix du Jour ». A family, a draft and an archived product show neither (cat §2.2), and neither does any product until the API says whether it's followed.
- **Its own page,** `…/prix-du-jour`, which opens on the one the product takes now:
    - **Follow:** exactly what is compared (brand, model, attributes, pack), what starts, the reason, « Suivre ce produit ». It's sent on the version the page read, so a record that changed is read again first.
    - **What its record lacks,** when it isn't exact enough: a line each, an attribute by its category's name for it, then what to do: complete the record, or create another product when what's missing is fixed by its published version (its brand, model and pack: `materialChange` in the API). No form.
    - **Stop:** what rests on it, counted by the API's preview, what stops, what stays, the reason, « Arrêter le suivi ».
    - **Recorded:** when, by whom and why. **No answer, changed meanwhile, decided by a colleague, preview out of date, refused, missing:** as the archive's page says them.
- **Produits,** a third filter: « Le Prix du Jour », « Suivis » or « Non suivis ». The way back from a product keeps it.
- **A buyer's suggestion made in Le Prix du Jour** says so on its page (« Suggérée dans : Le Prix du Jour, pour en comparer le prix »), since its product must then be followed to be compared (FQ68). A suggestion made elsewhere says nothing more.
- **Archiving a followed product, or merging it into another,** shows the same counts, and says what ends or passes to the product kept.

## 2. Choices

- **A follow has no preview.** Nothing is lost by it, and the record already says what it lacks. Its reason and the version are enough (T54).
- **A count the API doesn't give is left out,** never shown as zero: the price requests and the alerts come with later slices.
- **Only counts** reach Studio's server and the page (T8, T9): `src/daily-pack.ts` rebuilds them, so a field added to the answer by mistake goes no further.
- **Following and stopping are an administrator's,** as publishing and archiving are. Support opens neither the product's page nor the list, as today.
- **The merge page's search** asks Studio's own list for published variants (the first 100, and it says when more match) instead of the public `searchVariants`, which nothing else calls, so the api lane can retire it. That list looks in names, brands, models, barcodes and aliases, not in a pack's size as the public one did (« huile 5 l »): each result shows its pack, and I've asked the api lane to look there too; until it does, a search that finds nothing says what it reads.
- **The words of a preview out of date hold whichever way it ended:** its time ran out, the shops changed, or a colleague stopped it first (the contract gives one code, `PREVIEW_STALE`, for the three).
- **In a merge, the duplicate's price requests and alerts** read as the product kept (`docs/plans/stage-3-api.md` section 5), so they go on if that one is followed and stop if it isn't. The preview says so. A line speaks only of what the API counts, since requests and alerts come in different slices.
- **It merges once `api/st3-followed-packs` is on `dev`:** before that, the API ignores the list's new filter and would show every product under « Suivis ».
- **On `dev`,** following a product changes what testers see, so I ask first.

## 3. Tests first

- `src/daily-pack.test.ts`, `src/daily-steps.test.ts`: the counts, what's missing, who's offered the follow; both sends with their key, version, preview, doubt and refusals; only the page's fields go to the browser; the state the browser sends back is checked.
- `src/entries.test.ts`, `src/archive-steps.test.ts`, `src/merge-steps.test.ts`: the filter's address, and the counts in the two other previews.
- `e2e/daily-pack.spec.ts`, and the lists every page is in (`pages.ts`, `own-page-forms.ts`): each state at 1280, 390, 320 and 200 %, with axe and the keyboard, before and after the scripts run, and sent again after a cut.

## 4. States

`design/reference/INVENTORY.md`: the ten S02 rows of this slice. No frame to wait for (ADR-066).

## 5. A shop's first price follows a product (`web/st6-who-follows`, 29 December 2026)

ADR-090, the api lane's `api/st6-list-with-price`: an exact, new product that nobody follows is followed by the first price a shop gives it, and one that Studio stopped comes back from Studio alone. The contract says it in `daily_pack.followed_by` (`studio` or `shop`) and `daily_pack.stopped_at`. Studio's pages say what that changes, each thing once:

- **The product's page,** « Le Prix du Jour »: « Suivi par Studio depuis le … » or « Suivi depuis le …, avec le premier prix d’une boutique »; « Suivi arrêté par Studio le …. Les boutiques ne peuvent plus en donner le prix. »; « Non suivi. Il le sera dès qu’une boutique en donnera le prix. », and « Non suivi » alone where its record lacks something, since no price follows it then. A followed product whose answer lacks `followed_by` reads « Suivi depuis le … », as before.
- **To follow:** what Studio's own follow adds is that buyers can ask for a price before any shop gives one. After a stop, it's that shops can give their price again.
- **To stop:** the shops can't give a price any more, until Studio follows it again.
- **Merging a followed duplicate:** the shops give their price on the product kept, unless its record is incomplete or Studio stopped it.
- **Produits, « Suivis », none yet:** a shop's price follows a product, unless Studio stopped it, and Studio can too.

Who began it is never the shop's name: the contract gives none, and Studio's page needs none (T9). Nothing else changes: the same actions, for an administrator, with their reason.
