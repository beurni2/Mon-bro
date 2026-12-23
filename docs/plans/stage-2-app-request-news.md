# Stage 2, app: what's new on a request (`app/st2-request-news`)

B08 / Nouvelle offre (F21 of handoff 3's part 1): on a request's card in « Recherches », a new offer and a new message, told apart from « 2 offres » (ux B08; spec §3, "unread offers"). The server's side is on `main` since the api lane's PR #308 (`docs/plans/stage-2-request-news.md`, ADR-068): `IntentSummary.news` and `markIntentSeen`. The app draws the first only in the same change that sends the second, or nothing would ever stop being new.

## 1. What the buyer sees

On the card, between the request's lines and its date, one row for the offers and one for the messages, as F21 draws them (the tag, the message icon, a rule above each):

| The server says | The card says | Under it |
|---|---|---|
| 1 offer never seen | « 1 nouvelle offre » | its branch, « Wend Électronique · Pissy » |
| 3 offers never seen, of several branches | « 3 nouvelles offres » | nothing |
| 1 offer its shop changed since the buyer saw it | « 1 offre modifiée » | its branch |
| both | « 1 nouvelle offre, 1 offre modifiée » | the branch when one sent them all |
| 1 message | « 1 nouveau message » | its branch |
| several | « 2 nouveaux messages » | the branch when one sent them all |

- **The card stays one touch** (KD23). F21 adds two buttons, « Comparer les 2 offres » and « Ouvrir le nouveau message ». The founder asked on 23 December 2026 for few choices on each page; the card already opens the request, whose page has « Comparer » and the conversations, the latest first.
- **Nothing said twice.** « 2 offres » shows only when it says more than the row under it: with every offer new or changed, the row alone; and with more than the list counted (an offer that came since, said by a mark's answer), the row alone too, never « Aucune offre » above « 1 nouvelle offre ».
- **On « Historique » too:** a shop can still write about a closed request; the server counts no offer there.
- **Offline, no row.** What's new is of the moment, never on the phone: the list kept for reading offline holds the same fields as before (T14, T52).
- A screen reader hears the rows with the card, in the same order: « 1 nouvelle offre, Wend Électronique, Pissy ».

## 2. When it stops being new

The app names what was on the page (`markIntentSeen`), and the server answers what's still new on that request:

- **« Offres reçues »** (B09 / Comparer): every offer on the page, at the version shown.
- **An offer's page** (B09 / Offre): that offer, at the version shown.
- **A conversation** (B09 / Conversation): the newest of the shop's messages on the page. One Studio hid isn't counted, so it isn't named; the buyer's own marks nothing.

The request's own page marks nothing: it says how many offers there are, not which.

Rules:

- **Only what is drawn, on a page in front.** A page under another, one with the app in the background, or one that holds its answer but draws nothing of it yet (the request still being read, or not read) marks nothing; a page read again and showing a newer version marks that one.
- **Once each.** What the app has marked is kept in memory by request, so the same page opened again sends nothing. Up to 100 offers go in one command (the contract's limit); any more go when the page is next read.
- **Quietly.** The buyer didn't ask for it, so nothing shows while it's sent, and nothing if it fails: it is sent again when the page is next read or shown, and only what failed. Never sent offline. Each try has a key of its own (T54): a mark only moves forward, so a second one after a lost answer changes nothing.
- **No answer goes backwards.** The answer and the list each carry the server's time; for each request the latest one stands, so a list asked before the mark and arriving after it doesn't bring the row back.
- **Memory only** (T14): both under keys of their own, never the phone's storage, gone at sign-out.
- **Shops are never told** (T9): the server's rule; nothing here says it either.

Accepted: an app reopened within half a minute of its last read shows the kept list, and its rows with the next read.

**New words (D6):** « 1 nouvelle offre » and « 1 nouveau message » are F21's; « {count} nouvelles offres », « 1 offre modifiée », « {count} offres modifiées » and « {count} nouveaux messages » are the app's.

## 3. The code

- `src/api/shapes.ts`: `isIntentSummary` checks `news` when it's there; `isSeenMarked`.
- `src/api/news.ts`: `requestNews` (the fields the card shows, by name), `NewsKept` (by request, with the server's time of each) and `keepNews` (the latest stands); `markSeen`.
- `src/api/keys.ts`: `requestNews`, `seen`: in neither of the lists kept on the phone.
- `src/api/intents.ts`: `myIntentsQuery` keeps each request's news beside the list. `ownIntent` is unchanged.
- `src/requests/seen.ts`: `useSeen(intentId, shown)`, used by `CompareScreen`, `TheirOfferScreen` (`src/requests/CompareFlow.tsx`) and `BuyerThreadScreen` (`src/requests/ThreadFlow.tsx`).
- `src/api/focus.ts`: `useInFront`, whether the app is in front.
- `src/requests/newsWords.ts`: the rows' words, and what a screen reader hears.
- `src/screens/Searches.tsx`: the rows, and « 2 offres » only when it says more.
- The Lab: `B08-nouvelle-offre` (F21's case) and `B08-nouvelles-offres` (several of each, one changed).

## 4. Tests first

- `tests/api-shapes.test.ts`: the contract's examples with `news` pass, and `markIntentSeen`'s; a count of 0, a branch without a name or a malformed `news` refuses the answer.
- `tests/news-words.test.ts`: each row of the table above.
- `tests/request-news.test.tsx`, over the fake API:
  - the card's rows and what a screen reader hears; « 2 offres » gone when every offer is new; none on a request with nothing new;
  - none offline, and nothing of them in the phone's storage;
  - « Offres reçues » marks what it shows, once, and the row goes; the message's row stays;
  - an offer's page marks its version; the same page read again at a new version, or opened again, marks that one;
  - none of the three pages marks what it holds and doesn't draw: the request being read, or not read;
  - a conversation marks the shop's newest message, not the buyer's own nor one Studio hid, and a reply that comes while it's open;
  - a mark refused, or lost, shows nothing and is sent again at the next read, only what it named; none sent offline;
  - past 100 offers, the rest at the next read;
  - an offer that came since the list, said by a mark's answer: never beside « Aucune offre »;
  - a list asked before the mark and answered after it doesn't bring the row back;
  - a page under another, or with the app in the background, marks nothing until it's in front again;
  - signed out while the list or a mark is out, its answer puts nothing back.
- `tests/api-cache.test.ts`: neither key is kept on the phone.

The server's own tests hold the rest (above the budget, another's request, shops never told).

## 5. After the review

A fresh subagent read the slice: two must-fix, three should-fix, four nits. Fixed, each with its test: a conversation named the shop's message while its request was still being read, or couldn't be, so nothing was on screen; a lint error on a memo, gone with the hook's own effect event; a list answered after sign-out put news back in memory; « Aucune offre pour le moment » could sit above « 1 nouvelle offre »; the tests now hold what each page draws, the failed mark's own part, the 100, the version read again and the app in the background; a screen reader hears commas, not the middle dot. Left as it is: a message told, then hidden by Studio, names the one before it once more, which the server ignores.
