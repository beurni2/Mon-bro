#### 2026-12-31 01:15 UTC · app · app/st6-listed-first · PR #590

**Did:** The journal and the progress file take PR #590's number, its pictures and its checks. No code moves.

**Why:** The PR opened once `ci` was green on the head with `main`'s PR #588 (`9207d8f0c`) merged in.

**Verified:** `ci` 52875176390 passed at `acd881788`; the `app` run 52869027992 at `dac3a3e`, whose app is the same: 2,688 shots, 47 new states and 19 gone (the log entry of 00:16 UTC said 41 and 16, a count of inventory rows). Each other shot was compared with `app/st6-stock-in-products/64f9c6d/app/`: only the pages this branch changes moved, besides carets and clocks. The new ones were read at 390 and 320 points and at 200 % text. On `main` at `9207d8f0c`, `ci` 52874495277 passed.

**Not verified:** On a phone and on `dev`; TalkBack and VoiceOver. At 320 points with the keyboard up, « Écris le produit que tu cherches. » is behind the button's bar: the field is outlined and the sentence is spoken.

**Decisions and questions:** None.

**Next:** The founder's card at this head, the coordinator's go, the merge, then `main`'s runs to their end.
