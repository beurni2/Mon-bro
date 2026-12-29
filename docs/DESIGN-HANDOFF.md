# Design handoffs: Claude Code and Claude Design

Version 1.0 · 5 December 2026

**Claude Design does Mon Bro's UI and UX design, from the founder's brand and the UI/UX specification. You, Claude Code, implement it.**
- The brand is the founder's own, delivered with the specs and final: the wordmark, the B, the app icons, the tokens and the share templates (`design/reference/brand/`; brand guide V1). Claude Design uses it as it is, and nobody redraws it (ADR-006).
- The UI/UX specification describes all 72 screen families, their components, copy and states (ux §01 to §29). Its 28 renders are references for layout, hierarchy and copy, built in the brand's components. They're never shipped.
- Claude Design draws the component sheet and the final frames that the handoffs ask for. It lives inside the founder's Claude app; you can't open it. It can read this repository if the founder links it.
- **What you do with a delivery:** turn it into the named files this repository uses (T50). That means rendering frames to PNG, rasterizing delivered vectors and reading token values. It never means changing what a frame shows.

This document is the protocol.

## Who does what

| | The founder's brand and the UI/UX spec | Claude Design, driven by the founder | Claude Code |
|---|---|---|---|
| The brand: wordmark, B, icons, tokens, share templates | Final, in `design/reference/brand/` (brand guide V1) | Uses it exactly. Proposes a change only when a handoff asks a brand question, for the founder to decide | Copies what the app and the web apps need from `brand/` (icons, tokens through `packages/design-tokens`, the templates for share images). Never draws or edits it |
| Components | ux §03's anatomy and rules | The component sheet (handoff 0), and its later additions | Builds the components from the sheet in the app's Lab and the web apps |
| Layouts and states | ux §24 to §27 name every family and its variants; 28 renders show some of them | The final frame of every state a handoff names | Builds each state from its final frame, or from its render and the components where none has arrived, or from the spec where neither exists. Never invents a layout |
| A frame or render that disagrees with a rule | | The founder decides | Builds the rule, and lists the difference in the inventory, the journal and the next handoff |

You never design a screen, an icon or an illustration yourself. You never use stock, placeholder or generated imagery in the product (T50). When you need a design you don't have, you write a handoff.

**Founder Studio is the one exception** (ADR-066). The founder's redesign specification of 22 December 2026 (`docs/mon-bro-studio-redesign-spec-v1.md`) is its design, and the web lane builds from it, the brand's tokens and the components, without a handoff. The Studio frames of handoffs 0 to 4 stay as the record of each state's words and content; their layout no longer governs. No later handoff asks for a Studio frame unless the founder says so.
- In the inventory, a Studio state built in the new layout reads `built`, and its Final frame column names the section of the redesign it follows ("studio §8.2") before the older frame.
- Its contact sheet still puts the older frame on the left: the state before, and its words.
- Its review compares the snapshot with the redesign specification, not with that frame.

## What a render is

- **A reference** for layout, hierarchy, copy and order, drawn 390 points wide (780 pixels), without the phone's status bar. S10 is drawn at desktop width.
- **Not a source of pixels.** Its type is a fallback sans standing in for Source Sans 3 (ux §02). Its fan photograph is a real branded product picture, kept only to illustrate the example (ux §29). Its payment network is "Réseau A · exemple". Its people, shops and amounts are synthetic.
- **Not above the rules.** Where a render breaks a rule, build the rule. The renders affected are listed in `design/reference/INVENTORY.md`, "Known differences". For example:
    - the campaign cards on Home and Bons plans leave out the accepted maximum and the upfront amount that ux §03 requires;
    - B33 puts a Plan d'achat's desired price in sunshine, the colour the tokens give to Plans d'offre;
    - B35 marks a selected chip by colour alone;
    - M04 puts the commercial actions above the pickups and exceptions that ux §16 puts first.

## When to write a handoff

