# Mon Bro — Handoff 8 : Plans d’offre

Dix-sept états acheteur et boutique, dans l’ordre demandé.

- `Mon_Bro_Handoff_8_Plans_d_offre.pdf` : atlas à raison d’un écran par page ; le titre exact est sous chaque écran.
- `png/frames/` : un PNG à 2× par écran, avec son titre au-dessous.
- `svg/frames/` : les mêmes écrans en SVG avec texte éditable. Installer les polices fournies avant de modifier les fichiers.
- `fonts/` : Source Sans 3 et sa licence OFL.
- `manifest.json` : ordre, dates, dimensions de l’écran et dimensions de l’export.
- `NOTES_ET_DECISIONS.md` : réponses aux questions, différences avec les sources et points à valider.
- `ajouts-locaux.json` : précision sur le séparateur opaque de cette livraison, hors des tokens de marque.
- `make_frames.py` : générateur des SVG ; nécessite Pillow et les polices incluses. Les PNG ont été exportés depuis ces SVG à 192 dpi.

Les maquettes sont statiques : elles ne publient rien, ne se connectent à aucun opérateur et ne réalisent aucun paiement. La zone du titre fait 46 points de haut et se trouve en dehors de l’écran ; chaque écran mesure 390 points de large et au moins 844 points de haut.
