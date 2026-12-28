# Stage 6, app lane: two small corrections

Branch `app/st6-small-corrections`. No new page, no new word.

## « Vos saisies sont conservées… » only where something was typed

In Espace Pro, the panel of a page that couldn't be read ended with « Vos saisies sont conservées sur cet écran. », though nothing had been typed there. It now names only the failure and gives « Réessayer » (spec §22; the standing rule: say each thing once, and only what's true).

- **Lists and pages to read:** Demandes and a demande, Offres and an offer, and M07's kinds of shop and product page (`stopOf`, `src/pro/ProductsFlow.tsx`).
- **Three commands with nothing to type:** ending a colleague's access, accepting an invitation (`src/pro/StaffFlow.tsx`), and withdrawing or reconfirming an offer (`src/pro/OffersFlow.tsx`).
- **The sentence stays where it's true:** M07's search, whose words and ticked products wait on the page; M13's last page, whose terms can't be checked for the moment (`src/pro/PlanEditorFlow.tsx`); and every form that couldn't be saved.

## Android's Back belongs to the page in view

A page left with a question open (« Annuler la réservation ? », a change not saved, a dictation, a case being written) went on answering the phone's Back button from behind the page opened over it. The first press closed that hidden question, and the page in view didn't move.

- Every page that gives Back a meaning of its own now goes through one hook, `useAndroidBack` (`src/nav/back.ts`), which only the page in view answers. It replaces the twelve listeners written by hand in `src/requests/`, `src/prefs/` and `app/connexion/index.tsx`. In view, each does what it did.
- The question left behind stays as it was. Back closes it once its page is in view again.
- iPhones have no such button.

## Checks

- `tests/my-reservations.test.tsx`: Back on a page opened over « Annuler la réservation ? » leaves that page; the question is still there behind it, and closes once in view. It fails on the code from before.
- `tests/edit.test.tsx`: with nothing changed, Back goes back to the request; with a change, it asks first.
- `tests/leads.test.tsx`, `tests/offers.test.tsx`, `tests/staff.test.tsx`: a list that can't be read, an offer's withdrawal, an access ended and an invitation accepted that fail say nothing is kept.
- `tests/products.test.tsx`, `tests/plan-editor.test.tsx`: M07's search and M13's last page still say it, and what was typed is there.
- Lab: no state changes.

## Review

A fresh subagent read this on 28 December 2026, compared the twelve listeners with the code before, and found no fault that must be fixed. Corrected from its five points: M07's search had lost a sentence that was true there; the three commands above still promised what nobody had typed; this plan named pages whose panel never promised anything; the hook's own description was out of date. Left: the check of M13 passes on the old code too, because that page was already right.
