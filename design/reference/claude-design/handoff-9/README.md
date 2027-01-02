# Mon Bro — Handoff 9 : Plans d’achat

Treize états acheteur et boutique, dans l’ordre du brief.

- `Mon_Bro_Handoff_9_Plans_d_achat.pdf` : atlas vectoriel, un écran par page, avec texte sélectionnable et titre exact sous l’écran.
- `png/frames/` : un PNG à 2× par écran avec son titre.
- `svg/frames/` : mêmes écrans en SVG avec texte éditable. Installer les polices fournies avant modification.
- `fonts/` : Source Sans 3 et sa licence OFL.
- `manifest.json` : ordre, dates, dimensions de chaque écran et de son export.
- `NOTES_ET_DECISIONS.md` : réponses aux quatre questions, proposition de phrase pour le fondateur et différences avec les sources.
- `ajouts-locaux.json` : séparateur opaque employé dans ces exports, hors des tokens de marque.
- `make_frames.py` : générateur des SVG ; requiert Pillow et les polices fournies. PNG et PDF ont été exportés depuis ces SVG.

Les maquettes sont statiques : elles ne publient rien, ne modifient aucune zone et ne réalisent aucun paiement. Le titre occupe 46 points au-dessous du plan de travail ; chaque écran fait 390 points de large et au moins 844 points de haut. Les écrans plus longs correspondent à un contenu à faire défiler.
