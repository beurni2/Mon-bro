# Stage 4 (web): Studio's money pages, with the simulated partner

Branch `web/st4-plan`. Lane: web. Written on 25 December 2026 by the web thread, once the founder started Stage 4 ("in the meantime you can start stage 4", 03:46 UTC, in the web thread). The api lane writes the stage's index and its own plan (`stage-4.md`, `stage-4-api.md`), the app lane its own (`stage-4-app.md`), each in its own pull request.

## 1. Goal

`docs/MILESTONES.md`, Stage 4, web: "Studio's disputes (S07), payment lookup (S09), refund exceptions (S10), settlement (S11) and reconciliation (S12)." It ends in Gate B.

"The partner" is the company that takes the buyers' mobile money, keeps it, gives it back or pays the shops. Mon Bro never holds money: it asks the partner, and keeps accounts of what the partner did.

An **instruction** is what Mon Bro asks the partner to do: give a buyer's money back, or pay a shop. Money **held** for a shop is money the partner keeps until a reason to wait is over.

An operator can answer five questions, each on one page:
1. **What happened to this payment?** (S09)
2. **Where is this buyer's refund?** (S10; UX10)
3. **What does this dispute hold, and how does it end?** (S07)
4. **What can this shop be paid, and what's held back?** (S11)
5. **Do the partner's statement and our accounts agree?** (S12)

**What Studio never does:** it doesn't confirm money by itself (T34), send a second refund because the first got no answer (T41), type an amount to pay or give back, release held money by hand (T43), or change a final price (T36). Two decisions do end a hold, each its own and no other: « Achat remis comme convenu » ends the dispute's (FQ128), and an approved correction ends the difference's (FQ127). They follow a rule on evidence, so they aren't T43's exceptional release: the server then checks every other reason to hold the money, and nothing leaves by them, only with the next payout. The server works out every amount; Studio shows it, asks the partner again, and records decisions with their reason.

**No real money.** Every payment of this stage is made up by the simulated partner on `dev` (T44, ADR-009), and every page that shows it says so.

Sources: spec §13, §15 to §17, §19, §24, §27, §30 to §33, §38 (F04, F12, F13, F14, F16) · ux §19, §20, §27 (S07, S09 to S12), UX10 · studio §3.1, §5, §8.2, §9, §11, §13 (FS-08, FS-12), §14, §15, §18 (14, 16 to 18, 21) · ADR-009, ADR-066, ADR-073 · FQ23, FQ71, FQ72, FQ124 to FQ129. Invariants: T6, T7, T9, T14, T34 to T36, T38 to T44, T47 to T49, T52, T54, T56.

## 2. Where it starts

- **The menu has no Finances yet** (`docs/plans/studio-redesign.md`, section 3). The finance role reads À traiter and the AI's budget and use, nothing else.
- **Assistance → Dossiers** already takes a case, notes it, writes to the buyer, decides it and answers its appeal. A case is about a request, a reservation, a collected purchase or an account, and none has money in it. Finance has no part in cases "until Stage 4's money cases" (FQ71).
- **The switch** « Participations payantes » is in Réglages → Fonctions, off. Turning it off never closes the pages of this plan (spec §33; studio §18, 20).
- **The contract has nothing of money.** It comes in two parts, as the api lane agreed on 25 December: payments, refunds, and a purchase's money held for the shop, with why; then disputes, the shops' cases, payouts, statements and the measures. Each slice is built first on made-up answers that follow the contract (« the mock » below), then checked on `dev`.
- **No campaign exists before Stage 6.** On `dev`, a payment belongs to a made-up paid order, at a sample shop, for a test account the founder chooses. An `ops` script creates it and picks what the partner does. The place a payment buys, and a payment without a place because the plan was full, come with Stage 6: here, « Débit sans place » is a confirmed debit whose order is no longer open, so all of it is owed back (T35).

## 3. The pages

**Finances, between Assistance and Réglages, for finance and administration.** Four pages. Each opens on what needs someone, then lets the operator look further.

