#### 2026-12-11 04:36 UTC · api · api/st2-contract-demand · PR #92
**Did:** `OfferCreate` and `OfferRevise` (`packages/contracts/src/schemas/intents.ts`) take `quantity` again, as spec §28's `POST /intents/{id}/offers` lists it, held to the request revision's quantity (INVALID_REQUEST naming `quantity` otherwise), so every offer stays for the requested quantity (spec §5). The test "answer a lead from one of the branch's registrations…" now refuses an offer without its quantity, or with 0. The plan's reading and its test line say so.
**Why:** The review's fix had dropped the field; reading spec §28 again while drafting part 3, its table names quantity among the offer's inputs. The founder hadn't answered the card at `d8ecbc5`, so it's asked again at this head.
**Verified:** `packages/contracts` 901 (contract 838, mock 63), `openapi.ts` written, eslint, prettier, typecheck; the journal's checks, guard 1, `log_numbers.py`.
**Not verified:** `ci` on this commit.
**Decisions and questions:** None.
**Next:** `ci`; withdraw the card at `d8ecbc5`; `mergeable_state`, a trial merge and a new card at this head.
