#!/usr/bin/env python3
"""Build gates/gate-a/gate-a.pdf's HTML from the cover and the three parts."""
import html
import re
import subprocess
from pathlib import Path

ROOT = Path("/tmp/gatea")
EV = "https://github.com/beurni2/Mon-bro/blob/evidence/gates/gate-a"
FONTS = Path(
    "/tmp/wt-receipt/node_modules/.pnpm/@expo-google-fonts+source-sans-3@0.4.2/"
    "node_modules/@expo-google-fonts/source-sans-3"
)

PICTURES = [
    ("B05-resultats", "B05 / Résultats: Ben's television, chosen from the catalog (A03)"),
    ("B06-etape-1", "B06 / Étape 1: the quantity, the private budget and the details (A03)"),
    ("B07-recherche-publiee", "B07 / Recherche publiée: the shops counted, without the budget (A03)"),
    ("M05-detail", "M05 / Détail: the shop's view of the request, with no budget (A03, UX02)"),
    ("M07-variante-et-etat", "M07 / Variante et état: a registration names the exact variant, its condition and its availability (CAT-02, CAT-03)"),
    ("M07-mettre-en-pause", "M07 / Mettre en pause: a paused product stops new requests reaching the branch (CAT-03, CAT-06)"),
    ("M07-produit-propose", "M07 / Produit proposé: a missing product proposed, with consent; it grants nothing yet (CAT-04)"),
    ("M06-apercu-acheteur", "M06 / Aperçu acheteur: the private offer as the buyer will see it (A03)"),
    ("B09-comparer", "B09 / Comparer: the offers on equal terms, the same fields on every card (A03)"),
    ("B22-rupture-de-stock", "B22 / Rupture de stock: the second attempt loses, said plainly (A08)"),
    ("B22-a-retirer", "B22 / À retirer: the reservation that won the last unit (A08)"),
    ("B23-pret-a-retirer", "B23 / Prêt à retirer: the buyer's pickup code (A10)"),
    ("M17-retrait-code-invalide", "M17 / Code invalide: a wrong code refused (A10)"),
    ("M17-retrait-mauvaise-boutique", "M17 / Mauvaise boutique: a code for another branch's order is refused like any wrong code, naming no order (A10, T25)"),
    ("M17-retrait-deja-remis", "M17 / Déjà remis: a repeat returns the recorded receipt (A10, UX09)"),
    ("M17-retrait-remise-confirmee", "M17 / Remise confirmée: the handover done once (A10, UX09)"),
    ("B24-paye-en-boutique", "B24 / Payé en boutique: the buyer's receipt"),
]


def to_html(md: str) -> str:
    return subprocess.run(
        ["pandoc", "-f", "gfm", "-t", "html5", "--no-highlight"],
        input=md, capture_output=True, text=True, check=True,
    ).stdout


def absolute(md: str, part: str) -> str:
    """Point a part's relative links at the evidence branch."""
    def fix(m):
        text, target = m.group(1), m.group(2)
        if re.match(r"^[a-z]+:", target) or target.startswith("#"):
            return m.group(0)
        return f"[{text}]({EV}/{part}/{target})"
    return re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", fix, md)


def shift(md: str) -> str:
    """Each part's headings one level down, under its Part heading."""
    return re.sub(r"^(#{1,5}) ", lambda m: "#" + m.group(1) + " ", md, flags=re.M)


def figures() -> str:
    out = []
    for i, (name, caption) in enumerate(PICTURES, 1):
        out.append(
            f'<figure><img src="file://{ROOT}/app/beside/beside-{name}.jpg" alt="">'
            f"<figcaption><b>{i}.</b> {html.escape(caption)}</figcaption></figure>"
        )
    return '<div class="pictures">' + "".join(out) + "</div>"


def main() -> None:
    cover = to_html((ROOT / "cover.md").read_text())
    parts = []
    for label, part, path in [
        ("Part 1", "api", ROOT / "src/api-part.md"),
        ("Part 2", "web", ROOT / "src/web-part.md"),
        ("Part 3", "app", ROOT / "app/app-part.md"),
    ]:
        md = shift(absolute(path.read_text(), part))
        body = to_html(md)
        if "@@PICTURES@@" in body:
            body = body.replace("<p>@@PICTURES@@</p>", figures())
        parts.append(f'<section class="part"><p class="kicker">{label}</p>{body}</section>')
    css = f"""
@font-face {{ font-family: SS3; src: url(file://{FONTS}/400Regular/SourceSans3_400Regular.ttf); font-weight: 400; }}
@font-face {{ font-family: SS3; src: url(file://{FONTS}/600SemiBold/SourceSans3_600SemiBold.ttf); font-weight: 600; }}
@font-face {{ font-family: SS3; src: url(file://{FONTS}/700Bold/SourceSans3_700Bold.ttf); font-weight: 700; }}
@page {{ size: A5; margin: 11mm 10mm 12mm 10mm; }}
html {{ font-family: SS3, sans-serif; font-size: 9.6pt; line-height: 1.38; color: #172D25;
  font-variant-numeric: tabular-nums; }}
h1 {{ font-size: 17pt; color: #14533C; margin: 0 0 4mm; line-height: 1.15; }}
h2 {{ font-size: 12.5pt; color: #14533C; margin: 5mm 0 2mm; border-bottom: 0.6mm solid #FFD447; padding-bottom: 1mm; }}
h3 {{ font-size: 10.5pt; color: #14533C; margin: 4mm 0 1.5mm; }}
h4, h5 {{ font-size: 9.8pt; margin: 3mm 0 1mm; }}
p {{ margin: 0 0 2mm; }}
ul, ol {{ margin: 0 0 2mm; padding-left: 5mm; }}
li {{ margin: 0 0 0.6mm; }}
a {{ color: #14533C; text-decoration: underline; text-decoration-color: #E05C48; word-break: break-all; }}
code {{ font-family: SS3, sans-serif; font-weight: 600; background: #FAF8F2; padding: 0 0.6mm; border-radius: 0.6mm;
  overflow-wrap: break-word; }}
table {{ border-collapse: collapse; width: 100%; font-size: 8pt; line-height: 1.3; margin: 1mm 0 3mm; }}
th {{ background: #14533C; color: #FFFEFA; text-align: left; font-weight: 600; }}
th, td {{ border: 0.25mm solid #d9ddd4; padding: 1.1mm 1.3mm; vertical-align: top; overflow-wrap: break-word; }}
tr:nth-child(even) td {{ background: #FAF8F2; }}
tr {{ break-inside: avoid; }}
.cover h1 {{ font-size: 20pt; }}
.part {{ break-before: page; }}
.kicker {{ font-weight: 700; color: #E05C48; text-transform: uppercase; letter-spacing: 0.4mm; font-size: 9pt; margin: 0 0 1mm; }}
figure {{ margin: 0; break-before: page; break-inside: avoid; text-align: center; }}
figure img {{ max-width: 100%; max-height: 172mm; border: 0.25mm solid #d9ddd4; }}
figcaption {{ font-size: 9pt; line-height: 1.3; margin-top: 1.5mm; text-align: left; }}
"""
    doc = (
        "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">"
        f"<title>Gate A</title><style>{css}</style></head><body>"
        f'<section class="cover"><p class="kicker">Mon Bro · Gate A report</p>{cover}</section>'
        + "".join(parts)
        + "</body></html>"
    )
    (ROOT / "gate-a.html").write_text(doc)
    print("html", len(doc))


main()