| Page | What it answers | In studio §9.1 | States |
|---|---|---|---|
| **Paiements** | What happened to a payment | Transactions, and Exceptions | S09 |
| **Remboursements** | What's owed back, and what's confirmed | Remboursements | S10 |
| **Versements aux boutiques** | What each shop can be paid | Versements | S11 |
| **Relevés** | Where the partner's statement and our accounts differ | Rapprochement | S12 |

Four things differ from the specifications, for the founder's rule on plain words (ADR-073); slice 2 writes them in `docs/plans/studio-redesign-map.md`:
- « Paiements » for « Transactions », and « Relevés » for « Rapprochement »: each page is named for what the operator opens.
- « Versements aux boutiques » for « Versements », which could also be read as money coming in.
- « Demande envoyée au partenaire » for « Instruction envoyée » and for ux §20's « Instruction existante »: nobody outside the project calls it an instruction. « Différences » for « Écarts ».
- No « Exceptions » page. A payment to check is on Paiements, a late refund on Remboursements, and so on, each first on its own page and counted in À traiter. A fifth list would show them all twice.

**Wherever this money shows** (Finances, a case's money, À traiter's group): « Simulation — aucun argent réel », from the server's own field, never typed into the page (T44).

**No total of money** on Paiements, where Finances opens (studio §9.1). Sums appear on a payout and a statement alone, where they're what's being checked.

**À traiter gains a group, « Finances »:** « Paiements à vérifier », « Remboursements à vérifier », « Versements à envoyer », « Différences à examiner ».

**The measures of spec §33's incident dashboard** have no page of their own: each sits where someone acts on it. The oldest payment without an answer, and the partner's messages not yet handled (from part 2), on Paiements; the age of each refund, on Remboursements; what's held and why, on Versements; the last statement received, on Relevés. The delay at a campaign's close comes with Stage 6, and the notifications waiting with Stage 5.

**Who does what:**

| | Administration | Finance | Support |
|---|---|---|---|
| Read Finances and its group in À traiter | yes | yes | no |
| Ask the partner again; relaunch a refund when the server allows it | yes | yes | no |
| Follow a late refund or a difference, and set its next check | yes | yes | no |
| Send the payouts (FQ124) | yes | yes | no |
| Propose a correction, or approve someone else's (FQ127) | yes | yes | no |
| Read a case about a payment, take it, note it, write to the buyer and the shop (FQ71): finance gains Assistance → Dossiers, and its queue in À traiter, with those cases alone | yes | yes | yes |
| Decide that case and answer its appeal (FQ71) | yes | no | no |
| The other cases | as today | no | as today |

A page never sends someone to one they can't open: what holds a payout is said in full on its line, and is a link only for a role that may follow it (a suspended shop's page is the administrators').

## 4. The slices, in order

One branch and one pull request each, through the usual loop, one web pull request open at a time.

