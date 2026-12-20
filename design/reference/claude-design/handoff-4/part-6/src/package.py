from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from html import escape
import json,shutil,subprocess,hashlib,importlib.metadata,sys
from typography import french_text,french_markup
r=Path(__file__).resolve().parents[1];out=r/'export';book='Mon_Bro_Handoff_4_Part_6_Espace_Pro.pdf';bundle='Mon_Bro_Design_Handoff_4_Part_6_Espace_Pro.zip'
main=json.loads((out/'manifest.json').read_text())['artboards'];refs=json.loads((out/'reference-manifest.json').read_text())['artboards'];qa=json.loads((out/'qa-summary.json').read_text());assert qa['required_frames']==55 and not qa['layout_findings'] and not qa['javascript_errors']
css=(r/'src/gallery.css').read_text();wordmark=(r/'assets/brand/Mon_Bro_Wordmark_Forest.svg').read_text()
def page(title,body):return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><style>'+css+'</style></head><body><main>'+french_markup(body)+'</main></body></html>'
def tile(p,reference=False):
 pdf='Mon_Bro_Handoff_4_Part_6_References.pdf' if reference else book
 return '<section class="board"><a href="'+p['html']+'"><img loading="lazy" src="'+p['png']+'" alt="'+escape(p['title'])+'"></a><div class="cardbody"><span class="tag">'+p['key']+'</span><h3>'+escape(p['title'])+'</h3><p class="dim">'+p['slug']+'</p><p class="dim">390 × '+str(p['height'])+' pt · PNG 2×'+(' · contenu défilant' if p['height']>844 else '')+'</p><div class="files"><a href="'+p['html']+'">HTML</a><a href="'+p['png']+'">PNG</a><a href="'+p['svg']+'">SVG</a><a href="'+pdf+'#page='+str(p['page'])+'">PDF p. '+str(p['page'])+'</a></div></div></section>'
groups=[(0,4,'Inscription et vérification'),(4,8,'Boutiques et droits'),(8,12,'Demandes'),(12,22,'Offres et conversations'),(22,28,'Catalogue et propositions'),(28,34,'Stock'),(34,38,'Réservations de la boutique'),(38,44,'Comptoir'),(44,50,'Entreprise et fiche'),(50,55,'Équipe')]
head='<header>'+wordmark+'<h1>Design handoff 4, partie 6</h1><p>55 états Espace Pro · Même marque, mêmes composants · 390 points de large</p><nav><a href="'+book+'">PDF · 55 cadres</a><a href="notes.html">Décisions et notes</a><a href="icon-review.html">Icônes proposées</a><a href="Mon_Bro_Handoff_4_Part_6_References.pdf">7 références complémentaires</a></nav></header>'
body=''.join('<h2>'+title+'</h2><div class="grid">'+''.join(tile(x) for x in main[a:b])+'</div>' for a,b,title in groups)
body+='<h2>Références complémentaires</h2><p>Ces compositions répondent aux questions sur les composants et montrent l’autre résultat de la recherche au comptoir. Elles restent séparées des 55 états requis.</p><div class="grid">'+''.join(tile(x,True) for x in refs)+'</div>'
(out/'index.html').write_text(page('Mon Bro · Handoff 4, partie 6',head+body+'<footer><p>Source Sans 3 et licence incluses · PDF et SVG à texte natif · Aucun nouveau token.</p></footer>'))
notes=french_text((r/'notes.md').read_text());(out/'LIRE-MOI.md').write_text(notes);(out/'notes.md').write_text(notes)
content=subprocess.check_output(['pandoc',str(out/'LIRE-MOI.md'),'-t','html5'],text=True)
(out/'notes.html').write_text(page('Mon Bro · Décisions du handoff 4, partie 6','<header>'+wordmark+'<nav><a href="index.html">Revenir aux cadres</a></nav></header><article>'+content+'</article>'))
iconbody='<header>'+wordmark+'<h1>Deux icônes proposées</h1><p>À décider par le fondateur. Le triangle d’avertissement reste en place dans les cadres principaux.</p><nav><a href="index.html">Revenir aux cadres</a></nav></header><div class="grid">'
for name,label,description in [('Refresh','Actualiser','Relire les données actuelles, sans soumettre une nouvelle opération.'),('Cycle','Reconfirmer','Relire et confirmer explicitement une nouvelle version ; aucune reconfirmation automatique.')]:
 p=out/'proposed-icons'/('Mon_Bro_Proposed_'+name+'.svg');svg=p.read_text().replace('width="24" height="24"','width="72" height="72"')
 iconbody+='<section class="board"><div class="cardbody">'+svg+'<h2>'+label+'</h2><p>'+description+'</p><p class="dim">Grille 24 × 24 · trait 1,8 · bouts et jointures arrondis · forest</p><a href="proposed-icons/'+p.name+'">SVG modifiable</a></div></section>'
