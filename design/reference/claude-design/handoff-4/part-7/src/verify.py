from pathlib import Path
from PIL import Image
from fontTools.ttLib import TTFont
from playwright.sync_api import sync_playwright
from typography import french_text
from pypdf import PdfReader
import json,fitz,re,os,hashlib,sys
r=Path(__file__).resolve().parents[1];out=r/'export';main=json.loads((out/'manifest.json').read_text())['artboards'];refs=json.loads((out/'reference-manifest.json').read_text())['artboards'];expected=json.loads((r/'sources/expected-states.json').read_text());checks=[];errors=[]
def check(label,result,detail=None):
 checks.append({'label':label,'passed':bool(result),'detail':detail});assert result,(label,detail)
check('59 required states',len(main)==59)
check('Exact title order',[p['title'] for p in main]==[p['title'] for p in expected])
check('Main layout findings absent',json.loads((out/'qa-private/issues.json').read_text())==[])
check('Reference layout findings absent',json.loads((out/'qa-private/reference-issues.json').read_text())==[])
check('14 separate reference compositions',len(refs)==14)
for name,items in [('Mon_Bro_Handoff_4_Part_7_Studio_Catalogue.pdf',main),('Mon_Bro_Handoff_4_Part_7_References.pdf',refs)]:
 with fitz.open(out/name) as doc:
  check(name+' page count',len(doc)==len(items))
  labels=[x[1] for x in doc.get_toc() if x[0]==(2 if items is main else 1)];check(name+' exact bookmarks',labels==[x['title'] for x in items])
  for item,p in zip(items,doc):
   check(item['key']+' logical PDF dimensions',abs(p.rect.width-item['width'])<.1 and abs(p.rect.height-item['height'])<.1)
   check(item['key']+' native PDF text',len(p.get_text())>60)
   check(item['key']+' embedded Source Sans 3',all('SourceSans3' in font[3] for font in p.get_fonts()),[font[3] for font in p.get_fonts()])
   with Image.open(out/item['png']) as im:check(item['key']+' PNG at 2x with title',im.size==(2*item['width'],2*item['height']) and im.info.get('Title')==item['title'])
   svg=(out/item['svg']).read_text();check(item['key']+' editable SVG with source fonts','<text ' in svg and '@font-face' in svg and '<title>' in svg)
for p in (r/'fonts').glob('*.ttf'):
 f=TTFont(p);c=f.getBestCmap();widths=[f['hmtx'].metrics[c[ord(str(n))]][0] for n in range(10)];check(p.name+' tabular figures',len(set(widths))==1)
# Evidence and specification identity (source files were not changed).
reg=json.loads((r/'sources/source-register.json').read_text())
if '--skip-evidence' not in sys.argv:
 for x in reg:
  p=r/('reference-shots' if x['path'].startswith('main/7017') else 'sources')/Path(x['local']).name
  b=p.read_bytes();check('Source SHA '+x['path'],hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==x['sha'])
