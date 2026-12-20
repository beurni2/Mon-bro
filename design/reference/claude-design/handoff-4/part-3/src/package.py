from parts import *
from typography import french_text,french_markup
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from html import escape
from playwright.sync_api import sync_playwright
import json,shutil,subprocess,hashlib,importlib.metadata
out=root/'export';book='Mon_Bro_Handoff_4_Part_3_Buyer.pdf';bundle='Mon_Bro_Design_Handoff_4_Part_3_Buyer.zip'
pages=json.loads((out/'manifest.json').read_text())['artboards'];qa=json.loads((out/'qa-summary.json').read_text())
assert qa['frames']==39 and not qa['javascript_errors'] and not qa['layout_findings']
for folder in ['proposed-icons','assets/brand','src','sources']:(out/folder).mkdir(parents=True,exist_ok=True)
brandfiles=[]
with ZipFile(next((root.parent/'upload').glob('mon-bro-claude-design-docs*.zip'))) as z:
 for name,sha in [('Wordmark_Forest','f54d97f9e9f470bb1b4393ff00cacbc3e6f9dabf'),('Wordmark_Cream','add6d93a8f2987b4ef352b52a8a9dba8c6790658'),('Symbol_Forest','2f1baa409c8c0807941485a45febe866ffe7d278')]:
  name='Mon_Bro_'+name+'.svg';data=z.read('attach/'+name);assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
  (out/'assets/brand'/name).write_bytes(data);brandfiles.append({'path':name,'sha':sha,'status':'unchanged master'})
wordmark=(out/'assets/brand/Mon_Bro_Wordmark_Forest.svg').read_text()
for name,key in [('Refresh','refresh'),('Message','message')]:
 icon='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#14533C" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><title>'+('Actualiser' if key=='refresh' else 'Question privée')+'</title><path d="'+paths[key]+'"/></svg>'
 (out/'proposed-icons'/('Mon_Bro_Proposed_'+name+'.svg')).write_text(icon)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox']);pg=b.new_page(viewport={'width':24,'height':24},device_scale_factor=2)
 for fp in sorted((out/'proposed-icons').glob('*.svg')):
  pg.goto(fp.as_uri());pg.screenshot(path=str(fp.with_name(fp.stem+'-48.png')),omit_background=True)
 b.close()
(out/'proposed-icons/README.md').write_text('Propositions pour décision du fondateur. Grille 24 × 24 ; trait 1,8 ; extrémités et angles arrondis ; forest #14533C existant. SVG vectoriels et PNG transparents 48 × 48 (2×). Aucun master de marque remplacé. Les noms de fichiers et le dossier portent explicitement le statut proposé.\n')
css='''@font-face{font-family:SS3;src:url(fonts/SourceSans3-Regular.ttf);font-weight:400}@font-face{font-family:SS3;src:url(fonts/SourceSans3-Semibold.ttf);font-weight:600}@font-face{font-family:SS3;src:url(fonts/SourceSans3-Bold.ttf);font-weight:700}*{box-sizing:border-box}body{font:16px/1.5 SS3,sans-serif;margin:0;background:#FAF8F2;color:#172D25;font-variant-numeric:tabular-nums}main{max-width:1180px;margin:auto;padding:40px 24px}header{border-bottom:1px solid #718577;padding-bottom:28px;margin-bottom:28px}header svg{width:144px;height:auto}h1{font-size:36px;line-height:1.15;letter-spacing:-.025em;margin:24px 0 12px}h2{font-size:24px;line-height:1.3;margin:32px 0 16px}h3{font-size:18px;line-height:1.4;margin:0 0 8px}p{margin:8px 0 16px}a{color:#14533C;text-underline-offset:3px}nav,.files{display:flex;flex-wrap:wrap;gap:12px}nav a,.files a{display:inline-flex;align-items:center;min-height:48px;border:1px solid #718577;border-radius:10px;padding:8px 14px;text-decoration:none;font-weight:600;background:#FFFEFA}nav a:first-child{background:#14533C;color:#FAF8F2}article{max-width:860px}article code{overflow-wrap:anywhere}article li{margin:8px 0}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}.board{background:#FFFEFA;border:1px solid #14533C38;border-radius:16px;overflow:hidden}.board img{display:block;width:100%;height:320px;object-fit:cover;object-position:top;border-bottom:1px solid #14533C38}.cardbody{padding:16px}.dim{font-size:14px;color:#4C6255}.tag{font-size:14px;font-weight:600;color:#14533C}.files{gap:6px;margin-top:12px}.files a{font-size:14px;flex:1;justify-content:center;padding:6px 8px}footer{border-top:1px solid #718577;margin-top:36px;padding-top:20px}@media(max-width:850px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:540px){.grid{grid-template-columns:1fr}main{padding:24px 16px}h1{font-size:30px}}'''
def page(title,body):
 return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><style>'+css+'</style></head><body><main>'+french_markup(body)+'</main></body></html>'