| # | Branch | What | Needs (api) | Done when |
|---|---|---|---|---|
| 1 | `web/st4-plan` | This plan | None | The founder's approval |
| 2 | `web/st4-payments` | **Finances, and Paiements (S09).** One search: a payment's, a purchase's, a shop's or the partner's reference, or the buyer's masked one (ux §19). Under it, « À vérifier »: what's wrong in words, the shop, the amount, since when, the last word from the partner, and who acts next: the partner, or someone here (studio §9.1). **A payment:** what it pays for; the amounts, the product's price and the fees apart (T38); what Mon Bro asked and what the partner answered, each with its hour, as studio §9.2 tells four things apart (« Demande envoyée au partenaire », « Confirmation du partenaire reçue », « Remboursement confirmé », « Statut inconnu »); what it's tied to: its refund and the shop's money held (its case joins with slice 4, the statement's line with slice 6); the buyer's masked reference, to copy (spec §24); its history. One action, on a payment whose outcome isn't known: « Vérifier le statut ». It asks about the same payment and never starts another | Contract, part 1 | F04's Studio half: two partner messages, or two in the wrong order, read as one payment; a payment the partner hasn't answered about stays « Statut inconnu », never « refusé » |
| 3 | `web/st4-refunds` | **Remboursements (S10; UX10).** Those to check first: without the partner's confirmation after 24 hours (FQ126), or refused by it. **A refund,** as ux §20 lays it out: « Montants » (received, final price, owed back, confirmed), « Historique », « Demande envoyée au partenaire », with a reference of its own, not the case's (the inventory's KD12). **One action at a time:** « Vérifier le statut » while the outcome isn't known; « Relancer le remboursement » only when the server says it can be, because the partner answered that the first one failed for good, or never had it (`docs/plans/stage-4-never-had.md`). That one is closed as « Rien n’a été rendu », and a new one is made for the same sum, with a reason: never two open at once (T41; spec §19). An instruction the partner never received is sent once more by the server itself, under its own key, with nobody pressing anything. A late refund says who follows it, when it's checked next, and, from slice 4, its case if the buyer asked (spec §19, ux §20). « Remboursé » appears on the partner's evidence alone | Contract, part 1 | UX10 and F16 on the mock: asked twice, still one instruction; no « Relancer » while the first isn't closed; F12: never more than was paid |
| 4 | `web/st4-disputes` | **A case about a payment (S07),** in Assistance → Dossiers, where cases already are, taken as today. It gains « L’argent de ce dossier »: the payment, the refund, and the shop's money it holds, each with its state. **Asking for proof** (spec §17): the buyer's photos, as today, and now the shop's, each asked in its own message with the date to answer by, and read through short-lived links (T14). « Prochaine nouvelle à l’acheteur le… », which the operator sets and the buyer reads (spec §19): a date for news, never for the money. **Its end** depends on what it's about. *A purchase not supplied as agreed* (FQ128): « Achat remis comme convenu », and the shop's money is no longer held; or « La boutique n’a pas fourni ce qui était convenu », which covers a wrong or defective item, and the partner gives back what it received for this purchase, less what already went back or is on its way back (T41, F12). Money paid at the counter is never in it. *A refund the buyer didn't get:* neither; it ends on the partner's confirmation, or on its written answer, attached. The page says which amounts move before the one button. **An appeal.** The buyer's, made before the shop is paid, holds the money again until it's answered, and the answer may turn « remis comme convenu » into a refund: FQ128 changes FQ72 on this for paid purchases alone. The shop's (M19) is read, answered and kept, and moves no money: the refund it contests has already been asked for. Once the shop is paid, or its payout sent and not yet answered, a decision for the buyer is recorded with what the shop owes (if the partner then refuses the payout for good, the sum is held again), and nothing is sent until that money is back at the partner: other buyers' money never pays it. The decision ends the buyer's case, and the refund waits with it (`awaiting_recovery`); what the shop owes becomes a recovery case of Studio's, with whoever follows it, closed when the partner confirms the money came back, or on its written answer (spec §17; the api lane's contract, part 2). Who bears the loss is for the partner's contract (FQ21, FQ23). With this slice, **À traiter's « Finances » group** starts, each queue once its page exists; and Paiements says how many of the partner's messages wait to be handled | Contract, part 2 | F14's first half: a dispute holds its own purchase's money and no other's |
| 5 | `web/st4-payouts` | **Versements aux boutiques (S11).** The payouts the server prepared, branch by branch, each to its merchant's one account: what the partner holds, the fees, what's held back, what can be paid, and the account it goes to, masked, with the date it was verified. Each held line says why, in full: a dispute, a refund still open, a payment whose outcome isn't known, a difference in a statement (its page comes with slice 6), a suspended shop, an account not verified (the shop does that in Espace Pro, FQ129), a purchase not yet collected, or the 48 hours after the pickup (FQ125). A purchase never collected stays held: no deposit is kept automatically (T43). « Envoyer les versements » after a last look at who gets how much, on a preview that expires (FQ124). Then each line on the partner's word: sent, confirmed, refused, unknown. Once sent, a line counts as paid until the partner says otherwise. A line without an answer is asked about again, never sent anew by hand. One refused for good is closed, and its sum goes back into the next payouts, once what was wrong is settled. **S11 / Approbation** is that last look. No button releases a held line, and one sentence says so: « Mon Bro ne débloque jamais cet argent à la main. En cas d’exception, c’est le partenaire qui décide. » (T43, FQ23) | Contract, part 2 | F14's second half: a held line never leaves with the others; a second press sends nothing twice |
| 6 | `web/st4-statements` | **Relevés (S12).** The statements the server fetched from the partner, the last first, and a clear line when the day's is missing. **One statement:** its period, and its sum in plain figures (at the start, came in, went out, corrections, at the end), then only the lines that differ, in four kinds: « Chez nous seulement », « Chez le partenaire seulement », « En double », « Montant différent ». **One difference** is a record of its own, so no second case is opened for it (F13): the two sides next to each other, the payout it blocks, who follows it, and three things to do: ask the partner again; attach a proof; propose a correction, whose amount the server gives, with a reason. **Another person** approves it (FQ127), on a page that names the payout it frees and how much. A correction changes our accounts, never the partner's money, and the original lines never change (T40) | Contract, part 2 | F13 end to end: a wrong amount blocks its payout and nothing else; the person who proposed a correction can't approve it |
| 7a | `web/st4-measures` | **The measures of spec §33,** one line on each page where someone acts on them (`docs/plans/stage-4-web-measures.md`) | Part 3 of the contract | Section 7 |
| 7b | `web/st4-real-server` | **Paiements read against the real server,** with its simulated partner, before `dev`: a reference typed with a space, a history that says each sum once, a debit Mon Bro never asked for (`docs/plans/stage-4-web-real-server.md`) | The api lane's slices 5a to 5c | Section 7 |
| 7c | `web/st4-kept-words` | **Words typed on a dossier aren't lost** when a colleague answered first: its form goes, and what was typed stays under its field's name, to be copied (S04, S07; studio §15) | — | Section 7 |
| 7d | `web/st4-refunds-read` | **Remboursements read against the real server,** before `dev`, as 7b did for Paiements: a refused refund that can't be made again yet says why in words that hold in every case. And the roles' test lets `api/st4-disputes` open three operations to finance before Studio does | The api lane's slice 6 | Section 7 |
| 7e | `web/st4-finance-cases` | **Finance reads and works the dossiers about money** (FQ71), with its own line in « À traiter »: « Dossiers à suivre ». And Dossiers read against the server's disputes: a payment with two open dossiers says which one holds the shop's money (FQ130), and no proof is offered on a shop's restriction | The api lane's slice 7a (PR #406) | Section 7 |
| 7f | `web/st4-decisions-read` | **« Décider » and both appeals read against the real server,** before `dev`: the list says what each buyer reports, and « Décider » says to ask the shop again when a decision came before its answer | The api lane's slice 7b (PR #408) | Section 7 |
| 7g | `web/st4-recovery-read` | **A payment taken back, and the proofs, read against the real server,** before `dev`: a payment's page leads to the case the server opened, and three sentences made exact | None: the contract had it all. Read against the api lane's slice 7c (`api/st4-recovery`) | Section 7 |
| 7h | `web/st4-owner-name` | **The shop owner's name as on the identity document (S03),** for the administration alone: beside the approval, or written down and corrected afterwards with a note, so the shop can be paid on an account in that name (FQ129). Read against the real server, before `dev` | The api lane's slice 8a: `recordVerifiedOwnerName`, `verified_names` | Section 7 |
| 7i | `web/st4-payouts-read` | **Versements read against the real server,** before `dev`: a refused account says what the shop must do, a partner that says two things of a payout or a refund is never quoted as if it had said one, and a shop's sums say when they leave out money the partner took back | The api lane's slice 8b, part 1 (PR #415) | Section 7 |
| 7j | `web/st4-suspended-shops` | **What a restriction or a suspension does to a shop's money** (T42): S03 says it before a restriction that keeps Plans d'offre, S14 before the switch that may suspend a branch or lift its suspension, and S11 where an administrator reads why. A shop's question about its payout, read against the real server | The api lane's slice 8c (`api/st4-shop-finances`) | Section 7 |
| 7k | `web/st4-debts-read` | **Decisions once the shop was paid, or while nobody knows whether it was (S07, S10),** read against the real server, before `dev`: a shop that gave back part of what it owes, a decision that waits for the partner, and no question to the shop while one waits | The api lane's slices 8d (PR #420) and 8e (`api/st4-waiting-decisions`) | Section 7 |
| 7l | `web/st4-statements-read` | **Statements and differences (S12), and the refunds that wait for one (S10),** read against the real server, before `dev`: a payment, a refund, a payout or a shop's repayment missing or with another sum, fees, a withdrawal, a debit nobody asked for, a difference settled by the next day's statement, and the refund that then leaves | The api lane's slice 9a (`api/st4-reconciliation`) | Section 7 |
| 7m | `web/st4-give-back-read` | **« Rendre cet argent » (S12),** read against the real server, before `dev`: a debit nobody asked for and a payment of another sum given back whole, once; two people at the same moment; the next day's statement; and the way to it from the payment's page (S09) | The api lane's slice 9b (`api/st4-give-back`) | Section 7 |
| 7n | `web/st4-corrections-read` | **Corrections by two people (S12),** read against the real server, before `dev`: a fee, a loss, our side kept, a payment counted for its order; proposed, refused, cancelled, approved twice at once; the next day's statement. A correction that confirms a refund or a payout says so; one that waits for the partner's word on something else is approved by nobody, and isn't called one's own | The api lane's slice 9c (`api/st4-corrections`), on `main` first: the effect has `confirms_xof` | Section 7 |
| 7o | `web/st4-case-corrections-read` | **Who pays a payment the partner took back (S07),** read against the real server, before `dev`: before the partner's statement; the shop's part, then Mon Bro's; a shop already paid; a payment no shop had anything of; a shop that contests meanwhile; a payout or a refund that comes first; the partner asked again about the payment, when nobody may approve. The case says when it may be decided and what's left, and, to finance and administration, that both paid; support reads it too once the decision says so (`rest_lost`), in the api lane's next slice, which also names the payment as what comes first (`options_wait_for`): both are read already | The api lane's slice 9d (`api/st4-case-corrections`), on `main` first | Section 7 |
| 7p | `web/st4-money-health-read` | **What waits at the partner,** read against the real server: the counts agree with the lists' own rows, and Remboursements' sentence says which refunds it leaves out (`docs/plans/stage-4-web-measures.md`, section 6). And, since the decision of a payment taken back says by itself that both paid (`rest_lost`), Studio no longer works it out from the corrections | The api lane's slices 9e (`api/st4-late-evidence`), on `main` first, and 10 (`api/st4-money-health`), which may come after | Section 7 |
| 7 | none: recorded by `web/st6-plan` | **Gate B's Studio part:** every money page read on `dev` with the scenarios of section 7, at the four widths, and what that finds corrected. Read there by the founder on 26 December 2026 with the short made-up week (`docs/plans/stage-4-gate-b.md`, section 3): « all good », so there was nothing to correct. The accounts balanced at every step are the api lane's evidence; Studio shows each statement's sum | Everything on `dev` | The pictures and the report's Studio pages, sent to the api lane |

**The order follows the contract** and stays as it is: a dispute that ends in a refund needs the refund's page, and Versements needs both.

**What each slice keeps to:** the redesign's rules (title, one line, filters, content, actions; one main action; each thing said once), a decision on a page of its own with what it does, its reason and one button, `useStep` for every send, `src/roles.ts` to hide and the API to refuse (T6), the browser given only the fields shown (T9), « vous » or a neutral verb, amounts and dates as everywhere (T48).

## 5. States

At 1280, 390, 320 and 200 % text, with axe and the keyboard, and in `e2e/pages.ts`, `ways-out.spec.ts` and `resend.spec.ts`. Studio waits for no frame (ADR-066). S10's frame from handoff 0 keeps its content and its order; its menu and its colours are the redesign's.

The inventory has twelve rows for these screens: S07 / Dossier, S07 / Règlement bloqué, S07 / Recours; S09 / Recherche, S09 / Débit sans place; S10 / Remboursement / Bureau, / Étroit, / Prestataire injoignable; S11 / Lot, S11 / Approbation; S12 / Écarts, S12 / Ajustement. Each slice adds the rows it needs beside them, once the contract's shapes are known:
- **Every list:** nothing to check; no result for this search; more than a page; can't be read just now.
- **Every record:** missing or not for this role, said the same way (T7); changed meanwhile.
- **Every send:** in doubt, then settled; refused; refused while an earlier one is in doubt.
- **Payment:** confirmed; without an answer; refused with no debit; received twice; owed back; taken back by the partner after it was confirmed, which puts it in « À vérifier » and holds the shop's money (spec §16, §17): before the pickup, the order ends by itself; after it, the sum waits in a case until an approved correction says who bears it (slices 4 and 6).
- **Refund:** owed; sent; pending; confirmed; late, and who follows it; refused by the partner, then relaunched; two for one payment.
- **Payout:** to send; the last look, and the same expired; sent; part of it refused; nothing to pay this time; every line held.
- **Difference:** each of the four kinds; a proof attached; a correction proposed, seen by the person who proposed it and by another; approved; refused.
- **Case:** a refund not received; the shop's proof asked, received, late; decided each way; the appeal while the money is held, and after the shop was paid; support and finance, who decide nothing.
- **The connection lost,** on every page: what was read stays, with its hour, and nothing can be sent (T52; studio §15).

## 6. What the web asks of the contract

Descriptions, not names; the api lane decides the shapes. Agreed with it on 25 December.

1. **On every money answer:** whether it's a simulation; `server_time`; the version, for the commands that change something.
2. **The search:** the five references, a bounded page, no result told apart from nothing to check. Never by a phone number or a name.
3. **A payment, a refund, a payout line:** our state and the partner's as two fields, each with its time; every amount named, never one to subtract in the browser; the actions this operator can take now, or why there are none, so that Studio never works out a rule of money itself.
4. **Asking the partner again,** on a payment, a refund or a payout line: a reason, a key, and an answer that tells confirmed, still pending, refused and unreachable apart. It never creates an instruction (T41).
5. **Relaunching a refund:** a command of its own, on the version read, with a reason, and a field that says whether it's possible now. It is only once the first instruction is closed with nothing given back.
6. **The shop's money for a purchase, in part 1:** free, held and why, or paid, before any payout exists.
7. **A case about a payment:** what's paid, given back and held, for the three roles, without the partner's references; the message to the shop and its date, apart from the buyer's; the shop's proofs; the ends it allows, each with the amounts it would move, previewed before it's applied; the shop's appeal beside the buyer's.
8. **Following a late refund or a difference:** who, and the next check's date.
9. **The payouts:** the lines, with the reason each is held, as a code, and what holds it by its reference; a preview with its end, then the command that sends that preview once.
10. **A proof's upload,** for a case and for a difference, under a private purpose, read by short-lived link (T14): the only upload Studio has today is for catalogue photographs, which become public.
11. **A statement:** its sum and its count of equal lines; its differences, page by page; the two sides of each. A correction's proposal and its approval, two commands, the second refused to the first one's author; before it, the amount and the payout it frees.
12. **À traiter's four counts,** for finance and administration; the partner's messages not yet handled, and the last statement received.
13. **Never in any answer, for any role:** the partner's raw evidence, a full account number, a phone number, a pickup code (T9, T56; studio §9.2). Studio has no page that needs them.

## 7. Tests

- **Words tell the truth (T34):** for each state the contract names, what the page may say and may not: « Remboursé » and « Confirmé » only with the partner's confirmation, never on what Mon Bro asked. Read from the contract's list, so a state it adds fails until it has its words.
- **No second instruction (T41, UX10, F16):** « Vérifier le statut » pressed twice, on a slow answer, after a cut and in two tabs: the mock receives the lookup only, never a refund. « Relancer » isn't on the page unless the answer allows it, and two presses make one new instruction.
- **Amounts (T38, F12):** each comes from the server's field, whole; no page adds or subtracts. Owed, confirmed and remaining are read together for a full, a partial and a second refund.
- **Held money (T42, T43):** nothing on Versements releases a held line; each of the two decisions that end a hold ends its own, and a line held twice stays held; a buyer's appeal made in time holds it again; the person who proposed a correction isn't offered its approval, and is refused if they send it.
- **Who sees what (T6, T7, T9; studio §18, 14 and 21):** the table of section 3, role by role, on each page and by its address; no link to a page the role can't open; sentinels planted in the mock's answers (a phone, an account number, a raw partner message) never reach the browser.
- **The simulation's line (T44):** on every page of Finances, on a case with money and in À traiter's group, checked over the whole list of pages; if the server says it isn't a simulation, the line goes, and the test says so.
- **On `dev`, for Gate B:** a debit; one without an answer, then found; the same message twice; a partial refund, then a full one, one of them without an answer, then settled under the same instruction; a statement with a wrong amount that blocks a payout; a dispute that holds one. Each made by the api lane's script, read in Studio.

## 8. Questions for the founder

None of this plan's own. The api lane's plan asks the six that these pages show, and records them in `docs/QUESTIONS.md`. Until each is answered, its default stands:

| | Question | Default |
|---|---|---|
| FQ124 | Who sends the money to the shops? | The server prepares, a person with the finance or administration role sends |
| FQ125 | When can a shop be paid for a purchase? | 48 hours after the pickup, with no case open; 48 hours more after a dispute decided for the shop, so the buyer can contest it first |
| FQ126 | When is a refund late? | After 24 hours without the partner's confirmation. No date is promised to a buyer |
| FQ127 | Who approves a correction of the accounts? | A second person. Alone, it stays proposed, and what it blocks stays blocked |
| FQ128 | What can a dispute decide about money? | Handed over as agreed, or given back. No amount typed by hand |
| FQ129 | What happens when a shop changes the account it's paid on? | Its payouts wait until the new account is verified (T42); the api lane's plan says the rest |

## 9. Risks

- **R1. Too many words of accounting.** These are Studio's hardest pages. Each is read by a fresh reviewer who is asked what every word means to someone who runs shops, not books; the founder's guide gains a page on Finances with slice 2.
- **R2. One operator, two signatures.** Alone, the founder can propose a correction and not approve it, so the difference stays and its payout waits. That's FQ127's default, on purpose. On `dev`, a second made-up operator shows the approval.
- **R3. A page that invites a second refund.** A refund shows one button at a time, and « Relancer » only once the server has closed the first instruction with nothing given back.
- **R4. Simulated money read as real.** The line is on every page, and paid joins stay off everywhere but `dev`.
- **R5. The real partner will differ.** Its fees, delays, statuses and statements aren't known (FQ21). Studio shows the server's states, never a partner's own codes, so a new partner changes the adapter and not these pages.

## 10. The other lanes

- **api:** section 6. Part 1 of the contract before slices 2 and 3, part 2 before 4 to 6; the script that makes the scenarios of section 7; a second operator with the finance role on `dev`, a test number, with the founder's yes, before Gate B.
- **app:** the same facts in the buyer's and the shop's words (B28, B30, M18, M19). « Remboursement en cours » and « Remboursé » mean the same thing in the three places. The buyer reads the date and the message of slice 4; the shop, its own.

## 11. What's needed from the founder

1. This plan's approval.
2. The test account on `dev` that the made-up payments belong to (the api lane asks).
3. When Finances is on `dev`: ten minutes in Studio with the scenarios, with the steps in the pull request. Nothing there is real money.
