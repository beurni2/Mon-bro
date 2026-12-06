# The brand

The founder's brand V1, as delivered on 5 December 2026 in his V1 handoff, and in `Mon_Bro_Brand_Masters_V1.zip` the same day, which holds the same files without the guide and the preview. Every file here but this README is byte-identical to its copy in `docs/reference/v1-handoff/brand/`, where the brand guide PDF stays. It is final: nobody redraws or edits it, and only a revision the founder delivers himself replaces it (ADR-006, ADR-021). The guide's words are transcribed in `docs/mon-bro-brand-guide-v1.md`.

| Folder or file | What it is | Where it's used |
|---|---|---|
| `logos/Mon_Bro_Wordmark_{Forest,Cream,Black}.svg` and `.png` | The outlined wordmark, "Mon Bro", whose B is two clipped price tags. Forest on cream or white; cream on dark forest; black for single-ink printing (brand p2) | Studio's rail (cream, "reversed"), the public pages' header (forest), the brand's own materials. At least 96 points wide in an interface |
| `logos/Mon_Bro_Symbol_{Forest,Cream,Black}.svg` and `.png` | The B alone | Beside Home's greeting (B04), at 20 points or more |
| `icons/Mon_Bro_App_Icon.svg`, `icons/Mon_Bro_App_Icon_1024.png` | The app icon's master: the sunshine B on forest, full bleed. The PNG is opaque RGB, as App Store Connect requires | The app's icon from Stage 0's store configuration |
| `icons/ios/AppIcon.appiconset/` | One 1024-pixel universal image, the same file as the master PNG | iOS builds |
| `icons/android/res/` | Density PNGs (`mipmap-*`), the adaptive icon (forest background, vector foreground) for API 26 and later, and the monochrome layer for themed icons from API 33, as `@mipmap/ic_launcher_mon_bro` | Android builds |
| `icons/web/` | The favicon (ICO and SVG), PNGs at 180, 192 and 512, a maskable 512, and `manifest.webmanifest` (French, forest theme, cream background; its `start_url` is set per deployment) | The site and Studio |
| `tokens/mon_bro.json`, `tokens/mon_bro.css` | Every colour (forest, sunshine and its soft tint, cream, surface, ink, secondary, coral and its soft tint, critical, control), Source Sans 3 with tabular figures, the type scale, the spacing scale, the radii and the 48-point touch target | `packages/design-tokens`, generated from the JSON |
| `templates/Mon_Bro_Share_{Offering,Buying}_Plan.svg` and `.png` | The share cards at 1200×630 for a Plan d'offre and a Plan d'achat, with example data | The site's share images (W01, W04), filled from the public record with a snapshot time |
| `Mon_Bro_Brand_Preview.png` | The wordmark beside the app icon | Reference only |

## Notes for the build

- **There is no sunshine wordmark.** The guide's cover shows the wordmark in sunshine on forest, but its rules say to use the cream artwork on dark forest (brand p2), and only forest, cream and black are supplied. Use those.
- **The share templates name Open Sans** for their live text, while the brand's interface face is Source Sans 3. The share images are set in Source Sans 3, the face the brand specifies, unless the founder says otherwise (`../INVENTORY.md`, "Known differences").
- **The offering template says "24 acomptes confirmés sur 30".** FQ7 decides the count's words; the default is "paiements confirmés".
- **The tokens have no 12/16 size** for the compact tab label that ux §02 allows; handoff 0's component sheet settles the tab bar's type.
- **Coral #E05C48** is under 4.5:1 contrast on every surface, so it never carries body-size text (T49).
- The SVGs are plain paths and text, with no scripts or external references (checked on 5 December 2026).
