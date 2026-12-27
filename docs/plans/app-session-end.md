# App lane: when a signed-in session ends, its pages close

Branch `app/st6-sign-out`, written on 27 December 2026. A repair in the app alone, before Stage 6's pages: no new screen, word or state.

**Sources:** T13, T14 (what's private stays with its person), T19 (a sign-in comes back to where it was asked), T21, T54; `docs/TECH-DESIGN.md` section 4 (« Sign-out and account switch clear the cache and drafts that belong to the account »); ux §01 (« Back, resume and account gates »).

## The rule

A signed-in session ends in two ways: the person signs out from Moi, or the server ends it. Either way, everything that belongs to that person leaves the screen with it: the page they were on, the pages under it, and the pages open in the other tabs.

## What changes

- **The pages close** (`apps/mobile/src/nav/Pages.tsx`): the app's stack is taken down in the same render that says the session is over, before anything of it is deleted from the phone, and opens again once nothing is left. Each tab is back on its first page.
- **Where the app opens again** (`src/nav/reopen.ts`):
    - from a tab: the same tab, as a guest sees it. Signing out from Moi shows Moi, as before;
    - from a page anyone may see (Le Prix du Jour, a pack's page, a shop's, Trouve-moi ça): that page, with Accueil beneath;
    - from a page that leads to one of those (a pack's alert, the review of its price, a product proposed for Le Prix du Jour): the page it was opened from;
    - from any other page: the sign-in, over its tab, as Espace Pro already did. Signing in comes back to that tab, or to Espace Pro (T19).
- **Nothing more is kept for a session that's over** (`src/session/over.ts`): a page that closes with words typed doesn't keep them as a draft again, and an answer that comes later is given to no page (`src/api/client.ts` `api`), so it opens nothing and writes nothing. A photo or a document picked meanwhile is deleted at once (`src/pro/picked.ts`, T14).
- **Nothing a page began goes on after it** (`src/api/client.ts` `apiFor`, `src/api/DataProvider.tsx`): each signed-in session's pages have a client of their own, which sends nothing once that session is over, whoever has signed in since.
- **A publication answered late** (`src/requests/PublishFlow.tsx`), in the same session: once the buyer has left Trouve-moi ça, the request shows in Recherches and nothing opens over what they're doing. One step back in the same search, they still read « Recherche publiée ». Either way its draft goes, unless it changed since it was sent. On Trouve-moi ça's first page, where another search may be starting, nothing opens and nothing changes.

## What it doesn't change

- A guest's own words typed before signing in go into the account as they did (`settleGuestDraft`).
- A guest who follows a link to one of an account's pages: that page's own words, as today.
- Which refusals end a session (`src/api/session.ts`).

## Tests first

`tests/leaving.test.tsx`, over the app's own tree, with a server that answers 401 without a live session and 404 for another person's request: signed out and ended by the server, a page behind another tab and on the screen, the next account's own Recherches, Espace Pro, a pack's page; the words typed in Trouve-moi ça; a publication and a suggestion answered, or not, after the person left; and where each page opens again.

## After the independent review

One fresh review of the first version, with 17 deliberate faults: no must-fix, and five points, all fixed with a test that fails without them.

- The test on the words typed in Trouve-moi ça passed without its guard: it now opens the page as a buyer does, and looks at the memory as well as at the phone.
- A file picked as the session ends was left in the app's cache until the next launch.
- Two cases of a late publication: another search started since, and the draft changed one step back.
- Three pages opened again in the wrong place (`/proposer-un-produit`, `/reserver`, `/mes-zones`).
- A request sent while signing out, before the tokens are gone, is dropped with the session's others (`sessionOver`, then `sessionGone`).

The faults no test noticed now have one: signing in again from the sign-in asked for comes back to the tab; a session begun by signing in ends like one found at launch; the page on the screen isn't drawn once more for a guest.

## After the privacy review

A second fresh reviewer looked only at privacy and security (`docs/GITHUB.md`, step 3), with 14 deliberate faults: no must-fix, and three points.

- What takes several requests (a photo, then the offer that names it) went on after its session: fixed by `apiFor`, with a test for the next person and for the same one.
- The pages closed after the phone's copy was deleted, so a form's last keep could still write: they now close first. If the phone refuses the deletion, the app opens again all the same.
- A navigation asked for in the same instant could open its address for a guest, with none of its words: with the pages closed first, no page is left to ask for one.

Its faults that no test noticed each have one now (`tests/leaving.test.tsx`): two answers that find the session over at once, tokens renewed after another sign-in, a sign-out offline, a guest's own requests answered, and the drafts forgotten either way. Ten faults planted again: each noticed.

Seen and left: after the app was opened by a link, the router keeps that link's address in memory, never drawn, until the app is closed; two sign-outs in a row without a network leave only the second to be told to the server.
