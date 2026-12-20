from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from html import escape
from typography import french_text,french_markup
import json,shutil,subprocess,hashlib,importlib.metadata
from PIL import Image,ImageDraw
r=Path(__file__).resolve().parents[1];out=r/'export';book='Mon_Bro_Handoff_4_Part_7_Studio_Catalogue.pdf';bundle='Mon_Bro_Design_Handoff_4_Part_7_Studio_Catalogue.zip';reference_book='Mon_Bro_Handoff_4_Part_7_References.pdf'
main=json.loads((out/'manifest.json').read_text())['artboards'];refs=json.loads((out/'reference-manifest.json').read_text())['artboards'];qa=json.loads((out/'qa-summary.json').read_text());assert qa['required_frames']==59 and qa['reference_frames']==14 and not qa['layout_findings'] and not qa['javascript_errors']
css=(r/'src/gallery.css').read_text();wordmark=(r/'assets/brand/Mon_Bro_Wordmark_Forest.svg').read_text()
def page(title,body):return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><style>'+css+'</style></head><body><main>'+french_markup(body)+'</main></body></html>'
def tile(p,reference=False):
 pdf=reference_book if reference else book
 return '<section class="board"><a href="'+p['html']+'"><img loading="lazy" src="'+p['png']+'" alt="'+escape(p['title'])+'"></a><div class="cardbody"><span class="tag">'+p['key']+'</span><h3>'+escape(p['title'])+'</h3><p class="dim">'+str(p['width'])+' × '+str(p['height'])+' pt · PNG 2×'+(' · contenu défilant' if p['height']>(800 if p['width']==1280 else 844) else '')+'</p><div class="files"><a href="'+p['html']+'">HTML</a><a href="'+p['png']+'">PNG</a><a href="'+p['svg']+'">SVG</a><a href="'+pdf+'#page='+str(p['page'])+'">PDF p. '+str(p['page'])+'</a></div></div></section>'
groups=[(0,14,'Propositions des boutiques'),(14,22,'Suggestions acheteur'),(22,30,'Éditeur et publication'),(30,35,'Archivage'),(35,43,'Schémas, catégories et types'),(43,54,'Photothèque'),(54,59,'Retrait et choix de l’image')]
header='<header>'+wordmark+'<h1>Design handoff 4, partie 7</h1><p>Founder Studio · Catalogue · 59 états principaux et 14 références complémentaires</p><nav><a href="'+book+'">PDF · 59 états</a><a href="notes.html">Décisions et notes</a><a href="'+reference_book+'">PDF · Références</a><a href="design-decisions.json">Décisions structurées</a></nav></header>'
body=''.join('<h2>'+t+'</h2><div class="grid">'+''.join(tile(p) for p in main[a:b])+'</div>' for a,b,t in groups)
body+='<h2>Références complémentaires</h2><p>La file anonyme, les échanges à 390 points, la recherche et les trois aperçus, la liste longue de remplacement, les liens par entrée et les résultats alternatifs.</p><div class="grid">'+''.join(tile(p,True) for p in refs)+'</div>'
(out/'index.html').write_text(page('Mon Bro · Handoff 4, partie 7',header+body+'<footer><p>Texte natif · Source Sans 3 et licence incluses · Aucun nouveau token.</p></footer>'))
notes=french_text((r/'notes.md').read_text());(out/'LIRE-MOI.md').write_text(notes);(out/'notes.md').write_text(notes)
if shutil.which('pandoc'):content=subprocess.check_output(['pandoc',str(out/'LIRE-MOI.md'),'-t','html5'],text=True)
else:
 from markdown_it import MarkdownIt
 content=MarkdownIt('commonmark').enable('table').render(notes)
