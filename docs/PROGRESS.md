# Progress

The short view, one file per lane, so that no two lanes edit the same file (ADR-037). Each is kept current in every commit of its lane, and it's the first file the next session reads after its lane's journal file.

| File | Kept by |
|---|---|
| [`docs/progress/shared.md`](progress/shared.md) | The api lane (ADR-014): the stage, the gates and what all lanes share |
| [`docs/progress/api.md`](progress/api.md) | The api lane |
| [`docs/progress/app.md`](progress/app.md) | The app lane |
| [`docs/progress/web.md`](progress/web.md) | The web lane |

Each holds **Done**, **In progress**, **Next**, **Blockers / waiting for the founder** and **Needs from the other lanes**. A request to another lane goes in the asking lane's own file, under "Needs from the other lanes", naming the lane asked; the lane asked answers in its own file. This page itself changes only when a lane is added.
