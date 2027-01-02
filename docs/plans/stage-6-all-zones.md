# As many zones as the buyer wants (ADR-113, FQ177)

Asked by the founder on 1 January 2027. Read as: buyers choosing their zones, in the app, signed in or not.

- **Found:** no limit of three anywhere. `dev` had four zones; Mes zones stopped at 50, a request's added zones at 50, a search in words at 50, the reads at 100.
- **Server and contract:** `MOST_ZONES` = 200 for Mes zones, a request's added zones, both guidances, and every read by zones. One migration widens `app.ai_session`'s two checks. 200 zones in a read's address come to 8,000 characters; `dev` answered one of that length with its own refusal, so the way there takes it.
- **App:** the zones' list (`src/screens/Places.tsx` `ZoneBoxes`) in B03's step 2, Mes préférences and a guest's zones: the count and « Tout sélectionner » over the list; the refusal over the button (`Action`'s `error`); long lists of names shortened (`src/prefs/words.ts` `zonesLine`). The zones added to a request are searched accents aside, like Mes zones.
- **Studio:** an account (S04) is read with as many zones as the contract allows.
- **Zones added to one search** (B07, B08, B11): past four, the fixed ones are one line, so the zones to add are in reach; no count and no « Tout sélectionner » there, since all of them is Mes zones' choice.
- **Every page that names the zones** (Recherches, Bons plans, Trouve-moi ça, Ma recherche, Moi) shortens them past four.
- **Not touched:** Espace Pro (a shop's address is in one zone), the public pages.
- **Tests:** `moi.test.tsx` « as many zones as the city has », `preferences.test.tsx`, `screens.test.tsx`, `prefs.test.ts`, `day-guide.test.tsx`; the contract's bounds; `ai-sessions.test.ts`, `requests.test.ts`, `daily-prices.test.ts`, `geography/seed.test.ts`.
- **After the merge:** `ops seed` on `dev` (the founder's yes: FQ177; the coordinator's claim), then `GET /v1/zones` answers 28.
