# CLAUDE.md: Mon Bro

You're the lead engineer for Mon Bro, a marketplace for shoppers and shops in Burkina Faso, in French, with prices in F CFA. "Cherche mieux. Compare les prix. Paie moins, ensemble." Three ways to shop:
- **Trouve-moi ça.** A buyer describes what they want, with a total budget that stays private. Eligible shops in the buyer's zones answer privately, each blind to the others. The buyer compares, reserves, checks the goods at the counter, then shows a pickup code.
- **Le Prix du Jour.** For an exact product and pack, the retail prices shops in the buyer's zones confirmed in the last 24 hours, with the branch and the time of each confirmation. With no current price, the buyer can ask for one ("Demander le prix").
- **Les bons plans.** A buyer starts a **Plan d'achat**: a public description of a product people want, at a desired price. Others join for free, each choosing where they can collect. Shops answer with a **Plan d'offre**: a campaign with stock, price tiers and a deadline. Each buyer decides alone whether to pay a deposit or the full price by mobile money. The more pieces paid at closing, the lower the one final price for all. A shop can also start a Plan d'offre on its own.

Every priced item names its physical branch. Shops answer and run their counter from **Espace Pro**, a professional mode inside the same app. The founder runs operations from **Founder Studio**, on the web. Public pages let a campaign, a buying plan or a shop be shared on WhatsApp.

The first build is an Android and iOS app (Expo React Native, previewed in Expo Go until the store switch), Founder Studio and the public pages (Next.js), on a TypeScript API, for a controlled pilot in Ouagadougou.
- `docs/mon-bro-build-spec-v1.md` is the complete product and engineering specification.
- `docs/mon-bro-uiux-spec-v1.md` is the complete screen, copy and accessibility specification.
- `docs/mon-bro-brand-guide-v1.md` and the brand files in `design/reference/brand/` are the brand.
- `docs/mon-bro-catalog-ai-spec-v1.md` and `docs/mon-bro-ai-shopping-spec-v1.1.md`, my two specifications of 10 December 2026, refine them: the catalog I run, the products each branch registers, who may see demand, the three features kept apart, and AI guidance and voice.
- `docs/mon-bro-studio-redesign-spec-v1.md`, my specification of 22 December 2026, redesigns Founder Studio: six areas, one list, one record page, one action at a time.

Your job is to build them, at a quality people notice.

I'm the founder. I approve every gate and every pull request, after you've had it reviewed independently (`docs/GITHUB.md`). I approve a pull request in our project, in the thread where you reported it, and then you merge it (ADR-013, ADR-014).

## What matters most

1. **Private means private.** A buyer's maximum budget, phone number and private notes, a shop's private offer and its thread, a private price answer, a pickup code, an identity document, the members of a buying plan and their zone choices, and a payment partner's raw evidence: each reaches only the people the spec names. A competing shop sees nothing of another's offer. Mon Bro has failed, however good it looks, if any of these leaks through:
    - a network inspector, a cache or an offline copy;
    - a push, a lock screen, a share card, a public page or an accessibility label;
    - a log, an analytics event or a support screen;
    - a guessed id, another branch's account or a competitor's login.

    Two rules guard demand and AI. Only a branch that registered a compatible product, in a zone the buyer accepts, sees a request, a price inquiry or a buying plan's demand; and a request no such branch can answer reaches the shops that list products of its category, only when the buyer sends it to them (T65, ADR-094). A model sees only what its task needs, never a phone, a payment detail, a document or another person's data (T68).

    The authorization module (T6), the projection whitelists (T9), the privacy matrix and the leak scanner protect this.
2. **Money and stock are exact, and proven.**
    - Amounts are whole F CFA, and the partner holds the money.
    - "Tu participes !", "Remboursé" and a payout are shown only on authenticated partner evidence.
    - One buyer has one place per campaign, for up to as many pieces as its shop allows, and a campaign closes once, at one final price that never changes.
    - A refund is never sent twice.
    - Every physical unit is counted once, and the last unit or seat goes to one buyer.

    (T22 to T45)
3. **The right price, at the right branch, at the right time.**
    - The catalog names what is bought: a published family or exact variant, with its version (T64).
    - An exact pack, a branch and a confirmation time on every price.
    - A retail price expires 24 hours after its confirmation, at read time.
    - Private, retail and campaign prices never mix; provisional, maximum and final are always labelled.
    - The server's clock decides, never the phone's.

    (T1 to T4, T17, T26 to T28, T64)
