# Stage 0, slice 9 (app): the app's shell

Branch `app/st0-shell`, from `main` at `be482d2` (slice 12, handoffs 0 and 1 in `design/reference/`). Lane: app. Written on 8 December 2026 by the app thread.

## Goal

`docs/plans/stage-0.md`, slice 9: the Expo app on `main`, with the four tabs' honest empty states, Espace Pro's switch in Moi, B01 and B02, the Lab, and the Expo Go check (T61). `docs/MILESTONES.md`, Stage 0, "The app". ADR-028's last point: the app's lint forbids copy written straight into components.

The stage plan says "B01 and B02 built from spec". Handoff 1 has since drawn them (F01 to F09), so this slice builds them from those frames, and Accueil's Stage 0 state from F19 (B04 / Peu d'offres).

Sources: spec §22 (states), §32 (sign-in), §18 (Espace Pro); ux §01 (navigation, modes), §02, §03 (components), §04 (B01, B02), §24, §25; `docs/TECH-DESIGN.md` sections 2 (building without a Mac, the Lab), 3, 4 (secure storage), 9; journal 0.2, "Building without a Mac" (the app contract with the `app` workflow); the contract (`packages/contracts`, ADR-031): `requestSignInCode` (`POST /v1/auth/code`), `verifySignInCode` (`POST /v1/auth/verify`), `signOut`. Frames: `design/reference/screens/B01-*.png`, `B02-*.png`, `B04-peu-d-offres.png`; sheets: `design/reference/components/components-02a…02c`, `10a`, `10b`, `11`, `12`.

## Versions, read from the installed packages on 8 December 2026

