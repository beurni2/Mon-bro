# Mon Bro evidence

This orphan branch holds the evidence that Mon Bro's pull requests and gates link to. It's never merged into `main` (`docs/TECH-DESIGN.md` section 3; `CLAUDE.md`, "Talking to me").

Where things go (`docs/JOURNAL.md` section 4.5):
- `<branch>/<short-sha>/app/`: the `app` workflow's Android screenshots, contact sheets and test logs, and `expo-go.md` from `app-preview`;
- `<branch>/<short-sha>/web/`: the `web` workflow's screenshots;
- `<branch>/<short-sha>/design/handoff-<n>/check/`: a design handoff's check pictures;
- `app-full/`: a full `app` run started by hand;
- `gates/`: the gate reports, as PDFs.

Rules:
- Only what each run touched; full sets at gates; contact sheets as JPEG.
- Fetch this branch before adding files. If a push is refused, merge `origin/evidence` and push again; never force.
- A monthly reset happens only with the founder's yes, and the founder deletes the branch on GitHub (`docs/MILESTONES.md`, "Lanes").
- No secrets and no personal data: fixtures only.

Made on 6 December 2026 by Stage 0's slice 2 (`docs/plans/stage-0.md`).
