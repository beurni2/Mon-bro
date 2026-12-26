# Stage 4, web: what waits at the partner, said on the money pages (`web/st4-measures`)

Slice 7's first half of `docs/plans/stage-4-web.md`: the measures of spec §33's incident dashboard, each on the page where someone acts on it (that plan's section 3). Its second half, `web/st4-gate-b`, reads every money page on `dev`.

Sources: spec §33 ("A queue incident dashboard shows oldest unresolved attempt, cutoff lag, unprocessed provider events, refund age, settlement exceptions, notification backlog and last successful statement import"); ux §20 (S09 to S12); studio §9.1; the contract's `getStudioMoneyHealth`. Invariants: T6, T7, T9, T34, T38, T47.

## 1. What each page says

| Measure | Where | Words |
|---|---|---|
| Oldest unresolved attempt | Paiements, above « À vérifier » | « 2 paiements n'ont pas encore de résultat définitif, le plus ancien depuis le 5 décembre à 6 h. » and « Voir le plus ancien » |
| Unprocessed provider events | Paiements, under it | « 4 messages du partenaire ne sont pas encore traités, le premier depuis le… » |
| Refund age | Remboursements, on « À vérifier » | « 2 remboursements ne sont pas encore terminés, sans compter ceux qui attendent l'argent d'une boutique. Le plus ancien est à rendre depuis le… » and its link |
| Settlement exceptions | Versements, on « À envoyer » | « 3 versements envoyés n'ont pas encore de résultat définitif, le plus ancien depuis le… », its link, and « L'argent de 3 achats est bloqué. » over the way to that list |
| Unsettled differences | Différences | Already its list: the oldest first |
| Last statement received | Relevés | Already its list: the last one first, with when it came, and the days missing named |
| Delay at a campaign's close | Stage 6 | Nothing yet |
| Notifications waiting | Stage 5 | Nothing yet |

## 2. Decisions

- **No page of its own, and no board of figures:** one line where the work is. When nothing waits, nothing is said.
- **Once:** only on the list a page opens on. Another list, or a later page of it, neither says it nor asks for it.
- **When it can't be read,** the page says « Ce qui est en attente n'a pas pu être lu. » and stays as it is: silence would read as nothing waiting. A count without its oldest can't be read either. The page waits 3 seconds at most for it, not 10.
- **Words true of every one counted:** a payment or a payout « sans résultat définitif » may have been debited, or named with another sum by the partner, and a refund « pas terminé » may have been refused, or not sent yet; so no line speaks of a confirmation. The refunds that wait for a shop's money aren't counted (the contract's `open_refunds`), and the sentence says so since the reading against the real server (section 6).
- **« Simulation — aucun argent réel »** stands on the page as soon as one of these lines does, even over an empty list (T44).
- **Counts and times alone.** No sum, no name, no reference; the oldest one's id is in its link, as in every list.

## 3. The photograph's actions stay where they are

On S02 / Une photo, « Les boutons s'activent une fois la photo affichée. » stood over « Approuver la photo » and « Refuser la photo », and went as the photo came: both moved up by a line, so a press at that moment landed on the other one, or on nothing. It stands under them now. Found through a test that failed when the computer was busy.

## 4. Tests

- `src/money-health.test.ts`: what's picked, what's refused, each page's words for one and for several.
- `e2e/waiting.spec.ts`: the three pages with the way to the oldest, nothing when nothing waits, said when it can't be read, and never asked for elsewhere.
- `e2e/photos.spec.ts`: its earlier tests, unchanged, now pass however busy the computer is.

## 5. Left for a branch of its own

The browser's Back after a send shows the page as the browser kept it, so a refund whose new one may exist can still stand « à vérifier » until the page is read again (S12's review). Reading it again was built here and taken out: `router.refresh()` drops every page the browser kept, and a creation's page would come back with another key, so a second press could make a second product (T54). A creation's key must first be kept apart from its page.

## 6. Read against the real server (`web/st4-money-health-read`)

On 26 December 2026, on one machine and never on `dev`: the api lane's slice 10 (`api/st4-money-health`, before its pull request) over a Postgres, with its worker, its simulated partner and about eighty made-up payments.

| What was looked at | What was found |
|---|---|
| Payments, refunds and payouts counted, against the lists' own rows | The same, but for the refunds that wait for a shop's money, which the contract leaves out; « Voir le plus ancien » opens the first of them |
| A partner's message not handled yet | Said, with when it came |
| The purchases whose money is held | The same three as « L'argent bloqué ou en attente » |
| Support | Refused, as on the pages themselves |
| Every page of Studio, opened one after the other | 149, none with an error |

One sentence was false. The contract counts the refunds « the partner hasn't confirmed, those that wait for a shop's money apart »; Studio said « 4 remboursements ne sont pas encore terminés », while « En cours » listed two more that wait for a shop. It says what it leaves out now: « 4 remboursements ne sont pas encore terminés, sans compter ceux qui attendent l'argent d'une boutique. »