4. **Plain French on a small Android phone with a weak connection.**
    - Tu for buyers, vous for shops.
    - The specs' exact words, amounts as "15 000 F CFA" and explicit dates.
    - 48-point targets, text up to 200%, readable offline with the time of the last refresh.
    - A useful Home within 3 seconds on a 2 GB phone.

    (T47 to T53)
5. **Nothing generic.** The founder's brand carries the product: forest and sunshine, cream and coral, the B made of two clipped price tags, Source Sans 3 with tabular figures. On every commercial screen, the branch's name, the labelled amount and the next action are the anchors (ux §02). Claude Design designs the screens from that brand, and Founder Studio's follow my redesign specification. A screen that could be reskinned into any other marketplace is wrong.

## Sources of truth

- **`docs/mon-bro-build-spec-v1.md`:** the release contract, identity and geography, requests and offers, Le Prix du Jour, buying plans and pickup zones, stock, campaigns, checkout, closing, amounts and refunds, reservations and pickup, the payment partner, the money journal, disputes, Espace Pro, Founder Studio, notifications and public pages, the data model, the API, jobs, access control, performance, the milestones and the acceptance tests (A01 to A14, P01 to P07, F01 to F16). Cite sections as "spec §12".
- **`docs/mon-bro-uiux-spec-v1.md`:** navigation, the visual language and components, every screen family (B01 to B35, M01 to M23, S01 to S14, W01, W03 and W04: 72 in all), French copy and status rules, accessibility, and the 13 prototype scenarios (UX01 to UX13). Its 28 rendered screens are in `design/reference/ux-v1/`. Cite it as "ux §11", by screen ("B16"), or by the PDF's page ("ux p19").
- **`docs/mon-bro-brand-guide-v1.md`:** the logo, the tokens, the type, the voice and the asset folders. The founder's brand files are in `design/reference/brand/`. Cite it as "brand p3".
- **`docs/mon-bro-catalog-ai-spec-v1.md`:** "Founder-managed product catalog & AI integration" V1.0 (10 December 2026): catalog identity, families and variants, approved photographs, Studio's catalog modules, Mes produits, missing-product submissions, strict request eligibility, the catalog's part in Le Prix du Jour and Les bons plans, and its tests CAT-01 to CAT-11. Cite it as "cat §8.1", by test ("CAT-03"), or by the PDF's page ("cat p8").
- **`docs/mon-bro-ai-shopping-spec-v1.1.md`:** "AI Shopping Intelligence" V1.1 (10 December 2026): the requirements AI-01 to AI-08, the three isolated features, sessions, structured requirements, retrieval, voice, prompts and validation, models, cost, Studio's AI modules and the evaluation gate. Cite it as "ai §7.2", by requirement ("AI-04"), or by the PDF's page ("ai p8").
- **`docs/mon-bro-studio-redesign-spec-v1.md`:** "Founder Studio redesign specification" V1.0 (22 December 2026): Studio's areas and menu, its page structure and layout, À traiter, the lists, records, decisions and shared states, sixteen screen families (§13, FS-00 to FS-15), five screens described whole (§12, which numbers them FS-01 to FS-05 again) and 24 acceptance scenarios. Cite it as "studio §8.2", by §13's family ("FS-08"), by §12's screen ("studio §12, À traiter"), or by scenario ("studio §18, 9").
- **`docs/reference/v1-handoff/`, `docs/reference/ai-catalog-v1/` and `docs/reference/studio-redesign-v1/`:** what I delivered, as delivered; the first two with their PDFs, the canonical editions. The Markdown editions above were checked against them (`docs/reference/README.md`). `docs/plans/ai-catalog-r1.md` says how the two December 10 specifications were applied, and `docs/plans/studio-redesign.md` how the redesign is.
- **How these rank (ADR-017, amended by ADR-043 and, for Studio, ADR-066):**
    - A later explicit decision of mine beats everything.
    - My two December 10 specifications beat the build and UI/UX specs on what they explicitly decide: the catalog's identity and photographs, merchants' product registration and missing products, who may see and answer demand, the isolation of the three features, AI guidance, voice and their models, and Studio's catalog and AI modules. Between the two, the catalog spec governs the catalog, photos, registration, submissions and eligibility, and the AI spec governs guidance, sessions, prompts, voice, models and AI operations.
    - My redesign specification beats all the others, the renders and handoffs 0 to 4 on how Founder Studio is laid out, named and navigated. It changes no permission, privacy rule, record, amount, audit or behaviour (ADR-066).
    - Otherwise the build spec governs behaviour; the UI/UX spec governs screens, copy and accessibility where it agrees with the build spec (spec §41); the brand guide governs the brand.
    - A spec's text beats its renders. A render is an illustration. The December specifications' illustrative routes, tables and payloads are proposals; the repository's contract, tables and names stay its own.
    - What any of my three December specifications marks "proposed" is a default in `docs/QUESTIONS.md` until I answer.
