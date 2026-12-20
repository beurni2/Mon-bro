from frames import frames,EXPECTED
from typography import french_markup
from common import *
from playwright.sync_api import sync_playwright
from PIL import Image, PngImagePlugin, ImageDraw, ImageFont
from fontTools.ttLib import TTFont
from pypdf import PdfReader,PdfWriter
from urllib.parse import quote
import unicodedata,os,shutil,io,fitz,time
out=root/'export'
for path in ['editable','png/frames','png/sheets','fonts','qa-private']:(out/path).mkdir(parents=True,exist_ok=True)
for p in (root/'fonts').iterdir():
    shutil.copyfile(p,out/'fonts'/p.name)
shutil.copyfile(root/'src/style.css',out/'editable/style.css')
shutil.copyfile(root/'src/interaction.js',out/'editable/interaction.js')
shutil.copyfile(root/'src/part8.css',out/'editable/part8.css')
assert len(frames)==49
pages=[]; issues=[]
def slug(t):
    t=unicodedata.normalize('NFKD',t).encode('ascii','ignore').decode().lower()
    return re.sub('[^a-z0-9]+','-',t).strip('-')
def doc(t,content,w,cls):
    zoom=2 if 'zoom' in cls else 1
    return f'''<!doctype html><html lang="fr" style="font-size:{16*zoom}px"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{escape(t)}</title><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="part8.css"></head><body><article id="art" class="{cls}" aria-label="{escape(t)}" style="width:{w}px;max-width:100%">{french_markup(content)}</article><script src="interaction.js"></script></body></html>'''
browser_path=os.environ.get('MON_BRO_CHROMIUM','/tmp/chromium')
with sync_playwright() as player:
    br=player.chromium.launch(executable_path=browser_path,args=['--no-sandbox','--allow-file-access-from-files','--font-render-hinting=none','--disable-gpu','--no-zygote','--disable-dev-shm-usage'])
    ctx=br.new_context(device_scale_factor=2,locale='fr-FR')
    page=ctx.new_page()
    page.add_init_script('window.__freezeTimer=true;')
    for idx,board in enumerate(frames):
        group='frames'
        name,html,w,cls=[board[k] for k in ['title','body','width','classes']]
        pref=f'F{idx+1:02d}'
        stem=pref+'-'+EXPECTED[idx]['slug']
        path=out/'editable'/(stem+'.html')
        path.write_text(doc(name,html,w,cls))
        page.set_viewport_size({'width':w,'height':800 if w==1280 else 844})
        page.goto(path.as_uri(),wait_until='load')
        page.evaluate("async()=>{await Promise.all([400,600,700].map(w=>document.fonts.load(w+' 16px SS3')));await document.fonts.ready}")
        htotal=page.evaluate("Math.ceil(document.querySelector('#art').getBoundingClientRect().height)")
        inspect=page.evaluate("""() => {const a=document.getElementById('art'), w=a.clientWidth; const bad=[],targets=[];let worst=0;const walker=document.createTreeWalker(a,NodeFilter.SHOW_TEXT);for(let n=walker.nextNode();n;n=walker.nextNode()){if(!n.textContent.trim()||n.parentElement.closest('svg,style'))continue;const r=document.createRange();r.selectNodeContents(n);for(const b of r.getClientRects()){if(b.width&& (b.left < -1.1 || b.right>w+1.1)){bad.push(n.textContent.slice(0,60));worst=Math.max(worst,b.right-w)}}}for(const e of a.querySelectorAll('.btn,.navitem,.scope,.choice,.link,.chip,.railitem,.hit,.seg span,.field,.native-text,.requestcard,.conversationcard,.score-choice')){if(e.closest('.seg span')&&e.tagName=='svg')continue;const b=e.getBoundingClientRect();if(b.width&& (b.width<47.9||b.height<47.9))targets.push([e.className,e.textContent,b.width,b.height])}return {bad,targets,worst,fonts:[...document.fonts].map(x=>x.status),width:document.documentElement.scrollWidth}}""")
        if inspect['bad'] or inspect['targets'] or not all(x=='loaded' for x in inspect['fonts']) or inspect['width']>w:issues.append((name,inspect))
        if w==1280 and htotal<800:issues.append((name,'dimensions '+str(htotal)))
        page.set_viewport_size({'width':w,'height':htotal})
        png='png/'+group+'/'+stem+'.png'
        page.screenshot(path=str(out/png),full_page=False,clip={'x':0,'y':0,'width':w,'height':htotal},animations='disabled',timeout=90000)
        with Image.open(out/png) as im:
            assert im.size==(2*w,2*htotal),(name,im.size,htotal)
            meta=PngImagePlugin.PngInfo();meta.add_itxt('Title',name);meta.add_text('Scale','2x')
            im.save(out/png,pnginfo=meta)
        htmlp='editable/'+path.name
        pdf=out/'qa-private'/(stem+'.pdf')
        page.add_style_tag(content=f'@page {{size:{w}px {htotal}px; margin:0}}')
        page.pdf(path=str(pdf),width=f'{w}px',height=f'{htotal}px',prefer_css_page_size=True,print_background=True,tagged=True)
        with fitz.open(pdf) as d:
            assert len(d)==1,(name,len(d),htotal)
            assert len(d[0].get_text().strip())>20,name
        pages.append({'key':pref,'group':group,'title':name,'slug':EXPECTED[idx]['slug'],'width':w,'height':htotal,'png':png,'html':htmlp,'pdf':str(pdf),'page':idx+1,'android_back':board['back'],'text_scale':2 if 'zoom' in cls else 1})
        print(pref,name,w,htotal,flush=True)
    br.close()
(out/'qa-private/issues.json').write_text(json.dumps(issues,ensure_ascii=False))
print('Layout findings:',issues)
writer=PdfWriter()
parents={}
for p in pages:
    src=PdfReader(p['pdf'])
    pg=src.pages[0];pg.scale_to(p['width'],p['height']);writer.add_page(pg)
    if p['group'] not in parents:parents[p['group']]=writer.add_outline_item('Écrans et états' if p['group']=='frames' else 'Composants',p['page']-1)
    writer.add_outline_item(p['title'],p['page']-1,parent=parents[p['group']])
writer.add_metadata({'/Title':'Mon Bro · Design handoff 4, partie 8 · Assistance Studio et vitrine','/Author':'Mon Bro','/Subject':'Comptes, dossiers, signalements, modération et vitrine publique'})
with (out/'Mon_Bro_Handoff_4_Part_8_Studio_Assistance.pdf').open('wb') as f:writer.write(f)
for p in pages:p.pop('pdf')
(out/'manifest.json').write_text(json.dumps({'package':'Mon Bro · Design handoff 4, partie 8 · Assistance Studio et vitrine','reference_date':'2026-12-02','timezone':'Africa/Ouagadougou','png_scale':2,'artboards':pages},ensure_ascii=False,indent=2))
