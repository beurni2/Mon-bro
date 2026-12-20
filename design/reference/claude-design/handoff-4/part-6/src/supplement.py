from parts import *
from typography import french_markup
from playwright.sync_api import sync_playwright
from PIL import Image,PngImagePlugin
from pypdf import PdfReader,PdfWriter
import os,fitz
out=root/'export'
for x in ['editable/references','png/references','svg/references','proposed-icons']:(out/x).mkdir(parents=True,exist_ok=True)
def pro_reference(*body,role='Responsable',active=4,action=None):
 return prohead('Maison Awa','Gounghin')+wrap(badge('Rôle · '+role),*body)+(div('actions',fine(BRANCH),action) if action else '')+nav(active,True)+android('revenir à l’écran précédent')
refs=[]
def ref(title,slug,body):refs.append((title,slug,body))
ref('M05 / Détail / Actions','M05-detail-actions',pro_reference(heading('Répondre à une demande'),request_summary(),matched(),sub('Préparez votre réponse depuis ce produit et cette boutique.'),role='Vente',active=1,action=st(button('Conversation avec l’acheteur','secondary','data-open-thread'),button('Préparer une offre',attrs='data-prepare-offer'))))
ref('M11 / Historique / Mouvements et autre état','M11-historique-mouvements',pro_reference(heading('Historique des allocations'),stock_product(),stock_counts(),stock_movements(),button('Compter le stock d’occasion','secondary'),button('Signaler un écart','text'),action=button('Compter le stock')))
ref('M05 / Aucune demande / Mes produits','M05-aucune-demande-mes-produits',pro_reference(heading('Demandes'),scope('Gounghin'),sub(c('leads','only')),notice('Aucune demande compatible','Aucune demande ne correspond pour le moment aux produits enregistrés de cette boutique.','search'),button('Mes produits','text','data-open-products'),role='Vente',active=1))
def catalog_results():
 return [heading('Quels produits vendez-vous ?'),text_input('Rechercher un produit ou une référence','télé 43'),labelled('Sous-catégorie','Téléviseurs'),card(product('hisense'),option('Je vends ce produit',name='selection',value='hisense')),card(product('tcl'),option('Je vends ce produit',name='selection',value='tcl')),sub('0 produit sélectionné')]
a=catalog_results()
ref('M07 / Recherche / Marques','M07-recherche-marques',pro_reference(*a[:3],card(hh('Marque'),option('Toutes',True,name='brand',radio=True),option('Hisense',name='brand',radio=True),option('TCL',name='brand',radio=True)),*a[3:],action=button('Vérifier ma sélection',disabled=True)))
ref('M07 / Recherche / Marques indisponibles','M07-recherche-marques-erreur',pro_reference(*a[:3],labelled('Marque','Toutes'),notice('',c('products','search.brandsFailed'),'info',action=retry('catalog-brands')),*a[3:],action=button('Vérifier ma sélection',disabled=True)))
ref('M07 / Variante et état / Déjà enregistré','M07-variante-etat-deja-enregistre',pro_reference(heading('Vérifier le produit vendu'),card(product()),hh('État vendu dans cette boutique'),option('Neuf · Déjà dans Mes produits',True,name='existing-condition',radio=True),option('D’occasion',name='existing-condition',radio=True),notice('',c('products','variant.availabilityHeld')),button('Mes produits','secondary','data-open-products'),sub(c('products','variant.note')),action=button('Confirmer ce choix',disabled=True)))
ref('M17 / Comptoir / Aucun résultat','M17-comptoir-aucun-resultat',pro_reference(heading('Rechercher une réservation de cette boutique'),text_input('Référence de la réservation',RES),notice('',c('counter','search.none')) ,role='Caisse',active=3,action=button('Rechercher',attrs='data-find-reservation')))
icon_paths={'Refresh':'M20 8a8 8 0 1 0 .1 8 M20 3v5h-5','Cycle':'M4 9a8 8 0 0 1 14-4l2 2 M20 3v4h-4 M20 15a8 8 0 0 1-14 4l-2-2 M4 21v-4h4'}
for name,path in icon_paths.items():
 svg='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#14533C" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><title>'+('Actualiser' if name=='Refresh' else 'Reconfirmer')+' · proposition</title><path d="'+path+'"/></svg>'
 (out/'proposed-icons'/('Mon_Bro_Proposed_'+name+'.svg')).write_text(svg)