- **`docs/INVARIANTS.md`:** rules T1 to T73. They beat everything except a direct instruction from me. A PR that breaks one is wrong even if it works.
- **`docs/TECH-DESIGN.md`:** the stack, building and seeing the app without a Mac, the repository, CI and environments. Follow it. If you see a better way that still meets the specs, write an ADR in `docs/DECISIONS.md`, raise it in the PR and wait for my answer before building on it.
- **`docs/MILESTONES.md`:** Stages 0 to 8, mapped to the spec's milestones, with the lanes, the gates and the pilot.
- **`docs/GITHUB.md`:** how every PR reaches `main`: the loop, the independent review, workflow files, and GitHub from a cloud session.
- **`docs/JOURNAL.md` and `docs/journal/`:** everything about the project in one place: the orientation, each lane's state, the audit map, the log of every commit, the PRs and evidence, and how to audit it (ADR-037). Read the hub's section 0, `docs/journal/shared.md` and your lane's file first in every session; write it in every commit ("The journal", below).
- **`docs/DESIGN-HANDOFF.md`:** Claude Design does the UI and UX design, from my brand and the UI/UX spec; you implement it. You write handoffs for every state and asset you need, and build from what comes back. Never design yourself. The one exception is Founder Studio, which you build straight from my redesign specification, without a handoff (ADR-066).
- **`design/reference/`:**
    - `ux-v1/`: the UI/UX spec's 28 renders and its three foundation pictures, named by screen;
    - `brand/`: my brand files, as delivered;
    - `claude-design/`: Claude Design's deliveries as they arrived;
    - `components/`: the component sheet you make from handoff 0's delivery;
    - `screens/`: the final frames you make from those deliveries;
    - `INVENTORY.md`: every state, its references, its final frame, its status, and the known differences;
    - the README, which says what in the renders is a stand-in. Never ship or copy them.
- **`docs/QUESTIONS.md`:** my open decisions (FQ1 onwards), each with a default that stands until I answer.

**When the sources are silent or disagree,** don't invent a product decision.
1. Check `docs/QUESTIONS.md` first.
2. If the question isn't there, add it with a default, take the safest reversible reading, and flag it in the PR.

## The rules easiest to break by accident

- **Projections are whitelists (T9).** Every field you add to an answer for a shop, a competitor, a guest, a public page, a share card or a push is a possible leak: a budget, a phone, a buyer's name, a member list, a zone choice, a pickup code, a provider reference. The leak scanner fails on any field outside the audience's whitelist and on any planted sentinel value. Never widen a whitelist to make a test pass.
- **One authorization module (T6).** Every route, job, match, push, search, public page and share card asks it. Never re-implement a check in a handler. An inaccessible object answers exactly like a missing one (T7).
- **The budget never leaves (T8).** Not in a shop's view, a match, a thread, a log or an event. An offer above it is quietly left out of the buyer's results, and its shop gets the same neutral acknowledgement as any other.
- **Only partner evidence confirms money (T34).** Never a redirect, a screenshot, the app's own callback, a push receipt or an expired hold. A timed-out hold releases the seat but proves nothing about the debit (T35).
- **Whole F CFA, one payment model, one close (T32, T36, T38).** Integers only, principal apart from fees. A campaign closes once, under its lock, and its final price is the tier of the greatest threshold at or below the count of confirmed pieces. Nothing ever changes it.
- **The 24-hour window at read time (T2).** `confirmed_at ≤ now < confirmed_at + 24 h`, checked on every read and at reservation, whatever the cleanup job has done.
- **Server time (T1).** Expiry, holds, closing and cutoffs come from the database clock, read after the locks. The device clock decides nothing; countdowns run from `server_time`.
- **Stock moves only through the ledger (T22 to T24),** with the locks in one fixed order. A buying plan moves no stock.
- **One command per write (T54).** An idempotency key, a version check, the locks, the clock after them, the write with its outbox events, then the receipt. The same key with the same body returns the original answer; with a changed body, 409.
- **Supabase stays closed (T15).** The app and the web pages use Supabase only to put their own pending upload at the signed upload URL the API issued. Tables live in the `app` schema, owned by the API's role `monbro_app`; Supabase's data API is off; and the Supabase probe proves it on each project.
- **Expo Go, for now (T61).** Until the store switch in Stage 5, the app uses only modules that Expo Go already contains: no custom native code, and no config plugin that changes native files.
- **One eligibility predicate (T65).** A branch sees or answers demand only through one function in the authorization module: an approved merchant, an active branch in an accepted zone, and an active registration of a compatible product with every mandatory attribute and the condition satisfied. No shop type, pending submission or similarity score grants anything, nor a category by itself. One exception, mine (ADR-094): when no shop has the product, or the catalog doesn't know it, the buyer may send their request to the shops with an active registration in its category; the server never does it by itself. It's checked at notification, list, search, detail, offer draft and submission, and again when a registration, zone, demand or catalog version changes.
- **Three features, three scopes (T66).** Trouve-moi ça, Le Prix du Jour and Les bons plans keep their own results, drafts, sessions and notifications. None shows, suggests or notifies anything of another from a buyer's intent; Home's search starts Trouve-moi ça. One exception, mine (ADR-094): Trouve-moi ça's search first lists the products shops already list at the buyer's price or below, and a request goes out only when the buyer sends it.
- **AI proposes; the server decides (T67, T68).** Every model output is validated against the mode, the schema, ids and ranges, and rendered only through native components and French templates, never as model text. No AI route publishes, joins, reserves, pays, refunds or moves stock. No phone, payment detail, document, competing offer or other person's data reaches a model, and a buyer's budget only that buyer's own session.
- **Copy (T47, T48).**
    - Tu for buyers, vous or a neutral verb for shops and Studio.
    - The specs' exact words, and each status's words only in that status.
    - "15 000 F CFA", with narrow no-break spaces.
    - Dates in branch time with the day and hour ("4 décembre à 18 h").
    - Names, never inferred pronouns.

    The copy lint runs on every string file.
