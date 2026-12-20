from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
from pypdf import PdfReader
from html.parser import HTMLParser
import json,re,hashlib,fitz,sys,os
class Document(HTMLParser):
 def __init__(self,source):
  super().__init__();self.text=[];self.tags=[];self.feed(source)
 def handle_data(self,v):self.text.append(v)
 def handle_starttag(self,t,a):self.tags.append((t,dict(a)))
root=Path(__file__).resolve().parents[1];out=root/'export';m=json.loads((out/'manifest.json').read_text());pages=m['artboards'];expected=json.loads((root/'sources/expected-states.json').read_text());checks=[]
def check(name,yes):
 assert yes,name
 checks.append(name)
check('45 exact titles in brief order',[p['title'] for p in pages]==[p['title'] for p in expected])
check('No clipping, overflow or undersized touch targets',json.loads((out/'qa-private/issues.json').read_text())==[])
book=PdfReader(out/'Mon_Bro_Handoff_4_Part_4_Recherches.pdf');pdf=fitz.open(out/'Mon_Bro_Handoff_4_Part_4_Recherches.pdf');check('45 PDF pages',len(book.pages)==45);names=set();html=[]
for i,p in enumerate(pages):
 im=Image.open(out/p['png']);check(p['key']+' exact 2x PNG dimensions',im.size==(780,p['height']*2) and p['height']>=844);check(p['key']+' PNG title',im.info.get('Title')==p['title']);pg=book.pages[i]
 check(p['key']+' logical PDF dimensions',abs(float(pg.mediabox.width)-390)<.1 and abs(float(pg.mediabox.height)-p['height'])<.1)
 text=pdf[i].get_text();check(p['key']+' native selectable French text',len(text.strip())>40 and 'Retour Android' in text)
 check(p['key']+' NBSP before monetary F',not re.search(r'\d F\b',text))
 check(p['key']+' no missing-glyph replacement','\ufffd' not in text)
 for f in pg['/Resources'].get('/Font',{}).values():
  f=f.get_object();names.add(str(f.get('/BaseFont')))
  if 'SourceSans' in str(f.get('/BaseFont')):
   fd=f.get('/FontDescriptor')
   if not fd and f.get('/DescendantFonts'):fd=f['/DescendantFonts'][0].get_object().get('/FontDescriptor')
   check(p['key']+' embedded Source Sans',fd is not None and any(k in fd.get_object() for k in ['/FontFile','/FontFile2','/FontFile3']))
 s=(out/p['html']).read_text();html.append(s);check(p['key']+' no photograph or external image','<img' not in s and 'http://' not in s.replace('http://www.w3.org/2000/svg','') and 'https://' not in s)
