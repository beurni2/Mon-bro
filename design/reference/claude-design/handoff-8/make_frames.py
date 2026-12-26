from pathlib import Path
from html import escape
from PIL import ImageFont
import json,re,subprocess
R=Path(__file__).resolve().parent
FONT={400:R/'fonts/SourceSans3-Regular.ttf',600:R/'fonts/SourceSans3-Semibold.ttf',700:R/'fonts/SourceSans3-Bold.ttf'}
C={'forest':'#14533C','cream':'#FAF8F2','surface':'#FFFEFA','ink':'#172D25','secondary':'#4C6255','control':'#718577','line':'#C9D8CE'}
NB='\u00a0'; NN='\u202f'
def fr(s):
 s=re.sub(r'(?<=\d) (?=\d{3}(?:\D|$))',NN,s)
 s=re.sub(r' (?=F\b|[!?:;])',NB,s)
 s=re.sub(r'(?<=\d) (?=h\b)',NB,s)
 return s

def esc(s):return escape(fr(str(s)),quote=True)
def font(size,weight=400):return ImageFont.truetype(str(FONT[weight]),size*4)
def measure(s,size=16,weight=400):return font(size,weight).getlength(fr(s))/4

def wrap(text,width,size=16,weight=400):
 out=[]
 for para in text.split('\n'):
  words=para.split(' '); line=''
  for w in words:
   t=(line+' '+w).strip()
   if line and measure(t,size,weight)>width:out.append(line);line=w
   else:line=t
  out.append(line)
 return out

