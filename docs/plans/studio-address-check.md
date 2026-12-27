# Studio's check of one address (S03, `web/st6-address-check`)

Written on 27 December 2026 by the web lane. Sources: spec §2, §18, §19, §26; studio §7.2, §7.3; T1, T6, T7, T13, T14, T54, T65; FQ146, whose answer the founder gave: an address a shop adds after its file was sent is checked before it sells. The server's rule is in `docs/plans/stage-4-branch-check.md`.

## What Studio gets

- **« Nouvelles adresses »** (`/boutiques/adresses`), beside « Boutiques »: the addresses that wait, the oldest first, with their shop and when they were sent. The other states come by the filter.
- **One address** (`/boutiques/adresses/<id>`): its shop and where the shop's file stands, the address, its photos and documents, the history, and three answers: ask for information, approve, refuse. They are the shop's file's own forms (`apps/studio/app/(studio)/boutiques/[id]/flow.tsx`), told which of the two they judge.
- **The shop's page:** an address with its own check says where it stands, with the way to it. The file's evidence, what its decision covers and its count leave that address out.

## What each answer says before it's sent

| Answer | The shop is let in | Its file waits | It was refused |
|---|---|---|---|
| Approve | The address's page opens; requests come if the shop's activities allow them | Nothing changes for buyers yet | Nothing changes for buyers |
| Refuse | Buyers never see it; the shop may add the address again | the same | the same |

- Neither can be taken back in Studio.
- When a shop's file is approved, the addresses already approved by their own check open with it, and the check names them.

## What can be asked for again

The address, its zone, its hours, its photo and its document. The zone and the hours joined with the owner's page in the app (`web/st6-ask-zone`).

## Who

The administration answers and opens the documents; support reads; finance has neither page (spec §32).

## Tests

`src/branch-checks.test.ts`, `src/verification*.test.ts`; `e2e/branch-checks.spec.ts` (the list, the page, each answer, a change meanwhile, no answer, each role), `e2e/verification.spec.ts` and `e2e/shops.spec.ts` (the shop's file beside it).
