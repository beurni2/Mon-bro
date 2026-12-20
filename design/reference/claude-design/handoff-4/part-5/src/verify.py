from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
from pypdf import PdfReader
from html.parser import HTMLParser
import json,re,hashlib,fitz,os,sys
class Document(HTMLParser):
 def __init__(self,s):
  super().__init__();self.text=[];self.tags=[];self.feed(s)
 def handle_data(self,s):self.text.append(s)
 def handle_starttag(self,t,a):self.tags.append((t,dict(a)))
root=Path(__file__).resolve().parents[1];out=root/'export';pages=json.loads((out/'manifest.json').read_text())['artboards'];expected=json.loads((root/'sources/expected-states.json').read_text());checks=[]
def check(name,yes):
 assert yes,name
 checks.append(name)
check('27 exact required states in brief order',[x['title'] for x in pages]==[x['title'] for x in expected])
check('No clipped text or small touch targets',json.loads((out/'qa-private/issues.json').read_text())==[])
r=PdfReader(out/'Mon_Bro_Handoff_4_Part_5_Reservations.pdf');pdf=fitz.open(out/'Mon_Bro_Handoff_4_Part_5_Reservations.pdf');check('27 editable-text PDF pages',len(r.pages)==27);html=[];fonts=set()
for i,p in enumerate(pages):
 im=Image.open(out/p['png']);check(p['key']+' exact 2x PNG',im.size==(780,p['height']*2) and p['height']>=844);check(p['key']+' PNG title',im.info.get('Title')==p['title']);page=r.pages[i];check(p['key']+' PDF logical dimensions',abs(float(page.mediabox.width)-390)<.1 and abs(float(page.mediabox.height)-p['height'])<.1)
 text=pdf[i].get_text();check(p['key']+' selectable French text and Android annotation',len(text.strip())>40 and 'Retour Android' in text);check(p['key']+' no ordinary money space',not re.search(r'\d F\b',text));check(p['key']+' no missing glyph','\ufffd' not in text)
 for f in page['/Resources'].get('/Font',{}).values():
  f=f.get_object();fonts.add(str(f.get('/BaseFont')))
  if 'SourceSans' in str(f.get('/BaseFont')):
   fd=f.get('/FontDescriptor')
   if not fd and f.get('/DescendantFonts'):fd=f['/DescendantFonts'][0].get_object().get('/FontDescriptor')
   check(p['key']+' Source Sans embedded',fd is not None and any(k in fd.get_object() for k in ['/FontFile','/FontFile2','/FontFile3']))
 body=(out/p['html']).read_text();html.append(body);check(p['key']+' no real or remote photograph','<img' not in body and 'https://' not in body and 'http://' not in body.replace('http://www.w3.org/2000/svg',''))
 if i!=6:check(p['key']+' no rendered pickup code','data-code-digits' not in body and '000027' not in body and '000028' not in body)
pdf.close();check('Source Sans 3 used',any('SourceSans3' in n for n in fonts))
def textof(n):return ' '.join(s.strip() for s in Document(html[n-1]).text if s.strip())
def clean(s):return re.sub(r'\s+',' ',s)
required={1:['Rien à payer maintenant.','À retirer avant le 3 décembre à 14 h','Réservation R-4102 · créée le 2 décembre à 14 h','Voir mon retrait','Voir la conversation','Annuler ma réservation'],2:['Annuler ta réservation','L’article sera remis à disposition de la boutique.','Garder ma réservation'],3:['Ta réservation n’est pas confirmée','La réponse n’est pas arrivée. Réessaie','tu ne réserveras pas deux fois.'],5:['Aucune réservation à retirer','Réservation expirée','Réservation R-3105 · terminée le 28 novembre à 18 h','Annulée','Retirée'],7:['Obtenir un nouveau code','Ton code actuel ne fonctionnera plus. Le nouveau s’affichera ici.','Remplacer mon code','Garder mon code'],8:['La réponse n’est pas arrivée','ton code a peut-être changé. Réessaie, il ne sera remplacé qu’une fois.'],9:['Annulée','Ton retrait','Ta réservation est annulée','R-4102','Voir ma réservation'],11:['130','12 mois','Frais déjà inclus dans ce montant.'],12:['Ta note','4 sur 5','Publier mon avis'],13:['Retire le numéro de téléphone de ton commentaire.'],14:['La réponse n’est pas arrivée. Réessaie','ton avis ne sera publié qu’une fois.'],15:['Cet avis a été masqué','il n’est plus public.'],16:['Réponse de la boutique · 3 décembre à 17:30'],17:['Aucun avis ne peut être donné pour cet achat.'],18:['Chargement de ton reçu…'],19:['Impossible de charger ton reçu','Vérifie ta connexion, puis réessaie.'],20:['Hors connexion','Dernière actualisation · 3 décembre à 12:05','Ces informations sont celles de ta dernière actualisation.'],21:['Impossible de charger ton reçu','Réessayer'],22:['Ce reçu n’est pas disponible.'],23:['Tes choix sont conservés sur cet écran.','Tu es hors ligne. Reconnecte-toi pour enregistrer.'],24:['Modification en cours'],25:['Pissy n’est plus proposée.','Tes autres zones restent enregistrées. Tu peux en choisir une autre.'],26:['Ces choix restent sur ce téléphone et servent à ta découverte.'],27:['Tu es hors ligne. Vérifie ta connexion pour enregistrer.']}
for n,strings in required.items():
 for s in strings:check('Quoted copy '+str(n)+' '+s[:35],clean(s) in clean(textof(n)))
