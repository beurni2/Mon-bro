#### 2026-12-09 20:48 UTC · web · web/st1-contact-sheets · PR none
**Did:** Cut each width's contact sheet into pages that stay under ImageMagick's height limit: `tools/ci/web_evidence.py` `pages` groups a width's screenshots, in order, while their rows of tiles (each as tall as the page's tallest shot, scaled to the sheet's width at 1280, plus label and margins) stay under 24 000 pixels; `contact_sheets` makes one `montage` a page and names the pages `contact-<app>-<width>-p<n>.jpg` when there's more than one; `SHEET` takes those names, so `check` keeps refusing anything else; `png_size` reads a screenshot's size from its header and refuses anything that isn't a PNG before `montage` sees it. `docs/LIMITATIONS.md` records the limit.
**Why:** the `web` run 48395051955 on `web/st1-studio-controls` failed at `montage` ("width or height exceeds limit") with 88 Studio shots at 1280; Studio's 390, 320 and 390-200 sheets were over it too. T58: CI configuration in its own PR.
**Verified:** `python3 tools/ci/web_evidence_test.py` (47 tests, 7 new: the pages' rules with headers only, a real cut in two pages each under its budget, the names, a GIF refused at its header and a PNG header on a GIF's body still refused by `png:`); slice 4's 335 Studio screenshots made nine pages, the tallest 18 099 pixels; `python3 tools/ci/journal_check.py --branch`.
**Not verified:** `ci` and `web` on this push (next).
**Decisions and questions:** A page's height is counted as if every tile were its tallest shot, so pages are often shorter than the budget; the budget is 24 000, under the policy's 32 768, so a label or margin larger than counted still fits. A width with one page keeps its old name.
**Next:** push, the review, then the PR (section 1.4).

---
