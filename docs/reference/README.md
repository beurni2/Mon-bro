# The founder's bundle, as delivered

`v1-handoff/` is the founder's V1 handoff, `Mon_Bro_V1_Handoff.zip` (SHA-256 `ee5a846e615aeb48234730803fea6c6d78bed2f6ae3f31dd897b2ef06e2794ac`), received on 5 December 2026, unpacked as it arrived. It holds his README, the brand guide and brand files (`brand/`), and the two specifications (`specifications/`). The PDFs are the canonical editions.

**Left out:** the two Word files (`specifications/*.docx`). The founder keeps them; their hashes are in the manifest.

**The name.** The product was called Faso Bro until 3 December 2026, then Allo Bro until 5 December, before anything reached the repository. The founder sent the handoff under each name, on 2, 3 and 5 December. Each edition was compared with the one before it, on the day it arrived: they differ only in the name, the edition date and the wordmark drawn from the name. The three PDFs' words match once the name is mapped back, and the only pictures that changed are the wordmarks, the two share cards, and the renders of S10 and W01, where the wordmark or the name appears. Only this edition is kept.

**Check it:**

```bash
(cd docs/reference/v1-handoff && sha256sum -c --ignore-missing ../MANIFEST-v1-handoff.sha256)
```

Every file but the two Word files must report `OK`.

**The working editions in `docs/`:**

| Edition | Made from | Checked |
|---|---|---|
| `docs/mon-bro-build-spec-v1.md` | The founder's own Markdown edition, `v1-handoff/specifications/Mon_Bro_Marketplace_Build_Specification_V1.md`, with only the wordmark's image path changed | Sections 01 to 41 match the PDF word for word, apart from line-break hyphens and section labels. Its cover is shorter than the PDF's: the PDF's cover box (the three experiences, the release boundary, the fan example) restates what sections 01 and 13 say |
| `docs/mon-bro-uiux-spec-v1.md` | The founder's Word file, converted with pandoc 3.1.3. Each picture points at its named PNG in `design/reference/ux-v1/`, and the wordmark at the brand's SVG; picture tables became paragraphs, and underline tags in links were dropped | Its words match the PDF's, apart from the pictures' alt texts, which the Word file adds, line-break hyphens and the two link targets |
| `docs/mon-bro-brand-guide-v1.md` | A transcription of the brand guide's six pages | Word for word, page by page |

The renders in `design/reference/ux-v1/` are the Word file's own images, byte for byte: all 32 but the first, the wordmark, which is `design/reference/brand/logos/Mon_Bro_Wordmark_Forest.png`. The brand files in `design/reference/brand/` are byte-identical to their copies in `v1-handoff/brand/`; that folder adds only its README, and leaves the brand guide PDF here.

Nothing here is edited. A later edition from the founder goes beside this one, in its own folder, with its own manifest (ADR-021).
