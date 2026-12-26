#!/usr/bin/env python3
"""Build gates/gate-b/gate-b.pdf's HTML from the cover and the three parts."""
import html
import re
import subprocess
from pathlib import Path

ROOT = Path("/tmp/gateb")
EV = "https://github.com/beurni2/Mon-bro/blob/evidence/gates/gate-b"
FONTS = Path(
    "/tmp/wt-ins/node_modules/.pnpm/@expo-google-fonts+source-sans-3@0.4.2/"
    "node_modules/@expo-google-fonts/source-sans-3"
)

def to_html(md: str) -> str:
    return subprocess.run(
        ["pandoc", "-f", "gfm", "-t", "html5", "--no-highlight"],
        input=md, capture_output=True, text=True, check=True,
    ).stdout


def absolute(md: str, part: str) -> str:
    """Point a part's relative links at the evidence branch, and its pictures at their files here."""
    md = re.sub(r"!\[([^\]]*)\]\(([^)\s]+)\)", lambda m: f'<figure><img src="file://{ROOT}/{part}/{m.group(2)}" alt=""></figure>', md)
    def fix(m):
        text, target = m.group(1), m.group(2)
        if re.match(r"^[a-z]+:", target) or target.startswith("#"):
            return m.group(0)
        return f"[{text}]({EV}/{part}/{target})"
    return re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", fix, md)


def shift(md: str) -> str:
    """Each part's headings one level down, under its Part heading."""
    return re.sub(r"^(#{1,5}) ", lambda m: "#" + m.group(1) + " ", md, flags=re.M)


def captioned(body: str) -> str:
    """A picture's caption, the paragraph above it, kept on its page."""
    return re.sub(
        r"<p>((?:(?!</p>).)+)</p>\s*(?:<p>)?<figure>(<img[^>]+>)</figure>(?:</p>)?",
        lambda m: f"<figure><figcaption>{m.group(1)}</figcaption>{m.group(2)}</figure>",
        body, flags=re.S,
    )


SHOTS = {
    "01-a-traiter": "What finance has to do, from the browser tests' samples.",
    "02-paiements": "Payments: what to check, and one found by its reference.",
    "03-paiement": "One payment, confirmed by the partner.",
    "04-remboursements": "Refunds: what's still to give back.",
    "05-remboursement-sans-reponse": "A refund without an answer: « Vérifier le statut » only asks.",
    "06-rembourse": "The same one, once the partner confirmed it.",
    "07-versements": "Payouts to the shops, one a day, never sent by themselves.",
    "08-envoi-a-relire": "Who gets how much, read again before anything leaves.",
    "09-argent-bloque": "Money held, why, and where it's settled.",
    "10-releve": "A day's statement, beside our books.",
    "11-difference": "One difference: 126 000 with us, 125 000 at the partner.",
    "12-correction-a-approuver": "Its correction, which a second person reads.",
    "13-decider": "A buyer's report, to decide.",
    "14-qui-paie": "Who bears a payment that the partner took back.",
    "15-catalogue": "The catalogue in the redesigned Studio, from samples.",
}


def studio() -> str:
    """The web part's pictures, two a page."""
    cells = [
        f'<figure class="half"><figcaption>{text}</figcaption><img src="file://{ROOT}/web/shots/{name}.jpg" alt=""></figure>'
        for name, text in SHOTS.items()
    ]
    rows = "".join(f'<div class="pair">{"".join(cells[at:at + 2])}</div>' for at in range(0, len(cells), 2))
    return f'<h3 class="fresh">Pictures: Studio on a phone, made-up money</h3>{rows}'


def main() -> None:
    cover = to_html((ROOT / "src/cover.md").read_text())
    parts = []
    for label, part, path in [
        ("Part 1", "api", ROOT / "src/api-part.md"),
        ("Part 2", "web", ROOT / "src/web-part.md"),
        ("Part 3", "app", ROOT / "app/app-part.md"),
    ]:
        md = shift(absolute(path.read_text().replace("@@DIARY@@", (ROOT / "src/diary.md").read_text()), part))
        body = captioned(to_html(md))
        if part == "web":
            body += studio()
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
th code {{ background: none; color: inherit; }}
th, td {{ border: 0.25mm solid #d9ddd4; padding: 1.1mm 1.3mm; vertical-align: top; overflow-wrap: break-word; }}
tr:nth-child(even) td {{ background: #FAF8F2; }}
tr {{ break-inside: avoid; }}
.cover h1 {{ font-size: 20pt; }}
.part {{ break-before: page; }}
.kicker {{ font-weight: 700; color: #E05C48; text-transform: uppercase; letter-spacing: 0.4mm; font-size: 9pt; margin: 0 0 1mm; }}
figure {{ margin: 0 0 3mm; break-inside: avoid; text-align: center; }}
figure img {{ max-width: 100%; max-height: 150mm; border: 0.25mm solid #d9ddd4; }}
figcaption {{ font-size: 9pt; line-height: 1.3; margin-bottom: 1.5mm; text-align: left; }}
.fresh {{ break-before: page; }}
.pair {{ display: flex; gap: 5mm; align-items: flex-end; break-inside: avoid; margin-bottom: 4mm; }}
.half {{ width: 60mm; margin: 0; }}
.half img {{ width: 60mm; max-height: none; }}
"""
    doc = (
        "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">"
        f"<title>Gate B</title><style>{css}</style></head><body>"
        f'<section class="cover"><p class="kicker">Mon Bro · Gate B report</p>{cover}</section>'
        + "".join(parts)
        + "</body></html>"
    )
    (ROOT / "gate-b.html").write_text(doc)
    print("html", len(doc))


main()