- **Handoff 0 is written** (`docs/design/handoff-0/brief.md`): the component sheet and the key screens redrawn with their known differences corrected. The founder sends it to Claude Design when he sets the project up (his guide). Bring it in through its own design PR from the app lane, as soon as it's back and checked.
- **Handoff 1, written in the Stage 0 plan:** the states Stage 0 and Stage 1 build that have no final frame: welcome and sign-in (B01, B02), preferences and zones (B03, B29), Home's first form (B04's sparse and stale states), Espace Pro's registration, verification and mode switch (M01 to M03), catalog, inventory, storefront and staff (M07, M11, M20, M21), and Studio's sign-in, overview, catalog, verification and permissions (S01 to S03, S14). Send it to the founder only once handoff 0's component sheet is on `main`, because it builds on it.
- **At the start of every later stage, Stage 2 to Stage 8:** one handoff from the app lane, listing every state the stage builds, in all three lanes, that no earlier handoff drew.
- The founder has each made while you build against the renders, the contracts and the mock.
- **Whenever you discover a state the inventory lacks** (an error, an edge case, a sheet the spec implies): add it to the inventory and to the next handoff. If the slice can't be judged without it, write a small handoff at once.
- **When a frame contradicts a source or can't be built as drawn:** write down the differences; don't fix them yourself.

Each handoff's brief, its review and your check of what came back live in `docs/design/handoff-<n>/` (ADR-015).

## The handoff brief

A handoff is a message the founder pastes into a Claude Design conversation, so it must be complete on its own. Put it in the stage plan or the PR description under "Design handoff", and in your report to him, inside one code block he can copy. Template:

```
Design handoff <n>: <title>

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, the brand in design/reference/brand/ (tokens/mon_bro.json, logos/, icons/, templates/), the renders in design/reference/ux-v1/, and the component sheet in design/reference/components/. If the repository isn't linked: the attached Mon Bro UI/UX specification PDF, build specification PDF, brand guide PDF, brand folder and component sheet. Use the brand's tokens and the component sheet as they are.

What to design: one frame per state, 390×844 points (Studio's desktop frames 1280×800), each titled with the state's exact name in the UI/UX spec's form, "<id> / <state>", such as "B11 / Aucun prix" or "B17 / Acompte / Consentement accepté", in the order listed below (if an export loses the titles, the order identifies the frames).
- <state name>, for example "B17 / Acompte / Consentement à donner": the deposit review before consent. UI/UX spec §11 and §12, screen B17; the render B17-acompte-consentement-accepte.png is the starting point, with consent unchecked and the reason beside it.
- <next state>
…

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie; Ouaga 2000 added for his television plan) and Debby (Pissy and Gounghin). Shops: Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000. Today is Wednesday 2 December 2026 in Ouagadougou; the fan campaign closes on 4 décembre à 18 h, with pickup du 5 au 7 décembre. Amounts as the specs give them. No product photograph: use the component sheet's labelled missing-photo state. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec <sections>; build spec <sections>. Tu with buyers, vous with shops. The specs' exact strings. Amounts as "15 000 F CFA" with narrow no-break spaces. Dates with the day and hour ("4 décembre à 18 h"). Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design: <specific questions>

Narrow and large-text frames: only where listed above, titled "<state> / 320" and "<state> / 200 %".
```

**Catalog photographs in frames** (T71; cat §4): an official catalog photograph shows as the component sheet's labelled placeholder, marked "représentative" when it's of a product like the one sold and unmarked when it's of the product itself (ADR-091), until real Studio-approved images exist; an offer's actual-item photographs are drawn apart from it, in their own labelled place. A brief that touches the catalog, Mes produits, a request's product or a proposal card says so in its Content line, and its Sources line adds `docs/mon-bro-catalog-ai-spec-v1.md` and `docs/mon-bro-ai-shopping-spec-v1.1.md`.

Below the code block, outside it, tell the founder where the result goes: the branch name for "Send to Claude Code on the web", or the thread to attach the export in ("How frames come back"). Ask him to send each handoff in the Claude Design conversation that made handoff 0, or to link the repository, so the component sheet comes with the brief. Keep a brief to one stage's states. Name every frame you expect, so you can check what came back.