class Frame:
 def __init__(self,name,slug,date,role='buyer',tab=None,header=None):
  self.name,self.slug,self.date,self.role,self.tab=name,slug,date,role,tab
  self.parts=[];self.y=0
  if role=='pro':self.pro_header('Boutique A','Gounghin')
  elif role=='web':self.web_header()
  elif header:self.topbar(header)
  else:self.y=16
 def rect(self,x,y,w,h,fill='none',stroke='none',rx=0,sw=1,dash=None):
  self.parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"'+(f' stroke-dasharray="{dash}"' if dash else '')+'/>')
 def line(self,x1,y1,x2,y2,color=None,sw=1):self.parts.append(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{color or C["line"]}" stroke-width="{sw}"/>')
 def t(self,x,y,text,size=16,weight=400,color='ink',width=None,lh=None,anchor='start'):
  lh=lh or round(size*1.34); lines=wrap(text,width,size,weight) if width else text.split('\n')
  for i,l in enumerate(lines):self.parts.append(f'<text x="{x}" y="{y+i*lh}" fill="{C.get(color,color)}" font-family="Source Sans 3" font-size="{size}" font-weight="{weight}" text-anchor="{anchor}" style="font-variant-numeric:tabular-nums">{esc(l)}</text>')
  return len(lines)*lh
 def icon(self,name,x,y,sz=22,color='forest',fill='none',label=None):
  paths={'clock':'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 6v6l4 2','checkcircle':'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 12l3 3 5-6','back':'M15 5l-7 7 7 7','next':'M9 5l7 7-7 7','heart':'M12 20.4 4.5 13C.8 9.2 3 4.5 6.8 4.5c2.1 0 3.9 1.2 5.2 3 1.3-1.8 3.1-3 5.2-3 3.8 0 6 4.7 2.3 8.5Z','search':'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4','mic':'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6','pin':'M12 22s7-7 7-13a7 7 0 0 0-14 0c0 6 7 13 7 13ZM12 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z','image':'M4 4h16v16H4zM5 17l5-5 3 3 3-4 3 4M15 8h.1','home':'M3 10 12 3l9 7M5 9v11h14V9M10 20v-6h4v6','list':'M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1','tag':'M3 4h9l9 9-8 8-10-9V4ZM8 8h.1','person':'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 21a7 7 0 0 1 14 0','bag':'M5 8h14l-1 12H6L5 8Zm4 0V7a3 3 0 0 1 6 0v1','shop':'M3 9h18l-2-5H5L3 9ZM5 10v10h14V10M9 20v-6h6v6','check':'M5 12l4 4L19 6'}
  path=paths[name];self.parts.append(f'<g transform="translate({x} {y}) scale({sz/24})" fill="{fill}" stroke="{C.get(color,color)}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'+(f' role="img" aria-label="{esc(label)}"' if label else ' aria-hidden="true"')+f'><path d="{path}"/></g>')
 def topbar(self,title,heart=False,kept=False):
  self.rect(0,0,390,56,C['surface']);self.line(0,56,390,56);self.icon('back',17,17,22);self.t(195,35,title,16,700,'forest',anchor='middle')
  if heart:self.icon('heart',351,17,22,fill=C['forest'] if kept else 'none',label='Retirer des favoris' if kept else 'Ajouter aux favoris')
  self.y=78
 def fav(self,kept=False):self.icon('heart',350,17,22,fill=C['forest'] if kept else 'none',label='Retirer des favoris' if kept else 'Ajouter aux favoris')
 def web_header(self):
  logo=(R/'references/Mon_Bro_Wordmark_Forest.svg').read_text(encoding='utf-8')
  logo=logo.replace('<svg xmlns=', '<svg x="16" y="14" xmlns=',1).replace('width="505" height="101"','width="108" height="22"',1)
  self.rect(0,0,390,56,C['surface']);self.parts.append(logo);self.t(374,33,'La boutique',14,600,'secondary',anchor='end');self.line(0,56,390,56);self.y=78
 def pro_header(self,shop,zone):
  self.rect(0,0,390,66,C['surface']);self.t(16,22,'Espace Pro · Propriétaire',14,600,'secondary');self.t(16,47,shop,16,700,'forest');self.icon('pin',279,24,18);self.t(374,40,zone,16,700,'forest',anchor='end');self.line(0,66,390,66);self.y=90
 def title(self,text,size=28):self.y+=self.t(16,self.y+size,text,size,700,width=358,lh=34)+8
 def txt(self,text,size=16,color='ink',weight=400,indent=16,width=358,space=10):
  self.y+=self.t(indent,self.y+size,text,size,weight,color,width=width)+space
 def rule(self):self.line(16,self.y+2,374,self.y+2);self.y+=15
 def photo(self,x,y,w=60,h=60):self.rect(x,y,w,h,C['cream'],C['control'],10,1,'3 3');self.icon('image',x+(w-20)/2,y+7,20,'secondary');self.t(x+w/2,y+h-9,'Pas de photo',9,400,'secondary',anchor='middle')
 def product(self,name,small=True):
  h=max(60,len(wrap(name,270,16,700))*21+8);self.photo(16,self.y,60,60);self.t(90,self.y+19,name,16,700,width=275,lh=21);self.y+=h+20
 def button(self,label,kind='primary',w=358,x=16):
  fill=C['forest'] if kind=='primary' else C['surface']; stroke=C['forest']; txt=C['cream'] if kind=='primary' else C['forest'];self.rect(x,self.y,w,48,fill,stroke,12);self.t(x+w/2,self.y+30,label,16,700,txt,anchor='middle');self.y+=60
 def link(self,label,space=0):
  h=self.t(16,self.y+25,label,16,600,'forest',width=340);self.y+=max(48,h+15)+space
 def icon_button(self,name,x,y,label=None):self.icon(name,x+12,y+12,24,label=label)
 def field(self,value,placeholder=False):self.rect(16,self.y,358,48,C['surface'],C['control'],12);self.t(30,self.y+31,value,16,400,'secondary' if placeholder else 'ink');self.y+=60
 def checkbox(self,x,y,checked=False):
  self.rect(x,y,22,22,C['forest'] if checked else C['surface'],C['forest'] if checked else C['control'],4,1.5)
  if checked:self.icon('check',x+2,y+2,18,color='cream')
 def nav(self,height):
  if not self.tab:return
  ispro=self.role=='pro';names=['Accueil','Demandes','Offres','Ventes','Boutique'] if ispro else ['Accueil','Recherches','Bons plans','Moi'];icons=['home','list','tag','bag','shop'] if ispro else ['home','search','tag','person'];start=height-72;self.rect(0,start,390,72,C['surface']);self.line(0,start,390,start);w=390/len(names)
  for i,(label,ic) in enumerate(zip(names,icons)):
   x=w*i+w/2;active=(label==self.tab);self.icon(ic,x-11,start+10,22,'forest' if active else 'secondary');self.t(x,start+48,label,11,700 if active else 400,'forest' if active else 'secondary',anchor='middle')
   if active:self.rect(x-12,start+1,24,3,C['forest'],rx=2)
 def finish(self):
  h=max(844, int(self.y+32+(72 if self.tab else 0)))
  self.nav(h)
  svg=f'''<svg xmlns="http://www.w3.org/2000/svg" width="390" height="{h}" viewBox="0 0 390 {h}" role="img"><title>{esc(self.name)}</title><desc>{esc(self.date)}. Maquette Mon Bro.</desc><rect width="390" height="{h}" fill="{C['cream']}"/>'''+''.join(self.parts)+'</svg>'
  (R/'svg/frames'/f'{self.slug}.svg').write_text(svg,encoding='utf-8')
  return {'title':self.name,'slug':self.slug,'date':self.date,'width_pt':390,'height_pt':h,'png':f'png/frames/{self.slug}.png','svg':f'svg/frames/{self.slug}.svg'}

import math
YELLOW='#FFD447'
class PlanFrame(Frame):
 def __init__(self,*args,**kwargs):super().__init__(*args,**kwargs);self.dock_items=[]
 def simulation(self):self.txt('Simulation — aucun argent réel',14,'secondary',space=9)
 def dock(self,*items):self.dock_items=list(items)
 def label(self,text,weight=400,color='ink',space=5):self.txt(text,15,color,weight,space=space)
 def moneyrow(self,left,right,ind=16,weight=700):
  if measure(left,15,400)+measure(right,15,weight)>335:
   self.txt(left,15,'secondary',space=2);self.txt(right,16,'ink',weight,space=6)
  else:
   self.t(ind,self.y+17,left,15,400,'secondary');self.t(374,self.y+17,right,16,weight,'ink',anchor='end');self.y+=32
 def tier(self,label,price,status=''):
  self.t(16,self.y+18,label,15,600 if status=='Actuel' else 400)
  self.t(255,self.y+18,price,15,700,anchor='end')
  if status:self.t(374,self.y+18,status,15,700,anchor='end')
  self.y+=34
 def photo_head(self,name,detail,shop):
  self.photo(16,self.y,60,60);height=self.t(90,self.y+18,name,16,700,width=270,lh=20);self.y+=max(68,height+8)+4
  if detail:self.txt(detail,14,'secondary',space=3)
  if shop:self.txt(shop,14,'secondary',space=12)
 def highlight_price(self,price):
  self.txt('Prix collectif provisoire',15,'ink',600,space=3)
  width=measure(price,28,700)+18;self.rect(16,self.y,width,38,YELLOW,rx=4);self.t(25,self.y+28,price,28,700,'ink');self.y+=49
 def finish(self):
  # Every bottom control has its own 48-point target and is outside the screen body.
  navh=72 if self.tab else 0
  hs=[]
  for kind,text in self.dock_items:
   if kind in ('primary','secondary','disabled'): hs.append(48)
   elif kind=='note':hs.append(max(20,len(wrap(text,358,14,600))*19))
   else:hs.append(max(20,len(wrap(text,358,14,600))*19))
  dh=0 if not hs else 16+sum(hs)+8*(len(hs)-1)+12
  height=max(844,int(math.ceil(self.y+20+dh+navh)))
  if self.dock_items:
   y=height-navh-dh;self.rect(0,y,390,dh,C['surface']);self.line(0,y,390,y);y+=10
   for (kind,text),h in zip(self.dock_items,hs):
    if kind in ('primary','secondary','disabled'):
     fill=C['forest'] if kind=='primary' else C['surface'];stroke=C['control'] if kind=='disabled' else C['forest'];col='cream' if kind=='primary' else ('secondary' if kind=='disabled' else 'forest');self.rect(16,y,358,48,fill,stroke,12,1,'4 3' if kind=='disabled' else None);self.t(195,y+30,text,16,700,col,anchor='middle')
    else:
     self.t(195,y+15,text,14,600,'secondary' if kind in ('hint','note') else 'forest',width=358,lh=19,anchor='middle')
    y+=h+8
  self.nav(height)
  svg=f'<svg xmlns="http://www.w3.org/2000/svg" width="390" height="{height+46}" viewBox="0 0 390 {height+46}" role="img"><title>{esc(self.name)}</title><desc>{esc(self.date)}. Maquette Mon Bro.</desc><rect width="390" height="{height}" fill="{C["cream"]}"/>'+''.join(self.parts)+f'<rect x="0" y="{height}" width="390" height="46" fill="#FFFFFF"/><text x="195" y="{height+27}" fill="{C["forest"]}" font-family="Source Sans 3" font-size="14" font-weight="600" text-anchor="middle">{esc(self.name)}</text></svg>'
  (R/'svg/frames'/f'{self.slug}.svg').write_text(svg,encoding='utf-8')
  return {'title':self.name,'slug':self.slug,'date':self.date,'width_pt':390,'height_pt':height,'export_height_pt':height+46,'png':f'png/frames/{self.slug}.png','svg':f'svg/frames/{self.slug}.svg'}

frames=[]
def save(f):frames.append(f.finish())
def sim(f):f.simulation()
def note_current(f,count,price):f.txt(count,16,'ink',700,space=4);f.txt(price,15,'secondary',space=10)
def fan_ladder(f):
 f.tier('1 à 9 acheteurs','15 000 F CFA','Maximum');f.tier('10 à 19','13 500 F CFA','Actuel');f.tier('20 à 29','12 000 F CFA');f.tier('30','10 000 F CFA','Objectif');f.y+=8

def fan_core(f,count,nexttext,joined=False):
 f.photo_head('Ventilateur sur pied 16 pouces','Neuf · garantie 6 mois','Boutique A · Gounghin')
 if joined:f.txt('Ton acompte est confirmé. Tu participes !',16,'ink',700,space=10)
 f.highlight_price('13 500 F CFA');note_current(f,count,nexttext);fan_ladder(f)
 f.txt('Jusqu’au vendredi 4 décembre à 18 h',15,space=4);f.txt('Retrait du 5 décembre au 11 décembre à 18 h',15,space=6);f.txt('Moins de 10 acheteurs à la fin : le plan s’arrête et l’argent revient à chacun.',14,'secondary',space=10)

def buyer(slug,title,date='Jeudi 3 décembre 2026 · 10 h',head='Plan d’offre'):
 f=PlanFrame(title,slug,date,header=head);sim(f);return f

def pro(slug,title,date='Mardi 1er décembre 2026 · 9 h',simulation=True):
 f=PlanFrame(title,slug,date,role='pro',tab='Boutique');
 if simulation:sim(f)
 return f

def shop_dock(f,*items):f.dock(('shop','Boutique A · Gounghin'),*items)

# 1 B04
f=PlanFrame('B04 / Plan en cours','B04-plan-en-cours','Jeudi 3 décembre 2026 · 10 h',tab='Accueil');f.parts.append('<g transform="translate(16 11) scale(.25)" fill="#14533C" fill-rule="evenodd"><path d="M7 0 H60 Q63 0 65 2 L79 16 Q81 18 81 21 V27 Q81 29 79 31 L64 46 H69 Q73 46 76 49 L92 65 Q94 67 94 70 V78 Q94 81 92 83 L77 98 Q75 100 71 100 H7 Q0 100 0 93 V7 Q0 0 7 0 Z M27 14 H53 Q58.5 14 58.5 19.5 V32 Q58.5 38 53 38 H27 Q22 38 22 32 V19.5 Q22 14 27 14 Z M28 56 H58 Q66 56 66 64 V79 Q66 87.5 58 87.5 H28 Q20.5 87.5 20.5 80 V64 Q20.5 56 28 56 Z"/></g>');f.t(48,32,'Bonjour Debby !',21,700);f.icon('pin',260,14,18);f.t(282,29,'Mes 3 zones',15,700,'forest');f.y=60;f.rect(16,f.y,358,166,C['forest'],rx=16);f.t(36,f.y+36,'Les boutiques cherchent',22,700,'cream');f.t(36,f.y+65,'pour toi.',22,700,'cream');f.t(36,f.y+94,'Dis-nous ce que tu veux. Compare leurs offres.',14,400,'cream');f.rect(36,f.y+108,154,48,C['surface'],rx=10);f.t(113,f.y+138,'Trouve-moi ça',15,700,'forest',anchor='middle');f.y+=188;f.t(16,f.y+20,'Les bons plans',20,700);f.t(374,f.y+20,'Voir tout',15,600,'forest',anchor='end');f.y+=32;sim(f);f.txt('Ventilateur sur pied 16 pouces',16,'ink',700,space=2);f.txt('Tu participes',15,'forest',600,space=2);f.txt('18/30 paiements confirmés',14,space=2);f.txt('Jusqu’au vendredi 4 décembre à 18 h',14,'secondary',space=2);f.rule();f.txt('Riz parfumé · Marque du Marché · sac de 25 kg',16,'ink',700,space=2);f.txt('Alimentation Wend · Pissy',14,'secondary',space=2);f.txt('Prix collectif provisoire · 12 500 F CFA',14,space=2);f.txt('62/75 paiements confirmés',14,space=2);f.txt('Jusqu’au samedi 5 décembre à 18 h',14,'secondary',space=2);f.rule();f.t(16,f.y+20,'Le Prix du Jour',20,700);f.t(374,f.y+20,'Comparer',15,600,'forest',anchor='end');f.y+=36
for name,desc in [('Riz parfumé · Marque du Marché · sac de 25 kg','3 boutiques · dès 14 000 F'),('Huile végétale · Marque du Marché · bidon de 5 L','2 boutiques · dès 5 500 F')]:
 f.txt(name,15,'ink',700,space=2);f.txt(desc,14,space=2);f.txt('Prix le plus bas confirmé aujourd’hui à 08:40',13,'secondary',space=2);f.rule()
save(f)
# 2
f=PlanFrame("B15 / Plans d'offre",'B15-plans-d-offre','Jeudi 3 décembre 2026 · 10 h',tab='Bons plans');sim(f);f.title('Les bons plans');f.rect(16,f.y,173,48,C['surface'],C['forest'],12,2);f.icon('check',25,f.y+14,18);f.t(105,f.y+30,'Plans d’offre',15,700,'forest',anchor='middle');f.rect(195,f.y,179,48,C['surface'],C['control'],12);f.t(284,f.y+30,'Plans d’achat',15,600,'forest',anchor='middle');f.y+=64
plans=[('Ventilateur sur pied 16 pouces','Boutique A · Gounghin','13 500 F CFA','15 000 F CFA','Acompte · 3 000 F CFA','17/30 paiements confirmés','Jusqu’au vendredi 4 décembre à 18 h'),('Riz parfumé · Marque du Marché · sac de 25 kg','Alimentation Wend · Pissy','12 500 F CFA','14 000 F CFA','Paiement intégral · 14 000 F CFA','62/75 paiements confirmés','Jusqu’au samedi 5 décembre à 18 h'),('Kit solaire · 100 W','Comptoir Issa · Patte d’Oie','75 000 F CFA','85 000 F CFA','Acompte · 15 000 F CFA','18/25 paiements confirmés','Jusqu’au mardi 8 décembre à 18 h')]
for name,shop,price,maxp,pay,count,until in plans:
 y=f.y;f.photo(16,y,54,54);h=f.t(82,y+16,name,15,700,width=284,lh=19);f.y=y+max(38,h+8);f.t(82,f.y+14,shop,14,400,'secondary',width=282);f.y+=23;f.t(82,f.y+15,'Prix collectif provisoire',14,400);f.t(374,f.y+15,price,14,700,anchor='end');f.y+=23;f.t(82,f.y+16,'Maximum',15,700);f.t(374,f.y+16,maxp,15,700,anchor='end');f.y+=23
 for v in [pay,count,until]:f.y+=f.t(82,f.y+14,v,14,400,'secondary' if v==until else 'ink',width=282,lh=19)+3
 f.y+=2;f.rule()
save(f)
# 3
f=buyer('B16-paliers-acompte','B16 / Paliers / Acompte');fan_core(f,'17/30 paiements confirmés','Encore 3 pour atteindre 12 000 F CFA');f.link('Partager');f.dock(('summary','Acompte · 3 000 F CFA'),('primary','Je participe · 3 000 F CFA'));save(f)
# 4
f=buyer('B16-paiement-integral','B16 / Paiement intégral');f.photo_head('Riz parfumé · Marque du Marché · sac de 25 kg','Neuf','Alimentation Wend · Pissy');f.highlight_price('12 500 F CFA');note_current(f,'62/75 paiements confirmés','Encore 13 pour atteindre 12 000 F CFA')
for a,b,c in [('1 à 29 acheteurs','14 000 F CFA','Maximum'),('30 à 74','12 500 F CFA','Actuel'),('75','12 000 F CFA','Objectif')]:f.tier(a,b,c)
f.y+=8;f.txt('Jusqu’au samedi 5 décembre à 18 h',15,space=4);f.txt('Retrait du 7 décembre au 12 décembre',15,space=6);f.txt('Moins de 30 acheteurs à la fin : le plan s’arrête et l’argent revient à chacun.',14,'secondary',space=8);f.txt('Tu paies le maximum ; la différence avec le prix final te revient.',14,'secondary',space=5);f.link('Partager');f.dock(('summary','Paiement intégral · 14 000 F CFA'),('primary','Je participe · 14 000 F CFA'));save(f)
# 5
f=buyer('B17-acompte-consentement-a-donner','B17 / Acompte / Consentement à donner',head='Vérifier et payer');f.txt('À payer maintenant',15,'secondary',space=2);f.txt('3 000 F CFA',28,'ink',700,space=3);f.txt('Acompte',15,'secondary',space=14);f.txt('À payer au retrait',16,'ink',700,space=4);f.moneyrow('Au prix provisoire','10 500 F CFA');f.moneyrow('Au maximum','12 000 F CFA');f.rule();f.txt('Boutique A · Gounghin',16,'ink',700,space=4);f.txt('Retrait du 5 décembre au 11 décembre à 18 h',15,space=12);f.txt('Moyen de paiement',16,'ink',700,space=5)
for checked,name in [(True,'Réseau A'),(False,'Réseau B')]:
 f.parts.append(f'<circle cx="28" cy="{f.y+24}" r="9" fill="none" stroke="#14533C" stroke-width="1.8"/>');
 if checked:f.parts.append(f'<circle cx="28" cy="{f.y+24}" r="4.5" fill="#14533C"/>')
 f.t(49,f.y+29,name,16,600);f.y+=48
f.txt('Tu peux annuler jusqu’au 4 décembre à 18 h.',15,space=4);f.txt('Moins de 10 acheteurs à la fin : ton argent te revient.',15,space=12);f.checkbox(16,f.y+3);f.t(49,f.y+19,'J’accepte de payer 15 000 F CFA',16,600);f.t(49,f.y+41,'au maximum, et',16,600);f.t(49,f.y+63,'les conditions du plan.',16,600,'forest');f.line(49,f.y+67,49+measure('les conditions du plan.',16,600),f.y+67,C['forest']);f.y+=84;f.dock(('hint','Coche la case pour payer.'),('disabled','Payer 3 000 F CFA'));save(f)
# 6
f=buyer('B20-acompte-confirme','B20 / Acompte confirmé');fan_core(f,'18/30 paiements confirmés','Encore 2 pour atteindre 12 000 F CFA',True);f.moneyrow('Acompte déjà payé','3 000 F CFA');f.txt('À payer au retrait',16,'ink',700,space=2);f.moneyrow('Au prix provisoire','10 500 F CFA');f.moneyrow('Au maximum','12 000 F CFA');f.link('Voir mon paiement');f.link('Annuler ma participation');f.dock(('primary','Partager pour payer moins'));save(f)
# 7
f=buyer('B20-annuler-ma-participation','B20 / Annuler ma participation');fan_core(f,'18/30 paiements confirmés','Encore 2 pour atteindre 12 000 F CFA',True);f.moneyrow('Acompte déjà payé','3 000 F CFA');f.txt('À payer au retrait',16,'ink',700,space=2);f.moneyrow('Au prix provisoire','10 500 F CFA');f.moneyrow('Au maximum','12 000 F CFA');f.link('Voir mon paiement');f.rule();f.txt('Annuler ma participation ?',20,'ink',700,space=4);f.txt('Tu perds ta place. Tes 3 000 F CFA reviennent sur ton moyen de paiement.',15,space=10);f.dock(('primary','Annuler ma participation'),('secondary','Garder ma place'));save(f)
# 8
f=buyer('B21-prix-final-acompte','B21 / Prix final / Acompte','Vendredi 4 décembre 2026 · 18:12');f.txt('Ventilateur sur pied 16 pouces',20,'ink',700,space=12);f.txt('Prix final',16,'ink',700,space=2);f.txt('10 000 F CFA',28,'ink',700,space=3);f.txt('30 acheteurs',15,'secondary',space=14);f.moneyrow('Acompte déjà payé','3 000 F CFA');f.moneyrow('À payer au retrait','7 000 F CFA');f.rule();f.txt('Boutique A · Gounghin',16,'ink',700,space=3);f.txt('Retrait du 5 décembre au 11 décembre à 18 h',15,space=10);f.txt('Prix fixé le 4 décembre, au plus tard à 18:10.',14,'secondary',space=10);f.dock(('primary','Voir mon retrait'));save(f)
# 9
f=buyer('B21-prix-final-remboursement-en-cours','B21 / Prix final / Remboursement en cours','Samedi 5 décembre 2026 · 18:12');f.txt('Riz parfumé · Marque du Marché · sac de 25 kg',20,'ink',700,space=12);f.txt('Prix final',16,'ink',700,space=2);f.txt('12 000 F CFA',28,'ink',700,space=3);f.txt('75 acheteurs',15,'secondary',space=14);f.moneyrow('Déjà payé','14 000 F CFA');f.moneyrow('Remboursement en cours','2 000 F CFA');f.moneyrow('À payer au retrait','0 F CFA');f.rule();f.txt('Alimentation Wend · Pissy',16,'ink',700,space=3);f.txt('Retrait du 7 décembre au 12 décembre à 18 h',15,space=8);f.link('Suivre le remboursement');f.dock(('primary','Voir mon retrait'));save(f)
# 10
f=buyer('B21-minimum-non-atteint','B21 / Minimum non atteint','Mercredi 2 décembre 2026 · 18:12');f.txt('Mixeur 1,5 L · 400 W',20,'ink',700,space=5);f.txt('Comptoir Issa · Patte d’Oie',15,'secondary',space=15);f.txt('Minimum non atteint',20,'ink',700,space=4);f.txt('7 acheteurs sur les 10 nécessaires',15,space=14);f.moneyrow('Remboursement en cours','2 000 F CFA');f.dock(('primary','Suivre le remboursement'));save(f)
# 11
f=buyer('B23-retrait-d-un-plan',"B23 / Retrait d'un plan",'Samedi 5 décembre 2026 · 11 h',head='Ma réservation');f.txt('Ventilateur sur pied 16 pouces',18,'ink',700,space=2);f.txt('Neuf · quantité 1',14,'secondary',space=10);f.rect(16,f.y,358,101,C['forest'],rx=16);f.t(32,f.y+28,'À payer au retrait',15,400,'cream');f.t(32,f.y+70,'7 000 F CFA',28,700,'cream');f.y+=118;f.moneyrow('Prix final','10 000 F CFA');f.moneyrow('Acompte déjà payé','3 000 F CFA');f.rect(16,f.y,358,142,C['surface'],C['line'],16);f.t(32,f.y+27,'Boutique A · Gounghin',16,700);f.t(32,f.y+57,'Gounghin · rue du marché · Ouagadougou',14,400,width=326);f.t(32,f.y+89,'Lundi–samedi · 8 h–18 h',14,400);f.y+=158;f.txt('À retirer avant le 11 décembre à 18 h',15,'ink',600,space=13);f.txt('Ton code de retrait',20,'ink',700,space=4);f.txt('À la boutique, vérifie ton achat, puis coche la case.',15,space=12);f.checkbox(16,f.y+3);f.y+=f.t(49,f.y+19,'J’ai vérifié le produit et le montant de 7 000 F CFA.',16,400,width=314,lh=22)+12;f.dock(('disabled','Afficher mon code'));save(f)
# 12
f=pro('M13-produit-et-stock','M13 / Produit et stock',simulation=False);f.title('Créer un Plan d’offre',24);f.photo_head('Ventilateur sur pied 16 pouces','Neuf',None);f.txt('Garantie',15,'ink',700,space=4);f.field('6 mois');f.txt('Pièces pour ce plan',15,'ink',700,space=4);f.field('30');f.txt('38 libres en stock',14,'secondary',space=12);f.txt('Nombre minimum d’acheteurs',15,'ink',700,space=4);f.field('10');f.txt('En dessous, le plan s’arrête et l’argent revient aux acheteurs.',14,'secondary',space=8);f.txt('Une pièce par acheteur.',15,space=8);shop_dock(f,('primary','Continuer'));save(f)
# 13
f=pro('M13-paliers-et-paiement','M13 / Paliers et paiement');f.title('Le prix',24);f.t(16,f.y+16,'Acheteurs',14,600,'secondary');f.t(198,f.y+16,'Prix',14,600,'secondary');f.y+=26
for a,b in [('1','15 000 F CFA'),('À partir de 10','13 500 F CFA'),('À partir de 20','12 000 F CFA'),('À partir de 30','10 000 F CFA')]:
 f.rect(16,f.y,170,48,C['surface'],C['control'],12);f.t(28,f.y+30,a,15);f.rect(194,f.y,180,48,C['surface'],C['control'],12);f.t(206,f.y+30,b,15,600);f.y+=56
f.y+=4;f.txt('L’acheteur paie maintenant',16,'ink',700,space=6)
for selected,label,value in [(True,'Un acompte','3 000 F CFA'),(False,'Le prix maximum','15 000 F CFA')]:
 f.parts.append(f'<circle cx="28" cy="{f.y+24}" r="9" fill="none" stroke="#14533C" stroke-width="1.8"/>');
 if selected:f.parts.append(f'<circle cx="28" cy="{f.y+24}" r="4.5" fill="#14533C"/>')
 f.t(49,f.y+30,label,16,600);f.t(374,f.y+30,value,16,700,anchor='end');f.y+=48
shop_dock(f,('primary','Continuer'));save(f)
# 14
f=pro('M13-conditions-et-apercu','M13 / Conditions et aperçu');f.title('Vérifier et publier',24);f.moneyrow('Fin du plan','4 décembre à 18 h');f.txt('Retrait du 5 décembre au 11 décembre à 18 h',15,space=13);f.txt('Voici ce que l’acheteur verra.',16,'ink',700,space=8);f.txt('Ventilateur sur pied 16 pouces',16,'ink',700,space=2);f.txt('Neuf · garantie 6 mois',14,'secondary',space=6);f.txt('De 15 000 F CFA à 10 000 F CFA, selon le nombre d’acheteurs',15,space=6);f.moneyrow('Acompte','3 000 F CFA');f.txt('Au moins 10 acheteurs, 30 places',15,space=12);f.txt('Au plus bas, 10 000 F CFA par pièce : 3 000 F CFA versés sur Réseau A · numéro se terminant par 42, 7 000 F CFA au comptoir.',15,space=8);shop_dock(f,('note','Une fois publié, ce plan ne se modifie plus.'),('primary','Publier'));save(f)
# 15
f=pro('M14-en-cours','M14 / En cours','Vendredi 4 décembre 2026 · 11 h');f.tab='Offres';f.title('Ventilateur sur pied 16 pouces',24);f.highlight_price('12 000 F CFA');f.txt('24/30 paiements confirmés',16,'ink',700,space=3);f.txt('3 paiements en cours',15,space=3);f.txt('3 places libres',15,space=7);f.txt('Encore 6 pour atteindre 10 000 F CFA',15,space=5);f.txt('Fin aujourd’hui à 18 h',15,'secondary',space=7);f.link('Annuler le plan');shop_dock(f,('primary','Partager le plan'));save(f)
# 16
f=pro('M15-reussi','M15 / Réussi','Vendredi 4 décembre 2026 · 18:12');f.tab='Offres';f.title('Ventilateur sur pied 16 pouces',24);f.txt('Prix final',16,'ink',700,space=2);f.txt('10 000 F CFA',28,'ink',700,space=3);f.txt('30 acheteurs',15,space=12);f.moneyrow('Déjà payé en ligne','90 000 F CFA');f.moneyrow('À encaisser au comptoir','210 000 F CFA');f.txt('Retrait du 5 décembre au 11 décembre à 18 h',15,space=10);shop_dock(f,('primary','Voir les réservations à remettre'));save(f)
# 17
f=pro('M17-retrait-acompte','M17 / Retrait / Acompte','Samedi 5 décembre 2026 · 11 h');f.tab='Ventes';f.title('Confirmer la remise',24);f.txt('Réservation R7M2-5QHD · Ventilateur sur pied 16 pouces · Neuf · quantité 1',14,'secondary',space=12);f.rect(16,f.y,358,101,C['forest'],rx=16);f.t(32,f.y+28,'Montant à encaisser en boutique',15,400,'cream');f.t(32,f.y+70,'7 000 F CFA',28,700,'cream');f.y+=115;f.moneyrow('Déjà payé en ligne','3 000 F CFA');f.moneyrow('Prix final','10 000 F CFA');f.rule();f.txt('Code présenté par le client',16,'ink',700,space=4);f.field('123456');f.txt('Numéro du reçu de la boutique',16,'ink',700,space=4);f.field('A-3218');f.checkbox(16,f.y+2,True);f.y+=f.t(49,f.y+19,'J’ai encaissé 7 000 F CFA et je remets le produit au client.',16,400,width=314,lh=22)+12;shop_dock(f,('primary','Confirmer la remise'));save(f)

(R/'manifest.json').write_text(json.dumps({'title':'Mon Bro · Plans d’offre · Handoff 8','reference':'aujourd-hui.jpg fourni dans le chat','frames':frames},ensure_ascii=False,indent=2),encoding='utf-8')
print('Created',len(frames),'SVG frames')
