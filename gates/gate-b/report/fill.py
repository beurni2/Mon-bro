# fill.py: day 2's results into the report's two parts, from the templates.
import sys
SEEN = sys.argv[1] if len(sys.argv) > 1 else "PREVIEW: what you saw goes here."
OPEN439 = "merges after this report; the 75 are read again after it."
R = {
 'D-LATE': "Confirmed, 14 500 taken, once",
 'D-TWICE': "Given back: one refund, confirmed once",
 'D-TWODAYS': "Still sent, not confirmed: late, and in Studio's list to check",
 'D-MISSTATE': "The statement of 26 December says 180 000: a difference, and that sale's money held",
 'D-REPORT': "Your report holds that sale's money",
 'D-TAKEBACK': "Still taken back; Studio's case says who has to give the money",
 'D-PRICES': "**The clock moved 25 hours** ([run](https://github.com/beurni2/Mon-bro/actions/runs/52023231245)), and the purchases were read again ([run](https://github.com/beurni2/Mon-bro/actions/runs/52023364328)). A minute before, Le Prix du Jour gave the Hisense TV two shops and a lowest price of 146 500 F CFA. A minute after, no shop and no price: « Demander le prix » takes their place. No script removed them; the hour did.\n\n**What you saw, on 26 December:** " + SEEN,
}
s = open('src/api-part.tpl.md').read()
for k, v in R.items():
    assert s.count('@@'+k+'@@') == 1, k
    s = s.replace('@@'+k+'@@', v)
a = "`main` at `769a490` is live there: `deploy-dev`"
assert s.count(a) == 1
s = s.replace(a, "`main` at `769a490` was live there: `deploy-dev`")
a = "is corrected in the server (`docs/plans/stage-3-price-evaluation.md` section 7), on a branch that merges after this report; the 75 are read again after it."
assert s.count(a) == 1
s = s.replace(a, "is corrected in the server (`docs/plans/stage-3-price-evaluation.md` section 7; [PR #439](https://github.com/beurni2/Mon-bro/pull/439), merged on 26 December at 23:19 UTC); the 75 are read again after it, and the figures go in the api thread.")
open('src/api-part.md', 'w').write(s)
c = open('src/cover.tpl.md').read()
WALK = """You did it on 26 December 2026. Everything is still there, at the sample shop Boutique Awa (Pissy), for your first test number:

- **In the app:** « Mes paiements » has the six purchases, and Le Prix du Jour asks shops again since the prices left.
- **In Studio:** the refund 65EG-WNBW, two days late; the difference about 2SWJ-5YEN; the two sales whose money is held; your report and the money to recover, in Dossiers. The web part's section 6 has each step.

""" + SEEN
for k, v in {'WALKSTATE': "Both days are played, and you have seen them.", 'WALK': WALK}.items():
    assert c.count('@@'+k+'@@') == 1, k
    c = c.replace('@@'+k+'@@', v)
open('src/cover.md', 'w').write(c)
