from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
from pypdf import PdfReader
from html.parser import HTMLParser
class Document(HTMLParser):
 def __init__(self,source):
  super().__init__();self.text=[];self.tags=[];self.feed(source)
 def handle_data(self,value):self.text.append(value)
 def handle_starttag(self,tag,attrs):self.tags.append((tag,dict(attrs)))
import json,re,hashlib,fitz
root=Path(__file__).resolve().parents[1];out=root/'export'
m=json.loads((out/'manifest.json').read_text());pages=m['artboards'];expected=json.loads((root/'sources/expected-states.json').read_text())
checks=[]
def check(name,condition):
 assert condition,name
 checks.append(name)
check('39 states in exact brief order',[p['title'] for p in pages]==[p['title'] for p in expected])
check('No layout or touch-target findings',json.loads((out/'qa-private/issues.json').read_text())==[])
book=PdfReader(out/'Mon_Bro_Handoff_4_Part_3_Buyer.pdf')
check('39 editable PDF pages',len(book.pages)==39)
pdf_font_names=set();contents=[]
for i,p in enumerate(pages):
 im=Image.open(out/p['png']);check(p['key']+' 2x dimensions',im.size==(780,p['height']*2) and p['height']>=844)
 check(p['key']+' PNG title',im.info.get('Title')==p['title'])
 pg=book.pages[i];check(p['key']+' PDF logical dimensions',abs(float(pg.mediabox.width)-390)<.1 and abs(float(pg.mediabox.height)-p['height'])<.1)
 text=pg.extract_text();check(p['key']+' PDF native French text',len(text.strip())>40 and 'Retour Android' in text)
 for f in pg['/Resources'].get('/Font',{}).values():
  f=f.get_object();pdf_font_names.add(str(f.get('/BaseFont')))
  if 'SourceSans' in str(f.get('/BaseFont')):
   fd=f.get('/FontDescriptor')
   if not fd and f.get('/DescendantFonts'):fd=f['/DescendantFonts'][0].get_object().get('/FontDescriptor')
   check(p['key']+' Source Sans embedded',fd is not None and any(k in fd.get_object() for k in ['/FontFile','/FontFile2','/FontFile3']))
 check(p['key']+' native amount spaces',not re.search(r'\d F\b',fitz.open(out/'Mon_Bro_Handoff_4_Part_3_Buyer.pdf')[i].get_text()))
 contents.append((out/p['html']).read_text())
check('Source Sans 3 used',any('SourceSans3' in x for x in pdf_font_names))
def textof(i):return ' '.join(x.strip() for x in Document(contents[i-1]).text if x.strip())
check('Guest no registered-branch counts',all('boutiques dans tes zones' not in textof(i) and 'boutiques ont enregistré' not in textof(i) for i in [1,2]))
check('All B05 states omit voice',all('microphone' not in contents[i] and 'data-mic' not in contents[i] for i in range(4)))
check('Guest cannot suggest unlisted product','Proposer ce produit' not in textof(2) and 'Garder mon brouillon' in textof(2))
check('Model brand first and locked',textof(5).index('Marque')<textof(5).index('Taille d’écran') and contents[4].count('fixedvalue')==4)
check('Required size precedes other attributes',textof(6).index('Taille d’écran')<textof(6).index('Tes caractéristiques'))
check('Required size has no unknown answer',next(attrs for tag,attrs in Document(contents[5]).tags if 'data-size' in attrs).get('value')=='' and 'Saisis un nombre pour continuer.' in textof(6))
check('Private reference distinct and no photo URL',all('data-audience="eligible_merchants"' in contents[i-1] and '<img' not in contents[i-1] for i in [7,8]))
check('Guest no private photo add control','Connecte-toi pour ajouter une photo privée.' in textof(9) and 'Ajouter une photo privée' not in textof(9))
check('No model phrase in masked message','Oui, la garantie de 12 mois sera indiquée' not in contents[31] and 'Ce message a été masqué par Mon Bro.' in contents[31])
check('Closed thread has no composer','data-message' not in contents[30])
for i in [29,35]:
 check('Unavailable state '+str(i)+' reveals no entity',all(x not in textof(i) for x in ['150','135','125','Maison Awa','Wend Électronique','Hisense','TCL']))
