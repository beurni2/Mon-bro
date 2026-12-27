#### 2026-12-27 20:00 UTC · web · web/st6-studio-acts · PR none

**Did:** What an administrator does with a Plan d'offre (S06), each act on a page of its own that says first what it does.
- « Arrêter les nouvelles participations »: nobody new joins; those who paid keep their place, and the close goes on. Buyers read that the plan takes nobody new, never why.
- « Reprendre les participations »: until when buyers may join again, or why the plan still takes nobody.
- « Annuler le plan »: how many buyers get their money back and how much in all, from the server's figures; beside the button, « Garder le plan ».
- `design/reference/INVENTORY.md`, `docs/plans/studio-redesign-map.md`: S06's acts.
- Records PR #474, merged on 2026-12-27 at 19:59 UTC (`bc637ffef`), on the founder's card of 19:59 UTC.

**Why:** Slice 6 of `docs/plans/stage-6-web.md`; spec §19 and ux §20; FQ143's default.

**Verified:** 1,659 unit tests; `tsc`, ESLint, Prettier, the copy lint; the browser specs of the acts, of the plans, of each page's ways out and of every form (158 tests), then `ci` for the whole suite. Two fresh reviews of S06, whose points are all fixed.

**Not verified:** The acts against the real server: the api lane's slice 9 brings them. On `dev`, stopping or cancelling a plan waits for the founder's own yes. `ci` on this commit.

**Decisions and questions:** None new: FQ143's default stands.

**Next:** `ci` green, the PR, its approval; then slice 7's first part.
