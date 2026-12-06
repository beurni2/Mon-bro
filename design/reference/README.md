# Design reference

This folder holds the designs Claude Code builds from (`docs/DESIGN-HANDOFF.md`). `INVENTORY.md` lists every screen family and state, with its render, its final frame, its status and its stage.

| Folder | What's in it | Who adds to it |
|---|---|---|
| `ux-v1/` | The UI/UX specification's 28 renders and its three foundation pictures, named by screen and state, byte-identical to the images in the founder's Word file (`ux-v1/README.md`) | Nobody: this is the specification's record and never changes |
| `brand/` | The founder's brand V1: the logos, the app icons, the tokens, the share templates and the preview, as delivered (`brand/README.md`) | Only a brand revision the founder delivers himself (ADR-021) |
| `claude-design/` | Claude Design's deliveries as they arrived (a .zip, a PDF or HTML), one folder per handoff, `handoff-<n>/` | Claude Code, from a file attached in its session or sent to it; or the founder uploads an export under 25 MiB into `claude-design/`, and Claude Code moves it into its folder |
| `components/` | The component sheet, made from handoff 0's delivery | Claude Code, by converting a delivery, never by drawing |
| `screens/` | The final frames: PNGs at 780×1688 (Studio's desktop frames at 2560×1600) that Claude Code renders from those deliveries, named by inventory state. When a state has a final frame here, it wins over its render | Claude Code, by converting a delivery, never by drawing |

## What in the renders is a stand-in

- **The type is a fallback sans,** standing in for Source Sans 3 (ux §02). The app and the web apps use Source Sans 3, with tabular figures for amounts.
- **The fan photograph is a real brand's product picture** (ux §29 names it), in B04, B15, B16, B20 and W01, and in the brand guide's page 5. It's never shipped, copied or used as a fixture. Live Plans d'offre show shops' own photos; fixtures and frames show the labelled missing-photo state (FQ19).
- **"Réseau A · exemple"** in B17 stands in for the payment networks the contracted partner will support (FQ21).
- **The people, shops, products, amounts and references are synthetic.** Brand names like Hisense and TCL are example product data. The examples don't always agree from one render to the next (rice at "4 boutiques" on B04 and "3 boutiques" on B11; Awa as Marché, Maison and Boutique).
- **Some renders break the specs' rules.** The build follows the rules; the list is in `INVENTORY.md`, "Known differences", and handoff 0 corrects the key ones.

## What to measure from them

Layout, hierarchy, order, copy and the components' anatomy, checked against the UI/UX spec's contracts (ux §02, §03, §22, §23). Where a render and a rule differ, the rule wins until the founder decides. Build every screen with the specs' fixtures and their stress cases: a long branch name, a zero amount, a single result, a sparse zone, text at 200%.

## Don't

- Don't edit, move or rename anything here, with ADR-021's exceptions:
    - keep `INVENTORY.md` current, never deleting a row;
    - move an export the founder uploaded into `claude-design/` into its `handoff-<n>/` folder;
    - replace a state's file in `screens/`, or a sheet in `components/`, with a later checked handoff's version;
    - replace `brand/` only with a brand revision the founder delivers himself.
- Add only the deliveries that arrived through a handoff, and the files you convert from them, with the names from the brief.
- Don't fill a gap with your own drawing, a stock image or a generated picture (T50). A state with no final frame is built from its render, the component sheet or the sources, and marked "built from render", "built from components" or "built from spec" in `INVENTORY.md`.
- Don't ship these files or copy pixels from them, except the founder's brand files, which the app and the web apps use as delivered (icons, tokens, logos, templates).