- Expo SDK 58: `expo` 58.1.1, `expo-router` 58.0.34, React Native 0.88.1, React 19.3.0, as slice 7's check branch proved on the `app` workflow. Every module with native code is the version `expo/bundledNativeModules.json` names for SDK 58: `expo-constants`, `expo-crypto`, `expo-font`, `expo-linking`, `expo-secure-store`, `expo-status-bar`, `expo-updates`, `react-native-safe-area-context` 5.11.1, `react-native-screens` 4.30.1, `react-native-svg` 15.16.0, `@react-native-async-storage/async-storage` 2.2.0.
- Expo Router 58's `Tabs` passes a custom tab bar `state`, `descriptors`, `emitter`, `navigateToTab` and `insets` (its own types; `src/ui/TabBar.tsx`).
- `@expo-google-fonts/source-sans-3` 0.4.2 (OFL-1.1), loaded with `expo-font` before the first screen.
- Tests: `jest-expo` 58.0.16, Jest 30.5.2, `@testing-library/react-native` 14.1.1, whose `render`, `renderHook` and `fireEvent` are async, on `test-renderer` 1.3.2 (1.3.3 was a day old, under pnpm's release-age rule). Expo Router's own `expo-router/testing-library` for the routes.

## How it's built

- **Routes** (`apps/mobile/app/`): `index.tsx` (launch: a signed-in buyer to Accueil, a guest to Bienvenue), `connexion/` (B02, and B02 / Numéro perdu), `(acheteur)/` (the four tabs: Accueil, Recherches, Bons plans, Moi), `pro/` (Espace Pro's five tabs, open only to a signed-in account; "Revenir à mes achats" returns to Moi), `lab/` (the list, and each state at `monbro://lab/<id>` inside the element `lab-ready-<id>`).
- **Sign-in** (`src/signin/`): a pure reducer (`machine.ts`), the controller (`useSignIn.ts`) calling the API through the contract's types (`src/session/api.ts`), and the resend wait from the answer's `server_time` (`clock.ts`; T1, T21). A verification left halfway stays in secure storage until its code expires and resumes as B02 / Vérification interrompue. The session's tokens, the installation id and the pending verification live in `expo-secure-store` only (TECH-DESIGN section 4); the stored session keeps the number's last two digits; nothing logs a body, a number, a code or a token (T13).
- **Copy**: `strings/buyer.json` (tu), `pro.json` (vous), `shared.json`, through `src/copy/index.ts`'s typed `tb`, `tp`, `ts`; the copy lint reads all three, and `monbro/no-inline-copy` covers `apps/mobile/**/*.tsx`. React's hook rules now cover `apps/mobile` in `eslint.config.js`.
- **Components** (`src/ui/`), from handoff 0's sheets and handoff 1's frames: `Button` (primary, secondary, text; pressed ring and underline; disabled dashed; busy), `Card`, `StatusCard`, `Notice`, `Screen` (top bar, scroll, action dock, safe areas), `PhoneField`, `CodeField`, `TabBar`, `Txt` (tabular figures), `Icon` (the delivery's outline paths), `Wordmark` (the brand file's SVG, generated into `brand.generated.ts` by `scripts/brand.mts`). Tokens from `@monbro/design-tokens`.
- **The site's pages**: "Conditions et confidentialité", "Besoin d’aide ?" and "Contacter l’assistance" open `/conditions` and `/aide` on the public site (FQ28's default places) in the phone's browser, at `EXPO_PUBLIC_MONBRO_SITE_URL` or `dev`'s site (`src/session/site.ts`).
- **The Lab** (`src/lab/`): `states.json` lists 23 states (with their frame or sheet where one exists) and `registry.tsx` renders each from `fixtures/lab.ts`; `scripts/lab-states.mts` prints the list for the `app` workflow. The Lab is on in every build that doesn't set `EXPO_PUBLIC_MONBRO_ENV=prod`; slice 10's `app-release` sets it and checks a production build holds no Lab and no fixtures (TECH-DESIGN sections 2 and 10).
- **`pnpm test:app`** (`scripts/test-app.mts`, `ci`'s `app` step): Jest, then `expo export` for Android and iOS into a folder thrown away after, then the Expo Go check. The app has no `test` script, so `ci`'s `unit` step doesn't run Jest a second time.
- **The Expo Go check** (`scripts/expo-go-check.mts`; T61): walks every package the app reaches; one with native code must be a module Expo Go bundles for SDK 58, at that version; `expo` must be SDK 58; app.json's config plugins must be those modules' own; no native project is kept in the repository.

## What was decided here (the PR flags each)

- **Nothing that leads nowhere.** Actions for features not built yet are left out of B04 and the empty tabs rather than shown as dead ends; "Commencer la récupération" stays disabled with its reason beside it, since recovery has no route in Stage 0's contract.
- **New copy**, where the frames show none: the number's hint and its refusals (invalid, offline, too many tries, unavailable), the guest's greeting, Recherches' and Espace Pro's empty states, Moi in Stage 0, the Lab's own lines.
- **Not shipped:** the frames' annotations ("Retour Android", "Numéro fictif pour cette maquette").
- **The code's cells show the digits typed**, so a buyer can check them against the SMS.
- **Moi in Stage 0** is the account's number by its last two digits, the way into Espace Pro (ux §01) and signing out; B29's full profile (F16) comes with its stages.

## States snapshotted (the Lab, at 390 and 320 points and 200 % text)

| Lab state | Reference beside it | Inventory status after this slice |
|---|---|---|
| `B01-nouvel-invite`, `B01-invite-de-retour`, `B01-lien-conserve` | `screens/B01-*.png` (F01 to F03) | built |
| `B02-numero`, `B02-code`, `B02-code-invalide`, `B02-renvoi-en-attente`, `B02-numero-perdu`, `B02-verification-interrompue` | `screens/B02-*.png` (F04 to F09) | built |
| `B04-peu-d-offres` | `screens/B04-peu-d-offres.png` (F19) | built |
| `B08-aucune-recherche`, `B15-aucun-plan-dans-tes-zones`, `B29-moi`, `B29-moi-invite`, `M04-rien-a-traiter`, `M05-aucune-demande`, `M06-aucune-offre`, `M16-aucune-vente`, `M20-aucune-boutique` | none | built from components (seven new rows: spec §22's first-use empties) |
| `components-boutons`, `components-champs`, `components-navigation`, `components-retours` | `components/components-02a…`, `10b`, `11`, `12` | the Lab's own sheet, for comparing the components |

## Tests

102 Jest tests in `apps/mobile/tests/`: `fields`, `clock` (a phone hours off sees the server's wait), `machine` (B02's steps), `signin` (the calls and their bodies, secure storage, the server's wait, a wrong code, offline, too many tries, an answer that isn't JSON, a resumed verification; nothing secret reaches the console), `routes` (launch as guest or signed in, browsing remembered, Espace Pro sends a guest to sign in, Moi to Espace Pro and back, signing out, a Lab link, the site's pages), `screens` (every Lab state renders with every placeholder filled and every control named; the code screens show two digits of the number only), `copy`, `brand`, `lab` (the list and the registry in step, the workflow's rules, `lab:states`'s output), `expo-go-check`.

## Not verified in this slice

- Sign-in against `dev`: the API isn't deployed until slice 8c; the tests use the contract's shapes.
- Feel, speed on a 2 GB phone, TalkBack and VoiceOver: SP2 (slice 11) and the founder's phone.
- iOS rendering: the `app` workflow shoots Android only; the founder opens the Expo Go preview on his iPhone.

## For the next handoff (Stage 1's, from the app lane)

The nine states built from components above, and B01 / Invité de retour without B03's choices line.
