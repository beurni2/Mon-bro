from parts import *
from pickup import pickup_body
from preferences import city_field
from typography import french_markup
from playwright.sync_api import sync_playwright
from PIL import Image,PngImagePlugin
from pypdf import PdfReader,PdfWriter
import math,os
out=root/'export';(out/'editable/variants').mkdir(parents=True,exist_ok=True);(out/'png/variants').mkdir(parents=True,exist_ok=True);(out/'variants').mkdir(parents=True,exist_ok=True)
confirmed=top('Mon retrait')+'<main class="wrap" data-surface="B23" data-code-authorized="true">'+''.join(pickup_body('confirmed'))+'</main>'+div('actions',button('Voir ma réservation','secondary'))+android('revenir à la réservation et masquer le code')
longfee=top('Mon reçu')+wrap(heading('Payé en boutique'),receipt_finance(True,True))+android('revenir à Mes achats')
no_cache=top('Mes réservations')+wrap(heading('Mes réservations'),notice(c('reserve','listFailed'),c('reserve','listFailedBody'),'wifi',action=retry('reservation-list')))+nav(3)+android('revenir à Moi')
unavailable=top('Préférences')+wrap(step(2,3),heading('Où fais-tu tes achats ?',c('prefs','zonesLead')),sub('Ville · Ouagadougou'),text_input('Rechercher une zone','','Rechercher une zone',attrs='readonly'),fine('3 zones sélectionnées'),notice('Service indisponible','Tes choix sont conservés sur cet écran.','info',action=retry('onboarding-zones')))+div('actions',sub('Réessaie plus tard.'),button('Enregistrer mes zones','',disabled=True))+android('revenir au nom et à la ville en conservant les choix')
refs=[('V01','B23 / Nouveau code / Confirmé','B23-nouveau-code-confirme',confirmed,''),('V02','B24 / Frais / Libellé long','B24-frais-libelle-long',longfee,'sheet'),('V03','B22 / Réservations hors ligne / Aucune lecture','B22-reservations-hors-ligne-aucune-lecture',no_cache,''),('V04','B03 / Service indisponible','B03-service-indisponible',unavailable,'')]
result=[]
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get('MON_BRO_CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--allow-file-access-from-files']);pg=br.new_page(viewport={'width':390,'height':844},device_scale_factor=2)
 for key,title,slug,body,cls in refs:
  stem=key+'-'+slug;html='editable/variants/'+stem+'.html';png='png/variants/'+stem+'.png';pdf='variants/'+stem+'.pdf'
  doc='<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><link rel="stylesheet" href="../style.css"></head><body><article id="art" class="'+cls+'" style="width:390px;max-width:100%" aria-label="'+escape(title)+'">'+french_markup(body)+'</article><script src="../interaction.js"></script></body></html>'
  (out/html).write_text(doc);pg.goto((out/html).as_uri());pg.evaluate('document.fonts.ready');height=pg.evaluate('Math.ceil(document.getElementById("art").getBoundingClientRect().height)');pg.set_viewport_size({'width':390,'height':height});pg.screenshot(path=str(out/png),full_page=True,animations='disabled')
  with Image.open(out/png) as im:
   assert im.size==(780,height*2);meta=PngImagePlugin.PngInfo();meta.add_itxt('Title',title);meta.add_text('Scale','2x');im.save(out/png,pnginfo=meta)
  raw=out/'qa-private'/(stem+'.pdf');pg.add_style_tag(content='@page{size:390px '+str(height)+'px;margin:0}');pg.pdf(path=str(raw),prefer_css_page_size=True,print_background=True,tagged=True)
  r=PdfReader(raw);assert len(r.pages)==1;w=PdfWriter();p=r.pages[0];p.scale_to(390,height);w.add_page(p);w.add_metadata({'/Title':title,'/Author':'Mon Bro'});w.write(out/pdf)
  lines=None
  if key=='V02':
   lines=pg.locator('[data-fee-label]').evaluate('e=>{const r=document.createRange();r.selectNodeContents(e);return new Set([...r.getClientRects()].map(x=>Math.round(x.top))).size}');assert lines==2,lines
  result.append({'key':key,'title':title,'slug':slug,'width':390,'height':height,'png':png,'html':html,'pdf':pdf,'fee_label_lines':lines,'kind':'component' if cls=='sheet' else 'state_variant'})
 br.close()
(out/'variant-manifest.json').write_text(json.dumps({'purpose':'Reference variants of the 27 required states; not extra numbered frames','artboards':result},ensure_ascii=False,indent=2))
print('Reference variants:',[(r['key'],r['height'],r['fee_label_lines']) for r in result])