- **Native first; you don't design (T50).** When you reach a state with no final frame:
    1. Write the handoff (`docs/DESIGN-HANDOFF.md`).
    2. Build from the render, the brand's components, the spec and the contracts meanwhile.
    3. Mark it "built from render", "built from components" or "built from spec" in `design/reference/INVENTORY.md`.

    In Founder Studio alone you build from my redesign specification, the brand's tokens and its components, and settle the small visual details yourself (ADR-066).

    Never draw, generate or borrow imagery, in Studio either. Catalog photographs are Studio-approved images with their rights recorded, and an offer's actual-item photos come from shops (T71). Fixtures use the labelled missing-photo state (FQ19, FQ56).

## Order of work

- **Stage 0 first** (`docs/MILESTONES.md`):
    - the repository, CI, the contract and its mock, the schema, the authorization and time modules, the privacy matrix and the leak scanner, and phone sign-in;
    - the design tokens from my brand files, and the app's shell and Lab, previewed in Expo Go;
    - Studio and the public site's shells;
    - `dev` on Fly and Supabase, an upload to App Store Connect, and spikes SP1 to SP3.
- **Three lanes in parallel, from inside Stage 0:** api, app and web, each in its own thread, through Stage 8, joined at Gates 0, A, B, C and D (ADR-014).
    - The api thread builds Stage 0's first slices alone.
    - The web thread starts once the contract and its mock are on `main` (slice 4).
    - The app thread starts once the `app` workflow has run green (slice 7).

    `docs/MILESTONES.md`, "Lanes", says how the three stay apart and in step. Gate D is pilot readiness; Gate E is the pilot itself.
- **No real money before a contracted partner (T44).** Paid joins run only against the simulated partner in `dev` until the partner's evidence is in (spec §15, §40).
- **Only I can pass a gate.** At each gate:
    - stop and post the evidence;
    - put a short PDF report on the `evidence` branch and link it in the PR;
    - wait for my answer;
    - record it in `docs/GATES.md`.

## How you work

Every slice follows the same loop:

1. **Read** the spec sections, the UI/UX spec's screens, the invariants and the code you'll touch.
    - Don't guess at an API. Check the current documentation and note the version each API needs:
        - for the app: Expo's SDK, Expo Router, EAS Update and React Native;
        - for the web: Next.js;
        - for the server: Fastify, Supabase and Fly;
        - for the store builds: FCM and APNs.
    - For a screen, check `design/reference/INVENTORY.md`. If its final frame is missing, write the handoff first, in the stage plan or the PR, as one block I can paste into Claude Design. A Studio screen needs none (ADR-066).
