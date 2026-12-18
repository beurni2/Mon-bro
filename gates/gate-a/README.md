# Gate A: Stage 1 and Stage 2, a shop answers and a buyer collects

The founder passed Gate A on 2026-12-18 at 16:29 UTC, in the web thread: "gate A passed". The answer came before this report was assembled. The api and web lanes' parts were already here, written on 17 and 18 December. The app lane finished last, so it assembled the report after the answer (`docs/MILESTONES.md`, "Joint gates"; `docs/plans/stage-2.md` section 4).

- **`gate-a.pdf`:** the report, 49 A5 pages, readable on a phone. It holds:
    - the checks and what the gate leaves open;
    - the api part;
    - the web part;
    - the app part, with 17 pictures.
- **`api/`:** the api lane's part (`api-part.md`, `main` at `dc655b3`), its logs and scripts.
- **`web/`:** the web lane's part (`web-part.md`, `main` at `8ef9130`), its `dev` probe and its log.
- **`app/`:** the app lane's part (`app-part.md`, `main` at `8b8c1c5`):
    - `beside/`: the 17 pictures, copied from `main/8b8c1c5/app/`;
    - `logs/ci-node-8b8c1c5.txt`: `ci`'s "node" job on `main` at `8b8c1c5`, run 50260529552.
- **`report/`:** how the PDF was made. Running `python3 build.py` then `node pdf.cjs` turns `cover.md` and the three parts into `gate-a.pdf`. It needs pandoc, Playwright's Chromium and Source Sans 3. The scripts' paths are the app session's, under `/tmp/gatea`.