check('Source Sans 3 loaded',any('SourceSans3' in n for n in names));pdf.close()
def textof(i):return ' '.join(v.strip() for v in Document(html[i-1]).text if v.strip())
for i in [1,2,3,4,45]:check('Tab page '+str(i)+' has no false Back header','class="top"' not in html[i-1])
check('All four historical states',all(x in textof(2) for x in ['Fermée','Expirée','Terminée','Retirée par Mon Bro','Fermée le','Expirée le','Mise à jour le']))
check('Missing request discloses no subject',all(x not in textof(6) for x in ['Téléviseur','Wend','150','Maison Awa']))
check('Offers and conversations distinct sections',html[7].index('data-offers-section')<html[7].index('data-conversations-section'))
check('Conversation list includes latest, empty and closed',all(x in textof(8) for x in ['Maison Awa · Gounghin','Dernier message le 2 décembre à 12:45','Aucun message pour le moment','Conversation fermée']))
check('No invented unread counters',all(x not in textof(8) for x in ['1 nouveau message','1 nouvelle offre','3 réponses']))
check('Closing clearly irreversible','Une recherche fermée ne peut pas être rouverte.' in textof(12))
check('No reopening a closed request','Rouvrir' not in textof(12))
check('Completed request requires explicit reopen confirmation',all(x in textof(13) for x in ['Rouvrir pour un autre article','7 jours','confirmées à nouveau']))
check('Expired renewal gets fresh expiry without inventing offer validity','16 décembre à 10' in textof(14) and 'Aucune offre pour le moment' in textof(14) and 'Historique' in textof(14))
check('No eligible branch keeps old expiry','9 décembre à 10' in textof(18) and '16 décembre' not in textof(18))
for i in [19,42]:check('Changed state '+str(i)+' is information, not an error','card neutral' in html[i-1] and 'card warn' not in html[i-1])
check('Material edit shows original and new quantity','data-delta="Quantité"' in html[23] and 'Pour 2 articles au total.' in textof(24))
check('Budget-only review explains privacy and valid offers',all(x in textof(25) for x in ['120','150','Tes offres reçues restent valables','Les boutiques ne le sauront pas.']))
check('New product identity before constraints',html[35].index('Nouveau produit')<html[35].index('Produit actuel')<html[35].index('Exigences'))
check('Dropped product criterion explained','Retiré' in textof(36) and 'ne s’applique pas au nouveau produit' in textof(36))
check('No invented model resolution','Full HD' not in textof(35) and '4K' not in textof(35))
for i in [34,35]:check('Edit catalog '+str(i)+' no branch counts',all(x not in textof(i) for x in ['boutiques dans tes zones','boutiques ont enregistré','Garder mon brouillon']))
for i in range(38,46):
 if i!=43:check('Fan suggestion fixture '+str(i),'Ventilateur sur pied' in textof(i))