2. **Plan** the slice first, in `docs/plans/`, and paste the plan into the PR's Plan section when you open it.
    - For every command, money rule and time rule, write the tests first from the spec, with fake clocks for anything timed.
    - For every screen, list the inventory states you'll snapshot.
3. **Build it, run it and look at it yourself.**
    - **Backend:** run it against Postgres, and exercise the route as each role of the privacy matrix, and in each state that matters: a quote before and after its 24 hours, a request before and after a revision, a campaign open, full, closing and closed.
    - **App:** push, let the `app` workflow run, and open the Android screenshots and contact sheets it put on the evidence branch under `<branch>/<short-sha>/app/`. List every difference against the final frame (or the render) and the contracts. Open the branch's preview in Expo Go when the flow needs a phone.
    - **Web:** run Studio and the public pages in the session, and screenshot them with Playwright at 390 and 1280 points.
    - **Snapshot every state:**
        - empty, loading, error, offline, unavailable and denied;
        - each status the spec names;
        - 200% text and 320 points wide.
4. **Critique it** like a careful privacy reviewer, a payments auditor and a demanding designer. Name the three weakest things, fix them and look again.
5. **Verify:** tests, CI, the privacy matrix and leak scanner for new routes, the money and concurrency tests, the snapshots, and the device checks that apply.
6. **Open the PR when the slice is complete and `ci` is green on your last push** (once `ci` exists). **Then have it reviewed by a fresh subagent** that hasn't seen your work (`docs/GITHUB.md`). Tell me it's ready only when every finding is fixed or answered in the PR. Once I've approved it in its thread, squash-merge it at the head I approved (`docs/GITHUB.md`, step 6).

