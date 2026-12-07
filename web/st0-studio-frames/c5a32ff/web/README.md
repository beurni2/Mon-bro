# web/st0-studio-frames at c5a32ff

Studio's S01 / Connexion and S01 / Bureau built from handoff 1's frames F46 and F47, with PR #9's sign-in contract (`docs/plans/stage-0-web-studio-frames.md`). Playwright screenshots from the smoke tests, run in the web thread's session against the built app (`next start`) and the contract's Prism mock behind the test-only front (`apps/studio/e2e/api-front.ts`).

- `frame-F46-beside-S01-connexion-second-facteur-invalide.jpg` and `frame-F47-beside-S01-bureau.jpg`: each frame (left, from Claude Design's `Mon_Bro_Design_Handoff_1.zip`, `png/frames/`, scaled to 1280 × 800) beside Studio's screenshot at 1280 (right, its first 800 points).
- `studio/`: 27 states, each at 390 and 320 points, 390 with 200 % text, and 1280 (the loading skeleton at 390 and 1280; the open narrow menu at 390, 320 and 200 %; the rail's keyboard focus at 1280).
- `contact-studio-<width>.jpg`: one sheet per width.

New since `web/st0-shells`: the second factor's help opened (`S01-connexion-second-facteur-aide`). Every sign-in state now has F46's forest panel and step cards; the overview has F47's rail, head, badge and tiles.

Known differences from the frames (the plan lists them): the authenticator's digits show instead of dots, and the tries left follow F46's wrong-code line (D5); F47's third tile, case table, zones and paid-joins panel wait for Stage 1; the roles sit under the title and "Se déconnecter" stays at the rail's foot.