for n in [4,10]:
 check('Missing reservation '+str(n)+' neutral same text','Cette réservation n’existe plus ou n’est pas la tienne.' in textof(n));check('Missing reservation '+str(n)+' no subject',all(x not in textof(n) for x in ['Hisense','125','Wend','R-4102']))
check('Missing receipt discloses no product or amount',all(x not in textof(22) for x in ['Hisense','125','Wend','R-4102']))
check('History has no amount','F CFA' not in textof(5) and '125' not in textof(5) and '130' not in textof(5))
check('Fee fixture not copied as 132000 or second delivery charge','132' not in textof(11) and '2 000' not in clean(textof(11)) and 'Livraison' not in textof(11))
check('Warranty immediately after quantity',bool(re.search(r'Quantité\s+1\s+Garantie\s+12 mois',clean(textof(11)))))
check('Hidden review still readable to author','Produit conforme, retrait bien organisé.' in textof(15) and 'data-review-visibility="author-only"' in html[14])
check('No employee affiliation disclosed','travaill' not in textof(17).lower() and 'Ben' not in textof(17))
for n in [18,19,21,22]:check('Receipt unavailable '+str(n)+' no stored purchase details','125' not in textof(n) and 'Hisense' not in textof(n))
for n in [24,25,27]:check('Stage 1 preferences omit unavailable routes '+str(n),all(x not in textof(n) for x in ['Notifications','Supprimer mon compte','Gérer mes données']))
check('Guest preferences carry no account identity',all(x not in textof(26) for x in ['Ben','Numéro','+226']))
errors=[]
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get('MON_BRO_CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--allow-file-access-from-files']);pg=br.new_page(viewport={'width':390,'height':844},reduced_motion='reduce');pg.on('pageerror',lambda e:errors.append(str(e)))
 def open_(n):pg.goto((out/pages[n-1]['html']).as_uri());pg.wait_for_function('window.reviewEvents !== undefined')
 open_(1);pg.locator('[data-open-cancel]').click();check('Cancel first opens confirmation, not a mutation',pg.evaluate('reviewEvents[0].type')=='open-cancel-confirmation')
 open_(2);pg.locator('[data-keep-reservation]').click();check('Keep reservation sends no cancellation',pg.evaluate('reviewEvents[0].type')=='keep-reservation');pg.locator('[data-cancel-reservation]').click();pg.locator('[data-cancel-reservation]').dispatch_event('click');check('Cancellation deduplicates and blocks conflicting keep',pg.evaluate('reviewEvents.filter(e=>e.type==="command").length')==1 and pg.locator('[data-keep-reservation]').is_disabled())
 open_(3);b=pg.locator('[data-retry]');b.click();b.dispatch_event('click');e=pg.evaluate('reviewEvents');check('Reservation retry keeps one original key',len(e)==1 and e[0]['key']=='review-reservation-original-command')
 open_(7);check('One explicitly visible six-digit code after verification',pg.locator('[data-code-digits]').count()==1 and pg.locator('[data-code-digits]').inner_text()=='000027');check('Opening code prompt never rotates a code',pg.evaluate('reviewEvents.length')==0);pg.locator('[data-keep-code]').click();check('Keeping code preserves it and does not mutate',pg.locator('[data-code-digits]').inner_text()=='000027' and pg.evaluate('reviewEvents.filter(e=>e.type==="command").length')==0)
 open_(7);pg.locator('[data-reissue-code]').click();pg.locator('[data-reissue-code]').dispatch_event('click');check('Reissue clears old code immediately',pg.locator('[data-code-digits]').count()==0 and '000027' not in pg.inner_text('body'));check('Reissue sends once',pg.evaluate('reviewEvents.filter(e=>e.type==="command").length')==1);check('Unconfirmed local callback cannot reveal a code',pg.evaluate("applyConfirmedPickupCode('000028')") is False);check('Confirmed callback replaces rather than appends a code',pg.evaluate("applyConfirmedPickupCode('000028',true)") and pg.locator('[data-code-digits]').count()==1 and '000027' not in pg.inner_text('body'));check('Confirmed replacement explains old invalidity','Ton nouveau code est affiché. L’ancien ne fonctionne plus.' in pg.inner_text('body'));check('No digits put in operation logs','000028' not in pg.evaluate('JSON.stringify(reviewEvents)'))
 open_(8);check('Uncertain replacement begins with no old code',pg.locator('[data-code-digits]').count()==0 and '000027' not in pg.content());pg.locator('[data-retry]').click();pg.locator('[data-retry]').dispatch_event('click');check('Uncertain replacement retry deduplicates',pg.evaluate('reviewEvents.length')==1 and pg.evaluate('reviewEvents[0].key')=='review-code-reissue-original-command');check('Read retry does not guess code',pg.locator('[data-code-digits]').count()==0)
 open_(9);check('Cancelled pickup cannot reveal code through callback',pg.evaluate("applyConfirmedPickupCode('000028',true)") is False)
 open_(11);check('One fee row only',pg.locator('[data-fee-row]').count()==1 and pg.locator('[data-fee-label]').inner_text()=='Frais · Installation');check('Empty review held',pg.locator('[data-publish-review]').is_disabled());
 for aspect in ['priceCompliance','accuracy','availability','service','collection']:pg.locator('[name=score-'+aspect+'][value="4"]').check()
 check('Five explicit ratings enable optional empty comment review',pg.locator('[data-publish-review]').is_enabled());check('Native selection communicates score in words',all(clean(pg.locator('[data-aspect]').nth(i).locator('[data-score-summary]').inner_text())=='Ta note : 4 sur 5' for i in range(5)))
 open_(12);check('All five score selections visible',pg.locator('.score-aspect input:checked').count()==5);check('Selected ratings use filled forest and thicker edge',pg.locator('.score-aspect input:checked').first.evaluate("e=>getComputedStyle(e).backgroundColor==='rgb(20, 83, 60)' && getComputedStyle(e).borderTopWidth==='3px'"));check('Disclosure before publishing',pg.locator('[data-public-disclosure]').evaluate("e=>e.compareDocumentPosition(document.querySelector('[data-publish-review]')) & Node.DOCUMENT_POSITION_FOLLOWING")>0);copy=pg.locator('[data-public-disclosure]').inner_text();check('Disclosure includes public scope, fields, badge/month, hidden name and one reply',all(x in copy for x in ['public','cinq notes','commentaire','Achat vérifié','mois','Ton nom','une seule réponse']));pg.locator('[data-publish-review]').click();pg.locator('[data-publish-review]').dispatch_event('click');e=pg.evaluate('reviewEvents');check('Review publishes one body without account name',len(e)==1 and e[0]['kind']=='publish-review' and set(e[0]['body'])=={'ratings','comment'} and e[0]['nameIncluded'] is False)
 open_(13);check('Refused comment receives focus',pg.locator('[data-review-comment]').evaluate('e=>e===document.activeElement'));check('Phone error preserves ratings and comment',pg.locator('.score-aspect input:checked').count()==5 and '00 00 00 27' in pg.locator('[data-review-comment]').input_value());pg.locator('[data-review-comment]').fill('Produit conforme, retrait bien organisé.');check('Corrected comment re-enables publication and clears error',pg.locator('[data-publish-review]').is_enabled() and pg.locator('[data-review-comment]').get_attribute('aria-invalid')=='false')
 open_(14);check('Uncertain review input held for exact retry',pg.locator('[data-review-comment]').get_attribute('readonly') is not None and pg.locator('.score-aspect input:disabled').count()==25);pg.locator('[data-publish-review]').click();pg.locator('[data-publish-review]').dispatch_event('click');e=pg.evaluate('reviewEvents');check('Uncertain review uses one original command',len(e)==1 and e[0]['key']=='review-publish-review-original-command')
 for n in [15,16,17]:
  open_(n);check('No second review form '+str(n),pg.locator('[data-publish-review]').count()==0)
 open_(16);check('Only one branch reply',pg.locator('.stored-review').inner_text().count('Réponse de la boutique')==1 and 'Ben' not in pg.locator('.stored-review').inner_text())
 open_(20);check('Offline review held while scores remain editable draft',pg.locator('[data-publish-review]').is_disabled() and pg.locator('.score-aspect input:checked').count()==5);pg.locator('[name=score-service][value="4"]').check();check('Offline editing still cannot publish',pg.locator('[data-publish-review]').is_disabled())
 open_(23);check('Offline onboarding cannot save',pg.locator('[data-save-onboarding]').is_disabled());pg.locator('[data-retry]').click();check('Onboarding retry repeats read',pg.evaluate('reviewEvents[0].kind')=='onboarding-zones')
 open_(24);check('Zone edit shows four draft selections',pg.locator('[data-zone-choice]:checked').count()==4);check('Saved preferences still three zones',pg.evaluate('savedPreferenceFixture.length')==3);pg.locator('[data-zone-choice][value="Ouaga 2000"]').uncheck();check('Pending status disappears when selection matches saved zones',pg.locator('[data-prefs-pending]').is_hidden());pg.locator('[data-zone-choice][value="Ouaga 2000"]').check();pg.locator('[data-save-preferences]').click();e=pg.evaluate('reviewEvents[0]');check('Explicit preference save sends selected draft',e['kind']=='save-preferences' and len(e['zones'])==4)
 open_(25);check('Archived cleanup can be saved without another edit',pg.locator('[data-save-preferences]').is_enabled());pg.locator('[data-save-preferences]').click();e=pg.evaluate('reviewEvents[0]');check('Archived Pissy removed while remaining preferences retained',e['dropsArchived'] and e['zones']==['Gounghin','Patte d’Oie'])
 open_(26);pg.locator('[data-save-guest-zones]').click();e=pg.evaluate('reviewEvents[0]');check('Guest save is local only',e['type']=='guest-zones-local-only' and e['serverCalls']==0)
 open_(27);check('Offline preferences cannot save',pg.locator('[data-save-preferences]').is_disabled());pg.locator('[data-edit-zones]').click();check('Unread offline zone list does not fabricate options',pg.locator('[data-zone-editor]').inner_text().startswith('Connexion impossible.'))
 check('No JavaScript errors',not errors);br.close()