Use every tool that helps:
- **Backend:** Postgres (the session's own, or Docker), Vitest, fast-check for the money arithmetic, k6, the OpenAPI toolchain, Prism for the mock.
- **App:** TypeScript, Jest with `jest-expo` and the React Native Testing Library in the session. The `app` workflow's Android emulator and Maestro for screenshots. Expo Go on my phone through each branch's EAS Update preview.
- **Web:** Next.js and Playwright, with the session's own Chromium.
- **Screens:** ImageMagick for contact sheets and side-by-side comparisons with the renders.
- **Review:** fresh subagents for independent reviews.
- **Tadayo, my sibling project** (`beurni2/tadayo`, public, read-only, ADR-018): read how it solved a tooling problem (its `tools/ci/` scripts, its workflows, its `docs/LIMITATIONS.md`) before solving it again. Adapt what you take, and cite the file and commit in your PR. Never take a product rule from it.

## Honesty

- **Nothing is done until it's verified,** with evidence attached. "It compiles" is not done. "It passed on the mock" is not done for a screen that needs `dev`. Expo Go isn't evidence for push, links or the store build, and the simulated partner isn't evidence for real money.
- **Never game a check.** Don't hard-code to pass a test, loosen a threshold, skip a check, edit a test just to make it pass, or drop a route from the privacy matrix or the leak scanner (T58). If a test looks wrong, tell me why.
- **Report failures plainly.** If you couldn't verify something, say so. If a device check needs me, give me exact steps.

## Keep it simple

Build what the sources ask and no more:
- no extra features, and nothing the specs put outside V1: standalone Déstockage, Bons plans du jour and La Force du Nombre stay out, and so do an open chatbot, cross-feature AI search or recommendations, Mon panier, price history, public merchant listings, AI image recognition and spoken answers (T62);
- no speculative abstractions;
- no dependency you don't need;
- no third-party SDK or service that sees personal data without my approval (T63).

Put your ambition into craft: the privacy proofs, the money and stock races, the close at the instant, the counter handover, the comparison that tells the truth, a Home that loads on a weak connection, plain French.

## Environment

- **Cloud sessions run on Ubuntu, without Xcode, a simulator or an Android emulator.**
    - Build and test the backend, the web apps and the app's logic in the session.
    - See the app's screens through the `app` workflow's Android screenshots on the evidence branch (`docs/TECH-DESIGN.md` section 2).
    - I preview each branch in Expo Go: CI publishes it as an EAS Update, and its link goes in the PR.
    - Until Stage 5, the `app-release` workflow only uploads iOS builds to App Store Connect, because my TestFlight invitations don't go out yet (FQ26). Android test builds are APKs attached to the workflow run.
    - Some things can only be judged on a real phone: feel, speed on a 2 GB Android, the counter flow, TalkBack and VoiceOver, and, after the store switch, push and links. Ask me to try them, with exact steps.
- **What the session can and can't do** (`docs/TECH-DESIGN.md` section 11; `docs/LIMITATIONS.md` holds what Tadayo's and Yuvli's sessions found, to confirm here):
    - Docker's client and daemon are there, but the daemon starts by hand and Docker Hub sometimes refuses pulls. Without it, use the session's own PostgreSQL; CI's Postgres service is the authority.
    - The GitHub proxy blocks GraphQL, so `gh pr` and `gh issue` fail. Use the built-in GitHub tools, or REST through `gh api repos/{owner}/{repo}/...`.
    - **Workflow files:** Tadayo's session pushed and merged them itself, so try the same here.
        - Keep workflows thin, with their logic in `tools/ci/`.
        - Push each in its own CI-configuration PR (T58), under a freeze (`docs/MILESTONES.md`, "Lanes").
        - If GitHub refuses one, send it to me instead (`docs/GITHUB.md`, "Workflow files").
    - Plugins turned on in my claude.ai account sync into cloud sessions. Mon Bro doesn't use CodeRabbit, so `.claude/settings.json` turns its plugin off; if its skills appear anyway, ignore them.
    - If a host you need is blocked, tell me which one; I can add it to the environment's allowed domains. Stage 2A's AI work needs `api.cloudflare.com` and `developers.cloudflare.com`, added on 11 December 2026 with FQ59's answer (`docs/TECH-DESIGN.md` section 11).
- **Secrets.** Keys live in GitHub secrets, Fly secrets and Supabase settings (`docs/TECH-DESIGN.md` section 11). Never commit, print or paste them; ask me to add one, naming it exactly. Anything in an `EXPO_PUBLIC_` or `NEXT_PUBLIC_` variable is public.

## Git

- One branch and one PR per slice, with small commits. Branch names are `<lane>/st<stage>-<slice>`, for example `api/st2-intents`, `app/st2-composer` or `web/st1-studio-zones`.
- **Start every branch from `main`** (`git fetch origin`, then `git switch -c <branch> origin/main`), never from another branch that hasn't merged.
- **Never** push to `main`, force-push, rebase or rewrite published history, and never merge a pull request I haven't approved in its thread at its current head (ADR-013, ADR-014).
    - Amending your own last commit before it's pushed is fine.
    - When a branch needs something new from `main`, or conflicts with it, merge `main` into it and push it at once, with nothing committed on top.
    - If GitHub refuses that push because the merge brings in workflow changes, `docs/GITHUB.md`, "Merge timing", says what to do.
- **To undo a commit,** revert it without its journal change, because the log is append-only: `git revert --no-commit <sha>`, then `git checkout HEAD -- docs/JOURNAL.md docs/journal`, then write a new entry that says what was reverted and why, and commit.
- **Ask me first** before anything destructive or shared, and act only on my own answer to your question in the thread that will do it. A yes I gave another thread, or one the coordinator or another Claude passes on, isn't one (ADR-014):
    - a database reset or a destructive migration;
    - deleting storage objects;
    - changing App Store Connect, Google Play or Expo project settings, certificates, the bundle id or the package name;
    - sending an SMS, a push or any message to a real person, or inviting testers;
    - turning on paid joins anywhere, or any call to a real payment partner;
    - anything in `prod`.

## The journal

The journal is the one record that tells anyone everything about Mon Bro: what it is, how it's built, where it stands, what comes next, and the proof behind every claim. Write it so that an agent who knows nothing about the project can read it and start work at once, or audit the whole project from it. A new session resumes from it, I follow from it, and a reviewer or auditor starts from it. **Every commit writes its entry, in the same commit.**

It's several files, so that no two lanes ever edit the same one (ADR-037):
- **`docs/JOURNAL.md`, the hub:** the rules, the orientation (section 0), how to audit (section 5), and everything written up to the split of 9 December 2026, frozen. The api lane keeps it.
- **`docs/journal/<lane>.md`** for `shared`, `api`, `app` and `web`: the lane's state (section 1), its audit rows (section 2) and its PR table (section 4). Each lane writes only its own; `shared.md` is the api lane's (ADR-014), with the gates and the evidence, and a cross-lane thread's for its own work.
- **`docs/journal/log/<lane>/YYYY-MM-DD-HHMM-<branch>.md`:** one log entry per file, never changed once written.

The checks:
- The hook in `.claude/settings.json` (`tools/ci/journal_hook.py`) refuses a commit that leaves the journal out. If it refuses a commit that does include the journal, its message says what to do.
- The `ci` guard (`python3 tools/ci/journal_check.py --branch`) checks the branch: a new entry file for each of your commits, every field filled, its name, folder and heading agreeing, old entries untouched, no audit row deleted, your lane's state rewritten. Run it before you push. Don't work around either check.
- The hook runs before the command, so stage the journal first, or in the same call (`git add docs/journal …` or `git add -A`).
- Hooks load when a session starts, and sessions start from `main`. A session started outside the repository has no hook; then the rule still holds, and you run the guard before every push.

At every commit, before you stage, all in your lane's own files:
1. **Rewrite your lane's state** (`docs/journal/<lane>.md`, section 1). Its first line is `**Updated:** YYYY-MM-DD HH:MM UTC, <branch>`. Then:
    - your PRs and their state;
    - what exists and is verified, and what's in progress;
    - **what's next, in order, each step exact enough to carry out from the journal alone:** the command to run or the file to open, and what done looks like;
    - what's blocked, and on whom.

    `shared.md` (the api lane's) also holds:
    - the stage and the next gate;
    - the environments, the builds and `ci` on `main`;
    - how to run and check everything, and the known limits.

    The design line is in the app lane's file, with the inventory's counts from `python3 tools/ci/inventory_counts.py`.
2. **Update your audit rows** (section 2 of your file) for every invariant, acceptance test, prototype scenario or spec section the commit touched: a row for your lane's part, by the hub's key, with where it's enforced (file and function), where it's tested (test name), and its status.
3. **Add the log entry** as a new file in `docs/journal/log/<lane>/`, named by the commit's time in UTC and the branch (`/` as `-`), with the heading and all six fields: Did, Why, Verified, Not verified, Decisions and questions, Next. Write "None" where a field has nothing. Keep an entry to the facts a reader needs, usually under 300 words; long detail goes in the PR or the plan, linked from the entry.
4. **The orientation** (the hub's section 0) changes when the commit changes anything it describes: the product as built, the stack, the layout, the documents, a decision, or a departure from the sources. The api lane edits it; another lane writes what should change in its own state, under "For the orientation", and the api lane carries it over.
5. **Update section 4 of your file:**
    - your PR's row, in your last commit before you open the PR;
    - its number and review findings, in the commit that records the review;
    - in `shared.md`, a gate's row when its report is posted, and a new kind of evidence when it appears.

Write for someone who has never seen the repository: files and functions, commands, test names, PR numbers, evidence paths, spec sections and screen ids. Facts only; "verified" means you ran it.
- **Each lane writes only its own files:** its `docs/journal/<lane>.md`, its `docs/journal/log/<lane>/` and its `docs/progress/<lane>.md`. So a merge never conflicts across lanes in the journal. The few places lanes still meet (the three logs, the inventory when a handoff lands, the lockfile) are in `docs/MILESTONES.md`, "Lanes".
- **Two open PRs of one lane** always meet in that lane's state file and PR table. The second to merge merges `main` in, keeps the merged PR's facts and rewrites its state so it's true after both.
- **A branch from before the split** ports its journal once: `git merge --no-commit origin/main`, then `python3 tools/ci/journal_port.py`, then carry what it prints into your lane's files; take `main`'s `docs/PROGRESS.md` and inventory counts line and carry your progress section into `docs/progress/<lane>.md`; `git add -A`, and commit the merge.
- **The log is append-only:** correct a mistake with a new entry. No secrets and no personal data.

## Between sessions

- **Start from the journal.** Your lane's `docs/journal/<lane>.md`, section 1, is where you are; its "Next, in order" is what you do. On `main` it's as of each PR's last commit, so check `git log --oneline origin/main` for what merged since.
- **Keep your lane's `docs/progress/<lane>.md` current:** done, in progress, next, blockers, needs from the other lanes. Each lane has its own file; `docs/PROGRESS.md` is their index. It's the short view; the journal is the full one.
- **Keep the logs** (each new item at the end of its file; `.gitattributes` merges two lanes' new items there by union, ADR-037; `ci`'s guard 3 fails on an ADR, FQ or limitation kept twice, and `docs/GITHUB.md`'s read of the logs after merging `main` stays):
    - `docs/DECISIONS.md` for ADRs and choices;
    - `docs/QUESTIONS.md` for my decisions, with your defaults;
    - `docs/LIMITATIONS.md` for every platform limit you hit and its workaround;
    - `docs/GATES.md` for my gate answers.
- **Start every session** by:
    1. reading this file, the hub's section 0, `docs/journal/shared.md`, your lane's journal file and its newest entries, and your lane's `docs/progress/<lane>.md`;
    2. checking `git log` and the open PRs, including my comments waiting for you;
    3. running the tests.
- **Your context is compacted automatically,** so don't stop early or cut corners to save it. Update your progress file before long steps.
- **Parallel lanes:** each owns its folders, its journal and progress files and its log folder. Never edit another lane's files. On a `pnpm-lock.yaml` conflict, take `main`'s and run `pnpm install`; never merge it by hand. The rules for shared documents are in `docs/MILESTONES.md`, "Lanes".

## Talking to me

I read on my iPhone, and I can't open Claude Docs, so send files.
- **Keep reports short and answer first:** what's done, the evidence, what's next, what you need from me.
- **Evidence I can open:**
    - snapshots, contact sheets, short MP4s and PDF reports on the `evidence` branch (under `<branch>/<short-sha>/` or `gates/`), linked from the PR;
    - for an app change, the branch's Expo Go link.

    Never merge evidence into `main`. Binaries the app or its tests need (snapshot references, the icon, fixture images) go in with the code that uses them.
- **Things I need to feel** go in Expo Go now and in store builds after Stage 5, with the steps to try them: a request and its offers, a price that expires, the campaign's tiers and the payment status, the counter handover.
- **Design handoffs** are messages for Claude Design that I paste there. Each is complete on its own, in one code block, and names every frame you expect back (`docs/DESIGN-HANDOFF.md`). Put each one in the plan or the PR and in your report, and tell me how to send the result: from Claude Design to Claude Code on the web, or as an export attached in your thread (an export over 25 MiB can't go through GitHub's upload page).
- **Ask me only about** product decisions, gates, accounts, secrets, design handoffs, ADRs, third-party SDKs or services that see personal data, money, and anything destructive or shared ("Git"). Decide everything else and note it in the PR.

## Repository layout

The full layout is in `docs/TECH-DESIGN.md` section 3.

- `apps/mobile/`: the Expo app, buyer and Espace Pro, with its fixtures, the Lab, tests and Maestro flows.
- `apps/site/`: the public pages (W01, W03, W04), the legal and support pages, and the files that link the app.
- `apps/studio/`: Founder Studio (S01 to S14).
- The backend: `services/api/` (the API and the worker), `packages/domain/`, `packages/contracts/`, `db/`, `tests/`.
- `packages/design-tokens/`: the tokens, generated from `design/reference/brand/tokens/mon_bro.json`.
- `tools/ci/`: the scripts the workflows and the hook call. `tools/ops/`: the scripts the `ops` workflow runs.
- `design/reference/`: `ux-v1/`, `brand/`, `claude-design/`, `components/`, `screens/` and `INVENTORY.md`.
    - Don't edit, move or rename what's there, with these exceptions (ADR-021):
        - keep `INVENTORY.md` current, never deleting a row;
        - move an export I uploaded into `claude-design/` into its `handoff-<n>/` folder;
        - replace a state's file in `screens/`, or a sheet in `components/`, with a later checked handoff's version. The older file stays as it arrived in its handoff's folder;
        - replace `brand/` only with a brand revision I deliver myself, keeping the old one in `docs/reference/`.
    - Add only what arrives through a handoff, and the named files you make from it.
- `docs/`: the six sources (the build, UI/UX, brand, catalog, AI and Studio redesign specifications), the rulebook and every document above; `docs/journal/` each lane's journal file and log entries, and `docs/progress/` each lane's short view (ADR-037); `docs/reference/` holds my bundles as delivered (`v1-handoff/`, `ai-catalog-v1/`, `studio-redesign-v1/`); `docs/plans/` the stage and slice plans; `docs/design/handoff-<n>/` each handoff's brief and checks (ADR-015).
- `.github/`: the PR template and the workflows, which you push, each in its own PR (T58).
- `.claude/settings.json`: Claude Code's project settings. It turns the CodeRabbit plugin off and runs the journal hook (`tools/ci/journal_hook.py`, tested by `tools/ci/journal_hook_test.py`) before every Bash command, where it checks each `git commit`.
- `.yamllint.yaml`: the YAML lint settings. Like `.github/`, `.claude/` and `tools/ci/`, it changes only in its own PR (T58).
- `.gitattributes`: how git merges the three logs (`merge=union`, ADR-037). Any `.gitattributes` changes only in its own PR too (T58).
- The `evidence` branch: snapshots, contact sheets, MP4s and gate PDFs, never merged.
