# Stage 4: Relevés, in Studio (`web/st4-statements`, `web/st4-corrections`)

Slice 6 of `docs/plans/stage-4-web.md` (S12; F13; FQ127; T40 to T44, T56), in two pull requests: reading what differs, asking and following it; then correcting it. Every day the server fetches the partner's statement and compares it with our accounts, line by line. Studio must say, in plain words, whether the two agree, what doesn't, what money that holds, and what to do about it.

## 1. Where it is

« Relevés » and « Différences » join Finances, after « Versements », for administration and finance.

- **« Relevés du partenaire »,** `/finances/releves`: one line a day, the last first, « Tout concorde » or how many differences are left to settle. A day whose statement hasn't come is named above the list: the server keeps asking, and nobody uploads one.
- **One statement,** `/finances/releves/<id>`: that day's differences; then the day's sums on each side, at the start, in, out, corrections, at the end. What earlier days left is said to come from them, so a day whose movements all agree never hides it; what the day itself began with, more or less, isn't: it's a difference of that day's. When it's both, the page says that it counts what they left too. The partner's file itself is never here (T56).
- **« Différences »,** `/finances/differences`: « À régler » first, then « Réglées ».
- **One difference,** `/finances/differences/<id>`: what differs in one sentence, then what Mon Bro has and what the partner has, side by side; what money it holds; the payment, the refund or the payout it's about; its proofs, its corrections and its history. It's a record of its own: no case is opened beside it (F13).
- **À traiter** gains « Différences à régler », once the API counts them. A payment, a refund, a payout and an amount held lead to their difference.

## 2. The words

« Différence », never « Écart » nor « Rapprochement ».

| Kind | Title | What it says, after what moved |
|---|---|---|
| `ours_only` | Chez nous seulement | Its sum, and that the partner's statement doesn't have it |
| `partner_only` | Chez le partenaire seulement | Its sum, and that by our accounts this money didn't move; or, for money that came in, that Mon Bro had noted nothing for it; or, for money that no line of a statement has, that the account began that day with as much more, or less, than the evening before, or, on its first day, already had it, or lacked it (`stage-4-off-statement.md`) |
| `twice` | En double chez le partenaire | Each side's sum, and how many times the partner has it |
| `amount` | Montants différents | Each side's sum |

| State | Label |
|---|---|
| `open` | À régler |
| `correction_proposed` | Correction à approuver |
| `settled` | Réglée: explained by the partner, by a correction, or by giving the money back |

## 3. The first pull request, `web/st4-statements`

Everything above, and three things to do that change no account by themselves:

- **« Vérifier le statut »:** asks the partner about that very movement, with a reason. If its answer explains the difference, our accounts take it and it's settled (T34); no money moves.
- **« Suivi »:** who follows it and when they look again, as for a refund (`src/follow.ts`, `finances/follow.tsx` and `finances/follow-step.ts`, now shared with S10).
- **« Joindre une preuve »:** the form of a case about money (S07), for a difference, whatever its state.

The corrections others proposed are listed, to be read; proposing and deciding come with the second.

## 4. The second, `web/st4-corrections`

- **« Proposer une correction »:** one of those the server offers, each with what it would do and the money it would free. No sum is typed (T43). The reason is kept. One that needs the partner's written answer says so and leads to « Joindre une preuve ». While another refund or payout must be answered first (`options_wait_for`), the page says which one. Where a payment is counted for its order after all, what goes back to the buyer is said beside it (`refund_xof`).
- **« Approuver » or « Refuser »,** by another person than whoever proposed it (FQ127); whoever proposed it may withdraw it. The page names the shop whose money it frees, and how much; the money leaves only with a later payout.
- **« Rendre cet argent »:** what no order holds of a debit goes back to whoever paid it, by a refund the server sends.
- **A payment the partner took back** (S07): who bears it, the shop or Mon Bro, proposed and approved the same way.

## 5. Choices

- **Two pages next to each other, not one inside the other.** A payment and a refund can differ before any statement comes, so « Différences » isn't under « Relevés ».
- **A sum only asked for** is said: Mon Bro's accounts don't hold a payment of another sum than the one asked.
- **The two sides are shown as they were compared.** A correction never changes them (T40): it's listed under them.
- **No export, and no upload:** the server fetches the statement, and the figures are on the page.
- **What a statement's lines agree on isn't listed,** only counted: the page is about what differs.

## 6. Tests first

- `src/statements.test.ts` and `src/differences.test.ts`: every value of the contract's lists has its words, and one it adds fails; an answer that can't be read whole is refused; no sum is worked out (T38); a field Studio doesn't show never leaves the server.
- `src/difference-steps.test.ts`: the question, the follow-up and their refusals; `src/proof-steps.test.ts` gains the difference's proof.
- `e2e/statements.spec.ts`: a day that agrees, one that differs, one missing; F13 as Studio sees it, a refund of 500 F more at the partner that holds one sale and nothing else; each kind; asked, followed, proved; settled; a role taken back; each size.
- `areas.test.ts`, `work.test.ts`, `e2e/pages.ts`, `navigation.spec.ts`, `overview.spec.ts` gain the new pages.

## 7. On `dev`

« Relevés indisponibles » until the api lane's `api/st4-reconciliation`.