check('Unknown answer not claimed unsent','Ta réponse a peut-être été envoyée.' in textof(40) and 'Rien n’a été envoyé.' not in textof(40))
check('First-attempt rate limit honestly unsent','Rien n’a été envoyé.' in textof(41) and 'peut-être' not in textof(41))
check('Missing suggestion gives neutral no-detail copy','Cette suggestion n’existe pas ou n’est plus disponible.' in textof(43) and 'Ventilateur' not in textof(43))
check('Published requests survive suggestion read error','2 offres' in textof(45) and 'Tes suggestions n’ont pas pu être lues.' in textof(45))
errors=[]
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get('MON_BRO_CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--allow-file-access-from-files']);pg=br.new_page(viewport={'width':390,'height':844},reduced_motion='reduce');pg.add_init_script('window.__freezeTimer=true;');pg.on('pageerror',lambda e:errors.append(str(e)))
 def open_(n):pg.goto((out/pages[n-1]['html']).as_uri());pg.wait_for_function('window.reviewEvents !== undefined')
 for i in [5,20]:
  open_(i);check('Unavailable mutations held '+str(i),all(pg.locator('[data-request-action]').nth(j).is_disabled() for j in range(4)))
 open_(8);cards=pg.locator('[data-open-thread]');check('Three distinct per-branch thread rows',cards.count()==3);cards.nth(2).click();check('Empty thread opens without any offer',pg.evaluate('reviewEvents[0].type==="open-thread" && reviewEvents[0].requiresOffer===false'))
 for i in [12,13]:
  open_(i);check('No commercial action on confirmation screen open '+str(i),pg.evaluate('reviewEvents.length')==0);b=pg.locator('[data-command]');b.click();b.dispatch_event('click');check('Explicit command deduplicates '+str(i),pg.evaluate('reviewEvents.filter(e=>e.type==="command").length')==1)
 open_(16);check('Existing zones fixed and checked',pg.locator('[name=existing-zone]:checked:disabled').count()==3);check('Zone add starts blocked',pg.locator('[data-add-zones]').is_disabled());pg.locator('[data-add-zone]').check();check('Only added zone enables add',pg.locator('[data-add-zones]').is_enabled());pg.locator('[data-add-zones]').click();event=pg.evaluate('reviewEvents.find(e=>e.type==="zones-payload")');check('Added zones never replace defaults',event=={'type':'zones-payload','added':['Ouaga 2000'],'defaultsChanged':False})
 open_(21);check('Unchanged edit starts held',pg.locator('[data-review-edit]').is_disabled());pg.locator('[data-quantity]').fill('2');check('Typed edit enables review',pg.locator('[data-review-edit]').is_enabled());check('Quantity changes do not multiply budget','150' in pg.locator('[data-budget]').input_value() and pg.locator('[data-budget-quantity]').inner_text()=='Pour 2 articles au total.');check('Published request remains unchanged in edit',pg.evaluate('publishedFixture.quantity===1 && publishedFixture.budget===150000'));pg.locator('[data-quantity]').fill('1');check('Reverting input returns to unchanged state',pg.locator('[data-review-edit]').is_disabled())
 open_(22);pg.locator('[data-discard-edit]').click();check('Discard changes never modifies published snapshot',pg.evaluate('reviewEvents[0].publishedUntouched && publishedFixture.quantity===1'))
 for i,kind,version in [(20,'manage','1'),(27,'edit','1'),(40,'suggestion-answer','2')]:
  open_(i);b=pg.locator('[data-retry="'+kind+'"]');b.click();b.dispatch_event('click');ev=pg.evaluate('reviewEvents');check('Uncertain '+kind+' keeps original key and revision',len(ev)==1 and ev[0]['key']=='review-'+kind+'-original-command' and ev[0]['expectedVersion']==version)
 for i in [27,28,29,31,32,37]:
  open_(i);check('Invalid or unknown edit cannot save '+str(i),pg.locator('[data-save-edit]').is_disabled())
 open_(23);check('Soft contact warning does not refuse saving',pg.locator('[data-save-edit]').is_enabled())
 for i in [23,24,27,28,29,31,32,36,37]:
  open_(i);preview=pg.locator('[data-merchant-preview]').inner_text();check('Shop preview excludes budget '+str(i),'F CFA' not in preview and 'budget' not in preview.lower() and '150' not in preview)
 open_(25);check('Budget-only change may save explicitly',pg.locator('[data-save-edit]').is_enabled())
 open_(34);pg.locator('[data-catalog-words]').fill('téléviseur 43');check('Catalog edit does not query on every keystroke',pg.evaluate('reviewEvents.length')==0);pg.locator('[data-catalog-words]').press('Enter');e=pg.evaluate('reviewEvents[0]');check('Product edit query uses request scope without counts',e['scope']=='edit-request-zones' and e['branchCounts'] is False)
 open_(41);check('Reply waits for server deadline',pg.locator('[data-answer-send]').is_disabled());pg.evaluate('advanceCountdown(42)');check('No reply sent on timer expiry',pg.evaluate('reviewEvents.length')==0);check('Reply enabled only for manual send after deadline',pg.locator('[data-answer-send]').is_enabled());pg.locator('[data-suggestion-answer]').fill('');check('Empty reply remains invalid after wait',pg.locator('[data-answer-send]').is_disabled())
 open_(42);check('Changed suggestion never auto-resends',pg.evaluate('reviewEvents.length')==0);pg.locator('[data-answer-send]').click();e=pg.evaluate('reviewEvents[0]');check('New explicit answer uses fresh reviewed revision',e['expectedVersion']=='3' and e['key'].endswith('reviewed-new-version'))
 check('No JavaScript errors',not errors);br.close()
src=json.loads((root/'sources/source-register.json').read_text())
for entry in src['files']:
 data=(root/'sources'/entry['path'].split('/')[-1]).read_bytes();check('Source hash '+entry['path'],hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==entry['sha'])
for entry in ([] if '--skip-evidence' in sys.argv else src['evidence']):
 data=(root/'reference-shots'/(entry['slug']+'-390.png')).read_bytes();check('Reference image hash '+entry['slug'],hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==entry['sha'])
qa={'scope':'Design export and local fixture interactions only; no production mobile/API tests','frames':45,'checks_passed':len(checks),'checks':checks,'javascript_errors':errors,'layout_findings':[],'pdf_fonts':sorted(names),'new_tokens':False,'reference_image_hashes_checked':0 if '--skip-evidence' in sys.argv else len(src['evidence'])}
(out/'qa-summary.json').write_text(json.dumps(qa,ensure_ascii=False,indent=2));print(json.dumps({'frames':45,'checks_passed':len(checks),'javascript_errors':errors}))
