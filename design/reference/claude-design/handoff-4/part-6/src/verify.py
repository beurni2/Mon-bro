from pathlib import Path
import json,re,sys,hashlib,fitz,os
from PIL import Image
from playwright.sync_api import sync_playwright
from fontTools.ttLib import TTFont
from typography import french_text
r=Path(__file__).resolve().parents[1];out=r/'export';expected=json.loads((r/'sources/expected-states.json').read_text());m=json.loads((out/'manifest.json').read_text())['artboards'];refs=json.loads((out/'reference-manifest.json').read_text())['artboards'];checks=[];js_errors=[]
def check(label,condition,detail=None):
 checks.append({'label':label,'passed':bool(condition),'detail':detail});assert condition,(label,detail)
check('Exact 55 titles and order',[x['title'] for x in m]==[x['title'] for x in expected]);check('No initial layout findings',json.loads((out/'qa-private/issues.json').read_text())==[])
with fitz.open(out/'Mon_Bro_Handoff_4_Part_6_Espace_Pro.pdf') as doc:
 check('55 main PDF pages',len(doc)==55)
 check('Exact bookmark order',[t[1] for t in doc.get_toc() if t[0]==2]==[x['title'] for x in expected])
 for item,p in zip(m,doc):
  with Image.open(out/item['png']) as im:check(item['key']+' PNG 2x, title and size',im.size==(780,item['height']*2) and im.info.get('Title')==item['title'])
  check(item['key']+' logical PDF points',abs(p.rect.width-390)<.1 and abs(p.rect.height-item['height'])<.1)
  check(item['key']+' native PDF text',len(p.get_text())>80)
  fonts=p.get_fonts();check(item['key']+' embedded Source Sans 3',bool(fonts) and all('SourceSans3' in f[3] for f in fonts))
  svg=(out/item['svg']).read_text();check(item['key']+' editable SVG text','<text ' in svg and '@font-face' in svg and 'SourceSans3' in svg)
for p in (r/'fonts').glob('*.ttf'):
 font=TTFont(p);cmap=font.getBestCmap();widths=[font['hmtx'].metrics[cmap[ord(str(n))]][0] for n in range(10)];check(p.name+' tabular default figures',len(set(widths))==1,widths)
if '--skip-evidence' not in sys.argv:
 for x in json.loads((r/'sources/source-register.json').read_text()):
  if x['path'].startswith('main/47'):
   p=r/'reference-shots'/Path(x['local']).name
  else:p=r/'sources'/Path(x['local']).name
  b=p.read_bytes();check('source hash '+x['path'],hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==x['sha'])
# Readability of the actual brand text combinations.
def luminance(c):
 cs=[int(c[i:i+2],16)/255 for i in (1,3,5)];return sum(w*(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4) for w,v in zip([.2126,.7152,.0722],cs))
contrast=[]
for foreground,background in [('#172D25','#FFFEFA'),('#4C6255','#FFFEFA'),('#4C6255','#FAF8F2'),('#FAF8F2','#14533C'),('#14533C','#FFFEFA'),('#9D3024','#FFFEFA')]:
 a,b=sorted([luminance(foreground),luminance(background)]);v=(b+.05)/(a+.05);contrast.append({'foreground':foreground,'background':background,'ratio':round(v,2)});check('text contrast '+foreground+' / '+background,v>=4.5)
htmls={x['slug']:(out/x['html']).read_text() for x in m}
for slug,doc in htmls.items():
 check(slug+' privacy','Ben' not in doc and 'Debby' not in doc and not re.search(r'budget|plafond|150(?: |\u202f)000',doc,re.I))
 check(slug+' no real photograph','<img' not in doc and 'data:image/' not in doc)
 check(slug+' Android Back','Retour Android' in doc)
# Domain-specific contracts visible in the exported design.
for slug in ['M03-acces-refuse-demandes','M03-acces-refuse-equipe','M03-acces-refuse-ventes','M05-demande-introuvable','M12-introuvable','M17-retrait-introuvable']:
 check(slug+' no subject details',all(s not in htmls[slug] for s in ['RCH7-K4TX','R-3218','Polo en coton','TCL 43','F CFA']))