src=json.loads((root/'sources/source-register.json').read_text())
for ent in src['files']:
 data=(root/'sources'/ent['path'].split('/')[-1]).read_bytes();check('Source Git hash '+ent['path'],hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==ent['sha'])
for ent in ([] if '--skip-evidence' in sys.argv else src['evidence']):
 data=(root/'reference-shots'/(ent['slug']+'-390.png')).read_bytes();check('Capture Git hash '+ent['slug'],hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==ent['sha'])
from parts import fee_title
check('Fee label prefix preserved, never doubled',fee_title('Installation')=='Frais · Installation' and fee_title('Frais d’installation')=='Frais d’installation')
v=json.loads((out/'variant-manifest.json').read_text())['artboards'];check('Four labelled reference variants',len(v)==4 and v[1]['fee_label_lines']==2)
for a in v:
 im=Image.open(out/a['png']);check(a['key']+' 2x dimensions',im.size==(780,a['height']*2));check(a['key']+' editable PDF text',len(PdfReader(out/a['pdf']).pages)==1 and len(PdfReader(out/a['pdf']).pages[0].extract_text())>30)
check('Confirmed variant has only new code','000028' in (out/v[0]['html']).read_text() and '000027' not in (out/v[0]['html']).read_text())
qa={'scope':'Design exports and local fixture interaction checks only; no live API/mobile integration tested','frames':27,'reference_variants':4,'checks_passed':len(checks),'checks':checks,'javascript_errors':errors,'layout_findings':[],'pdf_fonts':sorted(fonts),'reference_image_hashes_checked':0 if '--skip-evidence' in sys.argv else 27,'new_tokens':False}
(out/'qa-summary.json').write_text(json.dumps(qa,ensure_ascii=False,indent=2));print(json.dumps({'frames':27,'variants':4,'checks_passed':len(checks),'javascript_errors':errors}))
