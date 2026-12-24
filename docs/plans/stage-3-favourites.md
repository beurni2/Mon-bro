# Stage 3, api slice 8: Favoris

`api/st3-favourites`, under `docs/plans/stage-3-api.md` section 10 (approved with PR #326) and the contract of `docs/plans/stage-3-contract.md`. Its sources: spec §20, §28; ux §15 (B26); T1, T2, T6 to T9, T16, T17, T24, T54, T64, T66; ADR-071; A12.

It builds the contract's three operations, `listMyFavourites`, `saveFavourite` and `removeFavourite` (`services/api/src/favourites.ts`). No job, no event, no log line says what a buyer keeps.

## 1. What a favourite is

- **A pack of Le Prix du Jour or a shop, once per buyer.** It holds nothing and asks no shop (A12). No shop and no Studio page reads who keeps it, or how many do.
- **Read as it is now** (T1): a pack with its lowest price that counts in Mes zones, how many shops there have one and until when; or none; or no longer followed. A shop as its public page names it, with its standing. Both by the rules the comparison and the storefront use (`./authz/prices.ts`, `app.branch_published`), so a favourite and the page it opens never disagree.
- **A shop whose page is no longer published leaves the list** and comes back with it (T7, T16): its name isn't anyone's to read. A closed or suspended one keeps its page, so it stays, `closed`.
- **A pack Studio merged** reads as the one kept (`app.variant_now`), once, at the last time either was kept. Removing it removes both, so the other doesn't come back.

## 2. Saving and removing

- **Keeping one already kept answers it,** as it was kept, whatever the key (T54). A pack kept that Studio no longer follows too: the buyer still has it.
- **A new one** needs a pack Le Prix du Jour compares (`NOT_FOLLOWED` otherwise) or a published page (`NOT_FOUND` naming `public_id`, as for one that isn't there).
- **The same key and body again** answer what they answered first (T54), the favourite removed since included; keeping it again takes a new key. A shop whose page guests no longer read is `NOT_FOUND` even then (T7).
- **Removing one** already removed, or another buyer's, is `NOT_FOUND` alike (T7).
- **No limit on their number:** each names a pack or a shop once, so the catalog bounds them, and the list is paged.

## 3. The table (`0054_favourites.sql`)

`app.favourite`: its buyer, its pack or its branch (one of the two), when it was kept. Unique by buyer and pack, and by buyer and branch. Never changed, only deleted.

## 4. Locks (ADR-071)

The account alone, T24's own lock, so two saves at once keep one, and a save and a removal come one after the other. ADR-071 counts on a favourite's insert alone, since no other command waits for its row; the account is taken because a pack Studio merged may be kept under its other id, which no unique key sees.

## 5. Tests

- `tests/src/requests/favourites.test.ts`: each path through the API, a price's 24 hours on a fake clock, two saves at once on real connections, a merge, a shop that closes, one whose page is no longer published.
- `tests/src/db/favourites.test.ts`: what the database refuses, whoever writes.
- The privacy matrix plays the three operations for every role.
