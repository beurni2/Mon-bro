# Stage 7, app lane, slice 4: creating a Plan d'achat

Screens B15 (one button), B32 and B33 (its creator's page). The plan it follows is `stage-7-app.md` (section 3, items 2, 3 and 8), approved by the founder on 2 January 2027 (ADR-114). Built on the contract's examples: the switch `buying_plans` stays off on `dev` until a plan's offer can be paid from it.

## What a buyer sees

1. **« Créer un Plan d'achat »**, in the bar at the foot of Bons plans, on the side « Plans d'achat ».
2. **« Quel produit veux-tu acheter ? »**: the catalogue's search, a family or a model. Nothing found: « Proposer ce produit » to Mon Bro. A plan begun and left waits here, « Ton plan commencé », unless they have an open plan for that product.
3. **« Un plan existe déjà »**, only when one does for that product in Mes zones, before anything is typed: open it, or « Créer mon propre plan ». When it's their own, it's shown alone, with no second to create (FQ179).
4. **One page:** the product; what a family leaves open, if anything; « Neuf », « D'occasion » or « Peu importe »; « Prix souhaité »; where to collect it, Mes zones to begin with. Then what everyone will see, « "Plan lancé par Ben", ce prix et ces zones. Jamais ton numéro. », and « Publier le Plan d'achat » under « Aucun paiement pour créer ce plan. » Whoever has no name yet gives it here.
5. **Published:** their plan's own page, with « Partager mon plan » in its bar and « Fermer mon plan », quiet, last, asked once.

On anyone's plan: « Partager » in the header; « Signaler ce plan » at the foot, for everyone but its creator. A guest fills the page, signs in at the button, finds it as it was, and presses again. A new account is first asked its name and its zones, as after any first sign-in (B03), with the guest's choices proposed.

## How it holds

- **What's sent is what the page said, once** (P01, T54): one key, kept on the phone with the words it went with until an answer comes. The same press after a lost answer, or after the app was closed, is the same command; anything changed is another.
- **Public, and said so first** (T12, T13, P05): the product, the condition, the price, the zones and a first name. No free text, no photo of theirs, nothing of a request. A name that can't be shown is asked again.
- **The product is a published entry, in its version** (T64), with an approved photograph (T71, FQ67): without one it's said before the page is filled. A model states its details itself; a family's are stated by it or answered.
- **For this plan alone** (T18): its zones start from Mes zones and never change them. A zone closed since is taken out, and said. A plan for the same product they haven't been shown, in a zone added here or begun since, is one line over the button.
- **Each limit in its own words** (FQ179): one plan a product, five open, three a day with the time left. What was written stays.
- **Nothing waits to be sent** (T52): without a connection the button is held, and says why.
- **Nothing of it stays after signing out** (T14): the draft is in the account's own saved copy, emptied with it. A guest's is in memory alone, and goes through the sign-in « Publier » opened, no other (T19).
- **« Partager »** sends the product, its details and the plan's public page; never the price, which may be read later than it's true, nor its creator (T12, T28).
- **Closing** (P06) leaves the shops' offers as they are, and sends one key until it's answered.

## Left for later slices

Paying for a shop's offer from a plan (slice 5). A product proposed from here reads at Mon Bro's as a request's: the contract has no word for a Plan d'achat's yet (`docs/LIMITATIONS.md`, 2027-01-02).

## Tests

`tests/buying-create.test.tsx` (35: every page, each refusal, a lost answer, two presses, no connection, a guest and a new account, signing out, the session ended, closing, sharing, reporting), and those that read what changed.

## Pictures

Six states more in the Lab, at 390 and 320 points and 200 % text: `B32-choisir-le-produit`, `B32-un-plan-existe-deja`, `B32-publier`, `B32-zones-du-plan`, `B32-limite-atteinte`, `B33-fermer`; `B15-plans-d-achat`, `B33-detail` and `B33-mon-plan` have their new buttons. The Lab then holds 995 of its 1,000, so 5 are left for slices 5 and 6.

## Review

One fresh subagent, on 2 January 2027, on the first commit: 1 must-fix, 4 should-fix, 6 small, all fixed, each that changes what's done with its test.
- **Must-fix:** a new account, with no city yet, couldn't publish after signing in from the page, and read that its zone was closed. It's asked its name and its zones first (B03), and the fake server now refuses an account without a city, as the real one does.
- **Should-fix:** zones chosen from the page hid the plans that exist already; a profile that couldn't be read left no way to try again; the zones opened while publishing ended on a second copy of the page; what a guest wrote could go into an account signed in from elsewhere.
- **Small:** two presses at once sent two commands; missing zones weren't brought into view nor announced; a refused answer read as a product that changed; « Ton plan commencé » stayed after its plan was published; a test's title said more than it proved; one unused string.