result=[];issues=[];writer=PdfWriter()
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get('MON_BRO_CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--allow-file-access-from-files']);pg=br.new_page(viewport={'width':390,'height':844},device_scale_factor=2);pg.add_init_script('window.__freezeTimer=true')
 ip=br.new_page(viewport={'width':24,'height':24},device_scale_factor=2)
 for name in icon_paths:
  svg=(out/'proposed-icons'/('Mon_Bro_Proposed_'+name+'.svg')).read_text()
  ip.set_content('<style>html,body{margin:0;width:24px;height:24px;background:transparent}svg{display:block}</style>'+svg)
  ip.screenshot(path=str(out/'proposed-icons'/('Mon_Bro_Proposed_'+name+'@2x.png')),omit_background=True,animations='disabled')
 ip.close()
 for idx,(title,slug,body) in enumerate(refs):
  key=f'R{idx+1:02d}';stem=key+'-'+slug;html='editable/references/'+stem+'.html';png='png/references/'+stem+'.png';svg='svg/references/'+stem+'.svg'
  doc='<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><link rel="stylesheet" href="../style.css"></head><body><article id="art" style="width:390px;max-width:100%" aria-label="'+escape(title)+'">'+french_markup(body)+'</article><script src="../interaction.js"></script></body></html>'
  (out/html).write_text(doc);pg.goto((out/html).as_uri());pg.evaluate('document.fonts.ready');height=pg.evaluate('Math.ceil(document.getElementById("art").getBoundingClientRect().height)');pg.set_viewport_size({'width':390,'height':height});pg.screenshot(path=str(out/png),full_page=True,animations='disabled')
  check=pg.evaluate('''()=>{const w=390,bad=[];const x=document.createTreeWalker(document.getElementById('art'),NodeFilter.SHOW_TEXT);for(let n=x.nextNode();n;n=x.nextNode()){if(!n.textContent.trim()||n.parentElement.closest('svg'))continue;const r=document.createRange();r.selectNodeContents(n);for(const b of r.getClientRects())if(b.left< -1||b.right>w+1)bad.push(n.textContent);}return bad}''');assert not check,(title,check)
  with Image.open(out/png) as im:
   assert im.size==(780,height*2);meta=PngImagePlugin.PngInfo();meta.add_itxt('Title',title);meta.add_text('Scale','2x');im.save(out/png,pnginfo=meta)
  raw=out/'qa-private'/(stem+'.pdf');pg.add_style_tag(content='@page{size:390px '+str(height)+'px;margin:0}');pg.pdf(path=str(raw),prefer_css_page_size=True,print_background=True,tagged=True)
  pdf=PdfReader(raw);assert len(pdf.pages)==1;page=pdf.pages[0];page.scale_to(390,height);writer.add_page(page);writer.add_outline_item(title,idx)
  with fitz.open(raw) as d:
   s=d[0].get_svg_image(text_as_path=False)
   (out/svg).write_text(s)
  result.append({'key':key,'title':title,'slug':slug,'width':390,'height':height,'png':png,'html':html,'svg':svg,'page':idx+1})
 br.close()
writer.add_metadata({'/Title':'Mon Bro · Handoff 4 partie 6 · Références des décisions','/Author':'Mon Bro'});writer.write(out/'Mon_Bro_Handoff_4_Part_6_References.pdf')
(out/'reference-manifest.json').write_text(json.dumps({'purpose':'Reference compositions answering the four design questions and the empty counter search; the required PDF keeps exactly 55 states','artboards':result},ensure_ascii=False,indent=2))
print('Reference compositions:',len(result))
