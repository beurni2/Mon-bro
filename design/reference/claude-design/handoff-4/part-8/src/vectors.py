from pathlib import Path
import fitz,json,re,xml.etree.ElementTree as ET
r=Path(__file__).resolve().parents[1];out=r/'export';m=json.loads((out/'manifest.json').read_text());ET.register_namespace('','http://www.w3.org/2000/svg');ET.register_namespace('xlink','http://www.w3.org/1999/xlink')
style='''@font-face{font-family:SourceSans3;src:url('../../fonts/SourceSans3-Regular.ttf');font-weight:400}@font-face{font-family:SourceSans3;src:url('../../fonts/SourceSans3-Semibold.ttf');font-weight:600}@font-face{font-family:SourceSans3;src:url('../../fonts/SourceSans3-Bold.ttf');font-weight:700}'''
def native_svg(page,title=''):
 raw=page.get_svg_image(text_as_path=False);node=ET.fromstring(raw);ns={'s':'http://www.w3.org/2000/svg'}
 spans=[s for b in page.get_text('dict')['blocks'] if 'lines' in b for ln in b['lines'] for s in ln['spans']]
 for t in node.findall('.//s:text',ns):
  child=t.find('s:tspan',ns)
  if child is None:continue
  x=float(child.attrib.get('x','0').split()[0]);y=float(child.attrib.get('y','0').split()[0]);matrix=re.findall(r'-?(?:\d*\.)?\d+',t.attrib.get('transform',''))
  if len(matrix)==6:
   a,b,c,d,e,f=map(float,matrix);x,y=a*x+c*y+e,b*x+d*y+f
  match=min(spans,key=lambda s:(s['origin'][0]-x)**2+(s['origin'][1]-y)**2)
  if 'SourceSans3' in match['font']:
   weight='600' if 'Semibold' in match['font'] else '700' if 'Bold' in match['font'] else '400'
   t.set('font-weight',weight)
 caption=ET.Element('{http://www.w3.org/2000/svg}title');caption.text=title;node.insert(0,caption)
 st=ET.Element('{http://www.w3.org/2000/svg}style');st.text=style;node.insert(0,st)
 return ET.tostring(node,encoding='unicode')
(out/'svg/frames').mkdir(parents=True,exist_ok=True)
with fitz.open(out/'Mon_Bro_Handoff_4_Part_8_Studio_Assistance.pdf') as d:
 for item,p in zip(m['artboards'],d):
  dest='svg/frames/'+Path(item['html']).stem+'.svg';(out/dest).write_text(native_svg(p,item['title']));item['svg']=dest
(out/'manifest.json').write_text(json.dumps(m,ensure_ascii=False,indent=2))
refs=json.loads((out/'reference-manifest.json').read_text())
with fitz.open(out/'Mon_Bro_Handoff_4_Part_8_References.pdf') as d:
 for item,p in zip(refs['artboards'],d):(out/item['svg']).write_text(native_svg(p,item['title']))
print('Native-text SVG exports:',len(m['artboards'])+len(refs['artboards']))
