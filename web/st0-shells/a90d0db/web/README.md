# web/st0-shells at a90d0db

Stage 0, slice 9 (web), after the three independent reviews' fixes: Playwright screenshots from the smoke tests, run in the web thread's session against the built apps (`next start`) and, for Studio, the contract's Prism mock behind the test-only front (`apps/studio/e2e/api-front.ts`).

- `studio/`: S01 / Connexion and S01 / Bureau, 26 states, each at 390 and 320 points, 390 with 200 % text, and 1280 (the loading skeleton at 390 and 1280; the open narrow menu at 390, 320 and 200 %; the rail's keyboard focus at 1280).
- `site/`: the placeholder home, the three legal and support pages' places, the 404.
- `contact-<app>-<width>.jpg`: one sheet per app and width.

New since a363ce8: loading, an expired code, too many attempts, a locked account, the API not answering at sign-in, the four reasons the sign-in starts again (`motif-fin`, `-session`, `-refus`, `-etape`), the enrolment before its key and when it isn't open, a refusal with its reference, the open narrow menu, the rail's focus ring, the 404.

Every state is built from spec (`design/reference/INVENTORY.md`): no final frame exists yet; handoff 1 asks for S01's.