# Required strings are checked after the same French non-break normalization used by the app.
required={1:['Telle qu’envoyée · Smart TV 43 pouces · Écran 43 pouces','Demande de Ben · 1er décembre à 17 h','Réponse de la boutique · 1er décembre à 18:30','Dossiers regroupés','Suggestion acheteur · csg_telesahel_43ts'],2:['Aucun consentement : la boutique choisira dans Mes produits.'],3:['Informations demandées','En attente de la réponse de la boutique'],4:['Retirée par la boutique'],5:['Aucune inscription : Studio ne l’a pas trouvée telle que décrite. La boutique choisira dans Mes produits.'],6:['Poursuivre la revue'],7:['Préparer la variante','Variante préparée pour cette proposition','Note d’approbation','Confirmer l’approbation'],8:['Variante préparée dans l’éditeur','Identifiant stable'],9:['Demande de précision envoyée','La boutique lit votre message dans le suivi de sa proposition et peut y répondre.'],10:['Décision non enregistrée','a été décoché'],11:['Cette variante ne peut pas être choisie'],12:['Choisir la famille de la variante','La proposition indique'],13:['Prérempli à partir de la proposition cpr_telesahel_43ts','Non repris dans le formulaire'],14:['Proposition d’une boutique','Revenir à la proposition'],15:['Description de l’acheteur','Avec le Wi-Fi, vue chez un voisin.','L’acheteur n’est jamais nommé'],16:['Décision de Ben le 2 décembre à 08:40','L’acheteur vérifie l’entrée avant de publier sa demande.'],17:['Résoudre la suggestion','Chercher une entrée publiée','Confirmer la résolution'],18:['Message adressé à l’acheteur','Mon Bro tutoie les acheteurs.'],19:['Motif visible par l’acheteur','Confirmer le refus'],20:['Suggestion résolue','Son brouillon reste privé. Rien n’est envoyé aux boutiques.','Action enregistrée'],21:['Décision non enregistrée','La suggestion a changé depuis votre lecture'],22:['Une décision existe déjà','Décision enregistrée en premier','Votre note conservée'],23:['Choisir la catégorie','Créer le brouillon'],24:['Variante exacte : une marque et une référence fabricant','Variante générique : sans marque ni référence'],25:['Brouillon enregistré','Vérifier avant publication'],26:['Brouillon non enregistré','Corrigez les champs signalés.'],27:['Entrée modifiée entre-temps','Enregistré entre-temps'],28:['Déjà au catalogue','Nom ou identité déjà au catalogue'],29:['Nom ou identité refusés'],30:['Les vérifications ont changé depuis l’aperçu : rien n’a été publié.'],31:['L’aperçu n’est plus valable','Rien n’a été archivé.','Prévisualiser à nouveau'],32:['Entrée archivée','Motif'],33:['Réponse non reçue','l’entrée a peut-être été archivée'],34:['Aperçu indisponible'],35:['Archivage impossible','Entrée déjà archivée'],36:['Clé','Type','Unité (facultative)','Comparaison','Affiché sur les cartes du catalogue','Retirer l’attribut'],37:['Brouillon non enregistré','Cette clé est déjà prise dans ce schéma.','Cette valeur est déjà prise dans cette liste.'],38:['Schéma modifié entre-temps','Ce que vos modifications changent au brouillon enregistré','Reprendre le brouillon enregistré','Garder mes modifications'],39:['Réponse non reçue','la page relira d’abord le schéma.'],40:['Plus de brouillon à publier'],41:['Créer une catégorie','Catégorie parente'],42:['Aucune catégorie'],43:['Nom du type','Catégories présentées','Motif','Créer le type'],44:['Aucune image dans la photothèque','Ajoutez une première photo : elle reste privée jusqu’à son approbation.'],45:['À vérifier','Aucun résultat pour ces filtres','Voir tous les états'],46:['Ce fichier dépasse 10 Mo.','N’envoyez qu’une photo que Mon Bro a le droit de montrer'],47:['Fichier non envoyé','la même image sera reprise.','Voir l’image img_web_new'],48:['Vérification du fichier en cours','Envoyée par Ben le 2 décembre à 08:10'],49:['Le fichier n’est pas une image JPEG, PNG ou WebP.'],50:['Image approuvée','Fiche de l’image','Photo prise par Mon Bro','Téléviseur Télésahel 43TS, vu de face'],51:['Un numéro de téléphone est visible sur le carton.'],52:['Retirée','Aucune entrée ne la montre pour l’instant.'],53:['L’image a changé','Votre motif, non enregistré'],54:['Original indisponible','L’original n’a pas pu être affiché'],55:['Un retrait ne s’annule pas','Je confirme le retrait de cette image.','img_smart_tv_43'],56:['Retrait sans réponse','jamais un deuxième retrait.'],57:['Ce remplacement ne convient plus à chaque entrée qui montre l’image'],58:['Image déjà retirée','Voir la fiche de l’image'],59:['Image actuelle · retirée','sur dev seulement.','Seules les images approuvées de la photothèque sont proposées.']}
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get('MON_BRO_CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--allow-file-access-from-files']);page=br.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
 for i,item in enumerate(main+refs):
  page.set_viewport_size({'width':item['width'],'height':800 if item['width']==1280 else 844});page.goto((out/item['html']).as_uri());page.evaluate('document.fonts.ready')
  text=page.locator('#art').inner_text()
  if i<59:
   for string in required[i+1]:check(item['key']+' exact copy: '+string,french_text(string) in text)
  audit=page.evaluate(r'''()=>{const art=document.getElementById('art'),bad=[],small=[],coral=[],spacing=[],ids=[],duplicate=[];const w=art.clientWidth;const walk=document.createTreeWalker(art,NodeFilter.SHOW_TEXT);for(let n=walk.nextNode();n;n=walk.nextNode()){if(!n.textContent.trim()||n.parentElement.closest('svg,style,script'))continue;const r=document.createRange();r.selectNodeContents(n);for(const b of r.getClientRects())if(b.width&&(b.left< -1.1||b.right>w+1.1))bad.push(n.textContent);if(getComputedStyle(n.parentElement).color==='rgb(224, 92, 72)'&&parseFloat(getComputedStyle(n.parentElement).fontSize)<24)coral.push(n.textContent);if(/ (?=F(?:\s|$)|[!?;:])/.test(n.textContent))spacing.push(n.textContent);}for(const e of art.querySelectorAll('button,.btn,.native-text,.nativechoice,summary,.railitem,.file-control')){const b=e.getBoundingClientRect();if(b.width&&(b.width<47.9||b.height<47.9))small.push([e.className,b.width,b.height]);}for(const e of art.querySelectorAll('[id]')){if(ids.includes(e.id))duplicate.push(e.id);ids.push(e.id);}return {bad,small,coral,spacing,duplicate,width:document.documentElement.scrollWidth}}''')
  check(item['key']+' no text overflow',not audit['bad'],audit['bad']);check(item['key']+' targets at least 48 pt',not audit['small'],audit['small']);check(item['key']+' no body coral',not audit['coral']);check(item['key']+' French spacing',not audit['spacing'],audit['spacing']);check(item['key']+' unique control IDs',not audit['duplicate'],audit['duplicate']);check(item['key']+' viewport fits',audit['width']==item['width'])
  check(item['key']+' no nested forms',page.locator('form form').count()==0)
  check(item['key']+' no photographs or external media',page.locator('#art img,#art video,#art iframe').count()==0)
  check(item['key']+' no buyer account or phone',not re.search(r'CL-••|\+226|PLANTED_BUYER|usr_buyer|Marjolaine|\bDebby\b',text))
  check(item['key']+' operator name visible','Ben · Administration' in text)
  if i in [2,3,5]:check(item['key']+' no decision offered',page.locator('[data-submit=approval],[data-open-editor]').count()==0)
  if i==7:check('Prepared variant not automatically identity-confirmed',not page.locator('[data-as-described]').is_checked())
  if i==9:
   check('Refreshed version clears old identity affirmation',not page.locator('[data-as-described]').is_checked());page.locator('[data-submit=approval]').click();page.locator('[data-submit=approval]').dispatch_event('click');events=page.evaluate('monBroStudio.events');check('One explicit approval, fresh version and false identity',len(events)==1 and events[0]['body']['version']==4 and not events[0]['body']['asDescribed'])
  if i==10:check('Refused variant dropped, confirmation held',page.locator('[data-entry-choice][value=var_telesahel_43ts]').count()==0 and page.locator('[data-submit=approval]').is_disabled())
  if i==12:
   check('Proposal prefill has no alias',page.locator('[data-entry-alias]').input_value()=='');check('Proposal prefill no catalog image choice',page.locator('input[name^=image-main]').count()==0)
  if i==16:
   check('Resolution starts without chosen entry or note',page.locator('[data-submit=resolution]').is_disabled());page.locator('[data-resolution-entry]').first.check();page.locator('[data-resolution-note]').fill('Identité vérifiée.');check('Explicit entry and note enable resolution',page.locator('[data-submit=resolution]').is_enabled())
  if i in [27,28,29]:check(item['key']+' publication held',page.get_by_role('button',name='Publier',exact=True).is_disabled())
  if i==30:check('Stale archive cannot send',page.locator('[data-submit=archive]').is_disabled())
  if i==32:
   page.locator('[data-submit=archive]').click();page.locator('[data-submit=archive]').click();check('Archive uncertainty keeps one operation',len(page.evaluate('monBroStudio.events'))==1)
  if i==33:check('No invented counts in unavailable preview','Enregistrements actifs des boutiques' not in text and page.locator('[data-submit=archive]').count()==0)
  if i==35:
   fixed=page.locator('[data-fixed=true]');check('Published schema keys read only',fixed.locator('[data-attribute-key]').count()>0 and fixed.locator('[data-attribute-key]:not([readonly])').count()==0);check('Published types disabled',fixed.locator('[data-attribute-type]:not(:disabled)').count()==0)
  if i==37:
   check('Schema conflict waits for explicit choice',page.locator('[data-submit=schema-save]').is_disabled());page.locator('[data-schema-choice=mine]').click();check('Explicit keep permits next manual save',page.locator('[data-submit=schema-save]').is_enabled())
  if i==38:
   page.locator('[data-submit=schema-save]').click();events=page.evaluate('monBroStudio.events');check('Unknown schema save reads before any write',len(events)==1 and events[0]['kind']=='read-category-before-save')
  if i==44:check('Correct empty filter selected','À vérifier' in page.locator('button[aria-pressed=true]').inner_text())
  if i==45:check('One photo file input',page.locator('input[type=file]').count()==1)
  if i==49:
   check('Approved derivative 320 point square',page.locator('.record-photo').evaluate('e=>Math.abs(e.getBoundingClientRect().width-320)<.1'))
  if i==53:check('No photo decision without original',page.locator('[data-submit=photo-approve],[data-submit=photo-reject]').count()==0)
  if i==54:
   check('Withdrawal needs explicit confirmation',not page.locator('[data-revoke-confirm]').is_checked() and page.locator('[data-submit=revoke-image]').is_disabled());page.locator('[data-revoke-confirm]').check();check('Explicit confirmation enables withdrawal',page.locator('[data-submit=revoke-image]').is_enabled());page.locator('[data-replacement][value=img_smart_tv_43]').check();check('Replacement change clears withdrawal confirmation',not page.locator('[data-revoke-confirm]').is_checked() and page.locator('[data-submit=revoke-image]').is_disabled())
  if i==55:
   before=page.locator('[data-revoke-reason]').input_value();page.locator('[data-submit=revoke-image]').click();page.locator('[data-submit=revoke-image]').click();events=page.evaluate('monBroStudio.events');check('Unknown withdrawal sends one identical attempt',len(events)==1 and events[0]['body']['reason']==before and events[0]['body']['replacement']=='none')
  if i==56:check('Refused replacement is not changed to None silently',page.locator('[data-replacement]:checked').count()==0 and page.locator('[data-submit=revoke-image]').is_disabled())
  if i==57:check('Already withdrawn has no new withdrawal action',page.locator('[data-submit=revoke-image]').count()==0)
  if item['key'] in ['R04','R05']:
   search=page.locator('[data-photo-search-form]').bounding_box();identity=page.locator('[data-photo-decision-form]').bounding_box();check(item['key']+' search above decision',search['y']+search['height']<=identity['y']);check(item['key']+' three square previews',page.locator('.preview-original .photo,.thumb80,.thumb48').count()==3)
   page.locator('[data-photo-alt]').fill('');check(item['key']+' required alt text holds approval',page.locator('[data-submit=photo-approve]').is_disabled())
  if item['key'] in ['R06','R07']:
   scroll=page.locator('.long-list');check(item['key']+' native bounded replacement list',scroll.evaluate('e=>e.scrollHeight>e.clientHeight'))
   page.locator('[data-filter-replacements]').fill('ecranor');check(item['key']+' image filter retains compatible Ecranor',page.locator('.replacement-list>.card:not([hidden])').count()==1)
  if item['key'] in ['R08','R09']:check(item['key']+' per-entry choose action',page.locator('[data-choose-image-for]').count()==2)
 br.close()
check('No JavaScript errors',not errors,errors)
report={'required_frames':59,'reference_frames':14,'checks_passed':len(checks),'checks':checks,'javascript_errors':errors,'layout_findings':[],'scope':'Design export and local fixture checks; no production write, access control or idempotency guarantee'}
(out/'qa-summary.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print('Passed checks:',len(checks))