iconbody+='</div><article><h2>Application</h2><p>Garder le texte À reconfirmer et son action explicite. L’icône complète le libellé ; elle ne porte pas seule la signification. Le triangle existant convient au changement qui exige une vérification. Aucun master de marque n’a été modifié.</p></article>'
(out/'icon-review.html').write_text(page('Mon Bro · Icônes proposées',iconbody))
(out/'design-decisions.json').write_text(json.dumps({'required_states':55,'reference_compositions':7,'new_tokens':[],'proposed_icons':[{'file':'proposed-icons/Mon_Bro_Proposed_Refresh.svg','purpose':'Actualiser','status':'founder decision pending; main frames retain existing warning triangle'},{'file':'proposed-icons/Mon_Bro_Proposed_Cycle.svg','purpose':'Reconfirmer','status':'founder decision pending; main frames retain existing warning triangle'}],'conversation_entry':{'placement':'M05 detail dock, secondary full width immediately above primary Préparer une offre','reference':'R01','available_before_first_offer':True},'merged_reference_next_action':{'dock':True,'frame':'F31','no_save_on_old_reference':True},'component_extensions':{'reservation_movements':'Existing movement rows, source Mon Bro, preserve physical versus reserved ledger meaning','other_condition_count':'Secondary explicit condition-specific action, never an inferred quantity','no_requests_link':'Mes produits below empty panel, no category-only access','brands_failure':'Inline brand-area notice, retain results and selections','existing_product_condition':'Information panel, manage availability in Mes produits, block duplicate registration'}},ensure_ascii=False,indent=2))
(out/'fixtures.json').write_text(json.dumps({'reference_date':'2026-12-02','timezone':'Africa/Ouagadougou','main_request':{'reference':'RCH7-K4TX','product':'Téléviseur 43 pouces','condition':'Neuf','quantity':1,'required':['Smart TV','Wi-Fi'],'private_budget_rendered':False,'buyer_identity_rendered':False},'main_offer':{'branch':'Maison Awa · Gounghin','product':'TCL 43″ Smart TV Wi-Fi','quantity':1,'unit_xof':135000,'fees_xof':0,'warranty_months':12,'valid_until':'2026-12-04T18:00:00'},'counter':{'reservation':'R-3218','product':'Polo en coton','size':'M','quantity':1,'due_xof':2500,'paid_online_xof':0,'receipt':'A-3218','handed_over_at':'2026-12-02T14:10:00','operator':'Salif · Caisse','credential':'buyer-entered only; empty in all supplied counter frames; removed after confirmation and while throttled','throttle_seconds':42},'stock_shortage':{'on_hand':3,'reserved':5,'pooled':0,'uncovered':2,'free':0,'initial_count':7,'discrepancy_units':-4},'staff':{'owner':'Vous · Propriétaire','member':'Salif · Caisse','invitation_mask':'+226 •• •• •• 27','withdrawn_invitation_mask':'+226 •• •• •• 05','revoked_at':'2026-12-02T16:20:00'},'secondary_cases':'Additional request sizes, references and amounts come from the repository Lab fixtures; see sources/lab.ts. The brief overrides older main-story references and timestamps.'},ensure_ascii=False,indent=2))
for name in ['src','sources','assets/brand']:
 shutil.copytree(r/name,out/name,dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__'))
shutil.copyfile(r/'sources/expected-states.json',out/'state-index.json')
shutil.copyfile(r/'sources/design__reference__brand__tokens__mon_bro.json',out/'assets/brand/mon_bro.json')
source_reg=json.loads((r/'sources/source-register.json').read_text())
(out/'source-manifest.json').write_text(json.dumps({'repository':'beurni2/Mon-bro','spec_ref':'main','evidence_ref':'evidence','evidence_path':'main/47e05e3/app/shots/<slug>-390.png','sources':source_reg,'lab_fixture_sha':json.loads((r/'sources/lab-source.json').read_text())['sha'],'priority':['current part 6 brief','December catalog and AI specifications','current INVENTORY and pro.json','earlier UI/UX and build specifications','handoffs 0 to 3 components and screens'],'brand_tokens':'unchanged','brand_masters':'unchanged','new_icons':'proposals only, separate from masters'},ensure_ascii=False,indent=2))
(out/'src/requirements.txt').write_text('\n'.join(n+'=='+importlib.metadata.version(n) for n in ['playwright','Pillow','fonttools','pypdf','PyMuPDF'])+'\n')
(out/'src/REBUILD.md').write_text('Editable HTML runs locally with bundled fonts. To rebuild install requirements.txt and supply Chromium as /tmp/chromium (or MON_BRO_CHROMIUM). Run render.py, supplement.py, vectors.py, verify.py --skip-evidence and package.py. package.py also uses Pandoc. Source snapshots and brand assets are included. The renderer creates export/ beside src/. Source evidence PNGs are not duplicated in the delivery; source-manifest.json records their repository paths and hashes. For full source hash validation, fetch each evidence PNG into reference-shots/, then run verify.py without --skip-evidence. This is a design package with local fixtures, not a production implementation.\n')
# A small preview is sufficient for contact-sheet review; primary PNGs retain full resolution.
from PIL import Image,ImageDraw
(out/'contact-sheets').mkdir(exist_ok=True)
for start in range(0,55,10):
 sheet=Image.new('RGB',(1300,1120),'#FAF8F2');draw=ImageDraw.Draw(sheet)
 for k,x in enumerate(main[start:start+10]):
  im=Image.open(out/x['png']);im.thumbnail((245,510));lx=k%5*260;ly=k//5*560;sheet.paste(im,(lx+4,ly+32));draw.text((lx+4,ly+8),x['key']+' '+x['slug'][:29],fill='#14533C')
 sheet.save(out/'contact-sheets'/f'F{start+1:02d}-F{min(start+10,55):02d}.jpg',quality=90)
# Keep byte-level identity of the supplied brand masters.
for p in (r/'assets/brand').glob('*.svg'):assert p.read_bytes()==(out/'assets/brand'/p.name).read_bytes()
# All fonts are embedded in the PDF; all source font files remain available beside the editable forms.
(out/'export-checks.md').write_text(f'# Export checks\n\n{qa["checks_passed"]} checks passed across 55 main states and 7 reference compositions. Main PDF 55 pages, all PNGs 2×, native PDF/SVG text, fonts included, no layout overflow, 48-point targets, role/privacy and local fixture checks.\n\nThese checks concern the deliverable, not production service behavior.\n')
target=r.parent/'deliverables';target.mkdir(exist_ok=True);shutil.copyfile(out/book,target/book)
with ZipFile(target/bundle,'w',ZIP_DEFLATED,compresslevel=9) as z:
 for p in sorted(out.rglob('*')):
  if p.is_file() and 'qa-private' not in p.parts and '__pycache__' not in p.parts:z.write(p,p.relative_to(out))
with ZipFile(target/bundle) as z:
 assert z.testzip() is None
 names=z.namelist();assert sum(n.startswith('png/frames/') and n.endswith('.png') for n in names)==55
 assert sum(n.startswith('svg/frames/') and n.endswith('.svg') for n in names)==55
 assert sum(n.startswith('png/references/') and n.endswith('.png') for n in names)==7
 assert sum(n.startswith('editable/F') and n.endswith('.html') for n in names)==55
 assert z.read(book)==(target/book).read_bytes()
 assert all('fonts/'+n in names for n in ['SourceSans3-Regular.ttf','SourceSans3-Semibold.ttf','SourceSans3-Bold.ttf','OFL.txt'])
print(json.dumps({'zip':str(target/bundle),'zip_bytes':(target/bundle).stat().st_size,'pdf':str(target/book),'pdf_bytes':(target/book).stat().st_size},ensure_ascii=False))
