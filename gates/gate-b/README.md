# Gate B: prices that tell the truth, and money that adds up

Stages 3 and 4, with Stage 2A's evaluation. Every franc here is made up (T44). The founder's answer: see `docs/GATES.md` on `main`.

- **`gate-b.pdf`:** the report, 48 A5 pages, readable on a phone. It holds:
    - the checks, the walk on `dev` and what the gate leaves open;
    - the api part, with the money week's table;
    - the web part, with 15 pictures of Studio's money pages;
    - the app part, with its pictures beside their final frames.
- **`api/`:** the api lane's part (`api-part.md`, `main` at `769a490`), the money week's table (`diary.md`) as `tests/src/money/gate-b.test.ts` printed it, and `dev/`: what the script `money` read of the six purchases on both days, and Le Prix du Jour's public answer before and after the clock's move.
- **`web/`:** the web lane's part (`web-part.md`), its pictures and its logs.
- **`app/`:** the app lane's part (`app-part.md`), its pictures and its logs.
- **`ai/`:** the evaluation's last run (25 December).
- **`report/`:** how the PDF was made: `python3 fill.py`, `python3 build.py`, then `node pdf.cjs`. It needs pandoc, Playwright's Chromium and Source Sans 3. The scripts' paths are the api session's, under `/tmp/gateb`.