(out/'notes.html').write_text(page('Mon Bro · Décisions et notes, partie 7','<header>'+wordmark+'<nav><a href="index.html">Revenir aux cadres</a></nav></header><article>'+content+'</article>'))
for name in ['src','assets/brand']:
 shutil.copytree(r/name,out/name,dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__'))
(out/'sources').mkdir(exist_ok=True)
# The original e2e fixtures contain deliberately planted buyer identities. They were read for
# privacy verification but are not redistributed. Source hashes and links remain in the manifest.
excluded={'apps__studio__e2e__submission-fixtures.ts','apps__studio__e2e__fixtures.ts','packages__contracts__src__fixtures__submissions.ts','apps__studio__e2e__forms.spec.ts'}
for p in (r/'sources').iterdir():
 if p.is_file() and p.name not in excluded:shutil.copyfile(p,out/'sources'/p.name)
shutil.copyfile(r/'sources/expected-states.json',out/'state-index.json')
shutil.copyfile(r/'sources/design__reference__brand__tokens__mon_bro.json',out/'assets/brand/mon_bro.json')
(out/'design-decisions.json').write_text(json.dumps({'required_frames':59,'reference_frames':14,'new_tokens':[],'new_icons':[],'questions':{'exchanges':{'placement':'Chronological, oldest first, below submitted description; disclosure header per request and response','internal_notes':'Separate cream block, lock icon, explicit private label','buyer_queue':'Suggestion acheteur plus csg_telesahel_43ts; never an account identifier, name or phone','references':['F01','R01','R02','R03']},'photo_review':{'search':'Sibling form in the right column, before identity and rights form','nested_forms':False,'desktop_previews':'320 point original beside 80 and 48 point previews','mobile_previews':'320 point original on its own row, 80 and 48 below','references':['R04','R05','F53','F54']},'replacements':{'desktop_max_height':360,'mobile_max_height':420,'none_choice':'Pinned before scroll region','filter':'Local over already-loaded compatible approved candidates; selected candidate remains visible','per_entry_action':'Choisir une image approuvée under each affected entry after withdrawal','references':['R06','R07','R08','R09']}},'brief_priority':{'editor_window':'New window per current brief, despite INVENTORY same-window implementation note','photo_file_refusal':'Type refusal text required by current brief','proposal_fixture':'Télésahel story used for no-consent and withdrawn states, rather than old fan capture'},'photo_revocation':'Immediate app stop, then public derivative deletion; no promise to recall cached copies','approval_identity_flag':'Never automatic. False identity blocks automatic branch registration, not every possible catalog decision.'},ensure_ascii=False,indent=2))
(out/'copy-decisions.json').write_text(json.dumps({'status':'Native French labels, from the brief and studio.json; one short placeholder proposed for founder review','source_strings':'sources/apps__studio__strings__studio.json','proposed_placeholder':{'label':'Rechercher','placeholder':'Identifiant ou produit','scope':'Local replacement list filter in R06/R07 only'},'file_selector':{'button':'Choisir un fichier','empty':'Aucun fichier choisi','scope':'French visible label for the native file picker'},'no_version_read_action':{'label':'Actualiser','scope':'Read-only proposal reload; no decision action'},'new_tokens':[]},ensure_ascii=False,indent=2))
(out/'fixtures.json').write_text(json.dumps({'date':'2026-12-02','timezone':'Africa/Ouagadougou','last_refresh':'2 décembre à 11 h','operator':{'name':'Ben','role':'Administration'},'proposal':{'id':'cpr_telesahel_43ts','branch':'Maison Awa · Gounghin','product':'Télésahel 43TS','category':'Téléviseurs','attributes':{'screen_inches':43,'wifi_integrated':True},'condition':'Neuf','question_at':'2026-12-01T17:00:00','answer_at':'2026-12-01T18:30:00'},'buyer_suggestion':{'id':'csg_telesahel_43ts','name_brand_category_only':'Product information; never author identity','author_account_not_rendered':True,'author_phone_not_rendered':True},'catalog':{'family':'prd_smart_tv_43','variants':['var_telesahel_43ts','var_ecranor_43ex1'],'published_variant_version':1,'draft_version':2,'generic_reference':'var_smart_tv_43_generique'},'images':{'current':'img_telesahel_43ts','representative':'img_smart_tv_43','ecranor_revoked':'img_ecranor_43ex1','ecranor_other_approved':'img_ecranor_43ex1_v2','new_upload':'img_web_new','placeholder_only':True,'real_stock_or_generated_photographs':False},'reference_scenarios':{'R06_R07':'Long list for Écranor: only its own exact image and the common representative fit','R08_R09':'Layout reference for a representative image used by multiple known entries; not a claim of multiple uses in the single-entry source capture'}},ensure_ascii=False,indent=2))
reg=json.loads((r/'sources/source-register.json').read_text())
(out/'source-manifest.json').write_text(json.dumps({'repository':'beurni2/Mon-bro','spec_ref':'main','evidence_ref':'evidence','evidence_base':'main/7017ac6/web/studio/','sources':reg,'redistribution_note':'Reference captures and raw e2e fixtures with planted buyer identities are not duplicated; paths and hashes are retained. Curated fixtures.json contains only approved product and operator data.','precedence':['current part 7 brief','December catalog specification','current INVENTORY and studio.json','earlier UI/UX/build documents and handoffs 1 to 3'],'brand_masters':'unchanged','brand_tokens':'unchanged'},ensure_ascii=False,indent=2))
(out/'src/requirements.txt').write_text('\n'.join(n+'=='+importlib.metadata.version(n) for n in ['playwright','Pillow','fonttools','pypdf','PyMuPDF'])+'\n')
(out/'src/REBUILD.md').write_text('The editable HTML runs locally with the bundled fonts. Rebuild with requirements.txt and a Chromium executable in MON_BRO_CHROMIUM (default /tmp/chromium); the original export used Chromium 131.0.6778.0 from @sparticuz/chromium 131.0.1. Run render.py, render_references.py, vectors.py, verify.py --skip-evidence and package.py. Pandoc renders notes.html; MarkdownIt with table support is a fallback. The exporter creates export/ beside src/. Raw source captures and e2e fixtures are not redistributed; source-manifest.json records their GitHub paths and SHA values. Fetch all registered sources to run full verify.py without --skip-evidence. This is a design export and local fixture review, with no marketplace or storage writes.\n')
(out/'export-checks.md').write_text('# Vérification des exports\n\n'+str(qa['checks_passed'])+' contrôles réussis pour les 59 états et 14 références : ordre, titres, PNG 2×, PDF/SVG à texte natif, polices, débordements, cibles, anonymat et garde-fous locaux.\n\nCes contrôles ne sont pas une validation des services en production.\n')
(out/'contact-sheets').mkdir(exist_ok=True)
for start in range(0,59,6):
 sheet=Image.new('RGB',(1560,1140),'#FAF8F2');draw=ImageDraw.Draw(sheet)
 for k,x in enumerate(main[start:start+6]):
  im=Image.open(out/x['png']);im.thumbnail((510,530));xx=k%3*520;yy=k//3*570;sheet.paste(im,(xx,yy+30));draw.text((xx+5,yy+6),x['key']+' '+x['slug'][:42],fill='#14533C')
 sheet.save(out/'contact-sheets'/f'F{start+1:02d}-F{min(start+6,59):02d}.jpg',quality=90)
# Check that no brand master was rewritten while building this handoff.
for p in (r/'assets/brand').glob('*.svg'):assert p.read_bytes()==(out/'assets/brand'/p.name).read_bytes()
target=r.parent/'deliverables';target.mkdir(exist_ok=True);shutil.copyfile(out/book,target/book)
with ZipFile(target/bundle,'w',ZIP_DEFLATED,compresslevel=9) as z:
 for p in sorted(out.rglob('*')):
  if p.is_file() and 'qa-private' not in p.parts and '__pycache__' not in p.parts:z.write(p,p.relative_to(out))
with ZipFile(target/bundle) as z:
 assert z.testzip() is None;names=z.namelist()
 for prefix,ext,n in [('png/frames/','.png',59),('svg/frames/','.svg',59),('editable/F','.html',59),('png/references/','.png',14),('svg/references/','.svg',14)]:assert sum(f.startswith(prefix) and f.endswith(ext) for f in names)==n,(prefix,n)
 assert z.read(book)==(target/book).read_bytes()
 assert all('fonts/'+f in names for f in ['SourceSans3-Regular.ttf','SourceSans3-Semibold.ttf','SourceSans3-Bold.ttf','OFL.txt'])
 assert not any(p in names for p in ['sources/'+n for n in excluded])
print(json.dumps({'zip':str(target/bundle),'zip_bytes':(target/bundle).stat().st_size,'pdf':str(target/book),'pdf_bytes':(target/book).stat().st_size},ensure_ascii=False))