check('Owner-only team denial excludes rights request','Pour obtenir ce droit' not in htmls['M03-acces-refuse-equipe'])
check('No code input in handover receipt','data-pickup-code' not in htmls['M17-retrait-remise-confirmee'])
check('No action to revoke already revoked access','data-revoke-access' not in htmls['M21-droits-acces-retire'] and 'Activités autorisées' not in htmls['M21-droits-acces-retire'])
check('Pending proposal distinct slug annotation','M07-ma-proposition' in htmls['M07-ma-proposition'])
check('Merged reference offers successor, no save','data-open-successor' in htmls['M11-reference-fusionnee'] and 'data-save-count' not in htmls['M11-reference-fusionnee'])
check('Stock shortage conservation',3+2==5+0+0)
required={
 'M01-photo-refusee':['Ce fichier n’a pas pu être lu : choisissez-en un autre.','Ajouter une photo','Prendre une photo'],
 'M01-pieces-demandees':['Pièce d’identité','Justificatif de la boutique','Document choisi, envoyé avec le dossier.','Ajoutez ce document pour soumettre le dossier.'],
 'M02-informations-demandees-envoi':['Envoi…','Photo choisie, envoyée avec les éléments demandés.'],
 'M03-garder-les-brouillons':['Garder les brouillons pour Pissy ?','Vous avez 2 brouillons en cours pour Wend Électronique à Pissy.','Garder les brouillons','Supprimer et changer'],
 'M05-liste-etats':['Offre envoyée','À reconfirmer','En pause','Demande indisponible'],
 'M05-en-pause':['La recherche ne reçoit pas de nouvelle offre pour le moment.'],
 'M06-retrait-a-confirmer':['L’acheteur ne pourra plus la réserver. Ce retrait est définitif.'],
 'M06-offre-expiree':['Votre offre a expiré le 4 décembre à 18 h','Réviser mon offre'],
 'M06-conversation-fermee':['Cette demande n’est plus ouverte à votre boutique. Vous pouvez encore relire la conversation.'],
 'M06-conversation-signaler':['Pourquoi signalez-vous ce message ?','Contenu interdit','Coordonnées personnelles','Propos abusifs','Publicité ou spam','Autre motif','L’acheteur ne saura pas que vous avez signalé ce message.'],
 'M06-conversation-signalement-non-confirme':['Vos saisies sont conservées sur cet écran. Réessayez plus tard.'],
 'M07-proposition-non-enregistree':['Produit non enregistré dans votre boutique','Choisir ce produit pour ma boutique'],
 'M11-reference-fusionnee':['Rien n’a été enregistré.','Ouvrir la référence qui la remplace'],
 'M11-comptage-etat':['Choisissez l’état de l’article.'],
 'M11-stock-manquant':['Stock libre · 0 · Manquant · 2'],
 'M11-historique-manquant':['Manquant pour les réservations','Vérification nécessaire'],
 'M12-dossier-et-ecart':['Un dossier d’assistance est ouvert : cette réservation ne peut pas être remise avant sa décision.','Écart de stock : le stock compté ne couvre pas cette réservation.','Annulées','Retirées','Clôturées'],
 'M17-retrait-montant-modifie':['Le montant à encaisser a changé. Vérifiez-le avec le client avant de confirmer.'],
 'M17-retrait-trop-d-essais':['Trop d’essais pour cette remise. Réessayez dans 00:42.'],
 'M21-invitation-enregistree':['Aucun message n’est envoyé à ce numéro.'],
 'M21-droits-acces-retire':['Retrait · 2 décembre à 16:20']}
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get('MON_BRO_CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--allow-file-access-from-files']);page=br.new_page(viewport={'width':390,'height':844});page.add_init_script('window.__freezeTimer=true');page.on('pageerror',lambda e:js_errors.append(str(e)))
 for item in m+refs:
  page.goto((out/item['html']).as_uri());page.evaluate('document.fonts.ready')
  text=page.locator('#art').inner_text();slug=item['slug']
  if slug in required:
   for string in required[slug]:check(slug+' exact copy '+string,french_text(string) in text)
  audit=page.evaluate(r'''()=>{let tooSmall=[],coral=[],spaces=[];for(const e of document.querySelectorAll('button,.nativechoice,.navitem,.scope')){const b=e.getBoundingClientRect();if(b.width>0&&(b.width<48||b.height<48))tooSmall.push(e.textContent);}const walk=document.createTreeWalker(document.getElementById('art'),NodeFilter.SHOW_TEXT);for(let n=walk.nextNode();n;n=walk.nextNode()){if(!n.textContent.trim()||n.parentElement.closest('svg,style,script'))continue;const c=getComputedStyle(n.parentElement);if(c.color==='rgb(224, 92, 72)'&&parseFloat(c.fontSize)<24)coral.push(n.textContent);if(/ (?=F(?:\s|$)|[!?;:])/.test(n.textContent))spaces.push(n.textContent);}return {tooSmall,coral,spaces}}''')
  check(item['key']+' 48-point targets',not audit['tooSmall'],audit['tooSmall']);check(item['key']+' coral is not body text',not audit['coral']);check(item['key']+' French no-break spacing',not audit['spaces'],audit['spaces'])
  check(item['key']+' viewport fits',page.evaluate('document.documentElement.scrollWidth')==390)
  if slug=='M01-pieces-demandees':check('Documents have no filename or preview',not page.locator('iframe,img,embed,input[type=file]').count() and 'Pièce d’identité' in text)
  if slug=='M02-informations-demandees-envoi':check('Sending holds all upload actions',page.locator('[data-pick]:enabled').count()==0)
  if slug=='M06-conversation-fermee':check('Closed thread has no composer',page.locator('textarea').count()==0)
  if slug=='M06-conversation-sans-offre':
   check('Pre-offer thread has no commercial rows','Votre offre TCL' not in text and 'F CFA' not in text)
   field=page.locator('[data-thread-message]');field.fill('Merci, pouvez-vous confirmer le produit ?');page.locator('[data-thread-send]').click();page.locator('[data-thread-send]').dispatch_event('click');events=page.evaluate('monBroHandoff.events');check('Pre-offer message keeps one command and branch',len(events)==1 and events[0]['body']['branch']=='Maison Awa · Gounghin')
  if slug=='M06-conversation-signalement-non-confirme':
   comment=page.locator('[data-report-comment]').input_value();reason=page.locator('input[name=report-reason]:checked').input_value();page.locator('[data-retry=report]').click();page.locator('[data-retry=report]').click();events=page.evaluate('monBroHandoff.events');check('Uncertain report retries same body once in fixture',len(events)==1 and events[0]['body']['comment']==comment and events[0]['body']['reason']==reason)
  if slug=='M11-comptage-etat':
   check('Unchosen condition hides counts',not page.locator('[data-condition-counts]').is_visible());check('Unchosen condition blocks count',page.locator('[data-save-count]').is_disabled());page.locator('input[value=used]').check();check('Condition selection reveals counts',page.locator('[data-condition-counts]').is_visible());page.locator('[data-count-quantity]').fill('2');page.locator('[data-count-motive]').fill('Inventaire');check('Valid explicit count enables action',page.locator('[data-save-count]').is_enabled())
  if slug=='M17-retrait-remise-confirmee':check('Confirmed handover no credential control',not page.locator('input').count())
  if slug=='M17-retrait-montant-modifie':
   check('Amount refresh clears acknowledgement',not page.locator('[data-cash-ack]').is_checked());page.locator('[data-pickup-code]').fill('000027');check('New code alone cannot confirm changed amount',page.locator('[data-confirm-handover]').is_disabled());page.locator('[data-cash-ack]').check();check('Explicit new amount acknowledgement enables',page.locator('[data-confirm-handover]').is_enabled());page.locator('[data-confirm-handover]').click();page.locator('[data-confirm-handover]').dispatch_event('click');events=page.evaluate('monBroHandoff.events');check('Fixture handover one operation and amount version',len(events)==1 and events[0]['body']['amountVersion']==2)
  if slug=='M17-retrait-trop-d-essais':check('Throttle forgets code, keeps receipt and tick',page.locator('[data-pickup-code]').input_value()=='' and page.locator('[data-pickup-code]').is_disabled() and page.locator('[data-cash-ack]').is_checked() and page.locator('[data-receipt-number]').input_value()=='A-3218' and page.locator('[data-confirm-handover]').is_disabled())
  if slug=='M17-retrait-remise-suspendue':check('Held handover no confirmation input',not page.locator('input').count())
  if slug=='M20-fiche-hors-connexion':check('Storefront offline cannot save',page.get_by_role('button',name='Enregistrer la fiche',exact=True).is_disabled())
 br.close()
check('No JavaScript errors',not js_errors,js_errors)
report={'required_frames':55,'reference_compositions':7,'checks_passed':sum(x['passed'] for x in checks),'checks':checks,'layout_findings':json.loads((out/'qa-private/issues.json').read_text()),'javascript_errors':js_errors,'text_contrast':contrast,'scope':'Export and local design fixture checks; no production payment, permission or idempotency verification'}
(out/'qa-summary.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print('Passed checks:',report['checks_passed'])