check('Pre-offer thread has no offer price or link',all(x not in textof(39) for x in ['F CFA','Voir l’offre','Offre TCL','Offre privée']) and 'Recherche RCH7-K4TX' in textof(39))
check('Declined offer one body action',sum(tag=='button' for tag,attrs in Document(contents[27]).tags)==1)
check('Photo placeholders label exact or representative',all('Photo du catalogue' not in textof(i) or 'exacte' in textof(i) or 'représentative' in textof(i) for i in range(1,40)))
check('No cross-feature proposal in buyer flow',all('Plan d’offre' not in textof(i) and 'Plan d’achat' not in textof(i) and 'Le Prix du Jour' not in textof(i) for i in range(1,40)))
errors=[]
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--allow-file-access-from-files'])
 pg=br.new_page(viewport={'width':390,'height':844},reduced_motion='reduce');pg.add_init_script('window.__freezeTimer=true;');pg.on('pageerror',lambda e:errors.append(str(e)))
 def open_(n):pg.goto((out/pages[n-1]['html']).as_uri());pg.wait_for_function('window.reviewEvents !== undefined')
 open_(1);inp=pg.locator('[data-search-input]');inp.fill('téléviseur 43');check('Typing does not submit',pg.evaluate('reviewEvents.length')==0);inp.press('Enter');pg.locator('[data-search-form]').dispatch_event('submit');check('IME and visible search deduplicate',pg.evaluate('reviewEvents.filter(e=>e.type==="search").length')==1)
 open_(6);pg.locator('[data-compose-continue]').click();check('Missing required size blocks next',pg.evaluate('reviewEvents.some(e=>e.type==="next-zones")') is False);check('Required field receives focus',pg.locator('[data-size]').evaluate('(e)=>e===document.activeElement'));pg.locator('[data-size]').fill('43');pg.locator('[data-compose-continue]').click();check('Valid required size allows next',pg.evaluate('reviewEvents.some(e=>e.type==="next-zones")'))
 open_(8);check('Photo review does not block zone step',pg.locator('[data-compose-continue]').is_enabled())
 for i,kind in [(15,'suggestion'),(23,'publish'),(34,'message'),(38,'report')]:
  open_(i);b=pg.locator('[data-retry="'+kind+'"]');b.click();b.dispatch_event('click');ev=pg.evaluate('reviewEvents.filter(e=>e.type==="retry")');check('Unknown '+kind+' retry deduplicates',len(ev)==1 and ev[0]['key']=='review-'+kind+'-same-delivery')
 for i in [17,24]:
  open_(i);check('Rate wait blocks send '+str(i),pg.locator('[data-wait-button]').is_disabled());pg.evaluate('advanceCountdown(42)');check('Rate expiry never auto-sends '+str(i),pg.evaluate('reviewEvents.filter(e=>e.type==="send").length')==0);check('Rate expiry enables deliberate send '+str(i),pg.locator('[data-wait-button]').is_enabled())
 open_(20);pg.evaluate('advanceCountdown(42);advanceCountdown(42)');check('Count wait does one automatic read',pg.evaluate('reviewEvents.filter(e=>e.type==="read-count").length')==1);check('Count preview awaits fresh result',pg.locator('[data-preview]').is_disabled())
 open_(18);pg.locator('[data-temp-zone]').check();check('Zone expansion leaves defaults intact',pg.evaluate('reviewEvents.find(e=>e.type==="temporary-zone").defaultsChanged') is False);check('Zone expansion invalidates old count',pg.locator('[data-preview]').is_disabled())
 open_(21);pg.locator('[data-closed-zone]').uncheck();check('Closed zone removable',not pg.locator('[data-closed-zone]').is_checked());check('Closed zone removal waits fresh count',pg.locator('[data-preview]').is_disabled())
 open_(33);check('Contact warning does not refuse message',pg.locator('[data-send-once="message"]').is_enabled())
 open_(36);check('Five exact report reasons',pg.locator('[name=report-reason]').count()==5 and [pg.locator('[name=report-reason]').nth(i).locator('..').inner_text().strip() for i in range(5)]==['Contenu interdit','Coordonnées personnelles','Propos abusifs','Publicité ou spam','Autre motif']);check('No report reason preselected',pg.locator('[name=report-reason]:checked').count()==0);check('Report starts blocked',pg.locator('[data-report-submit]').is_disabled());pg.locator('[name=report-reason][value=other]').check();check('Other report needs comment',pg.locator('[data-report-submit]').is_disabled());pg.locator('[data-report-comment]').fill('Motif à examiner.');check('Other report valid with comment',pg.locator('[data-report-submit]').is_enabled());pg.locator('[name=report-reason][value=spam]').check();pg.locator('[data-report-comment]').fill('');check('Ordinary report accepts empty comment',pg.locator('[data-report-submit]').is_enabled())
 open_(39);pg.locator('[data-message]').fill('Bonjour.');check('Human conversation accepts typed message',pg.locator('[data-send-once=message]').is_enabled())
 check('No JavaScript errors',not errors);br.close()
for ent in json.loads((root/'sources/source-register.json').read_text())['files']:
 data=(root/'sources'/ent['path'].split('/')[-1]).read_bytes();check('Source blob '+ent['path'],hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==ent['sha'])
qa={'scope':'Design export and local prototype checks; no production API or device integration tested','frames':39,'checks_passed':len(checks),'checks':checks,'javascript_errors':errors,'pdf_fonts':sorted(pdf_font_names),'layout_findings':[],'new_tokens':False}
(out/'qa-summary.json').write_text(json.dumps(qa,ensure_ascii=False,indent=2));print(json.dumps({'frames':39,'checks_passed':len(checks),'errors':errors},ensure_ascii=False))
