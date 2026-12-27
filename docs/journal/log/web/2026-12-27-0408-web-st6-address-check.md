#### 2026-12-27 04:08 UTC · web · web/st6-address-check · PR none

**Did:** Studio's check of one address, for the addresses a shop adds after its file was sent (S03, FQ146).
- « Nouvelles adresses », beside « Boutiques »: those that wait, the oldest first; the other states by the filter.
- One address: its shop and where its file stands, what was sent, its history, and three answers, on the shop's file's own forms. Each answer says before it's sent what buyers will see, by where the shop's file stands, and that it can't be taken back.
- The shop's page says where each such address stands, with the way to it, and leaves it out of the file's evidence, scope and count. A file's approval names the addresses already approved that open with it.
- `docs/plans/studio-address-check.md`; eight rows in the inventory, one updated.

**Why:** The founder's answer to FQ146: an address is checked before it sells. One of the corrections before Stage 6's building.

**Verified:** 1,598 unit tests; the browser tests of the address's pages, the shop's file, the shops, every form and every resend (263), and of every page at the four sizes (90), on the mock; `tsc`, ESLint, Prettier, the copy lint; the pictures read at 390 and 1280. A fresh review, no leak and nothing crossing between a file and an address: « Modifier » on an address's approval gives the focus back to its text; a file's approval names the addresses already approved that open with it; a refused shop has its own words; each photo says its address; a waiting file with addresses added since is tested.

**Not verified:** With a real address on `dev`: the app's page that sends one isn't built yet.

**Decisions and questions:** None new; FQ146's defaults stand.

**Next:** `ci` green, the PR, the founder's decision card and the coordinator's go.
