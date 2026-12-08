# Names handoffs 0 and 1's PNGs by docs/DESIGN-HANDOFF.md's naming rule (app/st0-handoff-0).
# Run from the repository root: python3 -I docs/design/handoff-0/tools/place.py
import json,unicodedata,re,shutil,struct,sys,hashlib
def slug(t):
    sid,_,rest=t.partition(' / ')
    rest=rest.replace('200 %','200')
    r=unicodedata.normalize('NFKD',rest); r=''.join(c for c in r if not unicodedata.combining(c)).lower()
    r=re.sub(r'[^a-z0-9]+','-',r).strip('-')
    return sid+('-'+r if r else '')
def dims(p):
    b=open(p,'rb').read(24); return struct.unpack('>II',b[16:24])
out=[]
for n in (0,1):
  base=f'design/reference/claude-design/handoff-{n}/'
  m=json.load(open(base+'manifest.json'))
  for a in m['artboards']:
    src=base+a['png']; w,h=dims(src)
    assert (w,h)==(a['width']*2,a['height']*2),(src,w,h)
    if a['group']=='frames': dst='design/reference/screens/'+slug(a['title'])+'.png'
    else: dst='design/reference/components/components-'+slug(a['title'])+'.png'
    shutil.copyfile(src,dst)
    out.append((n,a['key'],a['title'],dst,w,h,hashlib.sha256(open(dst,'rb').read()).hexdigest()))
json.dump(out,open(sys.argv[1] if len(sys.argv)>1 else '/tmp/placed.json','w'),ensure_ascii=False,indent=0)
print(len(out))