gallery=[]
for lo,hi,title in [(0,4,'B05 · Rechercher dans le catalogue'),(4,17,'B06 · Composer et suggérer'),(17,24,'B07 · Choisir les zones et publier'),(24,30,'B09 · Comparer et consulter les offres'),(30,39,'B09 · Conversations privées')]:
 tiles=[]
 for p in pages[lo:hi]:
  tiles.append('<section class="board"><a href="'+p['html']+'" aria-label="'+escape(p['title'])+' — HTML modifiable"><img loading="lazy" src="'+p['png']+'" alt="'+escape(p['title'])+'"></a><div class="cardbody"><span class="tag">'+p['key']+'</span><h3>'+escape(p['title'])+'</h3><p class="dim">'+str(p['width'])+' × '+str(p['height'])+' pt · PNG 2×'+(' · contenu défilant' if p['height']>844 else '')+'</p><div class="files"><a href="'+p['html']+'">HTML</a><a href="'+p['png']+'">PNG</a><a href="'+book+'#page='+str(p['page'])+'">PDF p. '+str(p['page'])+'</a></div></div></section>')
 gallery.append('<h2>'+title+'</h2><div class="grid">'+''.join(tiles)+'</div>')
head='<header>'+wordmark+'<h1>Design handoff 4, partie 3</h1><p>Trouve-moi ça · 39 états acheteur</p><p class="dim">Catalogue, composition et suggestions, publication, offres et conversations privées.</p><nav><a href="'+book+'">PDF · 39 cadres</a><a href="notes.html">Décisions et notes</a><a href="review-patterns.html">Composants proposés</a></nav></header>'
(out/'index.html').write_text(page('Mon Bro · Handoff 4, partie 3',head+''.join(gallery)+'<footer><p>PNG complets à 2× · PDF avec texte et polices · Source Sans 3 incluse · Aucun nouveau jeton.</p></footer>'))
notes=french_text((root/'notes.md').read_text());(out/'LIRE-MOI.md').write_text(notes)
body=subprocess.check_output(['pandoc',str(out/'LIRE-MOI.md'),'-t','html5'],text=True)
(out/'notes.html').write_text(page('Mon Bro · Décisions du handoff 4, partie 3','<header>'+wordmark+'<nav><a href="index.html">Revenir aux cadres</a><a href="review-patterns.html">Composants proposés</a></nav></header><article>'+body+'</article>'))
ps='body{padding:24px}main{max-width:1000px;margin:auto}.examples{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;margin:24px 0}h1{margin:24px 0}h2{margin:24px 0 12px}a{display:inline-flex;align-items:center;min-height:48px}.proposalcontext{padding:16px;background:#FAF8F2;border:1px solid #718577;border-radius:12px}.iconpreview{display:flex;align-items:center;justify-content:center;min-height:96px;gap:24px}.iconpreview>svg{width:48px;height:48px}.unitexample{width:100%}@media(max-width:700px){.examples{grid-template-columns:1fr}}'
from search import searchbar
patternbody='<h1>Composants proposés et variantes</h1><p>Ces composants complètent les 39 états ; ils ne changent pas leur numérotation.</p><p><a href="index.html">Revenir aux cadres</a> · <a href="notes.html">Lire les décisions</a></p>'
patternbody+='<h2>Recherche B05</h2><div class="examples">'+card(hh('Action visible'),badge('Proposition de copie'),searchbar(),sub('Même action que la touche de recherche du clavier. Aucun envoi pendant la saisie.'))+card(hh('Limite actuelle'),badge('Proposition de copie'),notice('20 résultats affichés.','Précise ta recherche pour affiner.'),sub('Seulement si la lecture atteint 20 entrées. Ne pas annoncer une fin de catalogue.'))+card(hh('Suite avec curseur'),badge('Extension de contrat requise'),fine('20 résultats affichés'),button('Charger plus de résultats','secondary'),sub('Visible seulement si le serveur confirme une suite. Un appui charge une page sans doublons.'))+'</div>'
patternbody+='<h2>Icônes pour décision du fondateur</h2><div class="examples">'+card(hh('Actualiser / renvoyer'),badge('Proposée'),div('iconpreview',ic('refresh')),button('Renvoyer cette photo','secondary',icon='refresh'),sub('Grille 24 × 24 · trait 1,8 · emprise tactile 48 × 48.'))+card(hh('Question privée'),badge('Proposée'),div('iconpreview',ic('message')),button('Poser une question privée','secondary',icon='message'),sub('Bulle sans contenu ni indication de message non lu.'))+'</div>'
patternbody+='<h2>Variantes des états demandés</h2><div class="examples">'+card(hh('Choix obligatoire sans réponse'),h3('Taille d’écran · obligatoire'),option('43 pouces',False,'size-example',radio=True),option('50 pouces',False,'size-example',radio=True),txt('Choisis une réponse pour continuer.','reason noindent'),sub('Variante de catégorie à valeurs approuvées, sans « Je ne sais pas ».'))+card(hh('Aucune zone supplémentaire'),txt(c('publish','addNone')),button('Fermer la liste des zones','text'))+card(hh('Publication refusée, résultat connu'),notice(c('publish','failedTitle'),c('publish','failedBody'),'alert',action=retry('publish-refused')),sub('Variante de F22. Le cadre principal montre le cas hors connexion.'))+'</div>'
(out/'review-patterns.html').write_text('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mon Bro · Composants proposés</title><link rel="stylesheet" href="editable/style.css"><style>'+ps+'</style></head><body><main>'+french_markup(patternbody)+'</main><script>window.__freezeTimer=true;</script><script src="editable/interaction.js"></script></body></html>')
shutil.copytree(root/'sources',out/'sources',dirs_exist_ok=True)
for f in (root/'src').iterdir():
 if f.is_file():shutil.copyfile(f,out/'src'/f.name)