## Naming rule

- **Screens:** one PNG per state in `design/reference/screens/`, at 780×1688 pixels (390×844 points at 2×), or 2560×1600 for Studio's desktop frames. A state's name is its screen id and its state, in the UI/UX spec's form (ux §29). The file's name is the state's slug: the screen id kept as it is, then the rest without accents, in lower case, with every character that isn't a letter or a digit turned into a hyphen and runs of hyphens collapsed. For example:
    - "B17 / Acompte / Consentement accepté" → `B17-acompte-consentement-accepte.png`;
    - "B11 / Aucun prix" → `B11-aucun-prix.png`;
    - "B15 / Plans d'offre" → `B15-plans-d-offre.png`;
    - "S10 / Remboursement / Bureau" → `S10-remboursement-bureau.png`;
    - a narrow or large-text frame adds `-320` or `-200`.

    The frame in Claude Design carries the same title, so the PNG you render from it is unambiguous (ux §29).
- **The component sheet,** in `design/reference/components/`: `components.png`, or one PNG per group the delivery draws (`components-cards.png`, `components-studio.png`, and so on), with any token additions copied exactly into `components/README.md`.
- **A delivery with its own frame ids:** its check maps each frame to the inventory state it shows, and the PNG takes the inventory name. A frame that shows no inventory state yet adds one ("The inventory").
- **Deliveries** stay as they arrived, in `design/reference/claude-design/handoff-<n>/`, so anyone can check a PNG against its source.
- **A later frame of a state that already has one** in `screens/`: once its handoff is checked, the new frame replaces the older file under the same name, in the PR that brings the handoff in.
    - The older file stays as it arrived in its handoff's folder.
    - The state's inventory row names the handoff it now comes from, and the one before.
- **The renders** in `design/reference/ux-v1/` are named by the same rule, so a render, a final frame and a snapshot of one state share a name. Never change them.
- **The brand files** keep the names the founder gave them in `design/reference/brand/`. A brand revision comes only from the founder; it replaces `brand/`, and the old files stay in `docs/reference/` (ADR-021).

## The inventory

`design/reference/INVENTORY.md` lists every screen family and its states for the pilot, with its render, its final frame, its status and its stage.
- **Statuses:**
    - `render`: the UI/UX spec drew it, and nothing has replaced or built it yet;
    - `render · differs`: drawn, with a known difference the build corrects (the inventory says which);
    - `spec only`: the UI/UX spec names it, with no render;
    - `new`: the founder's decisions, the build spec or a discovery add it, with no render;
    - `retired`: outside V1, or a retired id; never built (T62);
    - `deferred`: after the pilot;
    - `requested <n>`, then `received <n>`: in a handoff, then back from it;
    - `built from render`: built from the render in the brand's components, the render's known differences corrected;
    - `built from components`: a variant built from the component sheet, with no frame of its own;
    - `built from spec`: built from the sources while its frame is still to come;
    - `built`: built from its final frame, or, for a Studio state, from the redesign specification (ADR-066);
    - `approved`: the founder passed it at a gate.
- Keep it current in the same commit as the change. Its counts aren't written in it: `python3 tools/ci/inventory_counts.py` prints them, and the app lane's journal file quotes them (ADR-037).
- Each lane edits only its own families' rows (the lane each family names), except the app lane's design PR for a handoff, which writes every delivered state's final frame and status, the web lane's included (`docs/MILESTONES.md`, "Lanes"). A new known difference (KD) is the app lane's to add; the web lane asks under "Needs from the other lanes".

## How frames come back

Each delivery enters the repository through the app lane once it's checked against its brief, in a design PR of its own (ADR-021).

