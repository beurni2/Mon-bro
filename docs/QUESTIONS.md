# Open questions for the founder

Each question has a default. Claude Code builds on the default until the founder answers, then records the answer here and in `docs/DECISIONS.md`.

Add new questions at the end, each with a default and the stage that needs the answer. The questions are numbered FQ1 onwards, because the sources already use A01 to A14, P01 to P07, F01 to F16 and the screen ids.

**The spec's own defaults.** Where the build spec writes "proposed default", "build default" or "test default", that value is in force until the founder changes it (spec §1). For example:
- the creator counts as a buying plan's first interested buyer (spec §7; P01);
- closing a buying plan stops new joins and new proposals (spec §7);
- a plan's core product and desired price lock once outside interest or a proposal arrives (spec §29).

FQ25 gathers the operating values that need calibrating before the pilot.

## Decided

- **FQ1. The stack.**
    - Decided by the founder on 2 December 2026 ("The spec's stack"): an Expo React Native app for Android and iOS with Espace Pro inside it, Next.js for Studio and the public pages, a Fastify API and worker, and PostgreSQL (spec §25, §40).
    - The spec calls these "replaceable implementation choices", and asks the founder to commit before engineering does. This is that commitment (ADR-001).
- **FQ2. Where the servers live.**
    - Decided by the founder on 2 December 2026 ("Fly.io + Supabase"): Fly.io for the API, the worker and the web apps, and Supabase for Postgres and file storage, in Paris (Fly `cdg`, Supabase `eu-west-3`), for `dev` now and for `prod` at Gate D (ADR-003).
    - Hosting outside Burkina Faso is cross-border processing of personal data: counsel checks it before production (spec §32; FQ22).
    - A Supabase project can't move region, only be recreated.
- **FQ3. The brand.**
    - Decided by the founder on 2 December 2026, by sending his V1 handoff, and renewed when he renamed the product, from Faso Bro to Allo Bro on 3 December 2026 and to Mon Bro on 5 December, sending the handoff again under each name: the brand guide V1 and its files (outlined logos, app icons for iOS, Android and the web, tokens, share templates) are the brand, as delivered (`docs/reference/v1-handoff/`, copied in `design/reference/brand/`).
    - Claude Design uses the brand as it is, and doesn't make another (ADR-006).
- **FQ4. How many lanes.**
    - Decided by the founder on 2 December 2026 ("Three lanes"): an api thread, an app thread and a web thread, plus the project's coordinator.
    - The api thread starts alone. The web thread starts when the contract and its mock are on `main`, and the app thread once the `app` workflow has run green (ADR-014).
- **FQ5. How the founder sees the app.**
    - Decided by the founder on 2 December 2026 ("i want to use expo go for this"): he previews each branch in Expo Go, through EAS Updates that CI publishes.
    - Expo Go can't do push notifications (since SDK 53), the app's own icon and name, links that open the app, or testers outside the founder's Expo organization (since 12 May 2026). So the app switches to store builds in Stage 5, before Gate C's pilot rehearsal (ADR-007).
    - He has an Apple Developer account, so iOS builds are uploaded to App Store Connect from Stage 0. His builds don't reach TestFlight yet (FQ26).
- **FQ6. Who designs.**
    - Decided: the founder's standing rule, as in Tadayo and Yuvli. Claude Design does the UI and UX design, from his brand and the UI/UX specification. Claude Code implements and never designs, and no stock or generated imagery enters the product (ADR-006, T50).

- **FQ16. The bundle id and the Android package.**
    - Decided by the founder on 6 December 2026, in the api thread ("yes it is the bundle id i want"), answering his guide's question, which proposed `com.monbro.app` for iOS and Android: `com.monbro.app` is the iOS bundle id and the Android package (ADR-027).
    - Both are permanent once the app is published.
    - The founder registers the bundle id and creates the app record "Mon Bro" in App Store Connect before the first upload (`docs/plans/stage-0.md`, section 5, item 6).
    - Needed by: Stage 0's App Store Connect upload.

## Open

- **FQ7. The count on a Plan d'offre.**
    - The sources disagree for a deposit campaign:
        - "paiements confirmés": the B16 render and ux §11's text ("show '17/30 paiements confirmés'"), and ux §10 ("The count on an offering plan measures confirmed payments");
        - "acomptes confirmés": the Home and B15 renders, spec §3 ("24/30 confirmed deposits") and the offering plan's share template.
    - **Default:** "paiements confirmés" on every Plan d'offre, whatever its payment model. It's the UI/UX spec's explicit text, which governs copy (ADR-017), and it's true of deposits and prepayments alike.
    - The other reading would say "acomptes confirmés" for deposit campaigns and "paiements confirmés" for full prepayment.
    - Needed by: Stage 6.
