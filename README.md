# Mon Bro

A marketplace for shoppers and shops in Burkina Faso, in French, with prices in F CFA:
- **Trouve-moi ça:** describe what you want, with a budget only you see, and shops in your zones answer privately;
- **Le Prix du Jour:** today's prices for an exact product and pack, with the branch and when each shop confirmed it;
- **Les bons plans:** a shopper gathers others who want the same product in a Plan d'achat, free and with no payment; a shop's Plan d'offre, published on its own or as a proposal to a Plan d'achat, sets a price that falls in tiers as more buyers confirm by paying through mobile money;
- **Espace Pro** for shops, inside the same app, and **Founder Studio** for the founder, on the web.

"Cherche mieux. Compare les prix. Paie moins, ensemble."

## Start here

| File | What it is |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | How Claude Code works on this repository |
| [`docs/JOURNAL.md`](docs/JOURNAL.md) and [`docs/journal/`](docs/journal/) | Everything about the project in one place: what it is, where each lane stands, what's next, the audit map, the log of every commit (one file each), the PRs and evidence, and how to audit it. Start here |
| [`docs/mon-bro-build-spec-v1.md`](docs/mon-bro-build-spec-v1.md) | The marketplace build specification V1: product behaviour, money, the API and the acceptance tests |
| [`docs/mon-bro-uiux-spec-v1.md`](docs/mon-bro-uiux-spec-v1.md) | The UI/UX design specification V1: 72 screen families, components, French copy and accessibility |
| [`docs/mon-bro-brand-guide-v1.md`](docs/mon-bro-brand-guide-v1.md) | The brand guide V1, with the brand files in [`design/reference/brand/`](design/reference/brand/) |
| [`docs/INVARIANTS.md`](docs/INVARIANTS.md) | The rules every pull request keeps (T1 to T63) |
| [`docs/TECH-DESIGN.md`](docs/TECH-DESIGN.md) | The stack, building and seeing the app without a Mac, CI and environments |
| [`docs/MILESTONES.md`](docs/MILESTONES.md) | Stages 0 to 8, three lanes and the gates, up to the controlled pilot |
| [`docs/GITHUB.md`](docs/GITHUB.md) | How every PR reaches `main`, with its independent review |
| [`docs/DESIGN-HANDOFF.md`](docs/DESIGN-HANDOFF.md) | Claude Design designs; Claude Code implements. The handoff protocol, the naming rule, and handoff 0's brief in [`docs/design/`](docs/design/) |
| [`docs/QUESTIONS.md`](docs/QUESTIONS.md) | The founder's open decisions, each with a default |
| [`design/reference/`](design/reference/) | The UI/UX spec's renders, the founder's brand, Claude Design's deliveries, and `INVENTORY.md` with every state's status |

## Rules of the road

- Every change reaches `main` through a pull request.
- CI must be green, and every PR gets an independent review before the founder sees it (`docs/GITHUB.md`).
- The founder approves each PR in its thread; Claude Code then merges it.
- Every commit adds its journal entry in `docs/journal/log/<lane>/` and rewrites its lane's `docs/journal/<lane>.md`: a hook refuses a commit without the journal, and CI refuses a branch whose entries are missing or incomplete.
- CI configuration (`.yamllint.yaml`, any `.gitattributes`, `.github/`, `.claude/`, `tools/ci/`) changes only in its own PR.
