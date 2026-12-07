# web/st0-studio-frames at d6d9713

Studio's S01 / Connexion and S01 / Bureau built from handoff 1's frames F46 and F47, with PR #9's sign-in contract, after the three independent reviews of `c5a32ff` (`docs/plans/stage-0-web-studio-frames.md`; the journal's 16:25 UTC entry). Playwright screenshots from the smoke tests, run in the web thread's session against the built app (`next start`) and the contract's Prism mock behind the test-only front (`apps/studio/e2e/api-front.ts`).

- `frame-F46-beside-S01-connexion-second-facteur-invalide.jpg` and `frame-F47-beside-S01-bureau.jpg`: each frame (left, from Claude Design's `Mon_Bro_Design_Handoff_1.zip`, `png/frames/`, scaled to 1280 × 800) beside Studio's screenshot at 1280 (right, its first 800 points).
- `studio/`: 26 states, each at 390 and 320 points, 390 with 200 % text, and 1280 (the loading skeleton at 390 and 1280; the open narrow menu at 390, 320 and 200 %; the rail's keyboard focus at 1280).
- `contact-studio-<width>.jpg`: one sheet per width.

Changed since `c5a32ff`:
- `S01-connexion-compte-bloque`: the field's cells dashed and the button disabled.
- `S01-connexion-code`: the waiting "Recevoir un nouveau code" dashed, with F07's clock; the destination line in secondary text, without a full stop.
- `S01-connexion-second-facteur-invalide` and `S01-connexion-code-invalide`: one critical frame round the cells, critical as the focus ring.
- `S01-connexion-enrolement-320` and `-390-200`: the key wraps between its groups of four.
- `S01-bureau-*`: "Pas encore disponibles" and the rail's focus ring in cream, not sunshine; the market's three numbers on one line.
- `S01-bureau-refuse` is gone: a session the overview refuses is now signed out, and the sign-in says why (`S01-connexion-motif-refus`).

Known differences from the frames (the plan lists them): the authenticator's digits show instead of dots, and the tries left follow F46's wrong-code line (D5); the current step is bold in the panel; the field's message is in body text, where F46 sets it at 14 points; F47's third tile, case table, zones and paid-joins panel wait for Stage 1; the roles sit under the title and "Se déconnecter" stays at the rail's foot.