- **FQ8. Founder Studio's menu.**
    - ux §01 lists Studio's destinations as Marchés, Catalogue, Boutiques, Demandes et offres, Finances, Litiges, Paramètres. The S10 render's rail has Vue d'ensemble, Marchés, Catalogue, Plans d'offre, Paiements, Remboursements, Règlements, Litiges. Spec §19 organizes the work as seven queues.
    - **Default:** ux §01's list, with each queue of spec §19 and each screen S01 to S14 placed under it. Handoff 0 asks Claude Design to propose the rail within ux §01 and §19.
    - Needed by: Stage 1.
- **FQ9. Sunshine outside Plans d'offre.**
    - The brand guide gives sunshine to "Collective offers" (brand p3), and the UI/UX spec to "Campaign highlights and provisional pricing" (ux §02). Its token picture labels sunshine "Plan d'offre" and pale coral "Plan d'achat".
    - The renders also use sunshine for:
        - a price range (B11);
        - a buyer's desired price (B33);
        - a notice (B34);
        - a refund (B21);
        - a status badge (S10);
        - a selected chip (B35).
    - **Default:** the token semantics. Sunshine marks only Plans d'offre and provisional prices, and pale coral buyer-authored plans and interest. Handoff 0 asks Claude Design for one treatment of notices and money statuses with the existing tokens.
    - Needed by: handoff 0's design PR.
- **FQ10. Pro, the merchants' subscription.**
    - Spec §35 proposes trying an optional Pro at 2 500 to 5 000 F CFA a month after merchants see value, with limits and pricing for the founder to approve. M22 shows entitlements and billing. Neither spec says how a merchant pays for Pro.
    - **Default:** no paid Pro in the pilot. The founder grants entitlements in Studio (S13), M22 shows them, and no subscription payment is built.
    - Needed by: Stage 8.
- **FQ11. The SMS provider for sign-in codes.**
    - Sign-in sends a one-time code to a phone number (spec §2, §32). A provider sees the phone numbers and the codes, so it needs the founder's approval (T63).
    - **Default:** none yet.
        - `dev` uses listed test numbers whose codes come from a secret; a `prod` configuration refuses them.
        - The founder's own phone can sign in to `dev` only through a test number, until he approves a provider. Claude Code then compares providers that deliver to Burkina Faso's +226 numbers, for price and delivery, in a short report.
    - Needed by: Stage 5 for real testers; Gate D for the pilot.
- **FQ12. The push providers.**
    - From Stage 5: FCM for Android and APNs for iOS, sent directly by the worker, without Expo's push service.
    - Google and Apple see the device tokens and each notification's text, which never holds a budget, a code or a phone number (T13, T46).
    - **Default:** both, once approved. Until then, the in-app history is the only channel.
    - Needed by: Stage 5.
- **FQ13. Crash and error reporting.**
    - **Default:** first-party only: the server's logs, which hold no personal data, and the app's crash counts sent to the API. No third-party crash or analytics SDK (ADR-022).
    - Needed by: Stage 8.
- **FQ14. AI extraction and voice search.**
    - The spec allows optional AI extraction from a photo or voice, always with a manual path (spec §4, §25). Voice input needs either a native speech module, which Expo Go doesn't have, or a speech service, which sees recordings.
    - **Default:** both off. Requests are typed, with an optional reference photo.
    - Needed by: Stage 5 at the earliest.
- **FQ15. The domain.**
    - The public pages, links that open the app, and the API's and Studio's hosts need one.
    - **Default:** Fly's own `*.fly.dev` hosts until the founder registers a domain of his choice. It must exist before Stage 5's app links, and its name shows in every shared link.
    - Needed by: Stage 5.
- **FQ17. The oldest phones the app supports.**
    - **Default:** what the pinned Expo SDK supports. For SDK 58, that's Android 7 and later and iOS 16.4 and later.
    - Before the pilot, the founder or the field team checks that the target merchants' and shoppers' phones qualify (spike SP2 measures a 2 GB Android).
    - Needed by: Stage 0.
