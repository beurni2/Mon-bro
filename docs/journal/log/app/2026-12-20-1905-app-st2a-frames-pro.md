#### 2026-12-20 19:05 UTC · app · app/st2a-frames-pro · PR #233

**Did:** Read the `app` run 50663253165's shots of `8c52d24` beside handoff 4's part 1 (`evidence` `app/st2a-frames-pro/8c52d24/app/`: `beside-M07-recherche-guidee.jpg`, `-consentement`, `-enregistrement`, `-transcription`, `-guidage-indisponible`, `beside-M06-decrire-l-offre.jpg`, `-offre-preremplie`, `-offre-preremplie-bas`, `-explication`, `-guidage-indisponible`, `-guidage-indisponible-bas`; `shots/M06-offre-preremplie-390-200.png` and `-320.png` against F34). The dashed « À confirmer » reads as F27's. Four differences added to their inventory rows and the plan ("8.2: what changes"), none to fix: F21 draws the words' field three lines high where 8.1's field grows from one; F23 and F24 leave the way back to Android's Back, where the app keeps it in the dock as a link (an iPhone has no Back, as on B05); F27 and F29 draw the catalog photo's « exacte » chip, which the app's missing-photo box leaves out on M05 and M07 too; F29 draws « Envoyer mon offre », held, where the form sends from its preview.

**Why:** CLAUDE.md, "How you work", step 3: every difference against the final frame listed; T50.

**Verified:** The `app` run 50663253165 on `8c52d24` passed (gate, shots at 320, 390 and 390-200, sheets, publish). The 11 side-by-sides and the two M06 shots opened and read. `journal_check.py --branch` and `--all` pass on this commit.

**Not verified:** `ci` and `app` on this commit (the inventory's change runs `app` again; no code changed since `8c52d24`).

**Decisions and questions:** None.

**Next:** `ci` and `app` green on this commit; the PR's Evidence and Ready, `mergeable_state` and a trial merge, the founder's card; the coordinator's go before merging (the web lane's PR #232 first).
