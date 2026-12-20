from pathlib import Path
from PIL import Image
from fontTools.ttLib import TTFont
from playwright.sync_api import sync_playwright
from typography import french_text
import fitz,json,re,os,hashlib,sys
r=Path(__file__).resolve().parents[1];out=r/'export';main=json.loads((out/'manifest.json').read_text())['artboards'];refs=json.loads((out/'reference-manifest.json').read_text())['artboards'];expected=json.loads((r/'sources/expected-states.json').read_text());checks=[];errors=[]
def check(label,result,detail=None):
 checks.append({'label':label,'passed':bool(result),'detail':detail});assert result,(label,detail)
check('49 required states',len(main)==49)
check('Exact title and slug order',[(p['title'],p['slug']) for p in main]==[(p['title'],p['slug']) for p in expected])
check('Main layout findings absent',json.loads((out/'qa-private/issues.json').read_text())==[])
check('Reference layout findings absent',json.loads((out/'qa-private/reference-issues.json').read_text())==[])
check('Four separate reference layouts',len(refs)==4)
for name,items in [('Mon_Bro_Handoff_4_Part_8_Studio_Assistance.pdf',main),('Mon_Bro_Handoff_4_Part_8_References.pdf',refs)]:
 with fitz.open(out/name) as doc:
  check(name+' page count',len(doc)==len(items));labels=[x[1] for x in doc.get_toc() if x[0]==(2 if items is main else 1)];check(name+' exact bookmarks',labels==[x['title'] for x in items])
  for item,p in zip(items,doc):
   check(item['key']+' logical PDF dimensions',abs(p.rect.width-item['width'])<.1 and abs(p.rect.height-item['height'])<.1)
   check(item['key']+' native PDF text',len(p.get_text())>60)
   check(item['key']+' embedded Source Sans 3',all('SourceSans3' in f[3] for f in p.get_fonts()),[f[3] for f in p.get_fonts()])
   with Image.open(out/item['png']) as im:check(item['key']+' titled PNG at 2x',im.size==(2*item['width'],2*item['height']) and im.info.get('Title')==item['title'])
   svg=(out/item['svg']).read_text();check(item['key']+' editable native SVG','<text ' in svg and '@font-face' in svg and '<title>' in svg)
for p in (r/'fonts').glob('*.ttf'):
 f=TTFont(p);cmap=f.getBestCmap();widths=[f['hmtx'].metrics[cmap[ord(str(n))]][0] for n in range(10)];check(p.name+' tabular figures',len(set(widths))==1)
reg=json.loads((r/'sources/source-register.json').read_text())
if '--skip-evidence' not in sys.argv:
 for x in reg:
  p=Path(x['local']);b=p.read_bytes();check('Source SHA '+x['path'],hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==x['sha'])