- **FQ18. Dark mode.**
    - The brand and the specs define one light palette.
    - **Default:** light only: the app and the web apps ignore the system's dark setting.
    - Needed by: Stage 0.
- **FQ19. Product photographs in fixtures.**
    - The renders' fan photograph is a real brand's product picture (ux §29), and Mon Bro's photos must come from shops (ux §03; T50).
    - **Default:** fixtures, snapshots and Claude Design's frames use the labelled missing-photo state. The founder can supply his own photographs of products, with the rights to use them, for the Lab and demos.
    - Needed by: Stage 1.
- **FQ20. The pilot's zones and catalog.**
    - The spec's milestone 0 is the founder's field work (spec §34): choosing the test zones, recruiting branches, inspecting stock, seeding only products that merchants can reconfirm, and naming who owns the evidence.
    - **Default:** `dev` uses the specs' illustrative Ouagadougou zones (Gounghin, Pissy, Patte d'Oie, Ouaga 2000) and products as fixtures only. The real zones, branches and catalog come from the founder before Stage 8.
    - Needed by: Stage 8.
- **FQ21. The payment partner.**
    - A launch dependency (spec §15, §40): no provider or network is selected. The partner must be an authorized entity for Burkina Faso, with:
        - protected collections, and full and partial returns;
        - conditional settlement and statements;
        - written terms, sandbox scenarios, and a controlled live debit, refund, partial refund and settlement.
    - **Default:** the simulated partner in `dev`, and paid joins off everywhere else (T44, ADR-009). Claude Code can help the founder with the technical due diligence when he has candidates.
    - Needed by: Stage 8 for the adapter; Gate E for the pilot.
- **FQ22. Counsel's review.**
    - Before production and the pilot, local counsel reviews:
        - Burkina Faso's personal-data law (Law 037-2026/ALP) and its regulator (Organic Law 038-2026/ALP);
        - cross-border processing (the servers are in Paris), rights requests and retention;
        - buyer eligibility and age, consumer remedies, the no-show policy and refund timelines;
        - the terms and privacy notices;
        - which merchant documents are required (spec §18, §32, §40).
    - **Default:** no `prod` data and no pilot before that review; the legal pages stay without their texts until counsel's.
    - Needed by: Gate D.
- **FQ23. Exceptional manual release of money.**
    - Spec §19 requires an independent approver for an exceptional manual money release. In a solo-founder pilot, that's an agreed partner operator, or the release stays disabled and goes to the provider.
    - **Default:** disabled; exceptions go to the partner (T43). Routine rule-based refunds run automatically.
    - Needed by: Gate E.
- **FQ24. Google Play Console.**
    - Internal testing on Google Play needs a Play Console developer account.
    - **Default:** Android test builds are APKs attached to the `app-release` run, which the founder installs directly, until he has the account.
    - Needed by: Stage 5.
- **FQ25. The operating values to calibrate.**
    - Spec §40's defaults, kept and snapshotted per transaction until the founder and the pilot merchants calibrate them with real shops and networks:
        - seven-day requests, 24-hour quotes;
        - five-minute holds, a ten-minute verification window, cancellation at the close;
        - a 24-hour ordinary pickup, a 24-hour inquiry window;
        - a seven-day share-attribution window (spec §39);
        - deposits of 20 to 30% under the hard cap.
    - **Default:** the spec's values.
    - Needed by: Gate D.
- **FQ26. TestFlight builds that never appear.**
    - The founder reports that on his Apple account an upload succeeds but the build never shows in TestFlight.
    - **Default:** until it's fixed, `app-release` only uploads to App Store Connect, then reads the build's processing state through App Store Connect's API and prints Apple's reason if Apple holds the build. Nothing before Stage 5 needs TestFlight.
    - Apple usually emails the account holder the reason, as an "ITMS" code.
    - Apple's developer forums show two faults on Apple's side that match his report (read on 2 December 2026):
        - uploads that succeed but never appear, not even as "Processing", with no email (https://developer.apple.com/forums/thread/799015);
        - through 2026, builds that process but can't reach testers, where App Store Connect answers `ENTITY_UNPROCESSABLE.BETA_CONTRACT_MISSING` (HTTP 422) although every agreement is active. Apple's staff ask for a TestFlight report in Feedback Assistant (https://developer.apple.com/forums/thread/826046).
    - `app-release` prints whichever state or error it meets, so the founder can quote it in his report to Apple.
    - Needed by: Stage 5.