1. **The founder sends the design back by one of three routes:**
    - from Claude Design straight to Claude Code on the web, in a session on the Mon-bro repository, with the handoff number and branch;
    - as a .zip or PDF export, uploaded to `design/reference/claude-design/` on the branch you named (GitHub's "Add file → Upload files"). GitHub's upload page takes files up to 25 MiB, so a larger export comes by the next route;
    - attached to your session.

    Tadayo found that an attachment arrives as a file the session can read, and that a session started from the project mounts the project's files at `/mnt/project-files/`. Record what works in `docs/LIMITATIONS.md`.
2. **Unpack the delivery** into `design/reference/claude-design/handoff-<n>/`, in its own commit. An export the founder uploaded into `claude-design/` moves into that folder in the same commit, because GitHub's upload page can't create the folder from his phone.
3. **Make the named files from it:**
    - **HTML:** render each frame with the session's Chromium (Playwright) at its size in points and a device scale factor of 2.
    - **PDF:** render each page with `pdftoppm` at the matching resolution.
    - **SVG:** `rsvg-convert`, which keeps an SVG's size exactly.
    - **Fonts:** render with the fonts the delivery includes. Chromium silently swaps in another font when an HTML frame names one it doesn't include, so render that frame from a PDF export instead, or ask for an export that includes the font. Never let a substitute font through.

    Never change a frame's content. If a frame can't be converted faithfully, say so and ask for another export.
4. **Check the result against the brief:** every named frame present; narrow and large text where asked; sizes right. Match frames to states by their titles, or by the brief's order if the export lost them, and say so in the PR. Say what's missing.
5. **Compare** each frame with the sources and the invariants before building. Differences go in the inventory, the journal and your next report; the rules win until the founder decides.
6. **Build, snapshot,** and put each snapshot beside its frame in the PR's evidence. The snapshot tests use the same state names, so the pairing is automatic.

## Snapshot comparison

Every snapshot is named after its inventory state's slug (`B16-paliers-acompte`, `B16-paliers-acompte-200`, `B16-paliers-acompte-320`). The `app` and `web` workflows write a contact sheet per state on the evidence branch:
- the frame on the left: from `screens/` if it's there, else the render from `ux-v1/`;
- your snapshot on the right.

A state with no frame at all shows the snapshot alone, marked with its status: "built from components", or "built from spec, awaiting a frame". The gate PDFs are made from these sheets.

## The handoffs so far

| Handoff | What it is | Status |
|---|---|---|
| 0, the component sheet and the key screens | Every component of ux §03 in all its states, the three navigations, Studio's layout and feedback states; and 23 key screens redrawn from the renders with their known differences corrected | On `main` since PR #18 |
| 1, Stage 0 and Stage 1 | The states listed under "When to write a handoff" | On `main` since PR #18 |
| 2, Stage 1 | 54 frames: what Stage 0 had built from the component sheet, and Stage 1's states | On `main` since PR #43 |
| 3, Stage 2 | 142 frames, in three parts: requests and offers, the catalog, Mes produits and Studio's pages, revised for the catalog and AI specifications | On `main` since PR #91 |
| 4, Stage 2A | 335 frames, in eight parts: every state no handoff had drawn, in all lanes | On `main` since PR #225 |
| 5 | Never sent: it asked for frames of existing pages, which the founder's simplification has since changed (ADR-067). The app's own screenshots are their reference | None (`docs/design/handoff-6/brief.md`) |
| 6, Stage 3 | 20 frames: Le Prix du Jour, alerts, favourites and savings | On `main` since PR #329 |
| 7, Stage 4 | 12 frames: payments, refunds and the shop's money | On `main` since PR #368 |
| 8, Stage 6 | 17 frames: Plans d'offre, for the buyer and the shop | On `main` since PR #438 |
| The founder's two mockups of 29 December 2026 | Accueil, a plan, « Confirmer ma participation » and « Participation annulée »: they lead over handoff 8's frames of the same screens, and ADR-086 says which of their words the founder changed since | On `main` since PR #553, in `design/reference/screens/founder-plans-d-offre/` |
| 9, Stage 7 | 13 frames: Plans d'achat | Came back on 28 December 2026; it enters the repository with Stage 7's app plan |

Read each handoff's `check.md`, once it exists, before its design PR: it lists the files with their hashes, what was checked, what the founder decided, and the differences that remain.
