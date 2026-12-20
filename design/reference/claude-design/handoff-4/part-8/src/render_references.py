from references import *
from typography import french_markup
from playwright.sync_api import sync_playwright
from PIL import Image,PngImagePlugin
from pypdf import PdfReader,PdfWriter
from pathlib import Path
import os,json,fitz
out=root/'export'
for x in ['editable/references','png/references','svg/references','qa-private']:(out/x).mkdir(parents=True,exist_ok=True)
result=[];issues=[];writer=PdfWriter()
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get('MON_BRO_CHROMIUM','/tmp/chromium'),args=['--no-sandbox','--allow-file-access-from-files','--font-render-hinting=none','--disable-gpu']);pg=br.new_page(device_scale_factor=2,locale='fr-FR')
 for i,board in enumerate(SUPPLEMENTS):
  key=f'R{i+1:02d}';title=board['title'];width=board['width'];stem=key+'-'+board['slug'];hp='editable/references/'+stem+'.html';png='png/references/'+stem+'.png'
  doc='<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><link rel="stylesheet" href="../style.css"><link rel="stylesheet" href="../part8.css"></head><body><article id="art" class="'+board['classes']+'" aria-label="'+escape(title)+'" style="width:'+str(width)+'px;max-width:100%">'+french_markup(board['body'])+'</article><script src="../interaction.js"></script></body></html>'
  (out/hp).write_text(doc);pg.set_viewport_size({'width':width,'height':800 if width==1280 else 844});pg.goto((out/hp).as_uri());pg.evaluate('document.fonts.ready');height=pg.evaluate('Math.ceil(document.getElementById("art").getBoundingClientRect().height)')
  audit=pg.evaluate('''()=>{const w=document.getElementById('art').clientWidth,bad=[],small=[];const walk=document.createTreeWalker(document.getElementById('art'),NodeFilter.SHOW_TEXT);for(let n=walk.nextNode();n;n=walk.nextNode()){if(!n.textContent.trim()||n.parentElement.closest('svg,style'))continue;const r=document.createRange();r.selectNodeContents(n);for(const b of r.getClientRects())if(b.width&&(b.left< -1.1||b.right>w+1.1))bad.push(n.textContent);}for(const e of document.querySelectorAll('button,.btn,.native-text,.nativechoice,summary')){const b=e.getBoundingClientRect();if(b.width&&(b.width<48||b.height<48))small.push([e.className,e.textContent,b.width,b.height]);}return {bad,small,width:document.documentElement.scrollWidth}}''')
  if audit['bad'] or audit['small'] or audit['width']>width:issues.append({'title':title,**audit})
  pg.set_viewport_size({'width':width,'height':height});pg.screenshot(path=str(out/png),full_page=False,clip={'x':0,'y':0,'width':width,'height':height},animations='disabled')
  with Image.open(out/png) as im:
   assert im.size==(width*2,height*2);info=PngImagePlugin.PngInfo();info.add_itxt('Title',title);info.add_text('Scale','2x');im.save(out/png,pnginfo=info)
  pdf=out/'qa-private'/(stem+'.pdf');pg.add_style_tag(content=f'@page{{size:{width}px {height}px;margin:0}}');pg.pdf(path=str(pdf),prefer_css_page_size=True,print_background=True,tagged=True)
  reader=PdfReader(pdf);assert len(reader.pages)==1;page=reader.pages[0];page.scale_to(width,height);writer.add_page(page);writer.add_outline_item(title,i)
  result.append({'key':key,'title':title,'slug':board['slug'],'width':width,'height':height,'png':png,'html':hp,'svg':'svg/references/'+stem+'.svg','page':i+1})
  print(key,title,width,height,flush=True)
 br.close()
writer.add_metadata({'/Title':'Mon Bro · Handoff 4, partie 8 · Références des décisions','/Author':'Mon Bro'});writer.write(out/'Mon_Bro_Handoff_4_Part_8_References.pdf')
(out/'reference-manifest.json').write_text(json.dumps({'artboards':result,'purpose':'Reference compositions answering the four questions and showing secondary outcomes, separate from the 49 required states'},ensure_ascii=False,indent=2))
(out/'qa-private/reference-issues.json').write_text(json.dumps(issues,ensure_ascii=False,indent=2));print('Reference layout issues:',issues)
