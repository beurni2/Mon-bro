# Mon Bro — V1 handoff

Start with the six-page [brand guide](brand/Mon_Bro_Brand_Guide_V1.pdf). The buyer-facing app name is **Mon Bro**. The product line is **Cherche mieux. Compare les prix. Paie moins, ensemble.**

## Specifications

- [Marketplace build specification](specifications/Mon_Bro_Marketplace_Build_Specification_V1.pdf) · [Word](specifications/Mon_Bro_Marketplace_Build_Specification_V1.docx) · [Markdown](specifications/Mon_Bro_Marketplace_Build_Specification_V1.md)
- [UI/UX design specification](specifications/Mon_Bro_Marketplace_UI_UX_Design_Specification_V1.pdf) · [Word](specifications/Mon_Bro_Marketplace_UI_UX_Design_Specification_V1.docx)

## Brand files

| Use | File or folder |
|---|---|
| Primary wordmark | [Forest SVG](brand/logos/Mon_Bro_Wordmark_Forest.svg). The full two-word name is outlined for consistent rendering. |
| Small symbol | [Forest B](brand/logos/Mon_Bro_Symbol_Forest.svg). Cream and black editions and transparent PNG exports are in the same folder. |
| Launcher and storefront | [1024 × 1024 opaque PNG](brand/icons/Mon_Bro_App_Icon_1024.png) and [SVG master](brand/icons/Mon_Bro_App_Icon.svg). |
| UI colors and type | [JSON tokens](brand/tokens/mon_bro.json) and [CSS variables](brand/tokens/mon_bro.css). Source Sans 3 is the specified UI face, with a system sans fallback. |
| Shared offering plan | [Editable SVG](brand/templates/Mon_Bro_Share_Offering_Plan.svg) and [PNG preview](brand/templates/Mon_Bro_Share_Offering_Plan.png). |
| Shared buying plan | [Editable SVG](brand/templates/Mon_Bro_Share_Buying_Plan.svg) and [PNG preview](brand/templates/Mon_Bro_Share_Buying_Plan.png). |

## Platform handoff

- **iOS**. Import `brand/icons/ios/AppIcon.appiconset` into the asset catalog. Select it as the AppIcon set and use **Mon Bro** as the display name.
- **Android**. Merge `brand/icons/android/res/` into the app resources. The launcher resource is `@mipmap/ic_launcher_mon_bro`. Set the app label to **Mon Bro**. The folder includes legacy density PNGs, adaptive foreground and background, and a monochrome drawable for themed launchers.
- **Web**. Keep the icons beside `brand/icons/web/manifest.webmanifest` when copying them to the public asset directory. Link the manifest and favicon from the page head. Set the manifest start URL to the deployed app’s entry point. The apple touch icon export is `mon_bro-180.png`.
- **French copy**. The three product names are **Trouve-moi ça**, **Le Prix du Jour** and **Les bons plans**. The short navigation label is **Bons plans**. Espace Pro identifies merchant mode and Founder Studio identifies the operational console.
- **Sharing**. Both share previews use example data. Populate the issuing shop or creator, price type and snapshot time from the public plan record. Merchant plans use confirmed payments. Buyer plans use expressions of interest. Each preview opens the corresponding public URL. Public exports omit private offers, member lists, phone numbers and pickup codes.