required={1:['Boutiques à examiner','Catalogue à compléter','Dossiers à résoudre','Demandes signalées','Avis signalés','Messages signalés'],2:['Traiter les dossiers d’assistance'],3:['Examiner les messages'],4:['Accès terminé','Revenir à la recherche'],5:['Échéance de conservation non établie.','Finaliser la suppression','Enregistrer la demande'],6:['Recherche non aboutie','Trop de recherches en peu de temps. Réessayez dans 2 min 05 s.'],7:['Vous ne pouvez pas ouvrir votre propre compte. Un autre membre de l’équipe peut l’ouvrir pour ce dossier.'],8:['Vous ne pouvez pas ouvrir de dossier sur votre propre compte. Un autre membre de l’équipe peut s’en charger.'],9:['C2XL-9PDF','R5JB-7TQS','D9PL-2KXM','A8HV-2NZE','+226 •• •• •• 02','Dernière actualisation · 3 décembre à 11:30'],10:['Aucun dossier à traiter'],11:['Aucun résultat pour ces filtres','Effacer les filtres'],12:['Retrait suspendu','Écranor 43EX1 · 43 pouces','160 000 F CFA','Photo 1','Lien valable jusqu’au 3 décembre à 12:30','Jamais lue par l’acheteur','Visible par l’acheteur','Lever le blocage','Annuler la réservation'],13:['Résoudre le dossier','Note interne'],14:['Seul un administrateur peut décider de ce dossier.'],15:['Conclusion du dossier','Clore le dossier'],16:['Réservation annulée','Payé en ligne','Payé au retrait','À rembourser','0 F CFA'],17:['Recours','Envoyé le 3 décembre à 13 h','Répondre au recours'],18:['Le dossier a changé','Votre texte est conservé.'],19:['Action peut-être faite','sans la refaire.'],20:['Le service a refusé cette action.','Rôle actif · Support','Revenir à la file'],21:['Dossier introuvable','Ce dossier est introuvable. Revenez à la file des dossiers.'],22:['Décision enregistrée','Avis conservé','L’avis décrit une expérience d’achat sans contenu interdit.','Ben · 2 décembre à 10 h'],23:['Seul un administrateur peut décider de ce signalement.'],24:['Signalement déjà décidé','Votre motif, non enregistré'],25:['Décision peut-être enregistrée','Enregistrer la décision'],26:['Décision de modération'],27:['msg_tv43_r_awa_2','Écrit par l’acheteur','Signalé par la boutique','Coordonnées personnelles','Message masqué','Voir la décision'],28:['Aucun dossier à traiter','Les nouveaux dossiers apparaîtront ici.'],29:['Le message','Vos prix sont du vol, vous êtes des escrocs.','Le reste de la conversation n’est pas visible dans Studio.','Cette décision vaut pour tous les signalements encore ouverts de ce message.'],30:['Masquer le message','Conserver le message'],31:['Message masqué','Propos injurieux envers la boutique.','Ben · 2 décembre à 10:20'],32:['Décision peut-être enregistrée','Propos injurieux envers la boutique.'],33:['Écrit par la boutique','Signalé par l’acheteur','Seul un administrateur peut décider de ce signalement.'],34:['Offres et suivi','135 000 F CFA','Conversations liées','Réservations déjà faites','Préparer le retrait','Classer les signalements','Lien valable jusqu’au 2 décembre à 11 h'],35:['Conséquences par élément','Confirmer le retrait'],36:['Résultat · Classer les signalements','La demande reste telle quelle.','Signalements classés','Confirmer le classement'],37:['Signalements classés','Action enregistrée'],38:['Réponse non reçue','le retrait ne sera fait qu’une fois.'],39:['Aperçu périmé','L’aperçu n’est plus valable','Prévisualiser à nouveau'],40:['La demande a changé','Un signalement est arrivé ou a été décidé entre-temps : rien n’a été classé.','Relire la demande'],41:['Décision réservée à l’Administration'],42:['int_tv43_r · Retirée par Mon Bro','Demande retirée · Ben · 2 décembre à 10:15'],43:['Rien à décider'],44:['Maison Awa','Awa Commerce','24 avis','Moyenne de chaque note','4,6 / 5','4,5 / 5','Les 20 avis les plus récents sont affichés.'],45:['Photo 1 sur 3 de Maison Awa','Photo 2 sur 3 de Maison Awa','Photo 3 sur 3 de Maison Awa'],46:['Adresse et repère'],47:['Lundi–vendredi · 08:30–12 h, 15 h–19 h'],48:['Avis indisponibles','Réessaie plus tard.'],49:['Service indisponible','Réessaie plus tard.','Réessayer']}
auditjs=r'''()=>{const art=document.getElementById('art'),bad=[],small=[],coral=[],spacing=[],ids=[],duplicate=[];const w=art.clientWidth;const walk=document.createTreeWalker(art,NodeFilter.SHOW_TEXT);for(let n=walk.nextNode();n;n=walk.nextNode()){if(!n.textContent.trim()||n.parentElement.closest('svg,style,script'))continue;const r=document.createRange();r.selectNodeContents(n);for(const b of r.getClientRects())if(b.width&&(b.left< -1.1||b.right>w+1.1))bad.push(n.textContent);if(getComputedStyle(n.parentElement).color==='rgb(224, 92, 72)'&&parseFloat(getComputedStyle(n.parentElement).fontSize)<24)coral.push(n.textContent);if(/ (?=F(?:\s|$)|[!?;:])/.test(n.textContent))spacing.push(n.textContent);}for(const e of art.querySelectorAll('button,.btn,.native-text,.nativechoice,summary')){const b=e.getBoundingClientRect();if(b.width&&(b.width<47.9||b.height<47.9))small.push([e.className,b.width,b.height]);}for(const e of art.querySelectorAll('[id]')){if(ids.includes(e.id))duplicate.push(e.id);ids.push(e.id);}return {bad,small,coral,spacing,duplicate,width:document.documentElement.scrollWidth}}'''
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get('MON_BRO_CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--allow-file-access-from-files']);page=br.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
 for i,item in enumerate(main+refs):
  n=i+1;page.set_viewport_size({'width':item['width'],'height':800 if item['width']==1280 else 844});page.goto((out/item['html']).as_uri());page.evaluate('document.fonts.ready');text=page.locator('#art').inner_text()+'\n'+'\n'.join(page.locator('textarea,input:not([type=radio]):not([type=checkbox])').evaluate_all('es=>es.map(e=>e.value)'))
  if i<49:
   for string in required[n]:check(item['key']+' exact copy: '+string,french_text(string) in text)
  a=page.evaluate(auditjs)
  for field,label in [('bad','No text overflow'),('small','48 point controls'),('coral','No body coral'),('spacing','French nonbreaking spaces'),('duplicate','Unique control IDs')]:check(item['key']+' '+label,not a[field],a[field])
  check(item['key']+' viewport fits',a['width']==item['width'])
  check(item['key']+' no nested forms',page.locator('form form').count()==0)
  check(item['key']+' placeholders only',page.locator('#art img,#art video,#art iframe').count()==0)
  check(item['key']+' no buyer name, raw identity or sentinel',not re.search(r'\bDebby\b|acc_debby|acc_ben|usr_|SENTINEL|PLANTED_',text))
  if item['title'].endswith('/ 200 %'):check(item['key']+' actual 200 percent text',page.locator('html').evaluate('e=>getComputedStyle(e).fontSize')=='32px')
  if i<49 and 22<=n<=43:
   check(item['key']+' no account record, phone or budget',not any(x in text for x in ['Téléphone','+226','Budget','budget','Sessions actives','État du compte']))
  if n in [4,7,8,20,21,23,24,31,33,40,41,42,43] and i<49:check(item['key']+' unavailable forms absent',page.locator('form').count()==0)
  if n==5:
   b=page.get_by_role('button',name='Finaliser la suppression');check('Final deletion focusable but unavailable',b.get_attribute('aria-disabled')=='true' and b.evaluate('e=>!e.disabled && e.tabIndex>=0'));b.dispatch_event('click');check('No local deletion finalization',page.evaluate('window.__localAttempts.size')==0)
  if n==9:check('Queue has three requested cases',page.locator('.casequeues>.card').count()==3)
  if n in [12,13]:
   l=page.locator('.record-column').bounding_box();a=page.locator('.actions-column').bounding_box();check(item['key']+' correct record/action placement',a['x']>l['x']+l['width'] if n==12 else a['y']>=l['y']+l['height'])
   check(item['key']+' resolution starts without choice',page.locator('input[name=resolve]:checked').count()==0)
   check(item['key']+' internal note has visible label and icon',page.locator('.historyevent.internal .icon').count()>0 and 'Jamais lue par l’acheteur' in page.locator('.historyevent.internal').inner_text())
  if item['key'] in ['F14','F20','F23','F33','F41','R01']:check(item['key']+' Support rail hides unauthorized destinations',not any(v in page.locator('.rail').inner_text() for v in ['Catalogue','Boutiques','Paramètres','Finances']))
  if n==14:check('Support has no resolution form',page.locator('[data-local-form=case-resolution]').count()==0)
  if n==15:
   check('Team case has no message form',page.locator('[data-local-form=case-message]').count()==0);check('Team case history has no buyer',not re.search('acheteur',page.locator('.historylist').inner_text(),re.I));check('Team case has only close outcome',page.locator('input[name=resolve]').count()==1 and page.locator('input[name=resolve]').get_attribute('value')=='closed')
  if n==16:check('Resolved case only note editable',page.locator('form').count()==1 and page.locator('[data-local-form=case-note]').count()==1)
  if n==17:check('Appeal preserves outcome and amounts','Réservation annulée' in text and len(re.findall(r'(?<![\d\u202f])0\u00a0F\u00a0CFA',text))==4)
  if n==19:
   v=page.locator('[data-local-form=case-note] textarea').input_value();b=page.locator('[data-send=case-note]');b.click();key=b.get_attribute('data-operation-key');b.click();check('Uncertain note retry keeps one local attempt',page.evaluate('window.__localAttempts.size')==1 and key==b.get_attribute('data-operation-key'));check('Uncertain note text preserved',page.locator('[data-local-form=case-note] textarea').input_value()==v)
  if n==21:check('Missing case does not expose prior account or purchase',not any(x in text for x in ['A8HV','+226','Écranor','160','W4RT']))
  if n in [29,30]:check(item['key']+' message decision unselected',page.locator('input[type=radio]:checked').count()==0)
  if n in [29,30,31,32,33]:check(item['key']+' single isolated message snapshot',page.locator('blockquote.reported-text').count()==1 and page.locator('blockquote').count()==1 and page.locator('a[href*="conversation"]').count()==0)
  if n==32:check('Uncertain message decision preserves hide choice',page.locator('input[value=hidden]').is_checked() and not page.locator('input[value=kept]').is_checked())
  if n==34:
   check('Removal preparation primary, dismissal secondary',page.locator('[data-go=S05-demande-390]').get_attribute('class')=='btn ' and 'secondary' in page.locator('[data-go=S05-demande-classement]').get_attribute('class'))
  if n==38:
   b=page.locator('[data-send=remove]');b.click();b.click();check('Uncertain removal retry one local operation',page.evaluate('window.__localAttempts.size')==1)
  if n==39:check('Expired preview has no removal action',page.locator('[data-send=remove]').count()==0 and page.locator('[data-send=preview]').count()==1)
  if n==42:check('Past decision after reports',page.get_by_role('heading',name='Décisions',exact=True).bounding_box()['y']>page.get_by_role('heading',name='Signalements',exact=True).bounding_box()['y'])
  if 44<=n<=49 and i<49:
   check(item['key']+' public web has no app chrome',page.locator('.rail,.top,.nav,.backnote').count()==0)
   check(item['key']+' public privacy',not any(x in text for x in ['Ben','A8HV','+226','int_tv','rev_awa']))
   check(item['key']+' legal footer',page.locator('footer a').count()==3)
  if n in [44,45,46,47]:
   check(item['key']+' review summary before cards',page.locator('.review-summary').bounding_box()['y']<page.get_by_role('heading',name='Novembre 2026').bounding_box()['y'])
  if n in [45,46,47]:
   photos=page.locator('.branch-photo');check(item['key']+' three labelled branch photo placeholders',photos.count()==3 and page.locator('.branch-photo .catalogphoto').count()==0)
   boxes=photos.all();rect=[p.bounding_box() for p in boxes];check(item['key']+' photos vertically stacked',rect[1]['y']>=rect[0]['y']+rect[0]['height'] and rect[2]['y']>=rect[1]['y']+rect[1]['height'])
   dims=page.locator('.branch-placeholder').evaluate_all('es=>es.map(e=>{const b=e.getBoundingClientRect();return b.width/b.height})');check(item['key']+' wide and portrait preserved',abs(dims[0]-1.5)<.01 and abs(dims[1]-.75)<.01)
  if n==48:check('Reviews unavailable leaves branch visible','Maison Awa' in text and 'Adresse et repère' in text and page.locator('.review-summary').count()==0)
  if n==49:check('Unavailable storefront reveals no branch','Maison Awa' not in text and 'Adresse et repère' not in text and page.locator('a[data-native-reload]').get_attribute('href')=='')
  if item['key']=='R01':check('Zero queue has no link',page.locator('.queuegrid>.card').nth(4).locator('a').count()==0 and 'Aucun dossier à traiter' in text)
  if item['key']=='R03':check('Prepared resolution explicit and reviewable',page.locator('input[value=reservation_cancelled]').is_checked() and page.locator('[data-local-form=case-resolution] textarea').first.input_value()!='')
 # The public retry must remain a native link with scripting entirely disabled.
 nojs=br.new_context(java_script_enabled=False);np=nojs.new_page();np.goto((out/main[48]['html']).as_uri());before=np.url;np.get_by_role('link',name='Réessayer',exact=True).click();np.wait_for_load_state();check('Public retry works without JavaScript',np.url==before and 'Service indisponible' in np.locator('body').inner_text());nojs.close();br.close()
check('No JavaScript errors',not errors,errors)
report={'required_frames':49,'reference_frames':4,'checks_passed':len(checks),'checks':checks,'javascript_errors':errors,'layout_findings':[],'scope':'Design exports and local interactions only, not production authorization or idempotency validation.'}
(out/'qa-summary.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print('Passed checks:',len(checks))