shutil.copyfile(root/'sources/expected-states.json',out/'state-index.json')
shutil.copyfile(root.parent/'upload/Pasted text(5).txt',out/'brief.txt')
src=json.loads((root/'sources/source-register.json').read_text());src['brand_masters']=brandfiles;src['design_references']=['Handoff 0 component sheet in this project','Handoff 3 part 1 replacement catalog frames in this project','39 current build screenshots, evidence/main/47e05e3/app/shots'];(out/'source-manifest.json').write_text(json.dumps(src,ensure_ascii=False,indent=2))
(out/'design-proposals.json').write_text(json.dumps({'status':'Proposed for founder review; existing brand tokens unchanged','new_tokens':[],'search':{'button':'Rechercher','current_cap_copy':'20 résultats affichés. Précise ta recherche pour affiner.','future_cursor_button':'Charger plus de résultats','api_change_required':True},'icons':{'refresh':'proposed-icons/Mon_Bro_Proposed_Refresh.svg','message':'proposed-icons/Mon_Bro_Proposed_Message.svg','grid':24,'stroke_width':1.8,'linecap':'round','linejoin':'round','color_reference':'existing forest #14533C','status':'proposed'}},ensure_ascii=False,indent=2))
(out/'fixtures.json').write_text(json.dumps({'date':'2026-12-02','timezone':'Africa/Ouagadougou','request_reference':RREF,'words':'téléviseur 43','family':FAMILY,'family_without_size_for_required_attribute_state':'Téléviseur Smart TV Wi-Fi','required':['Smart TV','Wi-Fi'],'condition':'new','quantity':1,'private_budget_total_xof':150000,'default_zones':['Gounghin','Pissy','Patte d’Oie'],'temporary_zone':'Ouaga 2000','offers':[{'product':'Hisense 43″ Smart TV Wi-Fi','branch':WEND,'total_xof':125000,'warranty_months':6},{'product':'TCL 43″ Smart TV Wi-Fi','branch':AWA,'total_xof':135000,'warranty_months':12}],'offer_fees_xof':0,'offer_validity':'2026-12-04T18:00:00','rate_wait_seconds':42,'photo_policy':'labelled placeholders only; no private preview URL'},ensure_ascii=False,indent=2))
(out/'src/requirements.txt').write_text('\n'.join(n+'=='+importlib.metadata.version(n) for n in ['playwright','Pillow','fonttools','pypdf','PyMuPDF'])+'\n')
(out/'src/REBUILD.md').write_text('Run Python render.py from this src folder after installing requirements.txt. Set browser_path in render.py to a locally installed Chromium. The original run used /tmp/chromium. verify.py also names that executable. The renderer writes a new export/ folder next to src/. fonts/, sources/ and assets/brand/ are included. Pandoc is used only by package.py to render the notes. package.py is the workspace packaging recipe and references the original earlier-handoff source location; opening the delivered HTML/PDF needs none of these tools. No network is used by the HTML review controls.\n')
target=root.parent/'deliverables';target.mkdir(exist_ok=True)
shutil.copyfile(out/book,target/book)
with ZipFile(target/bundle,'w',ZIP_DEFLATED,compresslevel=9) as z:
 for f in sorted(out.rglob('*')):
  if f.is_file() and 'qa-private' not in f.parts:z.write(f,f.relative_to(out))
with ZipFile(target/bundle) as z:
 assert z.testzip() is None
 assert sum(n.startswith('png/frames/') and n.endswith('.png') for n in z.namelist())==39
 assert sum(n.startswith('editable/') and n.endswith('.html') for n in z.namelist())==39
 assert z.read(book)==(target/book).read_bytes()
 assert all('fonts/'+n in z.namelist() for n in ['SourceSans3-Regular.ttf','SourceSans3-Semibold.ttf','SourceSans3-Bold.ttf','OFL.txt'])
print(json.dumps({'zip':str(target/bundle),'zip_bytes':(target/bundle).stat().st_size,'pdf':str(target/book),'pdf_bytes':(target/book).stat().st_size},ensure_ascii=False))
